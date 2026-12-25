import type { Express, CookieOptions } from "express";
import { rateLimit } from "express-rate-limit";
import {
  randomBytes,
  randomInt,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import argon from "argon2";
import { z } from "zod";
import { transaction, db } from "./db.ts";

export const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
export const password = z.string().min(12).max(256);
const secret = z.string().regex(/^[a-f0-9]{64}$/);
const start = z.object({
  action: z.literal("start"),
  currentPassword: password,
});
const step = z.enum(["password", "current", "new"]);
const ongoing = z.object({ step, challenge: secret });
const input = z.discriminatedUnion("action", [
  start,
  ongoing.extend({
    action: z.literal("verify"),
    code: z.string().regex(/^\d{6}$/),
  }),
  ongoing.extend({ action: z.literal("resend") }),
  z.object({ action: z.literal("save"), proof: secret, newPassword: password }),
]);
export type Mail = (
  to: string,
  code: string,
  purpose: string,
  proposedEmail?: string,
) => Promise<void>;
const token = () => randomBytes(32).toString("hex");
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const unavailable = {
  status: 409,
  error: "This email is unavailable. Choose a different address.",
};
const expired = {
  status: 400,
  error: "Invalid or expired code. After five attempts, start again.",
};
const wait = {
  status: 429,
  error: "Wait one minute before requesting another code.",
};

export function accountSecurity(
  app: Express,
  cookie: CookieOptions,
  send: Mail,
  mailReady: () => boolean,
) {
  app.post(
    "/api/account/security",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 24,
      keyGenerator: (_req, res) => res.locals.session.owner,
      message: { error: "Too many attempts. Try again in 15 minutes." },
    }),
    async (req, res) => {
      const { id, owner } = res.locals.session;
      const data = input.parse(req.body);
      const target =
        req.body.email === undefined ? "" : email.parse(req.body.email);
      if (!mailReady())
        return res
          .status(503)
          .json({ error: "Email delivery is unavailable. Try again later." });
      const result = await transaction(async (c) => {
        // Serialize credential changes with login and recovery, then recheck this session.
        const {
          rows: [user],
        } = await c.query(
          "SELECT email,password_hash FROM accounts WHERE id=$1 AND verified FOR UPDATE",
          [owner],
        );
        const valid = await c.query(
          "SELECT 1 FROM sessions WHERE id=$1 AND owner=$2 AND least(access_until,idle_until,deadline)>clock_timestamp() FOR UPDATE",
          [id, owner],
        );
        if (!user || !valid.rowCount)
          return { status: 401, error: "Please sign in again." };
        const address: string = user.email;
        const purpose = target ? "change-email" : "change-password";
        const context = (stage: string, challenge: string) =>
          hash(JSON.stringify([id, owner, address, target, stage, challenge]));
        if (data.action === "start") {
          if (!(await argon.verify(user.password_hash, data.currentPassword)))
            return { status: 403, error: "The current password is incorrect." };
          if (target === address)
            return { status: 400, error: "Enter a different email address." };
          if (
            target &&
            (await c.query("SELECT 1 FROM accounts WHERE email=$1", [target]))
              .rowCount
          )
            return unavailable;
        }
        const {
          rows: [pending],
        } = await c.query(
          `SELECT digest,confirmed,attempts,expires>clock_timestamp() AS active,sent_at>clock_timestamp()-interval '60 seconds' AS recent FROM email_codes WHERE owner=$1 AND purpose=$2 FOR UPDATE`,
          [owner, purpose],
        );
        async function issue(stage: z.infer<typeof step>) {
          const challenge = token();
          const code = randomInt(1000000).toString().padStart(6, "0");
          // The tab holds the random secret. Bind both the code and resend to this session and destination.
          const fingerprint =
            context(stage, challenge) +
            "." +
            createHmac("sha256", challenge).update(code).digest("hex");
          await c.query(
            `INSERT INTO email_codes(owner,purpose,digest,expires) VALUES($1,$2,$3,clock_timestamp()+interval '10 minutes')
 ON CONFLICT(owner,purpose) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,confirmed=false,attempts=0,sent_at=clock_timestamp()`,
            [owner, purpose, fingerprint],
          );
          return {
            delivery: {
              to: stage === "new" ? target : address,
              code,
              stage,
              fingerprint,
            },
            challenge,
          };
        }
        if (data.action === "start") {
          if (pending?.recent) return wait;
          return issue(target ? "current" : "password");
        }
        if (!pending?.active) return expired;
        if (data.action === "save") {
          if (
            target ||
            !pending.confirmed ||
            pending.digest !== context("save", data.proof)
          )
            return { status: 400, error: "Verification expired. Start again." };
          if (await argon.verify(user.password_hash, data.newPassword))
            return {
              status: 400,
              error: "Choose a password different from your current password.",
            };
          const updated = await argon.hash(data.newPassword, {
            type: argon.argon2id,
          });
          await c.query("UPDATE accounts SET password_hash=$1 WHERE id=$2", [
            updated,
            owner,
          ]);
        } else {
          const [binding, expected] = pending.digest.split(".");
          if (
            pending.confirmed ||
            binding !== context(data.step, data.challenge)
          )
            return expired;
          if (data.action === "resend") {
            if (pending.recent) return wait;
            return issue(data.step);
          }
          if (pending.attempts >= 5) return expired;
          const candidate = createHmac("sha256", data.challenge)
            .update(data.code)
            .digest();
          if (!timingSafeEqual(candidate, Buffer.from(expected, "hex"))) {
            await c.query(
              "UPDATE email_codes SET attempts=attempts+1 WHERE digest=$1",
              [pending.digest],
            );
            return expired;
          }
          if (data.step === "password") {
            const proof = token();
            await c.query(
              "UPDATE email_codes SET digest=$1,confirmed=true,expires=clock_timestamp()+interval '10 minutes' WHERE digest=$2",
              [context("save", proof), pending.digest],
            );
            return { proof };
          }
          if (data.step === "current") return issue("new");
          await c.query("UPDATE accounts SET email=$1 WHERE id=$2", [
            target,
            owner,
          ]);
        }
        await c.query(
          "DELETE FROM email_codes WHERE owner=$1 OR email=$2 OR email=$3",
          [owner, address, target || null],
        );
        await c.query("DELETE FROM sessions WHERE owner=$1", [owner]);
        return { address };
      }).catch((err) => {
        if (err.code === "23505" && err.constraint === "accounts_email_key")
          return unavailable;
        throw err;
      });
      if ("error" in result)
        return res.status(result.status).json({ error: result.error });
      if ("delivery" in result) {
        const { to, code, stage, fingerprint } = result.delivery;
        try {
          await send(
            to,
            code,
            "change-" + stage,
            stage === "current" ? target : undefined,
          );
        } catch {
          await db.query("DELETE FROM email_codes WHERE digest=$1", [
            fingerprint,
          ]);
          return res
            .status(503)
            .json({ error: "Could not send the code. Start again to retry." });
        }
        return res.json({ challenge: result.challenge, step: stage });
      }
      if (result.proof !== undefined) return res.json({ proof: result.proof });
      res.clearCookie("refresh", cookie);
      const recipients = target ? [result.address, target] : [result.address];
      // A failure to deliver a receipt cannot roll back a committed change.
      const receipts = await Promise.allSettled(
        recipients.map((to) =>
          send(to, "", target ? "email-changed" : "password-changed"),
        ),
      );
      res.json({
        changed: true,
        notified: receipts.every((r) => r.status === "fulfilled"),
      });
    },
  );
}
