import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createApp } from "./app.ts";
import { db, verifyDatabase } from "./db.ts";
import express from "express";
import { randomUUID } from "node:crypto";
await verifyDatabase();
let code = "";
let deliveries = 0;
const base = "http://127.0.0.1:54321";
const server = createApp(base, async (_, value) => {
  deliveries++;
  code = value;
})
  .use(express.static("dist"))
  .listen(54321, "127.0.0.1");
const email = randomUUID() + "@example.org";
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 820 },
    });
    page.setDefaultTimeout(20000);
    page.on("pageerror", console.error);
    await page.goto(base);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    const start = async (button: string) => {
      await click(button);
      assert.equal(await page.locator("[name=password]").count(), 0);
      await page.fill("[name=email]", email);
      await click("Send code");
      await page.waitForSelector(".otp");
      assert.equal(await page.locator(".otp input:visible").count(), 6);
      assert.equal(await page.locator("[name=password]").count(), 0);
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    };
    await click("Forgot password?");
    await page.fill("[name=email]", email);
    await click("Send code");
    await page
      .getByRole("alert")
      .filter({ hasText: "No account found" })
      .waitFor();
    assert.equal(deliveries, 0);
    assert.equal(await page.locator(".otp").count(), 0);
    await click("Create account");
    assert.equal(await page.inputValue("[name=email]"), email);
    await click("Send code");
    await page.waitForSelector(".otp");
    assert.equal(deliveries, 1);
    await page.keyboard.type(code.slice(0, 3));
    await page.keyboard.press("Backspace");
    await page.keyboard.type(code.slice(2));
    await click("Verify code");
    await page.fill("[name=password]", "a-good-test-password");
    await click("Create account");
    await click("Log activity");
    await page.fill("[name=title]", "Practice arrays");
    await click("+ Add result");
    await page.fill("[name=unit1]", "problems");
    await page.fill("[name=value1]", "8");
    await click("Save activity");
    await page.waitForSelector("article");
    await page.reload();
    await page.waitForSelector("article");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByText("8 problems").first().waitFor();
    await click("Account");
    await page.getByText(email, { exact: false }).waitFor();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".account-panel").count(), 0);
    await click("Account");
    await page.locator("h2").click();
    assert.equal(await page.locator(".account-panel").count(), 0);
    await click("Account");
    await click("Sign out");
    await page.waitForSelector("[name=email]");
    await click("Create account");
    await page.fill("[name=email]", email.toUpperCase());
    await click("Send code");
    await page
      .getByRole("alert")
      .filter({ hasText: "already registered" })
      .waitFor();
    assert.equal(await page.locator(".otp").count(), 0);
    assert.equal(deliveries, 1);
    await click("Sign in");
    await page.waitForSelector("[name=password]");
    assert.equal(await page.inputValue("[name=email]"), email.toUpperCase());
    await start("Forgot password?");
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate((value) => navigator.clipboard.writeText(value), code);
    await page.keyboard.press("Control+v");
    await click("Verify code");
    await page.fill("[name=password]", "a-different-test-password");
    await click("Save password");
    await page.waitForSelector("[name=email]");
    assert.equal(await page.inputValue("[name=email]"), email);
    await page.fill("[name=password]", "a-different-test-password");
    await click("Sign in");
    await page.waitForSelector("article");
    await click("Account");
    await click("Sign out everywhere");
    await page.waitForSelector("[name=password]");
  } finally {
    await browser.close();
  }
} finally {
  server.close();
  await db.query("DELETE FROM email_codes WHERE email=$1", [email]);
  await db.query("DELETE FROM accounts WHERE email=$1", [email]);
  await db.end();
}
