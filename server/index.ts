import { resendMail } from "./mail.ts";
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
const key = process.env.RESEND_API_KEY?.trim();
if (!key && prod) throw Error("Missing RESEND_API_KEY");
if (!key) console.warn("Email delivery disabled. Set RESEND_API_KEY in .env.");
const app = createApp(
  origin,
  key
    ? resendMail(key)
    : async () => {
        throw Error("Email delivery disabled");
      },
  () => !!key,
);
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
