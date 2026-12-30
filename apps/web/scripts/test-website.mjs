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
  TODOWOW_OWNER_ID: "",
  TODOWOW_ATTACHMENT_DIR: join(dir, "images"),
  TODOWOW_ATTACHMENT_MAX_BYTES: "25000000",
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

function localIsoDate(deltaDays = 0) {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  now.setDate(now.getDate() + deltaDays);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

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
  const width = page.viewportSize()?.width ?? 1440;
  if (width < 1024) {
    const toggle = button(page, "Open navigation");
    await toggle.waitFor();
    await toggle.click();
    const dialog = page.getByRole("dialog", { name: "Navigation" });
    await dialog.waitFor();
    return dialog;
  }
  const aside = page.locator("aside");
  await aside.waitFor();
  return aside;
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

async function selectView(page, name) {
  const root = await navRoot(page);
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

async function startServer() {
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
}

async function checkTeams(owner) {
  // Configure the newly enrolled synthetic identity exactly as a host would.
  const exit = once(server, "exit");
  server.kill();
  await exit;
  env.TODOWOW_OWNER_ID = db.prepare("SELECT id FROM user WHERE email = ?").get(email).id;
  await startServer();
  await owner.reload();
  await synced(owner);
  const member = await client(390);
  const dialog = page => page.getByRole("dialog", { name: "Studio", exact: true });
  const open = async page => {
    await button(await navRoot(page), "Teams").click();
    return page.getByRole("dialog", { name: "Teams", exact: true });
  };
  try {
    const emptyTeams = await open(owner);
    await emptyTeams.getByText("No teams yet").waitFor();
    await emptyTeams.getByLabel("Team name").fill("Studio");
    await button(emptyTeams, "Create team").click();
    const team = dialog(owner);
    await team.getByText("No projects to show").waitFor();
    await button(team, "Invite").click();
    await team.getByLabel("Account email").fill("unknown@example.test");
    await button(team, "Send invite").click();
    await team.getByText(/No eligible account/).waitFor();
    await team.getByLabel("Account email").fill("other@example.test");
    await button(team, "Send invite").click();
    await team.getByText(/other@example.test · Pending/).waitFor();
    await button(team, "Create link").click();
    const url = await team.getByLabel("Team invitation link").inputValue();
    assert.ok(url.startsWith(origin + "/#teamInvite="));
    await member.goto(url);
    await submit(member, "other@example.test", "Sign in");
    const preview = member.getByRole("dialog", { name: "Join team" });
    await preview.getByText("Studio").waitFor();
    assert.equal(new URL(member.url()).hash, "");
    await button(team, "Revoke link").click();
    await button(team, "Create link").waitFor();
    await button(preview, "Join team").click();
    await preview.getByText(/invitation or team has changed/).waitFor();
    await button(preview, "Cancel").click();
    await preview.waitFor({ state: "hidden" });
    await button(await open(member), "Accept team invitation").click();
    const studio = dialog(member);
    await studio.getByText("No projects to show").waitFor();
    assert.equal(await button(studio, "Defaults").count(), 0);
    await button(studio, "New team project").click();
    await studio.getByLabel("Project name").fill("Team notes");
    await studio.getByLabel("Description").fill("Planning meeting");
    await studio.getByText("Restricted", { exact: true }).waitFor();
    await studio.getByLabel("Visibility", { exact: true }).click();
    await member.getByRole("radio", { name: /Team visible/ }).click();
    await studio.getByText(/Everyone on this team/).waitFor();
    await fits(member);
    await button(studio, "Create project").click();
    await studio.getByText("Team notes", { exact: true }).waitFor();
    await button(team, "All teams").click();
    await emptyTeams.getByRole("button", { name: /Studio/ }).click();
    await team.getByText("Planning meeting").waitFor();
    await button(team, "Join as Editor").click();
    await team.getByText("Joined as Editor").waitFor();
    await fits(owner);
    await button(team, "Close").click();
    await selectProject(owner, "Team notes");
    await button(studio, "Manage access").click();
    await button(studio, "Transfer ownership").click();
    await studio.getByLabel(/New owner/).fill(email);
    await button(studio, "Transfer ownership").click();
    await button(studio, "Confirm transfer ownership").click();
    await studio.getByText("Joined as Editor").waitFor();
    await button(studio, "People").click();
    await studio.getByRole("button", { name: /other@example.test/ }).click();
    await button(studio, "Leave team").click();
    await button(studio, "Confirm leave team").click();
    await member.getByText("No teams yet").waitFor();
    await fits(member);
    await noVisibleAlerts(member);
    await noVisibleAlerts(owner);
    console.log("PASS team creation, invitation error, link revocation, phone acceptance, preview, join, transfer and departure");
  } finally {
    await member.context().close();
  }
}

async function checkGuests(owner) {
  const guest = await client(390);
  const second = await client(1440);
  const address = "other@example.test";
  const close = async dialog => {
    await button(dialog, "Close").last().click();
    await dialog.waitFor({ state: "hidden" });
  };
  const share = owner.getByRole("dialog", { name: "Share project" });
  const team = owner.getByRole("dialog", { name: "Studio", exact: true });
  async function guests() {
    await button(await navRoot(owner), "Teams").click();
    await owner.getByRole("dialog", { name: "Teams", exact: true }).getByRole("button", { name: /Studio/ }).click();
    await button(team, "People").click();
    await team.getByRole("button", { name: /Guest access/ }).click();
  }
  async function request() {
    await button(owner, "Share").click();
    await button(share, "Guest").click();
    await share.getByLabel("Email address").fill(address);
    await share.getByRole("radio", { name: /Editor/ }).click();
    await button(share, "Request approval").click();
    await share.getByText("Awaiting admin").waitFor();
    await close(share);
  }
  async function accept(page) {
    await (await navRoot(page)).getByRole("button", { name: /Invitations/ }).click();
    const dialog = page.getByRole("dialog", { name: "Project invitations" });
    const invitation = dialog.locator("li").filter({ hasText: "Team notes" });
    await invitation.getByText(/Guest.*Editor/).waitFor();
    await button(invitation, "Accept").click();
    await invitation.waitFor({ state: "hidden" });
    await close(dialog);
    await selectProject(page, "Team notes");
  }
  const approve = async () => {
    await guests();
    await team.getByRole("button", { name: /other@example.test.*Needs approval/ }).click();
    await button(team, "Approve invitation").click();
    await team.getByText("Awaiting guest acceptance").waitFor();
    await close(team);
  };
  try {
    await owner.reload();
    await selectProject(owner, "Team notes");
    await owner.getByLabel("New task", { exact: true }).fill("Guest brief");
    await button(owner, "Add task").click();
    await button(owner, "Edit Guest brief").waitFor();
    await synced(owner);
    await guest.goto(origin);
    await submit(guest, address, "Sign in");
    await request();
    await approve();
    await accept(guest);
    await button(guest, "Project access").click();
    const access = guest.getByRole("dialog", { name: "Project access" });
    await access.getByText("Project collaborators").waitFor();
    await access.getByText(email, { exact: true }).waitFor();
    await fits(guest);
    await close(access);
    const scope = await guest.evaluate(async () => (await fetch("/api/inbox/scope")).json());
    const grant = () => db.prepare(`SELECT grant_id FROM project_grants g JOIN projects p ON g.project_id=p.id
      WHERE p.name='Team notes' AND g.user_id=?`).get(scope.ownerId)?.grant_id;
    const oldGrant = grant();
    assert.ok(oldGrant);
    await guest.context().setOffline(true);
    await guest.getByText(/Offline/).first().waitFor();
    await button(guest, "Edit Guest brief").click();
    await guest.getByLabel("Title", { exact: true }).fill("Discarded guest edit");
    await button(guest, "Save changes").click();
    await guest.getByLabel("New task", { exact: true }).fill("Discarded guest draft");
    const png = await owner.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      c.getContext("2d").fillRect(0, 0, 16, 16);
      return c.toDataURL().split(",")[1];
    });
    await button(guest, "Project images").click();
    const edImgPanel = guest.getByRole("region", { name: "Image attachments" });
    await edImgPanel.evaluate((node, png) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(png), ch => ch.charCodeAt(0))], "guest-queue.png", { type: "image/png" }));
      node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, png);
    await button(guest.getByRole("dialog", { name: "Share original image?" }), "Share original").click();
    await edImgPanel.getByText("Queued", { exact: true }).waitFor();
    await button(guest.getByRole("dialog", { name: "Project images" }), "Close").click();

    await guests();
    await button(team, "Ban guests").click();
    assert.equal(grant(), oldGrant);
    await button(team, "Cancel").click();
    await button(team, "Ban guests").click();
    await button(team, "Confirm ban").click();
    await button(team, "Allow guests").waitFor();
    assert.equal(grant(), undefined);
    await button(team, "Allow guests").click();
    await team.getByText("No guests yet").waitFor();
    await close(team);
    await request();
    await approve();
    await second.goto(origin);
    await submit(second, address, "Sign in");
    await accept(second);
    assert.ok(grant() && grant() !== oldGrant);
    const replay = [];
    guest.on("request", req => {
      if (req.url().endsWith("/attachments/upload") || (req.url().endsWith("/workspace/operations") &&
          req.postData()?.includes(oldGrant))) replay.push(req.url());
    });
    await guest.context().setOffline(false);
    await focus(guest);
    await synced(guest);
    await selectProject(guest, "Team notes");
    await button(guest, "Edit Guest brief").waitFor();
    assert.equal(await guest.getByLabel("New task", { exact: true }).inputValue(), "");
    assert.deepEqual(replay, []);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM attachments WHERE name='guest-queue.png'").get().n, 0);
    assert.deepEqual(await guest.evaluate(async ({ scope, oldGrant }) => {
      const stale = [];
      for (const [kind, store] of [["workspace", "projects"], ["attachments", "queue"]]) {
        const name = "todowow:" + kind + ":" + JSON.stringify([scope.ownerId, scope.generation]);
        const opened = await new Promise(resolve => {
          const req = indexedDB.open(name);
          req.onsuccess = () => resolve(req.result);
        });
        const rows = await new Promise(resolve => {
          const req = opened.transaction(store).objectStore(store).getAll();
          req.onsuccess = () => resolve(req.result);
        });
        if (rows.some(row => row.grantId === oldGrant)) stale.push(kind);
        opened.close();
      }
      return stale;
    }, { scope, oldGrant }), []);
    await noVisibleAlerts(guest);
    await noVisibleAlerts(owner);
    console.log("PASS guest approval, collaborators, confirmed ban and offline edit, draft and upload purge after fresh acceptance");
  } finally {
    await guest.context().close();
    await second.context().close();
  }
}

