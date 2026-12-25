import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import nodemailer from "nodemailer";
const sender = process.env.MAIL_FROM;
function gmail() {
  if (
    !process.env.GMAIL_APP_PASSWORD &&
    process.env.NODE_ENV !== "production"
  ) {
    const settings = existsSync(".env")
      ? parseEnv(readFileSync(".env", "utf8"))
      : {};
    if (settings.GMAIL_APP_PASSWORD)
      process.env.GMAIL_APP_PASSWORD = settings.GMAIL_APP_PASSWORD;
  }
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  return sender && pass
    ? nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: sender, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
      })
    : null;
}
export function mailReady() {
  return !!gmail();
}
export async function verifySMTP() {
  const transport = gmail();
  if (!transport) throw Error("Set MAIL_FROM and GMAIL_APP_PASSWORD in .env");
  await transport.verify();
}
export async function sendCode(
  to: string,
  code: string,
  purpose: string,
  proposedEmail?: string,
) {
  const transport = gmail();
  if (!transport) throw Error("Gmail SMTP is not configured");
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
    purpose === "change-current" && proposedEmail ? " to " + proposedEmail : "";
  const text = code
    ? `Use this code to ${action.toLowerCase()}${destination} in Daymark:

${code}

This code expires in 10 minutes. Enter it only in the tab where you requested it. Never share it. ${purpose.startsWith("change-") ? warning : "If you didn't request it, ignore this email."}`
    : `${action} in Daymark. All devices have been signed out. ${warning}`;
  await transport.sendMail({
    from: { name: "Daymark", address: sender! },
    to,
    subject: "Daymark · " + action,
    text,
  });
}
