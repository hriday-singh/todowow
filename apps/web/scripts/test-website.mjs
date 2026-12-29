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

async function checkProjects(owner, member) {
  const other = "other@example.test";
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const projectId = cli("create", "Studio", email);
  cli("create", "Planning", other);
  const grantId = cli("grant", projectId, other);
  const choose = async (page, name) => {
    await button(page, "Switch project").click();
    await page.getByRole("radio", { name: new RegExp(name) }).click();
    await page.getByRole("heading", { name, exact: true }).waitFor();
    await synced(page);
  };
  const newTask = page => page.getByLabel("New task", { exact: true });
  const edit = async (page, before, after) => {
    await button(page, "Edit " + before).click();
    await page.getByLabel("Task title", { exact: true }).fill(after);
    await button(page, "Save changes").click();
    await button(page, "Edit " + after).waitFor();
  };
  const focus = page => page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const outsider = await client(1280);
  await enroll(outsider, "guest@example.test");
  const call = (page, resource, data) => page.evaluate(async ({ resource, data }) => {
    const response = await fetch("/api/projects/" + resource, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, { resource, data });
  const account = page => page.evaluate(async () => (await fetch("/api/inbox/scope")).json());
  const stranger = await account(outsider);
  assert.deepEqual((await call(outsider, "grants", { scope: stranger, after: null })).body.projects, []);
  assert.equal((await call(outsider, "tasks", { scope: { ...stranger, grantId, projectId }, after: null })).status, 403);
  await owner.reload();
  await choose(owner, "Studio");
  await owner.getByText("No open tasks").waitFor();
  await newTask(owner).fill("Reviewhttps://example.test/private?x=2");
  await owner.getByText(/Links stay private/).waitFor();
  assert(await button(owner, "Add task").isDisabled());
  await newTask(owner).fill("");
  await newTask(owner).pressSequentially("Outline", { delay: 5 });
  assert.equal(await newTask(owner).inputValue(), "Outline");
  assert.deepEqual((await owner.getByRole("alert").allTextContents()).filter(text => text.trim()), []);
  await button(owner, "Add task").click();
  await button(owner, "Edit Outline").waitFor();
  await synced(owner);
  assert.deepEqual((await owner.getByRole("alert").allTextContents()).filter(text => text.trim()), []);
  await member.reload();
  await submit(member, other, "Sign in");
  await member.getByLabel("Task capture").fill("Personal notes");
  await choose(member, "Planning");
  await newTask(member).fill("Unrelated draft");
  await choose(member, "Studio");
  await button(member, "Edit Outline").waitFor();
  assert.equal(await member.getByRole("link").count(), 0);
  await fits(member);
  const attempts = [];
  const operations = "**/api/projects/operations";
  await member.route(operations, async route => {
    attempts.push(route.request().postDataJSON().operation.id);
    if (attempts.length === 1) {
      const committed = await route.fetch();
      assert.equal(committed.status(), 200);
      return route.abort("failed");
    }
    return route.continue();
  });
  await edit(member, "Outline", "Phone revision");
  await synced(member);
  await member.unroute(operations);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], attempts[1]);
  assert.equal(db.prepare("SELECT version FROM project_tasks WHERE project_id = ?").get(projectId).version, 2);
  console.log("PASS lost acknowledgement retried with one title change");
  await focus(owner);
  await button(owner, "Edit Phone revision").waitFor();
  await fits(owner);
  console.log("PASS shared edit, audience restriction, link boundary and outsider isolation");

  await member.context().setOffline(true);
  await edit(member, "Phone revision", "Local title");
  await member.getByText(/Saved on this device/).waitFor();
  await edit(owner, "Phone revision", "Desktop title");
  await synced(owner);
  await member.context().setOffline(false);
  await button(member, "Use my version").waitFor();
  assert.equal(await member.getByLabel("Task title", { exact: true }).inputValue(), "Local title");
  await member.getByText("Desktop title", { exact: true }).first().waitFor();
  await fits(member);
  await member.context().setOffline(true);
  await edit(owner, "Desktop title", "Third title");
  await synced(owner);
  await button(member, "Use my version").click();
  await member.context().setOffline(false);
  await member.getByText("Third title", { exact: true }).first().waitFor();
  await button(member, "Use my version").click();
  await synced(member);
  await focus(owner);
  await button(owner, "Edit Local title").waitFor();
  console.log("PASS local and server conflict, third edit and explicit resolution");

  const oldScope = { ...await account(member), grantId, projectId };
  const receipt = db.prepare("SELECT request FROM project_receipts WHERE grant_id = ? LIMIT 1").get(grantId);
  await member.context().setOffline(true);
  await edit(member, "Local title", "Discard this edit");
  await newTask(member).fill("Private discarded draft");
  const sent = [];
  member.on("request", req => {
    if (req.url().endsWith("/api/projects/operations")) sent.push(req.postData());
  });
  cli("revoke", projectId, other);
  assert.notEqual(cli("grant", projectId, other), grantId);
  await member.context().setOffline(false);
  await member.getByRole("heading", { name: "Inbox", exact: true }).waitFor();
  assert.equal(await member.getByLabel("Task capture").inputValue(), "Personal notes");
  assert.deepEqual(sent, []);
  assert.equal((await call(member, "operations", { scope: oldScope, operation: JSON.parse(receipt.request) })).status, 403);
  await choose(member, "Planning");
  assert.equal(await newTask(member).inputValue(), "Unrelated draft");
  await choose(member, "Studio");
  assert.equal(await newTask(member).inputValue(), "");
  await button(member, "Edit Local title").waitFor();
  assert.equal(await member.evaluate(async scope => {
    const name = "todowow:projects:" + JSON.stringify([scope.ownerId, scope.generation]);
    const db = await new Promise(resolve => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
    });
    const req = db.transaction("projects").objectStore("projects").get(scope.grantId);
    const removed = await new Promise(resolve => { req.onsuccess = () => resolve(!req.result); });
    db.close();
    return removed;
  }, oldScope), true);
  await member.getByRole("checkbox", { name: /Mark Local title/ }).click();
  await synced(member);
  await focus(owner);
  await owner.getByText("No open tasks").waitFor();
  // Remove access after page one is authorized, before the browser asks for page two.
  const insert = db.prepare("INSERT INTO project_tasks (project_id,id,title) VALUES (?,?,?)");
  for (let i = 0; i < 51; i++) insert.run(projectId, crypto.randomUUID(), "Page item " + i);
  let removed = false;
  await member.route("**/api/projects/tasks", async route => {
    const request = route.request().postDataJSON();
    if (request.scope.projectId !== projectId || removed) return route.continue();
    const page = await route.fetch();
    assert.equal((await page.json()).more, true);
    cli("revoke", projectId, other);
    removed = true;
    await route.fulfill({ response: page });
  });
  await focus(member);
  await member.getByRole("heading", { name: "Inbox", exact: true }).waitFor();
  assert.equal(removed, true);
  await member.unroute("**/api/projects/tasks");
  assert.equal(await member.getByText(/Page item/).count(), 0);
  await button(member, "Switch project").click();
  await member.getByRole("radio", { name: /Planning/ }).waitFor();
  assert.equal(await member.getByRole("radio", { name: /Studio/ }).count(), 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM project_receipts WHERE request LIKE '%Discard%'").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM inbox_private_links").get().n, 1);
  console.log("PASS revocation, fresh grant, stale receipt denial, project purge, unrelated data and completion");
}

async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

try {
  for (const migration of ["001-private-inbox", "002-auth", "003-private-links", "004-projects"]) {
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
  console.log("PASS phone completion, desktop sync, sign-out, expiry and draft isolation");
  await checkProjects(desktop, phone);
  assert.deepEqual(errors, []);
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