async function checkInviteLinks(owner) {
  const recipient = await client(390);
  const signedOut = await client(1440);
  try {
    await enroll(recipient, "link@example.test");
    await owner.reload();
    await synced(owner);
    await button(owner, "Add project").click();
    await owner.getByLabel("Project name", { exact: true }).fill("Link review");
    await button(owner, "Create project").click();
    await owner.getByRole("heading", { name: "Link review", exact: true }).waitFor();
    await synced(owner);
    await owner.setViewportSize({ width: 390, height: 844 });
    await button(owner, "Share").click();
    const share = owner.getByRole("dialog", { name: "Share project" });
    await button(share, "Invite link").click();
    assert.equal(await share.getByRole("radio", { name: /Viewer/ }).getAttribute("aria-checked"), "true");
    await button(share, "Create link").click();
    const field = share.getByLabel("Project invitation link");
    await field.waitFor();
    assert.ok(await field.evaluate(el => el.scrollWidth <= el.clientWidth));
    const first = await field.inputValue();
    assert.ok(first.startsWith(origin + "/#projectInvite="));
    // Keep the synthetic invitation off the system clipboard.
    await owner.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async value => { window.copiedInvitation = value; } },
      });
    });
    await button(share, "Copy link").click();
    await share.getByText("Link copied.").waitFor();
    assert.ok(await owner.evaluate(url => window.copiedInvitation === url, first));
    await owner.evaluate(() => {
      delete window.copiedInvitation;
      delete navigator.clipboard;
    });
    await fits(owner);
    await recipient.goto(first);
    const join = recipient.getByRole("dialog", { name: "Project invitation", exact: true });
    await join.getByText(/As a Viewer/).waitFor();
    await fits(recipient);
    assert.equal(new URL(recipient.url()).hash, "");
    await button(join, "Cancel").click();
    await join.waitFor({ state: "hidden" });
    await button(share, "Close").last().click();
    await share.waitFor({ state: "hidden" });
    await owner.setViewportSize({ width: 1440, height: 844 });
    await synced(owner);
    await button(owner, "Share").click();
    await button(share, "Invite link").click();
    await share.getByRole("radio", { name: /Editor/ }).click();
    await button(share, "Replace link").click();
    await field.waitFor();
    const second = await field.inputValue();
    assert.ok(second !== first);
    await recipient.goto(first);
    await join.getByText("Could not open invitation").waitFor();
    await button(join, "Close").last().click();
    await join.waitFor({ state: "hidden" });
    await recipient.goto(second);
    await join.getByText(/As an Editor/).waitFor();
    await button(join, "Join project").click();
    await join.waitFor({ state: "hidden" });
    await selectProject(recipient, "Link review");
    const nav = await navRoot(recipient);
    await nav.getByRole("button", { name: /Invitations/ }).click();
    const pref = recipient.getByRole("switch", { name: /Auto-accept/ });
    await pref.click();
    await recipient.getByRole("switch", { checked: true, name: /Auto-accept/ }).waitFor();
    await signedOut.goto(second);
    await submit(signedOut, "viewer@example.test", "Sign in");
    const desktopJoin = signedOut.getByRole("dialog", { name: "Project invitation", exact: true });
    await desktopJoin.getByText(/As an Editor/).waitFor();
    await button(share, "Revoke link").click();
    await button(share, "Create link").waitFor();
    await button(desktopJoin, "Join project").click();
    await desktopJoin.getByText("Could not open invitation").waitFor();
    await fits(signedOut);
    await recipient.reload();
    await synced(recipient);
    await selectProject(recipient, "Link review");
    await (await navRoot(recipient)).getByRole("button", { name: /Invitations/ }).click();
    await recipient.getByRole("switch", { checked: true, name: /Auto-accept/ }).waitFor();
    await button(share, "Close").last().click();
    console.log("PASS reusable invitation links, explicit join, sign-in, rotation, revocation and preference persistence");
  } finally {
    await recipient.context().close();
    await signedOut.context().close();
  }
}

