import { sendCode, verifySMTP, mailReady } from "./mail.ts";
import express from "express";

import { createApp } from "./app.ts";
import { verifyDatabase } from "./db.ts";
const prod = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 5173);
const origin = process.env.APP_ORIGIN || "http://localhost:" + port;
if (prod && (!origin.startsWith("https://") || !process.env.DATABASE_URL))
  throw Error("Configure HTTPS APP_ORIGIN and DATABASE_URL");
if (prod || process.env.GMAIL_APP_PASSWORD) await verifySMTP();
else
  console.warn("Gmail SMTP credentials missing. Email delivery is disabled.");
const app = createApp(origin, sendCode, mailReady);
await verifyDatabase();
if (prod) app.use(express.static("dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({
        server: { middlewareMode: true, fs: { allow: ["src"] } },
      })
    ).middlewares,
  );
app.listen(port, "127.0.0.1", () => console.log(origin));
