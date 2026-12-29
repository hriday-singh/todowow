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
const env = {
  ...process.env,
  TODOWOW_DB: file,
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  NODE_ENV: "production",
};
const email = "owner@example.test";
const password = randomBytes(16).toString("hex");
let server, browser;
const errors = [];

const button = (page, name) => page.getByRole("button", { name, exact: true });
const synced = page => page.getByText("Saved to server").waitFor();
const empty = page => page.getByText("All clear for today").waitFor();
const focus = page => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function noVisibleAlerts(page) {
  const texts = (await page.getByRole("alert").allTextContents()).filter(text => text.trim().length > 0);
  assert.deepEqual(texts, []);
}

async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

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

async function navRoot(page) {
  const toggle = button(page, "Open navigation");
  if (await toggle.isVisible()) {
    await toggle.click();
    const dialog = page.getByRole("dialog", { name: "Navigation" });
    await dialog.waitFor();
    return dialog;
  }
  return page.locator("aside");
}

async function selectProject(page, name, expandParent) {
  const root = await navRoot(page);
  if (expandParent) {
    await root.getByRole("button", { name: new RegExp("^" + escapeRe(expandParent) + "(\\s|\\d|$)") }).waitFor();
    const expand = root.getByRole("button", { name: "Expand " + expandParent, exact: true });
    if (await expand.isVisible()) await expand.click();
  }
  await root.getByRole("button", { name: new RegExp("^" + escapeRe(name) + "(\\s|\\d|$)") }).click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
  await synced(page);
}

async function selectLabel(page, name) {
  const root = await navRoot(page);
  await root.getByRole("button", { name: new RegExp("^" + escapeRe(name) + "(\\s|$)") }).click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
}

async function editTitleViaPanel(page, before, after) {
  await button(page, "Edit " + before).click();
  const dialog = page.getByRole("dialog", { name: "Task details" });
  await dialog.waitFor();
  await dialog.getByLabel("Title", { exact: true }).fill(after);
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await button(page, "Edit " + after).waitFor();
}

