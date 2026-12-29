// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { InboxScope, ProjectScope } from "@todowow/shared";
import { applyProjectOperation, listGrants, listProjectTasks } from "./projects";

let db: DatabaseSync;
const owner = "user-owner";
const teammate = "user-teammate";
const outsider = "user-outsider";
const projectId = "proj-alpha";
const otherProjectId = "proj-beta";

function seedUser(id: string) {
  db.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, 1, '2026-12-29T00:00:00Z', '2026-12-29T00:00:00Z')`
  ).run(id, id, `${id}@example.test`);
}

function seedProject(id: string, name: string, ownerId = owner) {
  db.prepare("INSERT INTO projects (id, name, owner_id) VALUES (?, ?, ?)").run(id, name, ownerId);
}

function seedGrant(pId: string, userId: string, grantId = crypto.randomUUID()) {
  db.prepare("INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)")
    .run(pId, userId, grantId);
  return grantId;
}

function currentGeneration() {
  return String(db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get()!.generation);
}

function inboxScopeFor(actor: string, generation = currentGeneration()): InboxScope {
  return { ownerId: actor, generation };
}

function projectScopeFor(actor: string, pId: string, grantId: string, generation = currentGeneration()): ProjectScope {
  return { ownerId: actor, generation, projectId: pId, grantId };
}

function createOp(title = "Prepare checklist", taskId = crypto.randomUUID(), id = crypto.randomUUID()) {
  return { id, taskId, kind: "create" as const, title };
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(readFileSync("migrations/001-private-inbox.sql", "utf8"));
  db.exec(readFileSync("migrations/002-auth.sql", "utf8"));
  db.exec(readFileSync("migrations/004-projects.sql", "utf8"));
  db.exec(readFileSync("migrations/010-project-sharing.sql", "utf8"));
  seedUser(owner);
  seedUser(teammate);
  seedUser(outsider);
  seedProject(projectId, "Alpha");
  seedProject(otherProjectId, "Beta");
});

afterEach(() => db.close());

it("enforces actor, generation, and grant authorization on reads and writes", () => {
  const ownerGrant = seedGrant(projectId, owner);
  const otherGrant = seedGrant(otherProjectId, teammate);
  const scope = projectScopeFor(owner, projectId, ownerGrant);
  const op = createOp();

  expect(applyProjectOperation(db, owner, scope, op)).toEqual({ receipt: op.id, outcome: "applied" });
  expect(listProjectTasks(db, owner, scope, null).tasks).toHaveLength(1);

  expect(() => listGrants(db, "", inboxScopeFor(owner), null)).toThrow("Session");
  expect(() => listGrants(db, outsider, inboxScopeFor(owner), null)).toThrow("Session");
  expect(() => listProjectTasks(db, outsider, scope, null)).toThrow("Session");
  expect(() => applyProjectOperation(db, outsider, scope, op)).toThrow("Session");

  expect(() => listProjectTasks(db, outsider, projectScopeFor(outsider, projectId, ownerGrant), null))
    .toThrow("Forbidden");
  expect(() => applyProjectOperation(db, outsider, projectScopeFor(outsider, projectId, ownerGrant), createOp()))
    .toThrow("Forbidden");
  expect(() => listProjectTasks(db, teammate, projectScopeFor(teammate, projectId, otherGrant), null))
    .toThrow("Forbidden");
  expect(() => listProjectTasks(db, owner, projectScopeFor(owner, projectId, otherGrant), null))
    .toThrow("Forbidden");
  expect(() => applyProjectOperation(db, owner, projectScopeFor(owner, projectId, "stale-grant"), createOp()))
    .toThrow("Forbidden");

  expect(listGrants(db, outsider, inboxScopeFor(outsider), null)).toEqual({ projects: [], more: false });
  expect(listGrants(db, teammate, inboxScopeFor(teammate), null)).toEqual({
    projects: [{ projectId: otherProjectId, grantId: otherGrant, name: "Beta" }],
    more: false,
  });

  db.exec("UPDATE sync_state SET generation = 'restored'");
  expect(() => listGrants(db, owner, scope, null)).toThrow("Generation");
  expect(() => listProjectTasks(db, owner, scope, null)).toThrow("Generation");
  expect(() => applyProjectOperation(db, owner, scope, op)).toThrow("Generation");

  db.exec("DELETE FROM sync_state");
  expect(() => listGrants(db, owner, inboxScopeFor(owner, "restored"), null)).toThrow("Generation");
});

it("paginates grants and project tasks ascending by keyset and includes completed tasks", () => {
  for (let i = 0; i < 51; i++) {
    const pId = `proj-${String(i).padStart(2, "0")}`;
    seedProject(pId, `Project ${i}`);
    seedGrant(pId, owner);
  }
  const firstGrants = listGrants(db, owner, inboxScopeFor(owner), null);
  expect(firstGrants.projects).toHaveLength(50);
  expect(firstGrants.more).toBe(true);
  const nextGrants = listGrants(db, owner, inboxScopeFor(owner), firstGrants.projects.at(-1)!.projectId);
  expect(nextGrants.projects).toHaveLength(1);
  expect(nextGrants.more).toBe(false);
  expect(nextGrants.projects[0].projectId).toBe("proj-50");

  const grant = seedGrant(projectId, owner);
  const scope = projectScopeFor(owner, projectId, grant);
  const ops = Array.from({ length: 51 }, (_, i) => createOp(`Task ${i}`));
  for (const op of ops) applyProjectOperation(db, owner, scope, op);
  const sortedIds = ops.map(op => op.taskId).sort();
  applyProjectOperation(db, owner, scope, { id: crypto.randomUUID(), taskId: sortedIds[0], kind: "complete" });

  const firstTasks = listProjectTasks(db, owner, scope, null);
  expect(firstTasks.tasks).toHaveLength(50);
  expect(firstTasks.more).toBe(true);
  expect(firstTasks.tasks[0]).toMatchObject({ id: sortedIds[0], version: 1, completed: true });
  const nextTasks = listProjectTasks(db, owner, scope, firstTasks.tasks.at(-1)!.id);
  expect(nextTasks.tasks.map(t => t.id)).toEqual([sortedIds[50]]);
  expect(nextTasks.more).toBe(false);
});

it("validates operation shape, UUID v4, shared titles, and rolls back on receipt failure", () => {
  const grant = seedGrant(projectId, owner);
  const scope = projectScopeFor(owner, projectId, grant);
  const op = createOp("Shared title");
  const badOps: unknown[] = [
    null,
    [],
    "text",
    { ...op, id: op.id.toUpperCase() },
    { ...op, taskId: "not-a-uuid" },
    { ...op, id: "00000000-0000-1000-8000-000000000000" },
    { ...op, extra: true },
    { id: op.id, taskId: op.taskId, kind: "create" },
    { ...op, baseVersion: 1 },
    { ...op, title: "   " },
    { ...op, title: "a\0b" },
    { ...op, title: "\ud800" },
    { ...op, title: "x".repeat(4097) },
    { ...op, title: "Read https://example.test" },
    { ...op, title: "Visit www.example.test" },
    { id: op.id, taskId: op.taskId, kind: "rename", title: "Valid" },
    { id: op.id, taskId: op.taskId, kind: "rename", title: "Valid", baseVersion: 0 },
    { id: op.id, taskId: op.taskId, kind: "rename", title: "Valid", baseVersion: 1.5 },
    { id: op.id, taskId: op.taskId, kind: "rename", title: "Valid", baseVersion: "1" },
    { id: op.id, taskId: op.taskId, kind: "complete", title: "Nope" },
    { id: op.id, taskId: op.taskId, kind: "complete", baseVersion: 1 },
    { id: op.id, taskId: op.taskId, kind: "delete" },
  ];
  for (const invalid of badOps) {
    expect(() => applyProjectOperation(db, owner, scope, invalid)).toThrow("Invalid");
  }

  db.exec(`CREATE TRIGGER fail_project_receipt BEFORE INSERT ON project_receipts
           BEGIN SELECT RAISE(ABORT, 'receipt failed'); END`);
  expect(() => applyProjectOperation(db, owner, scope, op)).toThrow("receipt failed");
  expect(listProjectTasks(db, owner, scope, null).tasks).toEqual([]);
  db.exec("DROP TRIGGER fail_project_receipt");
  expect(applyProjectOperation(db, owner, scope, op)).toEqual({ receipt: op.id, outcome: "applied" });
});

it("handles normalized retries, cross-grant rejection, and actor-scoped operation IDs", () => {
  const grant1 = seedGrant(projectId, owner);
  const otherProjGrant = seedGrant(otherProjectId, owner);
  const teamGrant = seedGrant(projectId, teammate);
  const scope1 = projectScopeFor(owner, projectId, grant1);
  const op = createOp("Draft spec");

  expect(applyProjectOperation(db, owner, scope1, op)).toEqual({ receipt: op.id, outcome: "applied" });
  expect(
    applyProjectOperation(db, owner, scope1, { title: op.title, kind: op.kind, taskId: op.taskId, id: op.id })
  ).toEqual({ receipt: op.id, outcome: "applied" });
  expect(() => applyProjectOperation(db, owner, scope1, { ...op, title: "Changed" })).toThrow("Conflict");
  expect(() => applyProjectOperation(db, owner, projectScopeFor(owner, otherProjectId, otherProjGrant), op))
    .toThrow("Conflict");

  // Same operation ID from a different actor is isolated.
  expect(applyProjectOperation(db, teammate, projectScopeFor(teammate, projectId, teamGrant), createOp("Separate", crypto.randomUUID(), op.id)))
    .toEqual({ receipt: op.id, outcome: "applied" });

  // Revoke and rejoin with a fresh grant: old grant fails Forbidden, new grant refuses replay.
  db.prepare("DELETE FROM project_grants WHERE user_id = ? AND project_id = ?").run(owner, projectId);
  expect(() => applyProjectOperation(db, owner, scope1, op)).toThrow("Forbidden");
  expect(() => listProjectTasks(db, owner, scope1, null)).toThrow("Forbidden");
  const grant2 = seedGrant(projectId, owner);
  const scope2 = projectScopeFor(owner, projectId, grant2);
  expect(() => applyProjectOperation(db, owner, scope1, op)).toThrow("Forbidden");
  expect(() => applyProjectOperation(db, owner, scope2, op)).toThrow("Conflict");
});

it("tracks versions, records stale differing rename conflicts without overwriting, and keeps completion independent", () => {
  const ownerGrant = seedGrant(projectId, owner);
  const teamGrant = seedGrant(projectId, teammate);
  const otherGrant = seedGrant(otherProjectId, owner);
  const ownerScope = projectScopeFor(owner, projectId, ownerGrant);
  const teamScope = projectScopeFor(teammate, projectId, teamGrant);
  const otherScope = projectScopeFor(owner, otherProjectId, otherGrant);

  const created = createOp("Initial title");
  applyProjectOperation(db, owner, ownerScope, created);
  expect(() => applyProjectOperation(db, owner, ownerScope, createOp("Duplicate", created.taskId)))
    .toThrow("Conflict");
  // Same task ID in a separate project is allowed.
  expect(applyProjectOperation(db, owner, otherScope, createOp("Beta task", created.taskId)).outcome)
    .toBe("applied");

  const missingTaskId = crypto.randomUUID();
  expect(() => applyProjectOperation(db, owner, ownerScope, {
    id: crypto.randomUUID(), taskId: missingTaskId, kind: "rename", title: "Ghost", baseVersion: 1,
  })).toThrow("Conflict");
  expect(() => applyProjectOperation(db, owner, ownerScope, {
    id: crypto.randomUUID(), taskId: missingTaskId, kind: "complete",
  })).toThrow("Conflict");

  // Completion does not change title version, and repeats stay completed.
  const completeOp = { id: crypto.randomUUID(), taskId: created.taskId, kind: "complete" as const };
  expect(applyProjectOperation(db, owner, ownerScope, completeOp)).toEqual({ receipt: completeOp.id, outcome: "applied" });
  expect(applyProjectOperation(db, teammate, teamScope, {
    id: crypto.randomUUID(), taskId: created.taskId, kind: "complete",
  }).outcome).toBe("applied");
  expect(listProjectTasks(db, owner, ownerScope, null).tasks[0]).toEqual({
    id: created.taskId, title: "Initial title", version: 1, completed: true,
  });

  // First rename at version 1 advances to version 2.
  const winRename = {
    id: crypto.randomUUID(), taskId: created.taskId, kind: "rename" as const, title: "Owner title", baseVersion: 1,
  };
  expect(applyProjectOperation(db, owner, ownerScope, winRename)).toEqual({ receipt: winRename.id, outcome: "applied" });

  // Stale rename with same title converges without bumping version.
  const sameRename = {
    id: crypto.randomUUID(), taskId: created.taskId, kind: "rename" as const, title: "Owner title", baseVersion: 1,
  };
  expect(applyProjectOperation(db, teammate, teamScope, sameRename)).toEqual({ receipt: sameRename.id, outcome: "applied" });
  expect(listProjectTasks(db, owner, ownerScope, null).tasks[0].version).toBe(2);

  // Stale rename with differing title records conflict and leaves current title unchanged.
  const conflictRename = {
    id: crypto.randomUUID(), taskId: created.taskId, kind: "rename" as const, title: "Teammate title", baseVersion: 1,
  };
  expect(applyProjectOperation(db, teammate, teamScope, conflictRename))
    .toEqual({ receipt: conflictRename.id, outcome: "conflict" });
  expect(listProjectTasks(db, owner, ownerScope, null).tasks[0]).toEqual({
    id: created.taskId, title: "Owner title", version: 2, completed: true,
  });

  // Resolving via a new rename at version 2 applies cleanly, while retrying the conflict op replays conflict.
  const resolveRename = {
    id: crypto.randomUUID(), taskId: created.taskId, kind: "rename" as const, title: "Teammate title", baseVersion: 2,
  };
  expect(applyProjectOperation(db, teammate, teamScope, resolveRename))
    .toEqual({ receipt: resolveRename.id, outcome: "applied" });
  expect(applyProjectOperation(db, teammate, teamScope, conflictRename))
    .toEqual({ receipt: conflictRename.id, outcome: "conflict" });
  expect(listProjectTasks(db, owner, ownerScope, null).tasks[0]).toEqual({
    id: created.taskId, title: "Teammate title", version: 3, completed: true,
  });
});
