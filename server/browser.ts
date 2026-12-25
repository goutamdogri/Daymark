import { mkdtemp, rm, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { createApp } from "./app.ts";
import { db, verifyDatabase } from "./db.ts";
import express from "express";
import { randomUUID } from "node:crypto";
await verifyDatabase();
let code = "";
let deliveries = 0;
const base = "https://127.0.0.1:54321";
const tls = await mkdtemp(join(tmpdir(), "daymark-tls-"));
async function testCredentials() {
  try {
    const key = join(tls, "key.pem"),
      cert = join(tls, "cert.pem");
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        key,
        "-out",
        cert,
        "-days",
        "1",
        "-subj",
        "/CN=127.0.0.1",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
      ],
      { stdio: "pipe" },
    );
    return { key: await readFile(key), cert: await readFile(cert) };
  } finally {
    await rm(tls, { recursive: true, force: true });
  }
}
const server = createServer(
  await testCredentials(),
  createApp(base, async (_, value) => {
    deliveries++;
    code = value;
  }).use(express.static("dist")),
).listen(54321, "127.0.0.1");
const replacement = randomUUID() + "@example.org";
const email = randomUUID() + "@example.org";
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      timezoneId: "UTC",
      viewport: { width: 1280, height: 820 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors: Error[] = [];
    context.on("weberror", (e) => errors.push(e.error()));
    await page.route("**/api/auth/refresh", (route) => route.abort(), {
      times: 1,
    });
    await page.goto(base);
    await page.getByRole("button", { name: "Try again" }).click();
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
    async function checkTimeCard() {
      const card = page.locator(".stat").filter({ hasText: "Time tracked" });
      assert.match(
        await card.locator("strong").innerText(),
        /^\d+:\d{2}:\d{2}$/,
      );
      const colors = await card.evaluate((el) => [
        getComputedStyle(el).backgroundColor,
        getComputedStyle(el).color,
        getComputedStyle(el.querySelector("strong")!).color,
      ]);
      assert.notEqual(colors[0], colors[1]);
      assert.notEqual(colors[0], colors[2]);
    }
    await checkTimeCard();
    await page.reload();
    await page.waitForSelector("article");
    await click("Log activity");
    await click("+ Add result");
    await page.fill("[name=unit1]", "PROB");
    await page.getByRole("option", { name: /problems/ }).waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await page.inputValue("[name=unit1]"), "problems");
    assert.equal(await page.inputValue("[name=value1]"), "");
    await click("Pin result as template");
    await page.getByRole("button", { name: "Use template problems" }).waitFor();
    await click("Cancel");
    await page.reload();
    await click("Log activity");
    await click("Use template problems");
    assert.equal(await page.inputValue("[name=unit1]"), "problems");
    assert.equal(await page.inputValue("[name=value1]"), "");
    await click("Cancel");
    await page.fill('[aria-label="Timer activity"]', "Read docs");
    await click("Start timer");
    const second = await page.context().newPage();
    await second.goto(base);
    await second.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Resume" }).waitFor();
    await second.close();
    await page.bringToFront();
    await page.getByRole("button", { name: "Resume" }).waitFor();
    const pausedTime = await page.locator(".tracker time").innerText();
    await page.reload();
    await page.getByRole("button", { name: "Resume" }).waitFor();
    assert.equal(await page.locator(".tracker time").innerText(), pausedTime);
    await click("Resume");
    await page.getByRole("button", { name: "Pause" }).waitFor();
    await click("Switch");
    await page.fill('[aria-label="Timer activity"]', "Review notes");
    await click("Switch now");
    await page.getByRole("heading", { name: "Review notes" }).first().waitFor();
    await click("Stop");
    await page.getByRole("button", { name: "Start timer" }).waitFor();
    await click("History");
    await checkTimeCard();
    await page.fill('[aria-label="Search history"]', "Read docs");
    await click("Edit Read docs");
    assert.equal(await page.locator("input[name=start]").count(), 2);
    await page.fill("input[name=project]", "Daymark");
    await page.fill("input[name=category]", "Learning");
    await page.fill("input[name=tags]", "reading, research");
    await page.fill("input[name=notes]", "Multiranges");
    await click("Save changes");
    await page.getByText("Multiranges").waitFor();
    await page.selectOption('select[aria-label="Project"]', "Daymark");
    await page.selectOption('select[aria-label="Tag"]', "reading");
    await click("Archive project");
    await page.getByRole("button", { name: "Restore project" }).waitFor();
    await click("Delete Read docs");
    await click("Undo");
    await page.getByRole("button", { name: "Edit Read docs" }).waitFor();
    await click("Duplicate Read docs");
    await page.fill("input[name=title]", "Duplicate reading");
    await page.locator("input[name=start]").first().fill("2023-02-01T01:00");
    await page.locator("input[name=end]").first().fill("2023-02-01T01:30");
    await page.getByRole("button", { name: "Remove interval" }).last().click();
    await click("Save activity");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await click("Clear");
    await page.getByRole("heading", { name: "Duplicate reading" }).waitFor();
    async function checkLayout(view: string) {
      for (const width of [1440, 880, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 820 });
        const result = await page.evaluate(() => {
          const [nav, brand, profile, header, title, card] = [
            "header .views",
            "header .brand",
            "header .account",
            "header",
            ".personal h2",
            ".personal .card",
          ].map((selector) =>
            document.querySelector(selector)!.getBoundingClientRect(),
          );
          return {
            fits: document.documentElement.scrollWidth <= innerWidth,
            aligned:
              Math.abs(title.left - header.left) < 1 &&
              Math.abs(card.left - header.left) < 1 &&
              Math.abs(card.right - header.right) < 1,
            nav:
              innerWidth > 860
                ? nav.left >= brand.right &&
                  nav.right <= profile.left &&
                  Math.abs(nav.left + nav.width / 2 - innerWidth / 2) < 1
                : nav.top >= brand.bottom,
          };
        });
        assert.deepEqual(
          result,
          { fits: true, aligned: true, nav: true },
          view + " " + width + JSON.stringify(result),
        );
      }
      await page.setViewportSize({ width: 1280, height: 820 });
    }
    await click("Goals");
    await checkLayout("goals");
    await click("New goal");
    await page.getByLabel("Goal name").fill("Practice target");
    await page.getByLabel("Track").selectOption("Result");
    await page.getByLabel("Result name").fill("problems");
    await page.getByLabel("Target amount").fill("10");
    await click("Save goal");
    await page.getByText("2 problems remaining").waitFor();
    await click("Customize");
    await page.getByLabel("Theme").selectOption("Dark");
    await page.getByLabel("Use 24-hour time").check();
    await click("Save preferences");
    await page.locator('html[data-theme="Dark"]').waitFor();
    await checkLayout("customize");
    await click("Dashboard");
    await click("Move up Results");
    await page.locator(".setting-item").first().getByText("Results").waitFor();
    await click("Reset layout");
    await page
      .locator(".setting-item")
      .first()
      .getByText("Time tracked")
      .waitFor();
    await click("Fields");
    await page.getByLabel("Field name").fill("Focus");
    await page.getByLabel("Type").selectOption("Rating");
    await click("Add field");
    await page.getByRole("button", { name: /Remove Focus/ }).waitFor();
    await click("Templates");
    await page.getByLabel("Activity name").fill("Study session");
    await page.getByLabel(/Focus/).check();
    await click("Save template");
    await page.getByRole("button", { name: "Remove Study session" }).waitFor();
    await click("History");
    await checkTimeCard();
    await click("Log activity");
    await page
      .getByLabel("Activity template")
      .selectOption({ label: "Study session" });
    await page.getByRole("spinbutton", { name: /Focus/ }).fill("4");
    await page.fill("[name=start]", "2023-01-02T11:00");
    await page.fill("[name=end]", "2023-01-02T12:00");
    await click("Save activity");
    await page.getByText("Focus · avg / 5 · 4").waitFor();
    await click("Reports");
    await click("Save report");
    await page.getByLabel("Report name").fill("Weekly review");
    await click("Save view");
    await page
      .getByRole("button", { name: "Weekly review", exact: true })
      .waitFor();
    await page.reload();
    await page.getByText("2 problems remaining").waitFor();
    await page.locator('html[data-theme="Dark"]').waitFor();
    await page.locator(".report-link").click();
    await page.getByText("Daily trend").waitFor();
    assert.equal(await page.locator(".rp-bars button").count(), 7);
    await page.locator(".rp-bars button:enabled").last().click();
    await page.getByText("Clear selection").waitFor();
    await click("Clear selection");
    await click("Table");
    await page.locator(".rp-graph table").waitFor();
    await click("Chart");
    await click("Day");
    await page.getByText("Daily timeline").waitFor();
    await click("Month");
    await page.locator(".rp-calendar").waitFor();
    await click("Year");
    assert.equal(await page.locator(".rp-bars button").count(), 12);
    await click("Custom");
    await page.getByLabel("Report start").fill("2023-02-01");
    await page.getByLabel("Report end").fill("2023-02-28");
    await page.getByLabel("Group by").selectOption("Week");
    await page.getByLabel("Compare with").selectOption("Custom dates");
    await page.getByLabel("Comparison start").fill("2023-01-01");
    await page.getByLabel("Comparison end").fill("2023-01-31");
    await page.getByLabel("Report project").selectOption("Daymark");
    await page.getByLabel("Report tag").selectOption("reading");
    await page.locator(".rp-breakdown button").first().click();
    assert.equal(await page.locator(".rp-details tbody tr").count(), 1);
    await click("Edit Duplicate reading");
    await page.fill("input[name=notes]", "Updated through reports");
    await click("Save changes");
    await page.getByText("Updated through reports").waitFor();
    assert.equal(await page.getByLabel("Report tag").inputValue(), "reading");
    const download = page.waitForEvent("download");
    await click("Export CSV");
    const file = await download;
    const exported = await readFile(await file.path(), "utf8");
    assert.ok(exported.includes("Updated through reports"));
    assert.ok(exported.includes("00:30:00"));
    assert.ok(!exported.includes("Practice arrays"));
    await click("Clear filters");
    await page.getByLabel("Compare with").selectOption("Previous period");
    await click("Week");
    await page.getByLabel("Chart metric").selectOption("problems");
    await page
      .locator(".rp-bars button")
      .filter({ hasText: "8" })
      .first()
      .waitFor();
    await page.getByLabel("Search report").fill("no such entry");
    await page
      .getByText("No activities match this period and filters.")
      .waitFor();
    assert.ok(
      await page.getByRole("button", { name: "Export CSV" }).isDisabled(),
    );
    await click("Clear filters");
    await page.setViewportSize({ width: 375, height: 812 });
    for (const period of ["Day", "Week", "Month", "Year", "Custom"]) {
      await click(period);
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        period + " overflows",
      );
    }
    await click("Today");
    await checkTimeCard();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByText("8 problems").first().waitFor();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await click("Edit Practice arrays");
    await click("Unpin template problems");
    await page
      .getByRole("button", { name: "Use template problems" })
      .waitFor({ state: "hidden" });
    assert.equal(await page.inputValue("[name=value1]"), "8");
    await click("+ Add result");
    await page.getByRole("option", { name: /problems/ }).click();
    assert.equal(await page.inputValue("[name=unit2]"), "problems");
    assert.ok(
      await page.evaluate(() => {
        const d = document.querySelector("dialog")!;
        return d.scrollWidth <= d.clientWidth;
      }),
    );
    await click("Cancel");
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
    // Seed a complete previous calendar year without a long sequence of UI writes.
    const year = new Date().getUTCFullYear() - 1;
    const days =
      new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
    await db.query(
      `INSERT INTO entries(owner,title,notes,project,start_at,end_at,active,outcomes)
 SELECT id,'Daily study','','Course',d,d+interval '1 hour',tstzmultirange(tstzrange(d,d+interval '1 hour')),'[{"unit":"problems","value":2}]'
 FROM accounts CROSS JOIN generate_series($2::timestamptz,$3::timestamptz,interval '1 day') d WHERE email=$1`,
      [email, year + "-01-01T10:00Z", year + "-12-31T10:00Z"],
    );
    await page.setViewportSize({ width: 360, height: 780 });
    await page.reload();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Log activity").press("Enter");
    await page.locator("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "hidden" });
    assert(
      await button("Log activity").evaluate(
        (b) => b === document.activeElement,
      ),
    );
    await button("Reports").press("Enter");
    await button("Year").press("Space");
    await button("Previous period").press("Enter");
    await page.getByLabel("Report project").selectOption("Course");
    await page
      .locator(".rp-metrics")
      .getByText(days + ":00:00", { exact: true })
      .waitFor();
    assert.equal(await page.locator(".rp-details tbody tr").count(), days);
    assert.equal(await page.locator(".rp-bars button:enabled").count(), 12);
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    const december = page.locator(".rp-bars button").last();
    await december.press("Enter");
    await page.getByRole("region", { name: "Activity details" }).waitFor();
    await page.locator(".rp-details:focus").waitFor();
    assert.equal(await page.locator(".rp-details tbody tr").count(), 31);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.locator(".rp-bars button:focus").waitFor();
    assert.equal(await page.locator(".rp-details tbody tr").count(), days);
    await click("Today");
    const peer = await context.newPage();
    await peer.goto(base);
    await peer.waitForSelector("article");
    const wake = () =>
      Promise.all(
        [page, peer].map((tab) =>
          tab.evaluate(() => window.dispatchEvent(new Event("focus"))),
        ),
      );
    await db.query(
      "UPDATE sessions SET access_until=now()-interval '1 minute' WHERE owner=(SELECT id FROM accounts WHERE email=$1)",
      [email],
    );
    const renewed = [page, peer].map((tab) =>
      tab.waitForResponse((r) => r.url().includes("/api/history") && r.ok()),
    );
    await wake();
    await Promise.all(renewed);
    await db.query(
      "UPDATE sessions SET idle_until=now()-interval '1 minute' WHERE owner=(SELECT id FROM accounts WHERE email=$1)",
      [email],
    );
    await wake();
    await Promise.all(
      [page, peer].map((tab) => tab.waitForSelector("[name=password]")),
    );
    await peer.close();
    await page.fill("[name=email]", email);
    await page.fill("[name=password]", "a-different-test-password");
    await click("Sign in");
    await page.waitForSelector("article");
    assert.deepEqual(errors, []);
    console.log(
      "Verified mobile annual report, keyboard focus, connection retry and two-tab session expiry.",
    );
    await click("Account");
    await click("Change password");
    await page.getByLabel("Current password").fill("a-different-test-password");
    await click("Send code");
    await page.waitForSelector(".otp");
    await page.keyboard.type(code);
    await click("Verify code");
    await page.fill("[name=newPassword]", "another-safe-password");
    await page.fill("[name=confirm]", "different-safe-password");
    await click("Save password");
    await page.getByText("The passwords don’t match.").waitFor();
    await page.fill("[name=confirm]", "another-safe-password");
    await click("Save password");
    await page.getByText(/Password changed/).waitFor();
    await page.fill("[name=password]", "another-safe-password");
    await click("Sign in");
    await page.waitForSelector("article");
    await click("Account");
    await click("Change email");
    await page.getByLabel("New email address").fill(replacement);
    await page.getByLabel("Current password").fill("another-safe-password");
    await click("Send code");
    await page.waitForSelector(".otp");
    await page.keyboard.type(code);
    await click("Verify code");
    await page.getByText(/your new address/).waitFor();
    assert(
      await page
        .locator("dialog")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await page.keyboard.type(code);
    await click("Save email");
    await page.getByText(/Email changed/).waitFor();
    assert.equal(await page.inputValue("[name=email]"), replacement);
    await page.fill("[name=password]", "another-safe-password");
    await click("Sign in");
    await page.getByRole("heading", { name: "Practice arrays" }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Verified change password, dual-inbox email change and retained activity.",
    );
    await click("Account");
    await click("Sign out everywhere");
    await page.waitForSelector("[name=password]");
  } finally {
    await browser.close();
  }
} finally {
  server.close();
  await db.query("DELETE FROM email_codes WHERE email=$1", [email]);
  await db.query("DELETE FROM accounts WHERE email IN ($1,$2)", [
    email,
    replacement,
  ]);
  await db.end();
}
