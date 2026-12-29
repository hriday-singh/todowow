import type { DatabaseSync } from "node:sqlite";
import { validInboxText, validPrivateUrls, type InboxOperation, type InboxPage, type InboxScope } from "@todowow/shared";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function parseOperation(input: unknown): InboxOperation {
  if (!input || typeof input !== "object") throw new Error("Invalid operation");
  const { id, taskId, kind, text, privateUrls } = input as Record<string, unknown>;
  if (typeof id !== "string" || !uuid.test(id) || typeof taskId !== "string" || !uuid.test(taskId)) {
    throw new Error("Invalid ID");
  }
  const count = Object.keys(input).length;
  if (kind === "create" && count === 4 && validInboxText(text)) return { id, taskId, kind, text };
  if (kind === "create" && count === 5 && validInboxText(text) && validPrivateUrls(privateUrls, text)) {
    return { id, taskId, kind, text, privateUrls };
  }
  if (kind === "complete" && count === 3) return { id, taskId, kind };
  throw new Error("Invalid operation");
}

// The caller must supply the authenticated identity independently of the client scope.
export function inboxScope(db: DatabaseSync, actor: string): InboxScope {
  if (!actor) throw new Error("Sign in required");
  const row = db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get();
  if (!row) throw new Error("Missing generation");
  return { ownerId: actor, generation: String(row.generation) };
}

function checkScope(db: DatabaseSync, actor: string, scope: InboxScope) {
  const current = inboxScope(db, actor);
  if (scope.ownerId !== current.ownerId || scope.generation !== current.generation) {
    throw new Error("Inbox changed");
  }
}

export function applyInboxOperation(db: DatabaseSync, actor: string, scope: InboxScope, input: unknown) {
  const op = parseOperation(input);
  const request = JSON.stringify(op);
  db.exec("BEGIN IMMEDIATE");
  try {
    checkScope(db, actor, scope);
    const receipt = db.prepare(
      "SELECT request FROM inbox_receipts WHERE owner_id = ? AND operation_id = ?"
    ).get(actor, op.id);

    if (receipt) {
      if (receipt.request !== request) throw new Error("Operation ID reused");
    } else {
      let changed = true;
      if (op.kind === "create") {
        db.prepare("INSERT INTO inbox_tasks (owner_id, id, body) VALUES (?, ?, ?)")
          .run(actor, op.taskId, op.text);
        if (op.privateUrls) {
          db.prepare("INSERT INTO inbox_private_links VALUES (?, ?, ?)")
            .run(actor, op.taskId, JSON.stringify(op.privateUrls));
        }
      } else {
        const task = db.prepare("SELECT completed FROM inbox_tasks WHERE owner_id = ? AND id = ?")
          .get(actor, op.taskId);
        if (!task) throw new Error("Task unavailable");
        changed = task.completed === 0;
        if (changed) {
          db.prepare("UPDATE inbox_tasks SET completed = 1 WHERE owner_id = ? AND id = ?")
            .run(actor, op.taskId);
        }
      }
      db.prepare(`INSERT INTO inbox_receipts (owner_id, operation_id, task_id, request, cursor)
                  VALUES (?, ?, ?, ?, ?)`)
        .run(actor, op.id, op.taskId, request, changed ? crypto.randomUUID() : null);
    }
    db.exec("COMMIT");
    return op.id;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function pullInbox(db: DatabaseSync, actor: string, scope: InboxScope, cursor: string | null): InboxPage {
  db.exec("BEGIN");
  try {
    checkScope(db, actor, scope);
    let after = 0;
    if (cursor !== null) {
      const row = db.prepare("SELECT seq FROM inbox_receipts WHERE owner_id = ? AND cursor = ?")
        .get(actor, cursor);
      if (!row) throw new Error("Invalid cursor");
      after = Number(row.seq);
    }

    const rows = db.prepare(`
      SELECT t.id, t.body, t.completed, r.cursor, links.urls
      FROM inbox_receipts r JOIN inbox_tasks t ON t.owner_id = r.owner_id AND t.id = r.task_id
      LEFT JOIN inbox_private_links links ON links.owner_id = t.owner_id AND links.task_id = t.id
      WHERE r.owner_id = ? AND r.cursor IS NOT NULL AND r.seq > ?
      ORDER BY r.seq LIMIT 51
    `).all(actor, after);
    db.exec("COMMIT");
    const page = rows.slice(0, 50);
    return {
      tasks: page.map(row => ({
        id: String(row.id), text: String(row.body), completed: row.completed === 1,
        ...(row.urls ? { privateUrls: JSON.parse(String(row.urls)) } : {}),
      })),
      cursor: page.length ? String(page.at(-1)!.cursor) : cursor,
      more: rows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
