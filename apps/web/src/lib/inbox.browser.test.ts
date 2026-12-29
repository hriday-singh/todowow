// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium, type BrowserContext } from "playwright-core";
import ts from "typescript";
import { expect, it } from "vitest";
import type { InboxScope } from "@todowow/shared";
import { applyInboxOperation, inboxScope, pullInbox } from "../server/inbox";
import type { InboxRemote, openInbox } from "./inbox";

declare global {
  interface Window {
    inbox: Awaited<ReturnType<typeof openInbox>>;
    remote: InboxRemote;
  }
}

// Serve the real client modules in isolated contexts without exposing a test route in Next.
function moduleSource(path: string) {
  return ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

it("recovers an offline save and lost receipt, then brings a second device's completion back", async () => {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
  const dir = mkdtempSync(join(tmpdir(), "todowow-test-"));
  const file = join(dir, "synthetic.sqlite");
  let db = new DatabaseSync(file);
  try {
    db.exec(readFileSync("migrations/001-private-inbox.sql", "utf8"));
    db.exec(readFileSync("migrations/003-private-links.sql", "utf8"));
    const owner = "owner";
    const scope = inboxScope(db, owner);
    const client = moduleSource("src/lib/inbox.ts");
    const shared = moduleSource("../../packages/shared/src/inbox.ts");
    let attempts = 0;
    let actor = owner;
    async function open(context: BrowserContext) {
      const page = await context.newPage();
      await page.route("https://inbox.test/**", route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/") return route.fulfill({ contentType: "text/html", body: `
          <script type="importmap">{"imports":{"@todowow/shared":"/shared.js"}}</script>
          <script type="module">
            import { openInbox } from "/client.js";
            window.remote = { scope, apply, pull };
            window.inbox = await openInbox(${JSON.stringify(scope)});
          </script>` });
        return route.fulfill({ contentType: "text/javascript", body: path === "/client.js" ? client : shared });
      });
      await page.exposeFunction("scope", () => inboxScope(db, actor));
      await page.exposeFunction("apply", (requested: InboxScope, op: unknown) => {
        const receipt = applyInboxOperation(db, actor, requested, op);
        if (++attempts === 1) throw new Error("Lost acknowledgement");
        return receipt;
      });
      await page.exposeFunction("pull", (requested: InboxScope, cursor: string | null) =>
        pullInbox(db, actor, requested, cursor));
      await page.goto("https://inbox.test/");
      await page.waitForFunction(() => Boolean(window.inbox), null, { timeout: 4000 });
      return page;
    }

    const desktop = await browser.newContext();
    const first = await open(desktop);
    await desktop.setOffline(true);
    await expect(first.evaluate(async () => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (value, key) {
        if (this.name === "pending") throw new Error("Out of space");
        return add.call(this, value, key);
      };
      try {
        await window.inbox.create("Should roll back");
      } finally {
        IDBObjectStore.prototype.add = add;
      }
    })).rejects.toThrow("Out of space");
    expect(await first.evaluate(() => window.inbox.list())).toEqual([]);
    await first.evaluate(() => window.inbox.saveDraft("First draft"));
    await desktop.setOffline(false);
    const stale = await open(desktop);
    await desktop.setOffline(true);
    expect(await stale.evaluate(() => window.inbox.draft())).toBe("First draft");
    await first.evaluate(() => window.inbox.saveDraft("Revised draft"));
    await expect(stale.evaluate(() => window.inbox.saveDraft("Stale draft"))).rejects.toThrow("another tab");
    await expect(stale.evaluate(() => window.inbox.create("Stale task"))).rejects.toThrow("another tab");
    await stale.close();
    expect(await first.evaluate(() => window.inbox.draft())).toBe("Revised draft");
    const text = "  Prepare outline 📝\n\n1. Sketch\n2. Review  ";
    const task = await first.evaluate(value => window.inbox.create(value), text);
    await first.close();
    await desktop.setOffline(false);
    const reopened = await open(desktop);
    expect(await reopened.evaluate(() => window.inbox.list())).toEqual([{ ...task, text }]);
    expect(await reopened.evaluate(() => window.inbox.draft())).toBeUndefined();
    const sync = () => reopened.evaluate(() => window.inbox.sync(window.remote));
    actor = "different";
    await expect(sync()).rejects.toThrow("Inbox changed");
    expect(attempts).toBe(0);
    actor = owner;
    await expect(sync()).rejects.toThrow("Lost acknowledgement");
    db.close();
    db = new DatabaseSync(file);
    await sync();
    expect(attempts).toBe(2);
    expect(db.prepare("SELECT COUNT(*) AS n FROM inbox_receipts").get()?.n).toBe(1);

    const phone = await open(await browser.newContext({ viewport: { width: 390, height: 844 } }));
    await phone.evaluate(() => window.inbox.sync(window.remote));
    expect(await phone.evaluate(() => window.inbox.list())).toEqual([task]);
    await phone.evaluate(id => window.inbox.complete(id), task.id);
    await phone.evaluate(() => window.inbox.sync(window.remote));
    await sync();
    expect(await reopened.evaluate(() => window.inbox.list())).toEqual([{ ...task, completed: true }]);
    expect(attempts).toBe(3);

    // A delayed pull must not undo completion queued while it was in flight.
    const second = await phone.evaluate(() => window.inbox.create("Second task"));
    await phone.evaluate(async id => {
      const remote = window.remote;
      await window.inbox.sync({
        ...remote,
        async pull(scope, cursor) {
          const stale = await remote.pull(scope, cursor);
          await window.inbox.complete(id);
          return stale;
        },
      });
    }, second.id);
    expect(await phone.evaluate(() => window.inbox.list())).toContainEqual({ ...second, completed: true });
    await phone.evaluate(() => window.inbox.sync(window.remote));
    await sync();
    expect(await reopened.evaluate(() => window.inbox.list())).toContainEqual({ ...second, completed: true });
  } finally {
    db.close();
    await browser.close();
    rmSync(dir, { recursive: true });
  }
}, 30_000);
