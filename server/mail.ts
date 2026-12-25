import { accountEmail } from "./mail-template.ts";
import type { Mail } from "./security.ts";

export function resendMail(apiKey: string, request = fetch): Mail {
  const key = apiKey.trim();
  if (!key) throw Error("Missing RESEND_API_KEY");
  return async (to, code, purpose, proposedEmail) => {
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
        ...accountEmail(purpose, code, proposedEmail),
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
