// Render Free blocks SMTP. Only the backend can request fixed-template mail.
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sendCode, verifySMTP } from "../server/mail.js";
const mail = z
  .object({
    to: z.email().max(254),
    purpose: z.enum([
      "verify",
      "reset",
      "change-password",
      "change-current",
      "change-new",
      "password-changed",
      "email-changed",
    ]),
    code: z.string().regex(/^(?:\d{6})?$/),
    proposedEmail: z.email().max(254).optional(),
  })
  .strict();
export default async function handler(
  req: IncomingMessage & { body: unknown },
  res: ServerResponse,
) {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.MAIL_RELAY_KEY;
  const actual = Buffer.from(req.headers.authorization ?? ""),
    expected = Buffer.from("Bearer " + key);
  if (
    req.method !== "POST" ||
    !key ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  ) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (
      z
        .object({ verify: z.literal(true) })
        .strict()
        .safeParse(req.body).success
    )
      await verifySMTP();
    else {
      const result = mail.safeParse(req.body);
      if (
        !result.success ||
        result.data.purpose.endsWith("-changed") !== !result.data.code
      ) {
        res.writeHead(400).end();
        return;
      }
      const { to, code, purpose, proposedEmail } = result.data;
      await sendCode(to, code, purpose, proposedEmail);
    }
    res.writeHead(204).end();
  } catch {
    res.writeHead(502).end();
  }
}
