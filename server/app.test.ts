import { defaults } from "../src/personal.ts";
import test, { after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.ts";
import { db, verifyDatabase } from "./db.ts";
import { once } from "node:events";

after(() => db.end());
async function fixture(t: TestContext) {
  const origin = "https://daymark.test";
  const receipts: string[] = [];
  const messages = new Map<string, string>();
  const app = createApp(origin, async (to, code, purpose) => {
    if (!code) receipts.push(purpose + " " + to);
    messages.set(to, code);
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const replacement = randomUUID() + "@example.org";
  const a = randomUUID() + "@example.org",
    b = randomUUID() + "@example.org";
  await verifyDatabase();
  t.after(async () => {
    server.close();
    await db.query("DELETE FROM email_codes WHERE email IN ($1,$2)", [a, b]);
    await db.query("DELETE FROM accounts WHERE email IN ($1,$2,$3)", [
      a,
      b,
      replacement,
    ]);
  });
  const call = (
    path: string,
    body?: unknown,
    access = "",
    cookie = "",
    source = origin,
  ) =>
    fetch("http://127.0.0.1:" + addr.port + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        origin: source,
        "content-type": "application/json",
        authorization: "Bearer " + access,
        cookie,
      },
      body: JSON.stringify(body),
    });
  for (const path of ["healthz", "readyz"]) {
    const response: Response = await fetch(
      "http://127.0.0.1:" + addr.port + "/" + path,
    );
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(
      response.headers.get("content-security-policy")!,
      /frame-ancestors 'none'/,
    );
  }
  const password = "example-password-123";
  async function login(email: string) {
    const r = await call("auth/login", { email, password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie")!;
    for (const flag of [
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Path=/api/auth",
    ])
      assert(cookie.includes(flag));
    return {
      access: (await r.json()).access,
      cookie: r.headers.get("set-cookie")!.split(";")[0],
    };
  }
  for (const email of [a, b]) {
    const result = await call("auth/register", { email });
    assert.equal(result.status, 200);
    const { challenge } = await result.json();
    const code = messages.get(email)!;
    assert.match(code, /^\d{6}$/);
    const input = { email, code, challenge };
    if (email === a) {
      assert.equal((await call("auth/login", { email, password })).status, 401);
      assert.equal(
        (await call("auth/verify", { ...input, challenge: "f".repeat(64) }))
          .status,
        400,
      );
      assert.equal(
        (await call("auth/complete", { email, password, proof: challenge }))
          .status,
        400,
      );
    }
    const verified = await call("auth/verify", input);
    assert.equal(verified.status, 200);
    const { proof } = await verified.json();
    assert.equal(
      (await db.query("select id from accounts where email=$1", [email]))
        .rowCount,
      0,
    );
    const final = { email, password, proof };
    const created = await call("auth/complete", final);
    assert.equal(created.status, 200);
    assert.ok((await created.json()).access);
    if (email === a) {
      assert.equal((await call("auth/complete", final)).status, 400);
      assert.equal((await call("auth/verify", input)).status, 400);
    }
  }
  return { call, login, messages, password, a, b, receipts, replacement };
}
test("private log, rotation, revocation and recovery", async (t) => {
  const { call, login, messages, password, a, b } = await fixture(t);
  const first = await login(a),
    other = await login(b),
    second = await login(a);
  const entry = {
    title: "Reading",
    notes: "",
    start_at: "2025-03-01T01:00:00.000Z",
    end_at: "2025-03-01T02:00:00.000Z",
    outcomes: [
      { unit: "pages", value: 0 },
      { unit: "chapters", value: 2 },
    ],
  };
  const list =
    "entries?from=2025-03-01T00:00:00.000Z&to=2025-03-02T00:00:00.000Z";
  const writes = await Promise.all(
    [1, 2].map(() => call("entries", entry, first.access)),
  );
  assert.deepEqual(writes.map((r) => r.status).sort(), [204, 409]);
  assert.deepEqual(
    (await (await call(list, undefined, first.access)).json())[0].outcomes,
    entry.outcomes,
  );
  assert.deepEqual(
    await (await call(list, undefined, other.access)).json(),
    [],
  );
  assert.equal(
    (await call("auth/refresh", {}, "", first.cookie, "https://example.org"))
      .status,
    403,
  );
  const history = async () =>
    (await call("history", undefined, first.access)).json();
  const act = (action: string, version: string, title = "Focus") =>
    call("timer", { action, version, title }, first.access);
  const initial = await history();
  assert.equal(
    (await call("history?known=" + initial.snapshot, undefined, first.access))
      .status,
    204,
  );
  const settings = {
    version: initial.settings_version,
    value: { ...defaults, zone: "Asia/Kolkata" },
  };
  assert.equal((await call("settings", settings, first.access)).status, 204);
  assert.equal((await call("settings", settings, first.access)).status, 409);
  const goal = {
    id: crypto.randomUUID(),
    name: "Study",
    period: "Week",
    target: 5,
    metric: "",
    category: "",
    project: "",
    start: "2026-12-01",
    end: "2026-12-01",
    pinned: true,
    archived: false,
  };
  for (const target of [5, 9]) {
    const snap = await history();
    assert.equal(snap.preferences.zone, "Asia/Kolkata");
    assert.equal(
      (
        await call(
          "goals",
          { version: snap.settings_version, value: { ...goal, target } },
          first.access,
        )
      ).status,
      204,
    );
  }
  assert.deepEqual(
    (await history()).goals.map((g: any) => g.target),
    [5, 9],
  );
  const isolated = await (
    await call("history", undefined, other.access)
  ).json();
  assert.deepEqual(isolated.goals, []);
  assert.deepEqual(isolated.preferences, {});
  const pin = (name: string, pinned: boolean) =>
    call("result-templates", { name, pinned }, first.access);
  assert.deepEqual(await (await pin(" problems ", true)).json(), ["problems"]);
  assert.deepEqual(await (await pin("Problems", true)).json(), ["problems"]);
  assert.deepEqual((await history()).templates, ["problems"]);
  assert.deepEqual(
    (await (await call("history", undefined, other.access)).json()).templates,
    [],
  );
  assert.deepEqual(await (await pin("problems", false)).json(), []);
  assert.equal((await pin(" ", true)).status, 400);
  const starts = await Promise.all([
    act("start", initial.version),
    act("start", initial.version),
  ]);
  assert.deepEqual(starts.map((r) => r.status).sort(), [200, 409]);
  const running = await history();
  assert.equal(running.entries[0].state, "running");
  assert.equal(
    (await (await call("history", undefined, other.access)).json()).entries
      .length,
    0,
  );
  assert.equal((await act("pause", running.version)).status, 200);
  assert.equal((await act("pause", running.version)).status, 409);
  const paused = await history();
  const pauseEnd = paused.entries[0].end_at;
  await new Promise((resolve) => setTimeout(resolve, 20));
  const lunch = {
    ...entry,
    title: "Lunch",
    start_at: pauseEnd,
    end_at: new Date().toISOString(),
  };
  assert.equal((await call("entries", lunch, first.access)).status, 204);
  assert.equal((await act("resume", paused.version)).status, 200);
  const resumed = await history();
  const switched = await act("switch", resumed.version, "Review");
  assert.equal(switched.status, 200);
  const after = await history();
  assert.equal((await act("stop", resumed.version)).status, 409);
  assert.equal(after.entries[0].title, "Review");
  const focus = after.entries.find((e: any) => e.title === "Focus");
  assert.equal(focus.intervals.length, 2);
  assert.equal(focus.intervals[0].end_at, pauseEnd);
  assert.ok(
    Date.parse(focus.intervals[1].start_at) >= Date.parse(lunch.end_at),
  );
  assert.equal(focus.end_at, after.entries[0].start_at);
  assert.equal((await act("stop", after.version)).status, 200);
  assert.equal((await act("start", initial.version)).status, 409);
  const change = {
    ...focus,
    measurements: [
      {
        id: crypto.randomUUID(),
        name: "Focus",
        kind: "Rating",
        unit: "",
        value: 4,
      },
    ],
    title: "Deep work",
    project: "Study",
    category: "Work",
    tags: ["quiet"],
  };
  assert.equal((await call("entries", change, other.access)).status, 409);
  assert.equal((await call("entries", change, first.access)).status, 204);
  assert.equal((await call("entries", change, first.access)).status, 409);
  const updated = (await history()).entries.find((e: any) => e.id === focus.id);
  assert.deepEqual(updated.measurements, change.measurements);
  assert.equal(updated.title, "Deep work");
  assert.equal(
    (
      await call(
        "entries",
        {
          ...updated,
          intervals: [{ start_at: focus.start_at, end_at: focus.end_at }],
        },
        first.access,
      )
    ).status,
    409,
  );
  const hidden = await call(
    "entries/visibility",
    { ...updated, restore: false },
    first.access,
  );
  assert.equal(hidden.status, 200);
  assert.equal(
    (await history()).entries.some((e: any) => e.id === focus.id),
    false,
  );
  assert.equal(
    (
      await call(
        "entries/visibility",
        { ...(await hidden.json()), restore: true },
        first.access,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await call(
        "projects/archive",
        { project: "Study", archive: true },
        first.access,
      )
    ).status,
    204,
  );
  assert.deepEqual((await history()).archived, ["Study"]);
  const rotated = await call("auth/refresh", {}, "", first.cookie);
  assert.equal(rotated.status, 200);
  const fresh = (await rotated.json()).access;
  assert.equal((await call(list, undefined, first.access)).status, 401);
  assert.equal((await call(list, undefined, fresh)).status, 200);
  assert.equal((await call("auth/refresh", {}, "", first.cookie)).status, 401);
  assert.equal((await call(list, undefined, fresh)).status, 401);
  assert.equal((await call(list, undefined, second.access)).status, 200);
  assert.equal((await call("auth/logout", {}, other.access)).status, 204);
  assert.equal((await call(list, undefined, other.access)).status, 401);
  assert.equal((await call("auth/refresh", {}, "", other.cookie)).status, 401);
  const { challenge } = await (await call("auth/forgot", { email: a })).json();
  const reset = {
    email: a,
    challenge,
    code: messages.get(a),
    password: "new-example-password",
  };
  const checked = await call("auth/verify-reset", reset);
  assert.equal(checked.status, 200);
  const { proof } = await checked.json();
  assert.equal((await call("auth/complete", { ...reset, proof })).status, 400);
  assert.equal((await call(list, undefined, second.access)).status, 200);
  assert.equal((await call("auth/reset", { ...reset, proof })).status, 204);
  assert.equal((await call("auth/reset", { ...reset, proof })).status, 400);
  assert.equal((await call("auth/reset", reset)).status, 400);
  assert.equal((await call(list, undefined, second.access)).status, 401);
  const recovery = await (await call("auth/forgot", { email: b })).json();
  const valid = { ...reset, ...recovery, email: b, code: messages.get(b) };
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await call("auth/verify-reset", {
          ...valid,
          code: valid.code === "000000" ? "111111" : "000000",
        })
      ).status,
      400,
    );
  assert.equal((await call("auth/verify-reset", valid)).status, 400);
});
test("password change requires current credentials and one-time verification, then revokes all sessions", async (t) => {
  const { call, login, messages, password, a, b, receipts } = await fixture(t);
  const signed = await login(b),
    peer = await login(b);
  const security = (body: object, access = signed.access) =>
    call("account/security", body, access);
  const start = { action: "start", currentPassword: password };
  assert.equal((await security(start, "")).status, 401);
  assert.equal(
    (await security({ ...start, currentPassword: "an-incorrect-password" }))
      .status,
    403,
  );
  assert.equal((await security({ ...start, email: a })).status, 409);
  assert.equal((await security({ ...start, email: b })).status, 400);
  const requested = await (await security(start)).json();
  const verify = { ...requested, action: "verify", code: messages.get(b) };
  assert.equal((await security(verify, peer.access)).status, 400);
  assert.equal((await security({ ...verify, action: "resend" })).status, 429);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await security({
          ...verify,
          code: verify.code === "000000" ? "111111" : "000000",
        })
      ).status,
      400,
    );
  assert.equal((await security(verify)).status, 400);
  await db.query(
    "UPDATE email_codes SET sent_at=now()-interval '61 seconds' WHERE purpose='change-password' AND owner=(SELECT id FROM accounts WHERE email=$1)",
    [b],
  );
  const resent = await (await security({ ...verify, action: "resend" })).json();
  assert.equal((await security(verify)).status, 400);
  const freshCode = { ...resent, action: "verify", code: messages.get(b) };
  const saved = await (await security(freshCode)).json();
  assert.equal((await security(freshCode)).status, 400);
  const newPassword = "another-changed-password";
  const save = { action: "save", proof: saved.proof, newPassword };
  assert.equal(
    (await security({ ...save, newPassword: password })).status,
    400,
  );
  assert.equal((await security(save, peer.access)).status, 400);
  assert.equal((await security(save)).status, 200);
  assert.equal((await security(save)).status, 401);
  assert.equal((await call("history", undefined, peer.access)).status, 401);
  assert.equal((await call("auth/refresh", {}, "", peer.cookie)).status, 401);
  assert.equal((await call("auth/login", { email: b, password })).status, 401);
  assert.deepEqual(receipts, ["password-changed " + b]);
  assert.equal(
    (await call("auth/login", { email: b, password: newPassword })).status,
    200,
  );
});
test("email change requires both inboxes and binds the destination", async (t) => {
  const {
    call,
    messages,
    password: newPassword,
    b,
    receipts,
    replacement,
  } = await fixture(t);
  const sign = async (email: string) =>
    call("auth/login", { email, password: newPassword });
  const active = (await (await sign(b)).json()).access;
  const security = (body: object, access: string) =>
    call("account/security", body, access);
  const requestEmail = {
    action: "start",
    currentPassword: newPassword,
    email: replacement,
  };
  const firstCode = await (await security(requestEmail, active)).json();
  const current = {
    action: "verify",
    email: replacement,
    ...firstCode,
    code: messages.get(b),
  };
  assert.equal(
    (await security({ ...current, email: "wrong@example.org" }, active)).status,
    400,
  );
  const next = await (await security(current, active)).json();
  assert.equal(next.step, "new");
  assert.equal((await security(current, active)).status, 400);
  assert.equal((await sign(replacement)).status, 401);
  const complete = {
    action: "verify",
    email: replacement,
    ...next,
    code: messages.get(replacement),
  };
  assert.equal(
    (await security({ ...complete, email: "wrong@example.org" }, active))
      .status,
    400,
  );
  assert.equal((await security(complete, active)).status, 200);
  assert.equal((await call("history", undefined, active)).status, 401);
  assert.equal((await sign(b)).status, 401);
  assert.equal((await sign(replacement)).status, 200);
  assert.deepEqual(receipts, [
    "email-changed " + b,
    "email-changed " + replacement,
  ]);
});

test("an expired security code cannot authorize an account change", async (t) => {
  const { call, login, messages, password, b } = await fixture(t);
  const { access } = await login(b);
  const start = await call(
    "account/security",
    { action: "start", currentPassword: password },
    access,
  );
  const challenge = await start.json();
  await db.query(
    "UPDATE email_codes SET expires=now()-interval '1 minute' WHERE owner=(SELECT id FROM accounts WHERE email=$1)",
    [b],
  );
  assert.equal(
    (
      await call(
        "account/security",
        { ...challenge, action: "verify", code: messages.get(b) },
        access,
      )
    ).status,
    400,
  );
  assert.equal((await call("history", undefined, access)).status, 200);
});
