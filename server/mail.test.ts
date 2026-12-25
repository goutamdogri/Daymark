import test from "node:test";
import assert from "node:assert/strict";
import { resendMail } from "./mail.ts";

test("Resend sends every account email from the verified Daymark address", async () => {
  for (const purpose of [
    "verify",
    "reset",
    "change-current",
    "change-new",
    "change-password",
    "password-changed",
    "email-changed",
  ]) {
    const code = purpose.endsWith("-changed") ? "" : "001234";
    const send = resendMail("fake-key", async (url, init) => {
      assert.equal(url, "https://api.resend.com/emails");
      assert.equal(init?.method, "POST");
      assert.equal(init.redirect, "error");
      assert.equal(
        new Headers(init.headers).get("Authorization"),
        "Bearer fake-key",
      );
      const body = JSON.parse(String(init.body));
      assert.equal(body.from, "Daymark <noreply@daymark.thowgri.in>");
      assert.deepEqual(body.to, ["person@example.com"]);
      assert.match(body.subject, /^Daymark · /);
      assert.ok(!body.subject.includes("001234"));
      assert.match(body.text, code ? /001234.*10 minutes/s : /signed out/);
      assert.equal(
        body.text.includes("next@example.com"),
        purpose === "change-current",
      );
      return Response.json({ id: "accepted" });
    });
    await send("person@example.com", code, purpose, "next@example.com");
  }
});

test("Resend refuses missing credentials and fails closed on provider errors", async () => {
  assert.throws(() => resendMail(" "), /RESEND_API_KEY/);
  for (const status of [401, 422, 429, 500, 200]) {
    const send = resendMail("fake-key", async () =>
      Response.json({ message: "private" }, { status }),
    );
    await assert.rejects(send("person@example.com", "123456", "verify"), {
      message:
        status === 200
          ? "Missing email delivery receipt"
          : "Email delivery failed (" + status + ")",
    });
  }
});
