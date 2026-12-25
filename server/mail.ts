import type { Mail } from "./security.ts";

export function resendMail(apiKey: string, request = fetch): Mail {
  const key = apiKey.trim();
  if (!key) throw Error("Missing RESEND_API_KEY");
  return async (to, code, purpose, proposedEmail) => {
    const actions: Record<string, string> = {
      verify: "Verify your email",
      reset: "Reset your password",
      "change-password": "Change your password",
      "change-current": "Approve an email change",
      "change-new": "Verify your new email",
      "password-changed": "Your password was changed",
      "email-changed": "Your sign-in email was changed",
    };
    const action = actions[purpose];
    if (!action) throw Error("Unknown notification");
    const warning = code
      ? "If you didn't request this change, do not enter the code. Secure your email account and reset your Daymark password."
      : "If this wasn't you, secure your email account immediately and use Daymark password recovery if you still control the sign-in address.";
    const destination =
      purpose === "change-current" && proposedEmail
        ? " to " + proposedEmail
        : "";
    const text = code
      ? `Use this code to ${action.toLowerCase()}${destination} in Daymark:

${code}

This code expires in 10 minutes. Enter it only in the tab where you requested it. Never share it. ${purpose.startsWith("change-") ? warning : "If you didn't request it, ignore this email."}`
      : `${action} in Daymark. All devices have been signed out. ${warning}`;
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "User-Agent": "Daymark/1.0",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        from: "Daymark <noreply@daymark.thowgri.in>",
        to: [to],
        subject: "Daymark · " + action,
        text,
      }),
    });
    // Provider error bodies may contain personal information.
    if (!response.ok) {
      await response.body?.cancel();
      throw Error("Email delivery failed (" + response.status + ")");
    }
    const receipt = await response.json();
    if (!receipt?.id) throw Error("Missing email delivery receipt");
  };
}
