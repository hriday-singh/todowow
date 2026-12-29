// Run after pnpm build. Use a loopback-only child server and a disposable database.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const dir = mkdtempSync(join(tmpdir(), "tw-website-"));
const file = join(dir, "synthetic.sqlite");
const db = new DatabaseSync(file);
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const { port } = probe.address();
probe.close();
const origin = "http://127.0.0.1:" + port;
const env = { ...process.env, TODOWOW_DB: file, BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), NODE_ENV: "production" };
const email = "owner@example.test";
const password = randomBytes(16).toString("hex");
let server, browser;
const errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const synced = page => page.getByText("Saved to server").waitFor();
const empty = page => page.getByText("All clear for today").waitFor();

async function client(width) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 500 });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(20_000);
  return page;
}

async function submit(page, address, action) {
  await page.getByLabel("Email", { exact: true }).fill(address);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, action).click();
  await synced(page);
}

async function enroll(page, address) {
  const link = execFileSync(process.execPath, ["scripts/invite.mjs", address], { env, encoding: "utf8" });
  await page.goto(link.trim());
  await button(page, "Create account").waitFor();
  await submit(page, address, "Create account");
  assert.equal(page.url(), origin + "/");
}

async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

try {
  for (const migration of ["001-private-inbox", "002-auth", "003-private-links"]) {
    db.exec(readFileSync("migrations/" + migration + ".sql", "utf8"));
  }
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server start timed out")), 60_000);
    server.stdout.on("data", chunk => {
      if (/ready in/i.test(String(chunk))) { clearTimeout(timer); resolve(); }
    });
    server.once("exit", () => { clearTimeout(timer); reject(new Error("Server stopped")); });
  });
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
  const desktop = await client(1440);
  const phone = await client(390);
  await phone.addInitScript(() => localStorage.setItem("theme", "dark"));
  for (const page of [desktop, phone]) {
    await page.goto(origin);
    await button(page, "Sign in").click();
    await page.getByText("Enter your email address.").waitFor();
    await fits(page);
  }

  await enroll(desktop, email);
  await submit(phone, email, "Sign in");
  for (const page of [desktop, phone]) {
    await empty(page);
    await button(page, "Add task").click();
    await page.getByText("Enter a task title before saving.").waitFor();
    await fits(page);
  }
  console.log("PASS invitation, sign-in, empty and invalid states at 390 and 1440 px");
  const editor = desktop.getByLabel("Task capture");
  const raw = "Outline\nReview notes";
  await editor.fill(raw);
  await button(desktop, /Split into 2 tasks/).click();
  await button(desktop, /Add 2 tasks/).click();
  await desktop.getByText(/Undo within/).waitFor();
  await button(desktop, "Undo split").click();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), raw);
  await desktop.reload();
  assert.equal(await editor.inputValue(), raw);
  await desktop.context().setOffline(true);
  await desktop.getByText(/Offline/).waitFor();
  await editor.evaluate(element => {
    const data = new DataTransfer();
    data.setData("text/plain", "https://example.test/notes?q=one&part=2");
    element.setSelectionRange(element.value.length, element.value.length);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await desktop.getByText("Private to you").waitFor();
  await button(desktop, "Add task").click();
  await desktop.getByText("Saved on this device.").waitFor();
  assert.equal(db.prepare("SELECT count(*) AS n FROM inbox_tasks").get().n, 0);
  await desktop.context().setOffline(false);
  await synced(desktop);
  assert.equal(db.prepare("SELECT body FROM inbox_tasks").get().body, raw);
  await phone.reload();
  const row = phone.getByRole("checkbox", { name: /Mark Outline/ });
  await row.waitFor();
  assert.equal(await phone.getByRole("link", { name: /Private link/ }).getAttribute("href"),
    "https://example.test/notes?q=one&part=2");
  await fits(phone);
  await phone.setViewportSize({ width: 320, height: 700 });
  await fits(phone);
  console.log("PASS restored draft, split Undo, offline save, reconnect, private link and mobile read");
  await row.click();
  await empty(phone);
  await synced(phone);
  await desktop.reload();
  await synced(desktop);
  await empty(desktop);
  const tab = await desktop.context().newPage();
  await tab.goto(origin);
  await synced(tab);
  await editor.fill("Original owner draft");
  await button(desktop, "Sign out").click();
  await button(desktop, "Sign in").waitFor();
  await button(tab, "Sign in").waitFor();
  await tab.close();
  await enroll(desktop, "other@example.test");
  assert.equal(await editor.inputValue(), "");
  db.exec("UPDATE session SET expiresAt = '2000-01-01T00:00:00.000Z'");
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await button(desktop, "Sign in").waitFor();
  await submit(desktop, email, "Sign in");
  assert.equal(await editor.inputValue(), "Original owner draft");
  assert.deepEqual(errors, []);
  console.log("PASS phone completion, desktop sync, sign-out, expiry and draft isolation");
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exit = once(server, "exit");
    server.kill();
    await exit;
  }
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
