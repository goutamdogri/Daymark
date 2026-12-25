import { mailRelay } from "./relay.ts";
import { sendCode, verifySMTP, mailReady } from "./mail.ts";
import express from "express";

import { createApp } from "./app.ts";
import { db, verifyDatabase } from "./db.ts";
const prod = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 5173);
const origin = process.env.APP_ORIGIN || "http://localhost:" + port;
if (
  prod &&
  (!origin.startsWith("https://") ||
    new URL(origin).origin !== origin ||
    !process.env.DATABASE_URL)
)
  throw Error("Configure HTTPS APP_ORIGIN and DATABASE_URL");
const render = prod && process.env.RENDER === "true";
const relayKey = process.env.MAIL_RELAY_KEY;
if (render && !relayKey) throw Error("Missing MAIL_RELAY_KEY");
if (!relayKey && (prod || process.env.GMAIL_APP_PASSWORD)) await verifySMTP();
else if (!relayKey)
  console.warn("Gmail SMTP credentials missing. Email delivery is disabled.");
const app = relayKey
  ? createApp(origin, mailRelay(origin, relayKey))
  : createApp(origin, sendCode, mailReady);
if (render) app.set("trust proxy", 1);
await verifyDatabase();
if (prod && !render) app.use(express.static("dist"));
else if (!prod)
  app.use(
    (
      await (
        await import("vite")
      ).createServer({
        server: { middlewareMode: true, fs: { allow: ["src"] } },
      })
    ).middlewares,
  );
const server = app.listen(port, render ? "0.0.0.0" : "127.0.0.1", () =>
  console.log(origin),
);

function shutdown() {
  server.close(async () => {
    await db.end();
  });
  setTimeout(() => process.exit(1), 15000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
