import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.ts";
import { db, verifyDatabase } from "./db.ts";
import { once } from "node:events";

test("private log, rotation, revocation and recovery", async (t) => {
  const origin = "http://localhost:5173";
  const messages = new Map<string, string>();
  const app = createApp(origin, async (to, code) => {
    messages.set(to, code);
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const a = randomUUID() + "@example.org",
    b = randomUUID() + "@example.org";
  await verifyDatabase();
  t.after(async () => {
    server.close();
    await db.query("DELETE FROM email_codes WHERE email IN ($1,$2)", [a, b]);
    await db.query("DELETE FROM accounts WHERE email IN ($1,$2)", [a, b]);
    await db.end();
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
  const password = "example-password-123";
  async function login(email: string) {
    const r = await call("auth/login", { email, password });
    assert.equal(r.status, 200);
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
