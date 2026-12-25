import test from "node:test";
import assert from "node:assert/strict";
import { resendMail } from "./mail.ts";
import { accountEmail } from "./mail-template.ts";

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
      const [header] = body.attachments;
      assert.ok(body.html.includes('src="cid:' + header.content_id + '"'));
      assert.ok(header.content.startsWith("iVBORw0KGgo"));
      assert.ok(
        body.html.includes("next@example.com") ===
          (purpose === "change-current"),
      );
      if (code) {
        assert.match(body.html, />001234<.*Expires in 10 minutes/s);
        assert.equal(body.html.split(code).length, 2);
      } else {
        assert.match(body.html, /signed out/);
        assert.doesNotMatch(body.html, /VERIFICATION CODE|10 minutes/);
      }
      assert.equal(
        body.text.includes("next@example.com"),
        purpose === "change-current",
      );
      return Response.json({ id: "accepted" });
    });
    await send("person@example.com", code, purpose, "next@example.com");
  }
});

test("Account emails escape dynamic text and reject mismatched codes", () => {
  const email = accountEmail("change-current", "000001", "a&b@example.org");
  assert.match(email.html, /a&amp;b@example.org/);
  assert.match(email.text, /a&b@example.org/);
  assert.throws(() => accountEmail("verify", "12345"));
  assert.throws(() => accountEmail("password-changed", "123456"));
  assert.throws(() => accountEmail("change-current", "123456"));
  assert.throws(() => accountEmail("unknown", "123456"));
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
