import type { DatabaseSync } from "node:sqlite";
import {
  validSharedTitle,
  type InboxScope,
  type ProjectGrant,
  type ProjectOperation,
  type ProjectReceipt,
  type ProjectScope,
  type ProjectTask,
} from "@todowow/shared";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const pageSize = 50;

function hasExactKeys(record: Record<string, unknown>, expected: string[]) {
  return Object.keys(record).length === expected.length && expected.every(key => Object.hasOwn(record, key));
}

function parseOperation(input: unknown): ProjectOperation {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid");
  const record = input as Record<string, unknown>;
  if (!Object.hasOwn(record, "id") || !Object.hasOwn(record, "taskId") || !Object.hasOwn(record, "kind")) {
    throw new Error("Invalid");
  }
  const { id, taskId, kind, title, baseVersion } = record;
  if (typeof id !== "string" || !uuid.test(id) || typeof taskId !== "string" || !uuid.test(taskId)) {
    throw new Error("Invalid");
  }
  if (kind === "create" && hasExactKeys(record, ["id", "taskId", "kind", "title"]) && validSharedTitle(title)) {
    return { id, taskId, kind, title };
  }
  if (
    kind === "rename" &&
    hasExactKeys(record, ["id", "taskId", "kind", "title", "baseVersion"]) &&
    validSharedTitle(title) &&
    typeof baseVersion === "number" &&
    Number.isSafeInteger(baseVersion) &&
    baseVersion > 0
  ) {
    return { id, taskId, kind, title, baseVersion };
  }
  if (kind === "complete" && hasExactKeys(record, ["id", "taskId", "kind"])) {
    return { id, taskId, kind };
  }
  throw new Error("Invalid");
}

function checkInboxScope(db: DatabaseSync, actor: string, scope: InboxScope) {
  if (!actor || scope.ownerId !== actor) throw new Error("Session");
  const row = db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get();
  if (!row || String(row.generation) !== scope.generation) throw new Error("Generation");
}

function checkProjectScope(db: DatabaseSync, actor: string, scope: ProjectScope, write = false) {
  checkInboxScope(db, actor, scope);
  const grant = db.prepare(
    "SELECT grant_id, role FROM project_grants WHERE user_id = ? AND project_id = ?"
  ).get(actor, scope.projectId);
  if (!grant || String(grant.grant_id) !== scope.grantId) throw new Error("Forbidden");
  if (write && grant.role !== "editor") throw new Error("ReadOnly");
}

export function listGrants(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope,
  after: string | null,
): { projects: ProjectGrant[]; more: boolean } {
  db.exec("BEGIN");
  try {
    checkInboxScope(db, actor, scope);
    const rows = db.prepare(`
      SELECT g.project_id, g.grant_id, p.name
      FROM project_grants g JOIN projects p ON p.id = g.project_id
      WHERE g.user_id = ? AND g.project_id > ?
      ORDER BY g.project_id LIMIT ?
    `).all(actor, after ?? "", pageSize + 1);
    db.exec("COMMIT");
    const page = rows.slice(0, pageSize);
    return {
      projects: page.map(row => ({
        projectId: String(row.project_id),
        grantId: String(row.grant_id),
        name: String(row.name),
      })),
      more: rows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listProjectTasks(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  after: string | null,
): { tasks: ProjectTask[]; more: boolean } {
  db.exec("BEGIN");
  try {
    checkProjectScope(db, actor, scope);
    const rows = db.prepare(`
      SELECT id, title, version, completed
      FROM project_tasks
      WHERE project_id = ? AND id > ?
      ORDER BY id LIMIT ?
    `).all(scope.projectId, after ?? "", pageSize + 1);
    db.exec("COMMIT");
    const page = rows.slice(0, pageSize);
    return {
      tasks: page.map(row => ({
        id: String(row.id),
        title: String(row.title),
        version: Number(row.version),
        completed: row.completed === 1,
      })),
      more: rows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function applyProjectOperation(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  input: unknown,
): ProjectReceipt {
  const op = parseOperation(input);
  const request = JSON.stringify(op);
  db.exec("BEGIN IMMEDIATE");
  try {
    checkProjectScope(db, actor, scope, true);
    const receipt = db.prepare(
      "SELECT project_id, grant_id, request, outcome FROM project_receipts WHERE actor_id = ? AND operation_id = ?"
    ).get(actor, op.id);

    if (receipt) {
      if (
        String(receipt.project_id) !== scope.projectId ||
        String(receipt.grant_id) !== scope.grantId ||
        String(receipt.request) !== request
      ) {
        throw new Error("Conflict");
      }
      const outcome: ProjectReceipt["outcome"] = receipt.outcome === "conflict" ? "conflict" : "applied";
      db.exec("COMMIT");
      return { receipt: op.id, outcome };
    }

    let outcome: ProjectReceipt["outcome"] = "applied";
    if (op.kind === "create") {
      const existing = db.prepare(
        "SELECT 1 FROM project_tasks WHERE project_id = ? AND id = ?"
      ).get(scope.projectId, op.taskId);
      if (existing) throw new Error("Conflict");
      db.prepare(
        "INSERT INTO project_tasks (project_id, id, title, version, completed) VALUES (?, ?, ?, 1, 0)"
      ).run(scope.projectId, op.taskId, op.title);
    } else if (op.kind === "rename") {
      const task = db.prepare(
        "SELECT title, version FROM project_tasks WHERE project_id = ? AND id = ?"
      ).get(scope.projectId, op.taskId);
      if (!task) throw new Error("Conflict");
      if (Number(task.version) === op.baseVersion) {
        db.prepare(
          "UPDATE project_tasks SET title = ?, version = version + 1 WHERE project_id = ? AND id = ?"
        ).run(op.title, scope.projectId, op.taskId);
      } else if (String(task.title) !== op.title) {
        outcome = "conflict";
      }
    } else {
      const task = db.prepare(
        "SELECT completed FROM project_tasks WHERE project_id = ? AND id = ?"
      ).get(scope.projectId, op.taskId);
      if (!task) throw new Error("Conflict");
      if (task.completed === 0) {
        db.prepare(
          "UPDATE project_tasks SET completed = 1 WHERE project_id = ? AND id = ?"
        ).run(scope.projectId, op.taskId);
      }
    }

    db.prepare(`
      INSERT INTO project_receipts (actor_id, operation_id, project_id, grant_id, request, outcome)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(actor, op.id, scope.projectId, scope.grantId, request, outcome);
    db.exec("COMMIT");
    return { receipt: op.id, outcome };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