async function checkProjectSharing(owner) {
  const viewer = await client(390);
  const editor = await client(1440);
  try {
    await enroll(viewer, "viewer@example.test");
    await enroll(editor, "editor@example.test");

    await owner.reload();
    await synced(owner);

    // Create personal project and nested child.
    await button(owner, "Add project").click();
    await owner.getByLabel("Project name", { exact: true }).fill("Share Alpha");
    await owner.getByLabel("Description", { exact: true }).fill("Project ref https://example.test/proj");
    await button(owner, "Create project").click();
    await owner.getByRole("heading", { name: "Share Alpha", exact: true }).waitFor();
    await synced(owner);

    await button(owner, "Add project").click();
    await owner.getByLabel("Project name", { exact: true }).fill("Private Child");
    await owner.getByLabel("Parent project").click();
    await owner.getByRole("radio", { name: /Share Alpha/ }).click();
    await button(owner, "Create project").click();
    await owner.getByRole("heading", { name: "Private Child", exact: true }).waitFor();
    await synced(owner);

    await selectProject(owner, "Share Alpha");

    // Add section with URL, task with glued URL + desc URL, blocked www. task, and project image.
    await button(owner, "Add section").click();
    await owner.getByLabel("Section name", { exact: true }).fill("Research");
    await owner.getByLabel("Description", { exact: true }).fill("Notes https://example.test/sec");
    await button(owner, "Create section").click();
    await synced(owner);

    await owner.getByLabel("Task capture").fill("Readhttps://example.test/spec?v=2");
    await button(owner, "Add task").click();
    await synced(owner);
    await button(owner, /Edit Read/).click();
    await owner.getByLabel("Description", { exact: true }).fill("Details https://example.test/desc");
    await button(owner, "Save changes").click();
    await synced(owner);

    await owner.getByLabel("Task capture").fill("Visit www.example.test");
    await button(owner, "Add task").click();
    await synced(owner);

    const png = await owner.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      c.getContext("2d").fillRect(0, 0, 16, 16);
      return c.toDataURL().split(",")[1];
    });
    await button(owner, "Project images").click();
    const imgPanel = owner.getByRole("region", { name: "Image attachments" });
    const chooser = owner.waitForEvent("filechooser");
    await button(imgPanel, "Attach image").click();
    await (await chooser).setFiles({ name: "shot.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await button(imgPanel, "Open preview for shot.png").waitFor();
    await button(owner.getByRole("dialog", { name: "Project images" }), "Close").click();

    // Open Share dialog: blocked item must prevent sending invitation.
    await button(owner, "Share").click();
    const shareDialog = owner.getByRole("dialog", { name: "Share project" });
    await shareDialog.getByText("Resolve these items before sharing").waitFor();
    await shareDialog.getByText(/1 sub-project stays private at the top level/).waitFor();
    await shareDialog.getByText(/1 image: originals keep location and camera details/).waitFor();
    assert.equal(await button(shareDialog, "Send invitation").isDisabled(), true);
    await fits(owner);
    await button(shareDialog, "Close").last().click();

    // Fix blocked task title.
    await button(owner, "Edit Visit www.example.test").click();
    await owner.getByLabel("Title", { exact: true }).fill("Visit vendor office");
    await button(owner, "Save changes").click();
    await synced(owner);

    // Re-open Share dialog, confirm URL review, invite Viewer and Editor.
    await button(owner, "Share").click();
    await shareDialog.getByText("Check word boundary").waitFor();
    assert.equal(await button(shareDialog, "Send invitation").isDisabled(), true);
    await shareDialog.getByRole("checkbox", { name: /Confirm moving these links/ }).click();
    await shareDialog.getByLabel("Email address").fill("viewer@example.test");
    await shareDialog.getByRole("radio", { name: /Viewer/ }).click();
    await button(shareDialog, "Send invitation").click();
    await shareDialog.getByText("viewer@example.test").waitFor();
    await shareDialog.getByLabel("Email address").fill("editor@example.test");
    await shareDialog.getByRole("radio", { name: /Editor/ }).click();
    await button(shareDialog, "Send invitation").click();
    await shareDialog.getByText("editor@example.test").waitFor();
    await shareDialog.getByRole("link", { name: "https://example.test/proj" }).waitFor();
    await shareDialog.getByRole("link", { name: "https://example.test/sec" }).waitFor();
    await button(shareDialog, "Close").last().click();
    await synced(owner);

    // Verify nested child stayed personal and top-level in SQLite.
    const childRow = db.prepare("SELECT kind, parent_id FROM projects WHERE name = 'Private Child'").get();
    assert.equal(childRow.kind, "personal");
    assert.equal(childRow.parent_id, null);

    // Viewer accepts invitation on phone (390px) and verifies read-only access + download + leave.
    await focus(viewer);
    const nav = await navRoot(viewer);
    await nav.getByRole("button", { name: /Invitations/ }).click();
    const invDialog = viewer.getByRole("dialog", { name: "Project invitations" });
    await invDialog.getByText("Share Alpha").waitFor();
    await fits(viewer);
    await button(invDialog, "Accept").click();
    await invDialog.getByText("No pending invitations").waitFor();
    await button(invDialog, "Close").last().click();
    await synced(viewer);

    await selectProject(viewer, "Share Alpha");
    await viewer.getByText("Viewer", { exact: true }).waitFor();
    await viewer.getByText("Read-only access.").waitFor();
    assert.equal(await viewer.getByRole("textbox", { name: /Shared task/ }).count(), 0);
    assert.equal(await button(viewer, "Add section").count(), 0);
    await fits(viewer);

    // Check task checkbox disabled and view across layouts.
    const viewerCheck = viewer.getByRole("checkbox", { name: /Read.*read only/ });
    assert.equal(await viewerCheck.isDisabled(), true);
    for (const layoutName of ["Board", "Calendar", "Table", "List"]) {
      await viewer.getByRole("tab", { name: layoutName, exact: true }).click();
      await fits(viewer);
    }

    // Download original image as Viewer and verify read-only attachment panel.
    await button(viewer, "Project images").click();
    const viewerImgPanel = viewer.getByRole("region", { name: "Image attachments" });
    assert.equal(await button(viewerImgPanel, "Attach image").count(), 0);
    assert.equal(await button(viewerImgPanel, "Remove shot.png").count(), 0);
    const dl = viewer.waitForEvent("download");
    await button(viewerImgPanel, "Download original shot.png").click();
    assert.deepEqual(readFileSync(await (await dl).path()), Buffer.from(png, "base64"));
    await button(viewer.getByRole("dialog", { name: "Project images" }), "Close").click();

    // Direct API write as Viewer must return 403 forbidden.
    const viewerUserId = String(db.prepare('SELECT id FROM "user" WHERE email = ?').get("viewer@example.test").id);
    const shareAlphaId = String(db.prepare("SELECT id FROM projects WHERE name = 'Share Alpha'").get().id);
    const viewerGrantId = String(db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(shareAlphaId, viewerUserId).grant_id);
    const generation = String(db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get().generation);
    const writeStatus = await viewer.evaluate(async ({ ownerId, generation, projectId, grantId }) => {
      const res = await fetch("/api/workspace/operations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scope: { ownerId, generation, projectId, grantId },
          operation: { id: crypto.randomUUID(), kind: "task.create", taskId: crypto.randomUUID(), projectId, title: "Blocked" },
        }),
      });
      return { status: res.status, body: await res.json() };
    }, { ownerId: viewerUserId, generation, projectId: shareAlphaId, grantId: viewerGrantId });
    assert.equal(writeStatus.status, 403);
    assert.deepEqual(writeStatus.body, { error: "forbidden" });

    // Record private Focus session as Viewer, then leave project -> focus unlinked.
    await button(viewer, "View Read").click();
    await button(viewer, "Start focus").click();
    await viewer.getByRole("tab", { name: "Stopwatch", exact: true }).click();
    await button(viewer, "Start stopwatch").click();
    await viewer.waitForTimeout(1100);
    await button(viewer, "Pause stopwatch").click();
    await button(viewer, "Save session").click();
    await synced(viewer);

    await button(viewer, "Project access").click();
    const accessDialog = viewer.getByRole("dialog", { name: "Project access" });
    await accessDialog.getByText("Viewer (read only)").waitFor();
    await button(accessDialog, "Leave project").click();
    await button(accessDialog, "Confirm leave").click();
    await accessDialog.waitFor({ state: "detached" });
    await synced(viewer);
    assert.equal(db.prepare("SELECT task_id FROM focus_sessions WHERE owner_id = ?").get(viewerUserId).task_id, null);

    // Editor accepts, goes offline, queues edit + image; owner removes & re-invites; old drafts must purge!
    await focus(editor);
    const editorNav = await navRoot(editor);
    await editorNav.getByRole("button", { name: /Invitations/ }).click();
    const edInvDialog = editor.getByRole("dialog", { name: "Project invitations" });
    await button(edInvDialog, "Accept").click();
    await edInvDialog.getByText("No pending invitations").waitFor();
    await button(edInvDialog, "Close").last().click();
    await synced(editor);
    await selectProject(editor, "Share Alpha");

    await editor.context().setOffline(true);
    await editor.getByText(/Offline/).waitFor();
    await button(editor, "Edit Visit vendor office").click();
    await editor.getByLabel("Title", { exact: true }).fill("Offline editor change");
    await button(editor, "Save changes").click();
    await button(editor, "Project images").click();
    const edImgPanel = editor.getByRole("region", { name: "Image attachments" });
    await edImgPanel.evaluate((node, png) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(png), ch => ch.charCodeAt(0))], "offline.png", { type: "image/png" }));
      node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, png);
    await button(editor.getByRole("dialog", { name: "Share original image?" }), "Share original").click();
    await edImgPanel.getByText("Queued", { exact: true }).waitFor();
    await button(editor.getByRole("dialog", { name: "Project images" }), "Close").click();

    // Owner removes Editor and sends a fresh invitation.
    await button(owner, "Share").click();
    const edRow = shareDialog.locator("li").filter({ hasText: "editor@example.test" });
    await button(edRow, "Remove").click();
    await button(edRow, "Confirm remove").click();
    await edRow.waitFor({ state: "detached" });
    await shareDialog.getByLabel("Email address").fill("editor@example.test");
    await shareDialog.getByRole("radio", { name: /Editor/ }).click();
    await button(shareDialog, "Send invitation").click();
    await shareDialog.getByText("editor@example.test", { exact: true }).waitFor();
    await button(shareDialog, "Close").last().click();

    // Editor reconnects -> old grant & offline edit/image purged even after re-accepting.
    await editor.context().setOffline(false);
    await focus(editor);
    await synced(editor);
    const reNav = await navRoot(editor);
    await reNav.getByRole("button", { name: /Invitations/ }).click();
    await button(editor.getByRole("dialog", { name: "Project invitations" }), "Accept").click();
    await button(editor.getByRole("dialog", { name: "Project invitations" }), "Close").last().click();
    await synced(editor);
    await selectProject(editor, "Share Alpha");
    await editor.getByText("Visit vendor office").waitFor();
    assert.equal(await editor.getByText("Offline editor change").count(), 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM attachments WHERE name = 'offline.png'").get().n, 0);

    await noVisibleAlerts(owner);
    await noVisibleAlerts(viewer);
    await noVisibleAlerts(editor);
    console.log("PASS personal project sharing, URL review, Viewer/Editor roles, downloads, leave and offline revocation purge");
  } finally {
    await viewer.context().close();
    await editor.context().close();
  }
}