async function checkPersonalWorkspace(owner) {
  // Create personal project "Work", nested personal project "Launch", section "Planning", and personal label "deep-work".
  await button(owner, "Add project").click();
  let dialog = owner.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Project name", { exact: true }).fill("Work");
  await dialog.getByRole("button", { name: "Create project", exact: true }).click();
  await owner.getByRole("heading", { name: "Work", exact: true }).waitFor();
  await synced(owner);

  await button(owner, "Add project").click();
  dialog = owner.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Project name", { exact: true }).fill("Launch");
  await dialog.getByRole("button", { name: /Parent project|No parent/ }).click();
  await owner.getByRole("radio", { name: /^Work/ }).click();
  await dialog.getByRole("button", { name: "Create project", exact: true }).click();
  await owner.getByRole("heading", { name: "Launch", exact: true }).waitFor();
  await synced(owner);

  await button(owner, "Add section").click();
  dialog = owner.getByRole("dialog", { name: "New section" });
  await dialog.getByLabel("Section name", { exact: true }).fill("Planning");
  await dialog.getByRole("button", { name: "Create section", exact: true }).click();
  await owner.getByRole("button", { name: /Planning/ }).waitFor();
  await synced(owner);

  await button(owner, "Add label").click();
  dialog = owner.getByRole("dialog", { name: "New label" });
  await dialog.getByLabel("Label name", { exact: true }).fill("deep-work");
  await dialog.getByRole("button", { name: "Create label", exact: true }).click();
  await owner.locator("aside").getByRole("button", { name: "deep-work", exact: true }).waitFor();
  await synced(owner);

  // Capture a task with a glued private URL in Inbox, edit full details, label it, and move it into Launch -> Planning.
  await selectProject(owner, "Inbox");
  const editor = owner.getByLabel("Task capture");
  await editor.fill("Read");
  await editor.evaluate(element => {
    const data = new DataTransfer();
    data.setData("text/plain", "https://example.test/owner-only?a=1");
    element.setSelectionRange(element.value.length, element.value.length);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await owner.getByText("Private to you").waitFor();
  await button(owner, "Add task").click();
  await button(owner, "Edit Read").waitFor();
  await synced(owner);

  await button(owner, "Edit Read").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByLabel("Description", { exact: true }).fill("Private research note");
  await dialog.getByRole("button", { name: "Priority 1 (highest)", exact: true }).click();
  await dialog.getByRole("button", { name: "deep-work", exact: true }).click();
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);

  await button(owner, "Edit Read").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByLabel("Move to project").click();
  await owner.getByRole("radio", { name: /Launch/ }).click();
  await dialog.getByRole("button", { name: "Move task", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await button(owner, "Edit Read").waitFor({ state: "detached" });
  await synced(owner);

  // Filter by deep-work label without moving the task.
  await selectLabel(owner, "deep-work");
  await button(owner, "Edit Read").waitFor();
  await owner.getByText("Launch", { exact: true }).first().waitFor();

  // Select nested Launch project via expanded Work tree, complete and reopen, then delete a disposable task.
  await selectProject(owner, "Launch", "Work");
  await button(owner, "Edit Read").waitFor();
  await owner.getByRole("checkbox", { name: /Mark Read/ }).click();
  await button(owner, "Edit Read").waitFor({ state: "detached" });
  await synced(owner);
  await button(owner, "Show completed").click();
  await button(owner, "Edit Read").waitFor();
  await button(owner, "Edit Read").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "Reopen task", exact: true }).click();
  await dialog.getByRole("button", { name: "Mark complete", exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await button(owner, "Hide completed").click();
  await button(owner, "Edit Read").waitFor();
  await synced(owner);

  // Add and delete a temporary task inline inside TaskDetailPanel.
  const personalCapture = owner.getByLabel("Task capture");
  await personalCapture.fill("Disposable item");
  await button(owner, "Add task").click();
  await button(owner, "Edit Disposable item").waitFor();
  await synced(owner);
  await button(owner, "Edit Disposable item").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "Delete task", exact: true }).click();
  await dialog.getByRole("button", { name: "Confirm delete", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);
  assert.equal(await button(owner, "Edit Disposable item").count(), 0);
  await fits(owner);
  console.log("PASS personal projects, nesting, sections, labels, move, reopen and delete");
}

async function checkProjects(owner, member) {
  const other = "other@example.test";
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const projectId = cli("create", "Studio", email);
  cli("create", "Planning", other);
  const grantId = cli("grant", projectId, other);
  const newTask = page => page.getByLabel("New task", { exact: true });
  const call = (page, resource, data) => page.evaluate(async ({ resource, data }) => {
    const response = await fetch("/api/workspace/" + resource, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, { resource, data });
  const account = page => page.evaluate(async () => (await fetch("/api/inbox/scope")).json());

  // Outsider sees only their own personal Inbox and receives 403 on Studio snapshot.
  const outsider = await client(1280);
  await enroll(outsider, "guest@example.test");
  const stranger = await account(outsider);
  const outsiderGrants = (await call(outsider, "grants", { scope: stranger, after: null })).body.projects;
  assert.equal(outsiderGrants.length, 1);
  assert.equal(outsiderGrants[0].kind, "inbox");
  assert.equal((await call(outsider, "snapshot", { scope: { ...stranger, grantId, projectId }, after: null })).status, 403);

  // Move owner's private-link task "Read" into restricted Studio and confirm link stays hidden from member.
  await owner.reload();
  await selectProject(owner, "Launch", "Work");
  await button(owner, "Edit Read").click();
  let dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByLabel("Move to project").click();
  await owner.getByRole("radio", { name: /Studio/ }).click();
  await dialog.getByText(/Visible to project members after moving/).waitFor();
  await dialog.getByRole("button", { name: "Move task", exact: true }).click();
  await synced(owner);

  await selectProject(owner, "Studio");
  assert.equal(await owner.getByRole("link", { name: /Private link/ }).getAttribute("href"), "https://example.test/owner-only?a=1");

  // Create explicit shared label "release-prep" and attach it alongside owner's personal "deep-work".
  await button(owner, "Add label").click();
  dialog = owner.getByRole("dialog", { name: "New label" });
  await dialog.getByLabel("Label name", { exact: true }).fill("release-prep");
  await dialog.getByRole("radio", { name: /Shared with Studio/ }).click();
  await dialog.getByRole("button", { name: "Create label", exact: true }).click();
  await owner.locator("aside").getByRole("button", { name: /release-prep/ }).waitFor();
  await synced(owner);
  await button(owner, "Edit Read").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "release-prep", exact: true }).click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await synced(owner);

  // Test link blocking and rapid sequential typing without false draft alerts.
  await newTask(owner).fill("Reviewhttps://example.test/private?x=2");
  await owner.getByText(/Links stay private/).waitFor();
  assert(await button(owner, "Add task").isDisabled());
  await newTask(owner).fill("");
  await newTask(owner).pressSequentially("Outline", { delay: 5 });
  assert.equal(await newTask(owner).inputValue(), "Outline");
  await noVisibleAlerts(owner);
  await button(owner, "Add task").click();
  await button(owner, "Edit Outline").waitFor();
  await synced(owner);
  await noVisibleAlerts(owner);

  // Member signs in, leaves drafts in Inbox and Planning, then inspects Studio.
  await member.reload();
  await submit(member, other, "Sign in");
  await member.getByLabel("Task capture").fill("Personal notes");
  await selectProject(member, "Planning");
  await newTask(member).fill("Unrelated draft");
  await selectProject(member, "Studio");
  await button(member, "Edit Read").waitFor();
  await button(member, "Edit Outline").waitFor();
  // Private link and owner personal label "deep-work" must never appear to member, while "release-prep" does.
  assert.equal(await member.getByRole("link").count(), 0);
  await member.locator("main").getByText("release-prep", { exact: true }).waitFor();
  assert.equal(await member.getByText("deep-work").count(), 0);
  await fits(member);

  // Lost acknowledgement retry on /api/workspace/operations commits exactly one version bump.
  const attempts = [];
  const operations = "**/api/workspace/operations";
  await member.route(operations, async route => {
    const body = route.request().postDataJSON();
    if (body.operation.kind === "task.update") {
      attempts.push(body.operation.id);
      if (attempts.length === 1) {
        const committed = await route.fetch();
        assert.equal(committed.status(), 200);
        return route.abort("failed");
      }
    }
    return route.continue();
  });
  await editTitleViaPanel(member, "Outline", "Phone revision");
  await synced(member);
  await member.unroute(operations);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], attempts[1]);
  assert.equal(db.prepare("SELECT title_version FROM tasks WHERE project_id = ? AND title = 'Phone revision'").get(projectId).title_version, 2);
  console.log("PASS lost acknowledgement retried with one title change");

  await focus(owner);
  await button(owner, "Edit Phone revision").waitFor();
  await fits(owner);
  console.log("PASS shared edit, label privacy, private link boundary and outsider isolation");

  // Independent field merge: offline member edits title while online owner changes priority to P2.
  await member.context().setOffline(true);
  await editTitleViaPanel(member, "Phone revision", "Merged title");
  await member.getByText(/Saved on this device/).waitFor();
  await button(owner, "Edit Phone revision").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "Priority 2 (high)", exact: true }).click();
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);
  await member.context().setOffline(false);
  await focus(member);
  await synced(member);
  const mergedRow = db.prepare("SELECT title, priority FROM tasks WHERE project_id = ? AND title = 'Merged title'").get(projectId);
  assert.equal(mergedRow.title, "Merged title");
  assert.equal(mergedRow.priority, 2);
  console.log("PASS independent field merge without conflict");

  // Same-field title conflict, third edit, and explicit resolution.
  await member.context().setOffline(true);
  await editTitleViaPanel(member, "Merged title", "Local title");
  await member.getByText(/Saved on this device/).waitFor();
  await focus(owner);
  await editTitleViaPanel(owner, "Merged title", "Desktop title");
  await synced(owner);
  await member.context().setOffline(false);
  await button(member, "Use my version").waitFor();
  assert.equal(await member.getByLabel("Task title", { exact: true }).inputValue(), "Local title");
  await member.getByText("Desktop title", { exact: true }).first().waitFor();
  await fits(member);
  await member.context().setOffline(true);
  await editTitleViaPanel(owner, "Desktop title", "Third title");
  await synced(owner);
  await button(member, "Use my version").click();
  await member.context().setOffline(false);
  await member.getByText("Third title", { exact: true }).first().waitFor();
  await button(member, "Use my version").click();
  await synced(member);
  await focus(owner);
  await button(owner, "Edit Local title").waitFor();
  console.log("PASS local and server conflict, third edit and explicit resolution");

  // Deletion conflict: offline member edits "Read" while owner deletes it -> recovery without auto-restore.
  const readTaskId = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = 'Read'").get(projectId).id;
  await member.context().setOffline(true);
  await editTitleViaPanel(member, "Read", "Offline edit after delete");
  await button(owner, "Edit Read").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "Delete task", exact: true }).click();
  await dialog.getByRole("button", { name: "Confirm delete", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);
  assert.equal(db.prepare("SELECT deleted FROM tasks WHERE id = ?").get(readTaskId).deleted, 1);
  await member.context().setOffline(false);
  await focus(member);
  await member.getByText("Task was deleted", { exact: true }).waitFor();
  assert.equal(db.prepare("SELECT deleted FROM tasks WHERE id = ?").get(readTaskId).deleted, 1);
  await button(member, "Save as new task").click();
  await member.getByText("Task was deleted", { exact: true }).waitFor({ state: "detached" });
  await synced(member);
  await focus(owner);
  await button(owner, "Edit Offline edit after delete").waitFor();
  console.log("PASS deletion conflict recovery without auto-restore");

  // Offline revocation, fresh grant, stale receipt denial, IndexedDB purge, unrelated drafts preserved.
  const oldScope = { ...await account(member), grantId, projectId };
  const receipt = db.prepare("SELECT request FROM workspace_receipts WHERE grant_id = ? LIMIT 1").get(grantId);
  await member.context().setOffline(true);
  await editTitleViaPanel(member, "Local title", "Discard this edit");
  await newTask(member).fill("Private discarded draft");
  const sent = [];
  member.on("request", req => {
    if (req.url().endsWith("/api/workspace/operations")) sent.push(req.postData());
  });
  cli("revoke", projectId, other);
  assert.notEqual(cli("grant", projectId, other), grantId);
  await member.context().setOffline(false);
  await member.getByRole("heading", { name: "Inbox", exact: true }).waitFor();
  assert.equal(await member.getByLabel("Task capture").inputValue(), "Personal notes");
  assert.deepEqual(sent, []);
  assert.equal((await call(member, "operations", { scope: oldScope, operation: JSON.parse(receipt.request) })).status, 403);
  await selectProject(member, "Planning");
  assert.equal(await newTask(member).inputValue(), "Unrelated draft");
  await selectProject(member, "Studio");
  assert.equal(await newTask(member).inputValue(), "");
  await button(member, "Edit Local title").waitFor();
  assert.equal(await member.evaluate(async scope => {
    const name = "todowow:workspace:" + JSON.stringify([scope.ownerId, scope.generation]);
    const opened = await new Promise(resolve => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
    });
    const req = opened.transaction("projects").objectStore("projects").get(scope.grantId);
    const removed = await new Promise(resolve => { req.onsuccess = () => resolve(!req.result); });
    opened.close();
    return removed;
  }, oldScope), true);

  await member.getByRole("checkbox", { name: /Mark Local title/ }).click();
  await button(member, "Edit Local title").waitFor({ state: "detached" });
  await synced(member);
  await focus(owner);
  await button(owner, "Edit Local title").waitFor({ state: "detached" });

  // Mid-pagination revocation after page 1.
  const ownerId = db.prepare("SELECT id FROM \"user\" WHERE email = ?").get(email).id;
  const insert = db.prepare("INSERT INTO tasks (id, project_id, created_by, title) VALUES (?,?,?,?)");
  for (let i = 0; i < 51; i++) insert.run(crypto.randomUUID(), projectId, ownerId, "Page item " + i);
  let removed = false;
  await member.route("**/api/workspace/snapshot", async route => {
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
  await member.unroute("**/api/workspace/snapshot");
  assert.equal(await member.getByText(/Page item/).count(), 0);
  const root = await navRoot(member);
  assert.equal(await root.getByRole("button", { name: /^Studio(\s|\d|$)/ }).count(), 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM workspace_receipts WHERE request LIKE '%Discard%'").get().n, 0);
  const privateLinkRows = db.prepare("SELECT owner_id FROM task_private_links").all();
  assert.equal(privateLinkRows.length, 2);
  assert(privateLinkRows.every(row => row.owner_id === ownerId));
  console.log("PASS revocation, fresh grant, stale receipt denial, project purge, unrelated data and completion");
}

try {
  for (const migration of ["001-private-inbox", "002-auth", "003-private-links", "004-projects", "005-workspace"]) {
    db.exec(readFileSync("migrations/" + migration + ".sql", "utf8"));
  }
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] },
  );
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
  assert.equal(db.prepare("SELECT count(*) AS n FROM tasks").get().n, 0);
  await desktop.context().setOffline(false);
  await synced(desktop);
  assert.equal(db.prepare("SELECT title FROM tasks").get().title, raw);

  await phone.reload();
  const row = phone.getByRole("checkbox", { name: /Mark Outline/ });
  await row.waitFor();
  assert.equal(
    await phone.getByRole("link", { name: /Private link/ }).getAttribute("href"),
    "https://example.test/notes?q=one&part=2",
  );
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
  await editor.fill("");
  console.log("PASS phone completion, desktop sync, sign-out, expiry and draft isolation");

  await checkPersonalWorkspace(desktop);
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
