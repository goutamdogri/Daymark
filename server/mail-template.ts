import { readFileSync } from "node:fs";

const header = {
  filename: "daymark.png",
  content_id: "daymark-header",
  content: readFileSync(
    new URL("./daymark-mail.png", import.meta.url),
    "base64",
  ),
};

const messages = {
  verify: [
    "Verify your email",
    "Enter this code in Daymark to finish creating your account.",
  ],
  reset: [
    "Reset your password",
    "Enter this code in Daymark to choose a new password.",
  ],
  "change-password": [
    "Change your password",
    "Enter this code in Daymark to confirm your identity before changing your password.",
  ],
  "change-current": [
    "Approve an email change",
    "Enter this code in Daymark to approve changing your sign-in email to",
  ],
  "change-new": [
    "Verify your new email",
    "Enter this code in Daymark to use this address for future sign-ins.",
  ],
  "password-changed": [
    "Your password was changed",
    "Your Daymark password has been updated. All devices have been signed out.",
  ],
  "email-changed": [
    "Your sign-in email was changed",
    "Your Daymark sign-in address has been updated. All devices have been signed out.",
  ],
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function accountEmail(
  purpose: string,
  code: string,
  proposedEmail?: string,
) {
  if (!Object.hasOwn(messages, purpose)) throw Error("Unknown notification");
  const receipt = purpose.endsWith("-changed");
  if (receipt ? code !== "" : !/^\d{6}$/.test(code))
    throw Error("Invalid email code");
  const [title, description] = messages[purpose as keyof typeof messages];
  let intro = description;
  if (purpose === "change-current") {
    if (!proposedEmail) throw Error("Missing new email");
    intro += " " + proposedEmail + ".";
  }
  const safety = receipt
    ? "If you made this change, no further action is needed. Otherwise, secure your email account immediately and reset your Daymark password if you still have access."
    : purpose.startsWith("change-")
      ? "If you didn’t request this change, don’t enter the code. Secure your email account and reset your Daymark password."
      : "If you didn’t request this code, you can ignore this email.";
  const expiry = "Expires in 10 minutes";
  const guidance =
    "Use this code only in the tab where you requested it. Never share it with anyone.";
  const text = [title, intro, code, code && expiry + ". " + guidance, safety]
    .filter(Boolean)
    .join("\n\n");

  // Keep the digits together for clipboard selection and mobile autofill.
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>@media only screen and (max-width:480px){
  .body-pad{padding:26px 20px!important}.digits{font-size:32px!important;letter-spacing:5px!important;padding-left:5px!important}
  .heading{font-size:28px!important}.outer{padding:16px 10px!important}
}</style></head>
<body style="margin:0;background:#f5f5ef;font-family:Arial,sans-serif;color:#163c34">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${receipt ? "Review this change to your Daymark account." : "Your Daymark verification code expires in 10 minutes. Never share it with anyone."}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f5f5ef"><tr><td class="outer" align="center" style="padding:36px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #dce5dc;border-radius:20px;border-spacing:0">
<tr><td><img src="cid:${header.content_id}" alt="Daymark" width="560" style="display:block;width:100%;height:auto;border-radius:19px 19px 0 0;color:#163c34;font:bold 24px Arial,sans-serif"></td></tr>
<tr><td class="body-pad" align="left" style="padding:32px 36px;word-break:break-word;overflow-wrap:anywhere">
<h1 class="heading" style="margin:0 0 12px;font:normal 34px/1.15 Georgia,serif;letter-spacing:-1px;color:#163c34">${title}</h1>
<p style="margin:0;font:16px/1.55 Arial,sans-serif;color:#405c53">${escapeHtml(intro)}</p>
${
  code
    ? `<table role="presentation" width="100%" bgcolor="#e6f3eb" cellspacing="0" cellpadding="0" style="margin-top:24px;border:1px solid #c8e3d4;border-radius:14px">
<tr><td align="center" style="padding:20px 4px">
<div style="font:bold 11px/16px Arial,sans-serif;color:#306954;letter-spacing:1.6px">VERIFICATION CODE</div>
<div class="digits" dir="ltr" style="font:bold 40px/1.4 'Courier New',monospace;letter-spacing:8px;padding-left:8px;color:#164c3d;white-space:nowrap">${code}</div>
<div style="font:14px/20px Arial,sans-serif;color:#406456">${expiry}</div>
</td></tr></table>
<p style="margin:20px 0 0;font:15px/1.55 Arial,sans-serif;color:#405c53">${guidance}</p>`
    : ""
}
<p style="border-top:1px solid #e2e9e3;margin:24px 0 0;padding-top:18px;font:14px/1.55 Arial,sans-serif;color:#586e65">${safety}</p>
</td></tr></table>
<p style="margin:18px 0 0;color:#60746b;font:13px/20px Arial,sans-serif">Daymark &nbsp;·&nbsp; Account security</p>
</td></tr></table></body></html>`;
  return { subject: "Daymark · " + title, text, html, attachments: [header] };
}