async function checkAttachments(owner, member) {
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const shared = cli("create", "Image review", email);
  cli("grant", shared, "other@example.test");
  await owner.reload();
  await synced(owner);
  await button(owner, "Add project").click();
  await owner.getByLabel("Project name", { exact: true }).fill("Artwork");
  await button(owner, "Create project").click();
  await owner.getByRole("heading", { name: "Artwork", exact: true }).waitFor();
  await owner.getByLabel("Task capture").fill("Review brief");
  await button(owner, "Add task").click();
  await button(owner, "Edit Review brief").click();
  const panel = owner.getByRole("region", { name: "Image attachments" });
  await panel.getByText("No images attached").waitFor();
  const png = await owner.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 40;
    c.getContext("2d").fillRect(0, 0, 20, 20);
    return c.toDataURL().split(",")[1];
  });
  const paste = (el, name) => el.evaluate((node, { png, name }) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(png), ch => ch.charCodeAt(0))], name, { type: "image/png" }));
    node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, { png, name });
  const field = owner.getByLabel("Description", { exact: true });
  await field.fill("Keep this draft");
  await panel.getByTestId("attachment-file-input").setInputFiles({ name: "empty.png", mimeType: "image/png", buffer: Buffer.alloc(0) });
  await panel.getByText(/empty\.png is empty/).waitFor();
  assert.equal(await field.inputValue(), "Keep this draft");
  await field.fill("");
  await owner.context().setOffline(true);
  await paste(panel, "brief.png");
  await panel.getByText("Queued", { exact: true }).waitFor();
  await button(owner.getByRole("dialog", { name: "Task details" }), "Close").click();
  await owner.context().setOffline(false);
  await synced(owner);

  await button(owner, "Edit Review brief").click();
  await button(panel, "Open preview for brief.png").waitFor();
  await owner.getByLabel("Move to project").click();
  await owner.getByRole("radio", { name: /Image review/ }).click();
  await button(owner, "Move task").click();
  const confirm = owner.getByRole("dialog", { name: "Move task and images?" });
  await confirm.getByText("other@example.test").waitFor();
  await button(confirm, "Cancel").click();
  await button(owner, "Move task").click();
  await button(confirm, "Move task and images").click();
  await owner.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(db.prepare("SELECT project_id FROM attachments WHERE name = 'brief.png'").get().project_id, shared);
  console.log("PASS screenshot validation keeps draft, offline paste, retry and confirmed audience move");

  await member.setViewportSize({ width: 390, height: 844 });
  await member.reload();
  await selectProject(member, "Image review");
  await button(member, "Edit Review brief").click();
  await button(member, "Open preview for brief.png").click();
  const preview = member.getByRole("dialog", { name: "brief.png" });
  await preview.getByRole("img", { name: "brief.png" }).waitFor();
  const download = member.waitForEvent("download");
  await button(preview, "Download original").click();
  assert.deepEqual(readFileSync(await (await download).path()), Buffer.from(png, "base64"));
  await button(preview, "Close preview").click();
  await preview.waitFor({ state: "detached" });
  assert.equal(await button(member, "Remove brief.png").count(), 0);
  await button(member, "Close").click();
  await button(member, "Project images").click();
  const projectPanel = member.getByRole("region", { name: "Image attachments" });
  await projectPanel.getByText("No images attached").waitFor();
  const pick = member.waitForEvent("filechooser");
  await button(projectPanel, "Attach image").click();
  await (await pick).setFiles({ name: "project.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await button(member, "Share original").click();
  await button(member, "Remove project.png").waitFor();
  await button(member, "Open preview for project.png").waitFor();
  await fits(member);
  await button(member, "Remove project.png").click();
  await button(member, "Remove image").click();
  await projectPanel.getByText("No images attached").waitFor();
  await noVisibleAlerts(member);
  console.log("PASS phone member preview, original download, removal permissions and shared project image confirmation");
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

  // Member signs in (lands on Today), leaves drafts in Inbox and Planning, then inspects Studio.
  await member.reload();
  await submit(member, other, "Sign in");
  await member.getByRole("heading", { name: "Today", exact: true }).waitFor();
  await selectProject(member, "Inbox");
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

async function checkScheduling(owner, member) {
  const other = "other@example.test";
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const call = (page, resource, data) => page.evaluate(async ({ resource, data }) => {
    const response = await fetch("/api/workspace/" + resource, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, { resource, data });
  const account = page => page.evaluate(async () => (await fetch("/api/inbox/scope")).json());

  const ownerId = db.prepare('SELECT id FROM "user" WHERE email = ?').get(email).id;
  const ownerInboxId = db.prepare("SELECT id FROM projects WHERE owner_id = ? AND kind = 'inbox'").get(ownerId).id;
  const ownerInboxGrantId = db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(ownerInboxId, ownerId).grant_id;
  const today = localIsoDate(0);
  const yesterday = localIsoDate(-1);
  const fixedDeadline = localIsoDate(5);

  // 1. Overdue task with 45m duration and fixed deadline + Today composer + daily capacity + C03 bulk reschedule.
  const overdueTaskId = crypto.randomUUID();
  db.prepare(
    "INSERT INTO tasks (id, project_id, created_by, title, due_date, deadline_date, duration_minutes, occurrence_id) VALUES (?,?,?,?,?,?,?,?)",
  ).run(overdueTaskId, ownerInboxId, ownerId, "Overdue report", yesterday, fixedDeadline, 45, crypto.randomUUID());

  await owner.reload();
  await owner.getByRole("heading", { name: "Today", exact: true }).waitFor();
  await synced(owner);
  await button(owner, "Edit Overdue report").waitFor();

  await owner.getByLabel("Task capture").fill("Quick unestimated check");
  await button(owner, "Add task").click();
  await button(owner, "Edit Quick unestimated check").waitFor();
  await synced(owner);

  const capacityText = await owner.getByLabel("Daily capacity").innerText();
  assert.match(capacityText, /45m/);
  assert.match(capacityText, /Unestimated: 1 task\b/);

  await button(owner, "Reschedule to today").click();
  await button(owner, "Reschedule to today").waitFor({ state: "detached" });
  await synced(owner);
  const movedOverdue = db.prepare("SELECT due_date, deadline_date FROM tasks WHERE id = ?").get(overdueTaskId);
  assert.equal(movedOverdue.due_date, today);
  assert.equal(movedOverdue.deadline_date, fixedDeadline);
  await fits(owner);
  console.log("PASS Today default, daily capacity, overdue reschedule and C03 fixed deadline");

  // 2. C05 duration-only unscheduled task shows under Unscheduled estimates in Upcoming at 1440 and 390 px.
  await selectProject(owner, "Inbox");
  await owner.getByLabel("Task capture").fill("Estimate-only task");
  await button(owner, "Add task").click();
  await button(owner, "Edit Estimate-only task").waitFor();
  await synced(owner);

  await button(owner, "Edit Estimate-only task").click();
  let dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByLabel("Duration").click();
  await owner.getByRole("button", { name: "45m", exact: true }).click();
  await owner.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);

  await selectView(owner, "Upcoming");
  await owner.getByRole("button", { name: /Unscheduled estimates/ }).waitFor();
  await button(owner, "Edit Estimate-only task").waitFor();
  await fits(owner);
  await owner.setViewportSize({ width: 390, height: 844 });
  await fits(owner);
  await owner.setViewportSize({ width: 1440, height: 844 });
  console.log("PASS C05 duration-only task in Upcoming at 1440 and 390 px");

  // 3. C27 monthly anchor preservation: 2027-01-31 -> 2027-02-28 -> 2027-03-31.
  const c27Id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO tasks (id, project_id, created_by, title, due_date, recurrence_json, occurrence_id) VALUES (?,?,?,?,?,?,?)",
  ).run(
    c27Id,
    ownerInboxId,
    ownerId,
    "Monthly close",
    "2027-01-31",
    JSON.stringify({ frequency: "monthly", mode: "schedule", interval: 1, anchorDay: 31, anchorDate: "2027-01-31" }),
    "occ-jan31",
  );
  const ownerScope = { ...(await account(owner)), projectId: ownerInboxId, grantId: ownerInboxGrantId };
  const c27Step1 = await call(owner, "operations", {
    scope: ownerScope,
    operation: {
      id: crypto.randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c27Id,
      projectId: ownerInboxId,
      occurrenceId: "occ-jan31",
      completedOnDate: "2027-01-31",
      expectedScheduleVersion: 1,
    },
  });
  assert.equal(c27Step1.status, 200);
  const febRow = db.prepare("SELECT due_date, occurrence_id, schedule_version FROM tasks WHERE id = ?").get(c27Id);
  assert.equal(febRow.due_date, "2027-02-28");
  const c27Step2 = await call(owner, "operations", {
    scope: ownerScope,
    operation: {
      id: crypto.randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c27Id,
      projectId: ownerInboxId,
      occurrenceId: febRow.occurrence_id,
      completedOnDate: "2027-02-28",
      expectedScheduleVersion: febRow.schedule_version,
    },
  });
  assert.equal(c27Step2.status, 200);
  assert.equal(db.prepare("SELECT due_date FROM tasks WHERE id = ?").get(c27Id).due_date, "2027-03-31");
  console.log("PASS C27 monthly anchor preservation 2027-01-31 -> 2027-02-28 -> 2027-03-31");

  // 4. C24 two offline clients complete the same occurrence -> advances once.
  const labProjectId = cli("create", "Schedule Lab", email);
  cli("grant", labProjectId, other);
  const c24Id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO tasks (id, project_id, created_by, title, due_date, recurrence_json, occurrence_id) VALUES (?,?,?,?,?,?,?)",
  ).run(
    c24Id,
    labProjectId,
    ownerId,
    "Weekly standup",
    "2026-12-29",
    JSON.stringify({ frequency: "weekly", mode: "schedule", interval: 1, anchorDate: "2026-12-29" }),
    "occ-c24",
  );
  // Seed C34 task before syncing both clients into Schedule Lab.
  const c34Id = crypto.randomUUID();
  const c34OccId = crypto.randomUUID();
  db.prepare(
    "INSERT INTO tasks (id, project_id, created_by, title, due_date, due_time, due_tz, reminders_json, occurrence_id) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(
    c34Id,
    labProjectId,
    ownerId,
    "Client call",
    today,
    "16:00",
    "UTC",
    JSON.stringify([{ id: "r-c34", kind: "relative", offsetMinutes: 30 }]),
    c34OccId,
  );
  db.prepare(
    "INSERT INTO task_reminder_instances (id, task_id, reminder_id, occurrence_id, schedule_version, fire_at_iso, status) VALUES (?,?,?,?,?,?,?)",
  ).run(crypto.randomUUID(), c34Id, "r-c34", c34OccId, 1, today + "T15:30:00.000Z", "scheduled");

  await owner.reload();
  await selectProject(owner, "Schedule Lab");
  await button(owner, "Edit Weekly standup").waitFor();
  await button(owner, "Edit Client call").waitFor();

  await member.reload();
  await selectProject(member, "Schedule Lab");
  await button(member, "Edit Weekly standup").waitFor();
  await button(member, "Edit Client call").waitFor();

  await owner.context().setOffline(true);
  await member.context().setOffline(true);
  await owner.getByRole("checkbox", { name: /Mark Weekly standup/ }).click();
  await member.getByRole("checkbox", { name: /Mark Weekly standup/ }).click();
  await owner.getByText(/Jan 5, 2027/).waitFor();
  await member.getByText(/Jan 5, 2027/).waitFor();
  await owner.context().setOffline(false);
  await member.context().setOffline(false);
  await focus(owner);
  await focus(member);
  await synced(owner);
  await synced(member);
  assert.equal(db.prepare("SELECT due_date FROM tasks WHERE id = ?").get(c24Id).due_date, "2027-01-05");
  assert.equal(db.prepare("SELECT count(*) AS n FROM task_occurrence_completions WHERE task_id = ?").get(c24Id).n, 1);
  console.log("PASS C24 two offline completions advance weekly occurrence once");

  // 5. C34 offline completion vs reschedule pauses reminders until explicitly resolved.
  await member.context().setOffline(true);
  await member.getByRole("checkbox", { name: /Mark Client call/ }).click();
  await button(member, "Edit Client call").waitFor({ state: "detached" });

  await button(owner, "Edit Client call").click();
  dialog = owner.getByRole("dialog", { name: "Task details" });
  await dialog.getByLabel("Date, time and repeat").click();
  await owner.getByRole("button", { name: /^Tomorrow/ }).click();
  await owner.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await synced(owner);

  await member.context().setOffline(false);
  await focus(member);
  await member.getByText("Schedule conflict", { exact: true }).waitFor();
  assert.equal(db.prepare("SELECT reminders_paused, completed FROM tasks WHERE id = ?").get(c34Id).reminders_paused, 1);
  assert.equal(db.prepare("SELECT reminders_paused, completed FROM tasks WHERE id = ?").get(c34Id).completed, 0);
  const pausedStatuses = db.prepare("SELECT status FROM task_reminder_instances WHERE task_id = ? AND status = 'paused'").all(c34Id);
  assert(pausedStatuses.length >= 1);

  await button(member, "Keep server schedule").click();
  await member.getByText("Schedule conflict", { exact: true }).waitFor({ state: "detached" });
  await synced(member);
  assert.equal(db.prepare("SELECT reminders_paused FROM tasks WHERE id = ?").get(c34Id).reminders_paused, 0);
  const scheduledStatuses = db.prepare("SELECT status FROM task_reminder_instances WHERE task_id = ? AND status = 'scheduled'").all(c34Id);
  assert(scheduledStatuses.length >= 1);
  console.log("PASS C34 completion vs reschedule pauses reminders and restores on resolve");
}

async function checkViewsAndSubtasks(owner, member) {
  const other = "other@example.test";
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const call = (page, resource, data) => page.evaluate(async ({ resource, data }) => {
    const response = await fetch("/api/workspace/" + resource, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, { resource, data });
  const account = page => page.evaluate(async () => (await fetch("/api/inbox/scope")).json());
  const selectDisplayGroup = async (page, labelPattern) => {
    await button(page, "Display").click();
    const displayDialog = page.getByRole("dialog", { name: "Display options" });
    await displayDialog.waitFor();
    await displayDialog.getByRole("radio", { name: labelPattern }).click();
    await displayDialog.waitFor({ state: "detached" });
    await synced(page);
  };
  const selectLayoutTab = async (page, name) => {
    const tab = page.getByRole("tab", { name, exact: true });
    await tab.click();
    await page.waitForFunction(label => {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      const target = tabs.find(el => el.textContent?.trim() === label);
      return target?.getAttribute("aria-selected") === "true";
    }, name);
    await synced(page);
  };
  const selectCalendarSpan = async (page, span) => {
    const btn = page.getByRole("group", { name: "Calendar range" }).getByRole("button", { name: new RegExp("^" + span + "$", "i") });
    await btn.click();
    await btn.and(page.locator('[aria-pressed="true"]')).waitFor();
    await synced(page);
  };

  const ownerId = db.prepare('SELECT id FROM "user" WHERE email = ?').get(email).id;
  const ownerInboxId = db.prepare("SELECT id FROM projects WHERE owner_id = ? AND kind = 'inbox'").get(ownerId).id;
  const today = localIsoDate(0);
  const blockDeadline = localIsoDate(7);

  const ownerPhone = await client(390);
  try {
    await ownerPhone.goto(origin);
    await submit(ownerPhone, email, "Sign in");

    // 1. Four-level collapsible subtasks + server invariants + 390/320 px phone focused branch.
    await button(owner, "Add project").click();
    let dialog = owner.getByRole("dialog", { name: "New project" });
    await dialog.getByLabel("Project name", { exact: true }).fill("Hierarchy");
    await dialog.getByRole("button", { name: "Create project", exact: true }).click();
    await owner.getByRole("heading", { name: "Hierarchy", exact: true }).waitFor();
    await synced(owner);

    await owner.getByLabel("Task capture").fill("Root goal");
    await button(owner, "Add task").click();
    await button(owner, "Edit Root goal").waitFor();
    await synced(owner);

    await button(owner, "Edit Root goal").click();
    dialog = owner.getByRole("dialog", { name: "Task details" });
    await dialog.waitFor();
    await dialog.getByText("Level 1 of 4", { exact: true }).waitFor();
    await dialog.getByLabel("New subtask title", { exact: true }).fill("Phase two");
    await dialog.getByRole("button", { name: "Add subtask", exact: true }).click();
    await dialog.getByRole("button", { name: "Open subtask Phase two", exact: true }).click();

    await dialog.getByText("Level 2 of 4", { exact: true }).waitFor();
    await dialog.getByLabel("New subtask title", { exact: true }).fill("Step three");
    await dialog.getByRole("button", { name: "Add subtask", exact: true }).click();
    await dialog.getByRole("button", { name: "Open subtask Step three", exact: true }).click();

    await dialog.getByText("Level 3 of 4", { exact: true }).waitFor();
    await dialog.getByLabel("New subtask title", { exact: true }).fill("Leaf four");
    await dialog.getByRole("button", { name: "Add subtask", exact: true }).click();
    await dialog.getByRole("button", { name: "Open subtask Leaf four", exact: true }).click();

    await dialog.getByText("Level 4 of 4", { exact: true }).waitFor();
    await dialog.getByText("Maximum subtask depth reached (4 levels).", { exact: true }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Add subtask", exact: true }).count(), 0);
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);

    const hierarchyProjectId = db.prepare("SELECT id FROM projects WHERE owner_id = ? AND name = 'Hierarchy'").get(ownerId).id;
    const hierarchyGrantId = db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(hierarchyProjectId, ownerId).grant_id;
    const rootId = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = 'Root goal'").get(hierarchyProjectId).id;
    const stepThreeId = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = 'Step three'").get(hierarchyProjectId).id;
    const leafFourId = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = 'Leaf four'").get(hierarchyProjectId).id;
    const inboxTaskId = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND deleted = 0 LIMIT 1").get(ownerInboxId).id;
    const hierarchyScope = { ...(await account(owner)), projectId: hierarchyProjectId, grantId: hierarchyGrantId };

    // Server invariants: reject Level 5 child, cross-project parent, and cycle.
    const depth5Result = await call(owner, "operations", {
      scope: hierarchyScope,
      operation: {
        id: crypto.randomUUID(),
        kind: "task.create",
        taskId: crypto.randomUUID(),
        projectId: hierarchyProjectId,
        parentId: leafFourId,
        title: "Illegal level five",
      },
    });
    assert.equal(depth5Result.status, 400);

    const crossProjectResult = await call(owner, "operations", {
      scope: hierarchyScope,
      operation: {
        id: crypto.randomUUID(),
        kind: "task.update",
        taskId: rootId,
        projectId: hierarchyProjectId,
        parentId: { value: inboxTaskId, baseVersion: 1 },
      },
    });
    assert.equal(crossProjectResult.status, 400);

    const cycleResult = await call(owner, "operations", {
      scope: hierarchyScope,
      operation: {
        id: crypto.randomUUID(),
        kind: "task.update",
        taskId: rootId,
        projectId: hierarchyProjectId,
        parentId: { value: stepThreeId, baseVersion: 1 },
      },
    });
    assert.equal(cycleResult.status, 400);

    // Desktop List view collapse and expand.
    await owner.getByRole("button", { name: "Collapse subtasks for Phase two", exact: true }).click();
    await button(owner, "Edit Step three").waitFor({ state: "detached" });
    await owner.getByRole("button", { name: "Expand subtasks for Phase two", exact: true }).click();
    await button(owner, "Edit Step three").waitFor();

    // Phone (390 px and 320 px) focused branch drill-in.
    await ownerPhone.reload();
    await selectProject(ownerPhone, "Hierarchy");
    await fits(ownerPhone);
    const phaseTwoRow = button(ownerPhone, "Edit Phase two").locator("..");
    await phaseTwoRow.getByRole("button", { name: "Focus branch", exact: true }).click();
    const branchNav = ownerPhone.getByRole("navigation", { name: "Focused branch path" });
    await branchNav.waitFor();
    await branchNav.getByRole("button", { name: "All tasks", exact: true }).waitFor();
    await branchNav.getByRole("button", { name: "Phase two", exact: true }).waitFor();
    await ownerPhone.locator("main").getByText("Level 2 of 4", { exact: true }).first().waitFor();
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 320, height: 700 });
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 390, height: 844 });
    await branchNav.getByRole("button", { name: "All tasks", exact: true }).click();
    await button(ownerPhone, "Edit Root goal").waitFor();
    console.log("PASS 4-level subtasks, depth/cross-project/cycle invariants, collapse and phone focused branch");

    // 2. Live Board + grouping without moving + label privacy + phone swipe & preserved group.
    const boardTeamId = cli("create", "Board Team", email);
    cli("grant", boardTeamId, other);

    await owner.reload();
    await selectProject(owner, "Board Team");

    await owner.getByLabel("New task", { exact: true }).fill("Alpha board");
    await button(owner, "Add task").click();
    await button(owner, "Edit Alpha board").waitFor();
    await synced(owner);

    await button(owner, "Edit Alpha board").click();
    dialog = owner.getByRole("dialog", { name: "Task details" });
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Priority 1 (highest)", exact: true }).click();
    await dialog.getByRole("button", { name: "deep-work", exact: true }).click();
    await dialog.getByLabel("New subtask title", { exact: true }).fill("Subtask card");
    await dialog.getByRole("button", { name: "Add subtask", exact: true }).click();
    await dialog.getByRole("button", { name: "Open subtask Subtask card", exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);

    await owner.getByLabel("New task", { exact: true }).fill("Beta board");
    await button(owner, "Add task").click();
    await button(owner, "Edit Beta board").waitFor();
    await synced(owner);

    await button(owner, "Add label").click();
    dialog = owner.getByRole("dialog", { name: "New label" });
    await dialog.getByLabel("Label name", { exact: true }).fill("board-shared");
    await dialog.getByRole("radio", { name: /Shared with Board Team/ }).click();
    await dialog.getByRole("button", { name: "Create label", exact: true }).click();
    await owner.locator("aside").getByRole("button", { name: /board-shared/ }).waitFor();
    await synced(owner);

    await button(owner, "Edit Beta board").click();
    dialog = owner.getByRole("dialog", { name: "Task details" });
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Priority 3 (medium)", exact: true }).click();
    await dialog.getByRole("button", { name: "board-shared", exact: true }).click();
    await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);

    const alphaBefore = db.prepare("SELECT project_id FROM tasks WHERE project_id = ? AND title = 'Alpha board'").get(boardTeamId).project_id;
    const betaBefore = db.prepare("SELECT project_id FROM tasks WHERE project_id = ? AND title = 'Beta board'").get(boardTeamId).project_id;
    assert.equal(alphaBefore, boardTeamId);
    assert.equal(betaBefore, boardTeamId);

    await selectLayoutTab(owner, "Board");
    await selectDisplayGroup(owner, /^Domain label/);
    await owner.getByRole("region", { name: "deep-work", exact: true }).waitFor();
    await owner.getByRole("region", { name: "board-shared", exact: true }).waitFor();
    assert.equal(db.prepare("SELECT project_id FROM tasks WHERE project_id = ? AND title = 'Alpha board'").get(boardTeamId).project_id, alphaBefore);
    assert.equal(db.prepare("SELECT project_id FROM tasks WHERE project_id = ? AND title = 'Beta board'").get(boardTeamId).project_id, betaBefore);

    // Collaborator sees shared label column but never owner's personal label column.
    await member.reload();
    await selectProject(member, "Board Team");
    await selectLayoutTab(member, "Board");
    await selectDisplayGroup(member, /^Domain label/);
    await member.getByRole("region", { name: "board-shared", exact: true }).waitFor();
    assert.equal(await member.getByText("deep-work").count(), 0);
    await fits(member);

    // Owner groups by Priority and checks collapsible subtask inside Alpha board card.
    await selectDisplayGroup(owner, /^Priority/);
    await owner.getByRole("region", { name: "Priority 1", exact: true }).waitFor();
    await owner.getByRole("region", { name: "Priority 3", exact: true }).waitFor();
    await owner.getByRole("button", { name: "Collapse subtasks for Alpha board", exact: true }).click();
    await button(owner, "Edit Subtask card").waitFor({ state: "detached" });
    await owner.getByRole("button", { name: "Expand subtasks for Alpha board", exact: true }).click();
    await button(owner, "Edit Subtask card").waitFor();
    await fits(owner);

    // Phone (390 px, hasTouch: true) single group counter, horizontal swipe, jump pill persistence.
    await ownerPhone.reload();
    await selectProject(ownerPhone, "Board Team");
    const swipeSurface = ownerPhone.locator(".touch-pan-y");
    await swipeSurface.waitFor();
    const waitCounterMatches = (pattern) => ownerPhone.waitForFunction((source) => {
      const p = document.querySelector(".touch-pan-y p");
      if (!p) return false;
      const text = Array.from(p.childNodes).map(node => {
        if (node.nodeType === Node.ELEMENT_NODE && node.shadowRoot) {
          return Array.from(node.shadowRoot.querySelectorAll(".digit__num:not([inert])")).map(d => d.textContent).join("");
        }
        return node.textContent || "";
      }).join(" ").replace(/\s+/g, " ").trim();
      return new RegExp(source).test(text);
    }, pattern);
    await waitCounterMatches("^1 of \\d+$");
    const boardGroupBar = ownerPhone.getByRole("group", { name: "Board groups" });
    const box = await swipeSurface.boundingBox();
    assert(box);
    const cdp = await ownerPhone.context().newCDPSession(ownerPhone);
    const startX = Math.round(box.x + box.width * 0.8);
    const endX = Math.round(box.x + box.width * 0.2);
    const touchY = Math.round(box.y + Math.min(box.height * 0.4, 140));
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: startX, y: touchY, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: Math.round((startX + endX) / 2), y: touchY, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: endX, y: touchY, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
    await boardGroupBar.getByRole("button").nth(1).and(ownerPhone.locator('[aria-pressed="true"]')).waitFor();
    await waitCounterMatches("^2 of \\d+$");
    const priority1Pill = boardGroupBar.getByRole("button", { name: /^Priority 1/ });
    await priority1Pill.click();
    await priority1Pill.and(ownerPhone.locator('[aria-pressed="true"]')).waitFor();
    await synced(ownerPhone);
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 320, height: 700 });
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 390, height: 844 });
    await selectProject(ownerPhone, "Inbox");
    await selectProject(ownerPhone, "Board Team");
    await ownerPhone.getByRole("group", { name: "Board groups" }).getByRole("button", { name: /^Priority 1/, pressed: true }).waitFor();
    console.log("PASS live Board grouping, label privacy, collapsible subtasks, phone swipe and preserved group");

    // 3. Built-in Calendar (Day, Week, Month) + time-blocking over same task records.
    await selectProject(ownerPhone, "Hierarchy");
    await selectLayoutTab(ownerPhone, "Calendar");
    assert.equal(await ownerPhone.getByRole("group", { name: "Calendar range" }).getByRole("button", { name: /^day$/i }).getAttribute("aria-pressed"), "true");
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 320, height: 700 });
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 390, height: 844 });
    await selectCalendarSpan(ownerPhone, "week");
    await fits(ownerPhone);
    await selectCalendarSpan(ownerPhone, "month");
    await fits(ownerPhone);
    await selectCalendarSpan(ownerPhone, "day");
    await fits(ownerPhone);

    await owner.reload();
    await selectProject(owner, "Hierarchy");
    assert.equal(await owner.getByRole("tab", { name: "Calendar", exact: true }).getAttribute("aria-selected"), "true");
    await selectCalendarSpan(owner, "day");
    await fits(owner);
    await selectCalendarSpan(owner, "week");
    await fits(owner);
    await selectCalendarSpan(owner, "month");
    await fits(owner);
    await selectCalendarSpan(owner, "day");
    await fits(owner);

    const blockMeId = crypto.randomUUID();
    db.prepare(
      "INSERT INTO tasks (id, project_id, created_by, title, deadline_date) VALUES (?,?,?,?,?)",
    ).run(blockMeId, hierarchyProjectId, ownerId, "Block me", blockDeadline);
    await focus(owner);

    const unscheduledSection = owner.getByRole("region", { name: "Unscheduled tasks" });
    const blockMeRow = unscheduledSection.locator("li").filter({ hasText: "Block me" });
    await blockMeRow.waitFor();
    await blockMeRow.getByRole("button", { name: "Time-block", exact: true }).click();
    dialog = owner.getByRole("dialog", { name: "Time-block task" });
    await dialog.waitFor();
    await dialog.getByText(new RegExp("Existing deadline \\(" + escapeRe(blockDeadline) + "\\) stays unchanged\\.")).waitFor();
    await dialog.getByRole("button", { name: "10:00", exact: true }).click();
    await dialog.locator("#timeblock-duration-picker").click();
    await owner.getByRole("button", { name: "45m", exact: true }).click();
    await owner.getByRole("button", { name: "Done", exact: true }).click();
    await dialog.getByRole("button", { name: "Save time block", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);

    const blockedRow = db.prepare("SELECT id, due_date, due_time, duration_minutes, deadline_date FROM tasks WHERE title = 'Block me' AND project_id = ?").get(hierarchyProjectId);
    assert.equal(blockedRow.id, blockMeId);
    assert.equal(blockedRow.due_date, today);
    assert.equal(blockedRow.due_time, "10:00");
    assert.equal(blockedRow.duration_minutes, 45);
    assert.equal(blockedRow.deadline_date, blockDeadline);
    await owner.getByText("10:00 to 10:45", { exact: true }).waitFor();

    await selectLayoutTab(owner, "List");
    await button(owner, "Edit Block me").waitFor();
    await owner.locator("main").getByText(/10:00/).first().waitFor();
    await owner.locator("main").getByText("45m", { exact: true }).first().waitFor();

    await selectLayoutTab(owner, "Board");
    const blockMeCard = button(owner, "Edit Block me").locator("..").locator("..").locator("..");
    await blockMeCard.waitFor();
    await blockMeCard.getByText(/10:00/).waitFor();
    await blockMeCard.getByText("45m", { exact: true }).waitFor();
    console.log("PASS Calendar Day/Week/Month, phone default Day, time-blocking over same task and deadline preservation");

    // 4. Remembered layout per view + reload persistence.
    await selectProject(owner, "Board Team");
    assert.equal(await owner.getByRole("tab", { name: "Board", exact: true }).getAttribute("aria-selected"), "true");
    await selectDisplayGroup(owner, /^Priority/);

    await selectView(owner, "Today");
    await selectLayoutTab(owner, "Calendar");

    await selectProject(owner, "Inbox");
    await selectLayoutTab(owner, "List");
    await selectDisplayGroup(owner, /^Section/);
    await synced(owner);

    await owner.reload();
    await owner.getByRole("heading", { name: "Today", exact: true }).waitFor();
    await synced(owner);
    assert.equal(await owner.getByRole("tab", { name: "Calendar", exact: true }).getAttribute("aria-selected"), "true");

    await selectProject(owner, "Board Team");
    assert.equal(await owner.getByRole("tab", { name: "Board", exact: true }).getAttribute("aria-selected"), "true");
    await owner.getByText("Grouped by priority", { exact: true }).waitFor();

    await selectProject(owner, "Inbox");
    assert.equal(await owner.getByRole("tab", { name: "List", exact: true }).getAttribute("aria-selected"), "true");
    await fits(owner);
    await noVisibleAlerts(owner);
    console.log("PASS remembered layout and grouping per view across reload");
  } finally {
    await ownerPhone.context().close();
  }
}

