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
export async function sendCode(to: string, code: string, purpose: string) {
  const transport = gmail();
  if (!transport) throw Error("Gmail SMTP is not configured");
  const action =
    purpose === "verify" ? "verify your email" : "reset your password";
  await transport.sendMail({
    from: { name: "Daymark", address: sender! },
    to,
    subject:
      "Daymark · " +
      (purpose === "verify" ? "Verify your email" : "Reset your password"),
    text: `Use this code to ${action} in Daymark:

${code}

This code expires in 10 minutes. Enter it in the tab where you requested it. Never share this code. If you didn't request it, ignore this email.`,
  });
}
