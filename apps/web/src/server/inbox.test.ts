// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { applyInboxOperation, inboxScope, pullInbox } from "./inbox";

let db: DatabaseSync;
const owner = "owner";
const create = () => ({
  id: crypto.randomUUID(), taskId: crypto.randomUUID(), kind: "create", text: "Review notes",
});

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/001-private-inbox.sql", "utf8"));
  db.exec(readFileSync("migrations/003-private-links.sql", "utf8"));
});
afterEach(() => db.close());

it("binds each receipt to one actor and exact input, including after a restore", () => {
  const scope = inboxScope(db, owner);
  const op = create();
  const apply = (input: unknown) => applyInboxOperation(db, owner, scope, input);
  expect(apply(op)).toBe(op.id);
  expect(apply({ ...op })).toBe(op.id);
  expect(() => apply({ ...op, text: "Other" })).toThrow("reused");
  expect(() => apply({ ...op, id: crypto.randomUUID() })).toThrow();
  expect(pullInbox(db, owner, scope, null).tasks).toHaveLength(1);
  db.exec("UPDATE sync_state SET generation = 'new'");
  expect(() => apply(op)).toThrow("Inbox changed");
  expect(() => pullInbox(db, owner, scope, null)).toThrow("Inbox changed");
});

it("isolates task IDs, operations, changes and cursors by account", () => {
  const scope = inboxScope(db, owner);
  const other = inboxScope(db, "other");
  const op = create();
  applyInboxOperation(db, owner, scope, op);
  const { cursor } = pullInbox(db, owner, scope, null);
  expect(() => inboxScope(db, "")).toThrow("Sign in");
  expect(() => applyInboxOperation(db, "other", scope, op)).toThrow("Inbox changed");
  expect(() => pullInbox(db, "other", scope, null)).toThrow("Inbox changed");
  expect(() => pullInbox(db, "other", other, cursor)).toThrow("Invalid cursor");
  expect(() => applyInboxOperation(db, "other", other, {
    kind: "complete", id: crypto.randomUUID(), taskId: op.taskId,
  })).toThrow("unavailable");
  expect(pullInbox(db, "other", other, null)).toEqual({ tasks: [], cursor: null, more: false });
  applyInboxOperation(db, "other", other, { ...op, text: "Separate" });
  expect(pullInbox(db, owner, scope, null).tasks[0].text).toBe(op.text);
});

it("rejects malformed or project-bound writes and rolls back if a receipt fails", () => {
  const scope = inboxScope(db, owner);
  const apply = (input: unknown) => applyInboxOperation(db, owner, scope, input);
  const op = create();
  for (const invalid of [null, { ...op, id: 1 }, { ...op, projectId: "team" },
    { ...op, text: "  " }, { ...op, text: "x".repeat(65537) }, { ...op, text: "a\0b" },
    { ...op, text: "\ud800" }]) {
    expect(() => apply(invalid)).toThrow("Invalid");
  }
  db.exec(`CREATE TRIGGER fail BEFORE INSERT ON inbox_receipts
           BEGIN SELECT RAISE(ABORT, 'receipt failed'); END`);
  expect(() => apply(op)).toThrow("receipt failed");
  expect(db.prepare("SELECT * FROM inbox_tasks").get()).toBeUndefined();
  db.exec("DROP TRIGGER fail");
  expect(apply(op)).toBe(op.id);
});

it("keeps structured links on the author's account through retry and completion", () => {
  const scope = inboxScope(db, owner);
  const op = { ...create(), privateUrls: ["https://example.test/docs?a=1&b=2"] };
  for (const bad of [["file:///test"], ["https://"], [null], [], ["https://example.test/\n"]]) {
    expect(() => applyInboxOperation(db, owner, scope, { ...op, privateUrls: bad })).toThrow("Invalid");
  }
  applyInboxOperation(db, owner, scope, op);
  applyInboxOperation(db, owner, scope, op);
  applyInboxOperation(db, owner, scope, { kind: "complete", id: crypto.randomUUID(), taskId: op.taskId });
  expect(pullInbox(db, owner, scope, null).tasks.at(-1)?.privateUrls).toEqual(op.privateUrls);
  const other = inboxScope(db, "other");
  applyInboxOperation(db, "other", other, { ...create(), taskId: op.taskId });
  expect(pullInbox(db, "other", other, null).tasks[0]).not.toHaveProperty("privateUrls");
});

it("paginates changes and publishes one completion for two independent devices", () => {
  const scope = inboxScope(db, owner);
  const ops = Array.from({ length: 51 }, create);
  for (const op of ops) applyInboxOperation(db, owner, scope, op);
  const first = pullInbox(db, owner, scope, null);
  expect(first.more).toBe(true);
  expect(first.tasks).toHaveLength(50);
  const next = pullInbox(db, owner, scope, first.cursor);
  expect(next.more).toBe(false);
  expect(next.tasks.map(t => t.id)).toEqual([ops[50].taskId]);
  for (let i = 0; i < 2; i++) {
    applyInboxOperation(db, owner, scope, {
      kind: "complete", id: crypto.randomUUID(), taskId: ops[0].taskId,
    });
  }
  expect(pullInbox(db, owner, scope, next.cursor).tasks).toEqual([
    { id: ops[0].taskId, text: ops[0].text, completed: true },
  ]);
});