async function checkTableAndFocus(owner, member) {
  const cli = (...args) => execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();
  const selectLayoutTab = async (page, name) => {
    const tab = page.getByRole("tab", { name, exact: true });
    await tab.click();
    await page.waitForFunction(label => {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      const target = tabs.find(el => el.textContent?.trim() === label);
      return target?.getAttribute("aria-selected") === "true";
    }, name);
    await synced(page);
  };
  const selectDisplayGroup = async (page, labelPattern) => {
    await button(page, "Display").click();
    const displayDialog = page.getByRole("dialog", { name: "Display options" });
    await displayDialog.waitFor();
    await displayDialog.getByRole("radio", { name: labelPattern }).click();
    await displayDialog.waitFor({ state: "detached" });
    await synced(page);
  };
  const readFocusClock = async page => page.evaluate(() => {
    const el = document.querySelector('[data-testid="focus-clock"]');
    if (!el) return null;
    const parts = [];
    const walk = node => {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || "");
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.shadowRoot) {
          for (const digit of node.shadowRoot.querySelectorAll(".digit__num:not([inert])")) {
            parts.push(digit.textContent || "");
          }
        } else {
          for (const child of node.childNodes) walk(child);
        }
      }
    };
    walk(el);
    return parts.join("").replace(/\s+/g, "").trim();
  });
  const parseClockSeconds = text => {
    if (!text) return null;
    const segments = text.split(":").map(Number);
    if (segments.some(n => !Number.isFinite(n))) return null;
    if (segments.length === 2) return segments[0] * 60 + segments[1];
    if (segments.length === 3) return segments[0] * 3600 + segments[1] * 60 + segments[2];
    return null;
  };
  const waitHistoryCount = (page, count) => page.waitForFunction(expected => {
    const btn = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("History ("));
    if (!btn) return false;
    const parts = [];
    const walk = node => {
      if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent || "");
      else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.shadowRoot) {
          for (const d of node.shadowRoot.querySelectorAll(".digit__num:not([inert])")) parts.push(d.textContent || "");
        } else {
          for (const c of node.childNodes) walk(c);
        }
      }
    };
    walk(btn);
    return parts.join("").replace(/\s+/g, "").includes(`History(${expected})`);
  }, count);
  const waitFullySynced = page => page.waitForFunction(() =>
    Array.from(document.querySelectorAll('main [role="status"]')).some(
      el => el.textContent?.trim() === "Saved to server",
    ),
  );

  const ownerId = db.prepare('SELECT id FROM "user" WHERE email = ?').get(email).id;
  const memberId = db.prepare('SELECT id FROM "user" WHERE email = ?').get("other@example.test").id;
  const ownerPhone = await client(390);
  try {
    await ownerPhone.goto(origin);
    await submit(ownerPhone, email, "Sign in");

    // 1. Live Table view with pinned title, selectable columns, regrouping, cross-view edits, keyboard navigation, and phone detail sheet.
    await owner.reload();
    await selectProject(owner, "Board Team");
    await selectLayoutTab(owner, "Table");
    await owner.getByRole("columnheader", { name: "Task", exact: true }).waitFor();

    // Toggle optional columns (Deadline and Section) and confirm persistence across reload.
    await owner.locator("button", { hasText: "Columns (" }).click();
    let dialog = owner.getByRole("dialog", { name: "Table columns" });
    await dialog.waitFor();
    await dialog.getByRole("checkbox", { name: /Deadline/ }).click();
    await dialog.getByRole("checkbox", { name: /Section/ }).click();
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);
    await owner.getByRole("columnheader", { name: "Deadline", exact: true }).waitFor();
    await owner.getByRole("columnheader", { name: "Section", exact: true }).waitFor();

    await owner.reload();
    await selectProject(owner, "Board Team");
    assert.equal(await owner.getByRole("tab", { name: "Table", exact: true }).getAttribute("aria-selected"), "true");
    await owner.getByRole("columnheader", { name: "Deadline", exact: true }).waitFor();
    await owner.getByRole("columnheader", { name: "Section", exact: true }).waitFor();

    // Regrouping by label and priority does not move tasks across projects.
    const boardTeamId = db.prepare("SELECT id FROM projects WHERE owner_id = ? AND name = 'Board Team'").get(ownerId).id;
    const alphaBefore = db.prepare("SELECT id, project_id FROM tasks WHERE project_id = ? AND title = 'Alpha board'").get(boardTeamId);
    await selectDisplayGroup(owner, /^Domain label/);
    await owner.locator('th[scope="colgroup"]', { hasText: /^deep-work/ }).waitFor();
    await selectDisplayGroup(owner, /^Priority/);
    await owner.locator('th[scope="colgroup"]', { hasText: /^Priority 1/ }).waitFor();
    assert.equal(db.prepare("SELECT project_id FROM tasks WHERE id = ?").get(alphaBefore.id).project_id, boardTeamId);

    // Edit task from Table view and confirm update across Table, List, Board, and Calendar over the same ID.
    await button(owner, "Edit Beta board").click();
    dialog = owner.getByRole("dialog", { name: "Task details" });
    await dialog.waitFor();
    await dialog.getByLabel("Title", { exact: true }).fill("Beta renamed");
    await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await synced(owner);
    const betaRenamedRow = db.prepare("SELECT id FROM tasks WHERE project_id = ? AND title = 'Beta renamed'").get(boardTeamId);
    assert(betaRenamedRow);
    await owner.getByText("Beta renamed", { exact: true }).waitFor();

    await selectLayoutTab(owner, "List");
    await button(owner, "Edit Beta renamed").waitFor();
    await selectLayoutTab(owner, "Board");
    await button(owner, "Edit Beta renamed").waitFor();
    await selectLayoutTab(owner, "Calendar");
    await owner.getByText("Beta renamed", { exact: true }).waitFor();
    await selectLayoutTab(owner, "Table");
    await owner.getByText("Beta renamed", { exact: true }).waitFor();

    // Keyboard navigation: ArrowDown and Enter open row detail sheet.
    const rows = owner.locator('[data-table-task-row="true"]');
    await rows.nth(0).focus();
    await owner.keyboard.press("ArrowDown");
    await owner.keyboard.press("Enter");
    dialog = owner.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
    await dialog.waitFor({ state: "detached" });

    // Phone Table view at 390 px and 320 px with no page overflow and bottom detail sheet.
    await ownerPhone.reload();
    await selectProject(ownerPhone, "Board Team");
    assert.equal(await ownerPhone.getByRole("tab", { name: "Table", exact: true }).getAttribute("aria-selected"), "true");
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 320, height: 700 });
    await fits(ownerPhone);
    await ownerPhone.setViewportSize({ width: 390, height: 844 });
    await ownerPhone.getByRole("button", { name: "Open details for Beta renamed", exact: true }).click();
    dialog = ownerPhone.getByRole("dialog");
    await dialog.waitFor();
    await ownerPhone.locator('[data-slot="responsive-dialog-sheet"]').waitFor();
    await dialog.getByRole("button", { name: "Edit task", exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Start focus", exact: true }).waitFor();
    console.log("PASS live Table view, pinned title, persisted columns, regrouping, cross-view edits, keyboard nav and phone bottom sheet");

    // 2. Focus Timer & Stopwatch continuity across reloads and offline gaps.
    await dialog.getByRole("button", { name: "Start focus", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await ownerPhone.locator('[data-testid="focus-clock"]').waitFor();
    await button(ownerPhone, "Start timer").click();
    await ownerPhone.getByText("Running", { exact: true }).waitFor();
    await ownerPhone.waitForTimeout(2300);

    // Reload while running and confirm countdown kept progressing without resetting to 25:00.
    await ownerPhone.reload();
    await ownerPhone.locator('[data-testid="focus-clock"]').waitFor();
    await ownerPhone.waitForFunction(() => {
      const el = document.querySelector('[data-testid="focus-clock"]');
      if (!el) return false;
      const parts = [];
      const walk = node => {
        if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent || "");
        else if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.shadowRoot) {
            for (const d of node.shadowRoot.querySelectorAll(".digit__num:not([inert])")) parts.push(d.textContent || "");
          } else {
            for (const c of node.childNodes) walk(c);
          }
        }
      };
      walk(el);
      const t = parts.join("").replace(/\s+/g, "");
      const m = t.match(/^(\d+):(\d+)$/);
      return Boolean(m) && Number(m[1]) * 60 + Number(m[2]) <= 1498;
    });
    const runningClockText = await readFocusClock(ownerPhone);
    const runningSec = parseClockSeconds(runningClockText);
    assert(runningSec !== null && runningSec <= 1498, `Expected running countdown <= 1498s, got ${runningClockText}`);

    // Pause, reload, and confirm paused clock remains frozen.
    await button(ownerPhone, "Pause timer").click();
    await ownerPhone.getByText("Paused", { exact: true }).waitFor();
    await ownerPhone.waitForTimeout(350);
    const pausedClockText = await readFocusClock(ownerPhone);
    await ownerPhone.reload();
    await ownerPhone.locator('[data-testid="focus-clock"]').waitFor();
    await ownerPhone.getByText("Paused", { exact: true }).waitFor();
    await ownerPhone.waitForTimeout(1200);
    assert.equal(await readFocusClock(ownerPhone), pausedClockText);

    // Resume, go offline, wait, save session offline, then reconnect and confirm SQLite sync.
    await button(ownerPhone, "Resume timer").click();
    await ownerPhone.context().setOffline(true);
    await ownerPhone.getByRole("status").filter({ hasText: /Offline/ }).waitFor();
    await ownerPhone.waitForTimeout(1500);
    await button(ownerPhone, "Save session").click();
    await ownerPhone.getByText("Saved privately to session history.", { exact: true }).waitFor();
    await waitHistoryCount(ownerPhone, 1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM focus_sessions WHERE owner_id = ?").get(ownerId).n, 0);

    await ownerPhone.context().setOffline(false);
    await waitFullySynced(ownerPhone);
    const countdownRow = db.prepare("SELECT owner_id, task_id, project_id, mode, planned_seconds, duration_seconds FROM focus_sessions WHERE owner_id = ? AND mode = 'countdown'").get(ownerId);
    assert(countdownRow);
    assert.equal(countdownRow.owner_id, ownerId);
    assert.equal(countdownRow.planned_seconds, 1500);
    assert(countdownRow.duration_seconds >= 2);

    // Stopwatch flow.
    await ownerPhone.getByRole("tab", { name: "Stopwatch", exact: true }).click();
    await button(ownerPhone, "Start stopwatch").waitFor();
    await button(ownerPhone, "Start stopwatch").click();
    await ownerPhone.getByText("Running", { exact: true }).waitFor();
    await ownerPhone.waitForTimeout(1600);
    await button(ownerPhone, "Save session").click();
    await waitHistoryCount(ownerPhone, 2);
    await waitFullySynced(ownerPhone);
    const stopwatchRow = db.prepare("SELECT mode, planned_seconds, duration_seconds FROM focus_sessions WHERE owner_id = ? AND mode = 'stopwatch'").get(ownerId);
    assert(stopwatchRow);
    assert.equal(stopwatchRow.planned_seconds, null);
    assert(stopwatchRow.duration_seconds >= 1);
    await fits(ownerPhone);
    console.log("PASS Focus timer and stopwatch persistence across reload and offline gap");

    // 3. Collaborator privacy and revocation unlinking.
    const focusTeamId = cli("create", "Focus Team", email);
    cli("grant", focusTeamId, "other@example.test");
    await owner.reload();
    await selectProject(owner, "Focus Team");
    await owner.getByLabel("New task", { exact: true }).fill("Shared focus target");
    await button(owner, "Add task").click();
    await button(owner, "Edit Shared focus target").waitFor();
    await synced(owner);

    await member.reload();
    await selectProject(member, "Focus Team");
    await button(member, "Edit Shared focus target").click();
    dialog = member.getByRole("dialog", { name: "Task details" });
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Start focus", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await member.locator('[data-testid="focus-clock"]').waitFor();
    await member.getByRole("tab", { name: "Stopwatch", exact: true }).click();
    await button(member, "Start stopwatch").waitFor();
    await button(member, "Start stopwatch").click();
    await member.getByText("Running", { exact: true }).waitFor();
    await member.waitForTimeout(1500);
    await button(member, "Save session").click();
    await waitHistoryCount(member, 1);
    await waitFullySynced(member);

    // Verify strict privacy between owner and collaborator.
    await member.getByRole("button", { name: /^Focus history/ }).click();
    dialog = member.getByRole("dialog", { name: "Private focus history" });
    await dialog.waitFor();
    await dialog.getByText("Shared focus target", { exact: true }).waitFor();
    assert.equal(await dialog.getByText("Beta renamed").count(), 0);
    await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
    await dialog.waitFor({ state: "detached" });

    await focus(owner);
    await waitFullySynced(owner);
    await owner.getByRole("button", { name: /^Focus history/ }).click();
    dialog = owner.getByRole("dialog", { name: "Private focus history" });
    await dialog.waitFor();
    await dialog.getByText("Beta renamed", { exact: true }).first().waitFor();
    assert.equal(await dialog.getByText("Shared focus target").count(), 0);
    await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
    await dialog.waitFor({ state: "detached" });

    // Start a second running timer as member, go offline, revoke member, verify trigger unlinks DB row and reconnect clears UI.
    await button(member, "Start stopwatch").click();
    await member.getByText("Running", { exact: true }).waitFor();
    await member.waitForTimeout(1100);
    await member.context().setOffline(true);
    await member.getByRole("status").filter({ hasText: /Offline/ }).waitFor();
    cli("revoke", focusTeamId, "other@example.test");
    const revokedSessionRow = db.prepare("SELECT task_id, project_id FROM focus_sessions WHERE owner_id = ?").get(memberId);
    assert.equal(revokedSessionRow.task_id, null);
    assert.equal(revokedSessionRow.project_id, null);

    await member.context().setOffline(false);
    await focus(member);
    await member.locator('[data-testid="focus-clock"]').waitFor({ state: "detached" });
    await waitFullySynced(member);
    await member.getByRole("button", { name: /^Focus history/ }).click();
    dialog = member.getByRole("dialog", { name: "Private focus history" });
    await dialog.waitFor();
    await dialog.getByText("Unlinked task", { exact: true }).waitFor();
    await dialog.getByText("Private", { exact: true }).first().waitFor();
    assert.equal(await dialog.getByText("Shared focus target").count(), 0);
    assert.equal(await dialog.getByText("Focus Team").count(), 0);
    await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
    await dialog.waitFor({ state: "detached" });
    await noVisibleAlerts(member);
    await noVisibleAlerts(ownerPhone);
    console.log("PASS Focus session privacy and immediate revocation unlinking");
  } finally {
    await ownerPhone.context().close();
  }
}

