import express, { type Response } from "express";
import { rateLimit } from "express-rate-limit";
import {
  randomBytes,
  createHash,
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import argon from "argon2";
import { z } from "zod";
import { db, transaction } from "./db.ts";

const token = () => randomBytes(32).toString("hex");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const email = z
  .email()
  .max(254)
  .transform((s) => s.toLowerCase());
const password = z.string().min(12).max(256);
const credentials = z.object({ email, password });
const challengeSchema = z.string().regex(/^[a-f0-9]{64}$/);
const entry = z.object({
  title: z.string().trim().min(1).max(150),
  notes: z.string().max(4000),
  start_at: z.iso.datetime(),
  end_at: z.iso.datetime(),
  outcomes: z
    .array(
      z.object({
        unit: z.string().trim().min(1).max(64),
        value: z.number().min(0).max(1e12),
      }),
    )
    .max(20),
});
const invalid = (res: Response) =>
  res.status(401).json({ error: "Please sign in again." });
export function createApp(
  origin: string,
  send: (to: string, code: string, purpose: string) => Promise<void>,
  mailReady: () => boolean = () => true,
) {
  const app = express();
  const cookie = {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "strict" as const,
    path: "/api/auth",
  };
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        req.method !== "GET" &&
        (req.get("origin") !== origin || !req.is("application/json"))
      )
        return res.sendStatus(403);
      next();
    },
    express.json({ limit: "32kb" }),
  );
  app.use(
    [
      "/api/auth/register",
      "/api/auth/forgot",
      "/api/auth/login",
      "/api/auth/reset",
      "/api/auth/verify",
      "/api/auth/verify-reset",
      "/api/auth/complete",
    ],
    rateLimit({
      windowMs: 900000,
      limit: 30,
      message: { error: "Too many attempts. Try again in 15 minutes." },
    }),
  );
  for (const purpose of ["verify", "reset"]) {
    app.post(
      "/api/auth/" + (purpose === "verify" ? "register" : "forgot"),
      async (req, res) => {
        if (!mailReady())
          return res.status(503).json({
            error:
              "Email delivery is unavailable. Configure Gmail SMTP to send codes.",
          });
        const address = email.parse(req.body.email);
        // The browser holds the other half of the challenge. A database dump alone
        // cannot be used to check guesses against the small numeric code space.
        const challenge = token();
        const code = randomInt(1000000).toString().padStart(6, "0");
        const fingerprint = createHmac("sha256", challenge)
          .update(code)
          .digest("hex");
        const issued = await db.query(
          `INSERT INTO email_codes(digest,email,purpose,expires)
          SELECT $1,$2,$3,now()+interval '10 minutes'
          WHERE EXISTS(SELECT 1 FROM accounts WHERE email=$2 AND verified) = $4
          ON CONFLICT(email,purpose) DO UPDATE SET digest=excluded.digest,
          expires=excluded.expires,attempts=0,sent_at=now(),confirmed=false
          WHERE email_codes.sent_at <= now()-interval '60 seconds'`,
          [fingerprint, address, purpose, purpose === "reset"],
        );
        if (!issued.rowCount) {
          // A skipped insert means either an ineligible address or a recent code.
          const account = await db.query(
            "SELECT 1 FROM accounts WHERE email=$1 AND verified",
            [address],
          );
          if (purpose === "verify" && account.rowCount)
            return res
              .status(409)
              .json({
                error: "This email is already registered. Sign in to continue.",
              });
          if (purpose === "reset" && !account.rowCount)
            return res
              .status(404)
              .json({
                error:
                  "No account found with this email. Create an account first.",
              });
          return res
            .status(429)
            .json({
              error:
                "A code was requested recently. Wait one minute before requesting another.",
            });
        }

        try {
          await send(address, code, purpose);
        } catch (err) {
          await db.query("DELETE FROM email_codes WHERE digest=$1", [
            fingerprint,
          ]);
          throw err;
        }
        res.json({ challenge });
      },
    );
    app.post(
      purpose === "verify" ? "/api/auth/verify" : "/api/auth/verify-reset",
      async (req, res) => {
        const address = email.parse(req.body.email);
        const challenge = challengeSchema.parse(req.body.challenge);
        const code = z
          .string()
          .regex(/^\d{6}$/)
          .parse(req.body.code);
        const candidate = createHmac("sha256", challenge).update(code).digest();
        const proof = token();
        const ok = await transaction(async (c) => {
          const {
            rows: [row],
          } = await c.query(
            `UPDATE email_codes SET attempts=attempts+1
           WHERE email=$1 AND purpose=$2 AND NOT confirmed AND expires>now() AND attempts<5 RETURNING digest`,
            [address, purpose],
          );
          if (
            !row ||
            !timingSafeEqual(candidate, Buffer.from(row.digest, "hex"))
          )
            return false;
          await c.query(
            `UPDATE email_codes SET confirmed=true,digest=$1,expires=now()+interval '10 minutes' WHERE digest=$2`,
            [digest(proof), row.digest],
          );
          return true;
        });
        if (!ok)
          return res.status(400).json({
            error:
              "Invalid or expired code. After five attempts, request a new code.",
          });
        res.json({ proof });
      },
    );
  }
  for (const action of ["login", "refresh", "complete", "reset"]) {
    app.post("/api/auth/" + action, async (req, res) => {
      const access = token(),
        refresh = token();
      const account = await transaction(async (c) => {
        let session;
        if (action !== "refresh") {
          const input = credentials.parse(req.body);
          let owner: string;
          if (action === "login") {
            const {
              rows: [user],
            } = await c.query(
              "SELECT * FROM accounts WHERE email=$1 AND verified FOR UPDATE",
              [input.email],
            );
            if (
              !user ||
              !(await argon.verify(user.password_hash, input.password))
            )
              return;
            owner = user.id;
          } else {
            // Consume the purpose-bound proof in the same transaction as the password change.
            const proof = challengeSchema.parse(req.body.proof);
            const consumed = await c.query(
              `DELETE FROM email_codes WHERE email=$1 AND purpose=$2
              AND confirmed AND digest=$3 AND expires>now()`,
              [
                input.email,
                action === "complete" ? "verify" : "reset",
                digest(proof),
              ],
            );
            if (!consumed.rowCount) return;
            const hash = await argon.hash(input.password, {
              type: argon.argon2id,
            });
            if (action === "reset") {
              const result = await c.query(
                "UPDATE accounts SET password_hash=$1 WHERE email=$2 AND verified RETURNING id",
                [hash, input.email],
              );
              if (!result.rowCount) return;
              await c.query("DELETE FROM sessions WHERE owner=$1", [
                result.rows[0].id,
              ]);
              return { reset: true };
            }
            const result = await c.query(
              `INSERT INTO accounts(email,password_hash,verified) VALUES ($1,$2,true)
              ON CONFLICT(email) DO UPDATE SET verified=true,password_hash=excluded.password_hash
              WHERE NOT accounts.verified RETURNING id`,
              [input.email, hash],
            );
            if (!result.rowCount) return;
            owner = result.rows[0].id;
          }
          session = (
            await c.query(
              `INSERT INTO sessions(owner,access_hash,access_until,idle_until) VALUES($1,$2,now()+interval '10 minutes',now()+interval '7 days') RETURNING id`,
              [owner, digest(access)],
            )
          ).rows[0].id;
        } else {
          const raw = req.headers.cookie?.match(
            /(?:^|; *)refresh=([a-f0-9]{64})(?:;|$)/,
          )?.[1];
          if (!raw) return;
          const {
            rows: [old],
          } = await c.query(
            "SELECT * FROM refresh_tokens WHERE digest=$1 FOR UPDATE",
            [digest(raw)],
          );
          if (!old) return;
          session = old.session_id;
          if (old.used) {
            await c.query("DELETE FROM sessions WHERE id=$1", [session]);
            return;
          }
          await c.query("UPDATE refresh_tokens SET used=true WHERE digest=$1", [
            digest(raw),
          ]);
          const updated = await c.query(
            `UPDATE sessions SET access_hash=$1,access_until=now()+interval '10 minutes',idle_until=now()+interval '7 days' WHERE id=$2 AND least(idle_until,deadline)>now()`,
            [digest(access), session],
          );
          if (!updated.rowCount) return;
        }
        await c.query(
          "INSERT INTO refresh_tokens(digest,session_id) VALUES($1,$2)",
          [digest(refresh), session],
        );
        return (
          await c.query(
            "SELECT email,owner FROM sessions JOIN accounts ON accounts.id=owner WHERE sessions.id=$1",
            [session],
          )
        ).rows[0];
      });
      if ((action === "complete" || action === "reset") && !account)
        return res
          .status(400)
          .json({ error: "Verification expired. Request a new code." });
      if (action === "reset") return res.sendStatus(204);
      if (!account)
        return res.status(401).json({
          error:
            action === "login"
              ? "Check your credentials and verify your email."
              : "Session expired.",
        });
      res
        .cookie("refresh", refresh, { ...cookie, maxAge: 604800000 })
        .json({ ...account, access });
    });
  }
  app.use("/api", async (req, res, next) => {
    const {
      rows: [session],
    } = await db.query(
      "SELECT id,owner FROM sessions WHERE access_hash=$1 AND least(access_until,idle_until,deadline)>now()",
      [digest(req.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "")],
    );
    if (!session) return invalid(res);
    res.locals.session = session;
    next();
  });
  app.post("/api/auth/logout", async (req, res) => {
    const { id, owner } = res.locals.session;
    if (req.body.all === true)
      await db.query("DELETE FROM sessions WHERE owner=$1", [owner]);
    else await db.query("DELETE FROM sessions WHERE id=$1", [id]);
    res.clearCookie("refresh", cookie).sendStatus(204);
  });
  app.get("/api/entries", async (req, res) => {
    const from = z.iso.datetime().parse(req.query.from),
      to = z.iso.datetime().parse(req.query.to);
    if (
      Date.parse(to) <= Date.parse(from) ||
      Date.parse(to) - Date.parse(from) > 26 * 3600000
    )
      return res.sendStatus(400);
    res.json(
      (
        await db.query(
          "SELECT id,title,notes,start_at,end_at,outcomes FROM entries WHERE owner=$1 AND start_at<$3 AND end_at>$2 ORDER BY start_at DESC",
          [res.locals.session.owner, from, to],
        )
      ).rows,
    );
  });
  app.post("/api/entries", async (req, res) => {
    const e = entry.parse(req.body),
      owner = res.locals.session.owner;
    if (
      Date.parse(e.end_at) <= Date.parse(e.start_at) ||
      Date.parse(e.end_at) > Date.now()
    )
      return res.status(400).json({
        error: "Choose a finish after the start and no later than now.",
      });
    const saved = await transaction(async (c) => {
      await c.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [owner]);
      const clash = await c.query(
        "SELECT 1 FROM entries WHERE owner=$1 AND start_at<$3 AND end_at>$2 LIMIT 1",
        [owner, e.start_at, e.end_at],
      );
      if (clash.rowCount) return false;
      await c.query(
        "INSERT INTO entries(owner,title,notes,start_at,end_at,outcomes) VALUES($1,$2,$3,$4,$5,$6)",
        [
          owner,
          e.title,
          e.notes,
          e.start_at,
          e.end_at,
          JSON.stringify(e.outcomes),
        ],
      );
      return true;
    });
    if (!saved)
      return res
        .status(409)
        .json({ error: "This time overlaps another activity." });
    res.sendStatus(204);
  });
  app.use("/api", (_req, res) => res.sendStatus(404));
  const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError || err.status === 400 || err.status === 413)
      return res.status(400).json({ error: "Check the supplied fields." });
    console.error(err.code ?? err.name);
    res.status(500).json({ error: "Unable to complete the request." });
  };
  app.use(errors);
  return app;
}