try {
  for (const migration of ["001-private-inbox", "002-auth", "003-private-links", "004-projects", "005-workspace", "006-scheduling", "007-views-and-subtasks", "008-table-and-focus", "009-attachments", "010-project-sharing", "011-invitation-links", "012-team-workspaces", "013-project-guests"]) {
    db.exec(readFileSync("migrations/" + migration + ".sql", "utf8"));
  }
  await startServer();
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
    await page.getByRole("heading", { name: "Today", exact: true }).waitFor();
    await empty(page);
    await button(page, "Add task").click();
    await page.getByText("Enter a task title before saving.").waitFor();
    await fits(page);
  }
  console.log("PASS invitation, sign-in, empty Today landing and invalid states at 390 and 1440 px");

  await selectProject(desktop, "Inbox");
  await selectProject(phone, "Inbox");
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
  await selectProject(desktop, "Inbox");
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
  await selectProject(phone, "Inbox");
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
  await selectProject(desktop, "Inbox");
  await editor.fill("Original owner draft");
  await button(desktop, "Sign out").click();
  await button(desktop, "Sign in").waitFor();
  await button(tab, "Sign in").waitFor();
  await tab.close();

  await enroll(desktop, "other@example.test");
  await selectProject(desktop, "Inbox");
  assert.equal(await editor.inputValue(), "");
  db.exec("UPDATE session SET expiresAt = '2000-01-01T00:00:00.000Z'");
  await desktop.evaluate(() => window.dispatchEvent(new Event("focus")));
  await button(desktop, "Sign in").waitFor();
  await submit(desktop, email, "Sign in");
  await selectProject(desktop, "Inbox");
  assert.equal(await editor.inputValue(), "Original owner draft");
  await editor.fill("");
  console.log("PASS phone completion, desktop sync, sign-out, expiry and draft isolation");

  await checkPersonalWorkspace(desktop);
  await checkProjects(desktop, phone);
  await checkScheduling(desktop, phone);
  await checkViewsAndSubtasks(desktop, phone);
  await checkTableAndFocus(desktop, phone);
  await checkAttachments(desktop, phone);
  await checkProjectSharing(desktop);
  await checkInviteLinks(desktop);
  await checkTeams(desktop);
  await checkGuests(desktop);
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
