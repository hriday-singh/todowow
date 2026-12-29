// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
  applyWorkspaceOperation,
  ensureInboxProject,
  listPersonalLabels,
  listProjectSnapshot,
  listWorkspaceGrants,
} from "./workspace";

const migrations = [
  "001-private-inbox",
  "002-auth",
  "003-private-links",
  "004-projects",
  "005-workspace",
];

function createWorkspaceDb() {
  const dir = mkdtempSync(join(tmpdir(), "tw-workspace-"));
  const file = join(dir, "test.sqlite");
  writeFileSync(file, "");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  for (const name of migrations) {
    db.exec(readFileSync(`migrations/${name}.sql`, "utf8"));
  }
  const generation = String(
    db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get()?.generation,
  );
  const addUser = (id: string, email: string) => {
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)',
    ).run(id, email.split("@")[0], email, now, now);
    return { ownerId: id, generation };
  };
  const addSharedProject = (ownerId: string, name: string, kind: "restricted" | "team" = "restricted") => {
    const projectId = randomUUID();
    const grantId = randomUUID();
    db.prepare(
      "INSERT INTO projects (id, name, owner_id, kind) VALUES (?, ?, ?, ?)",
    ).run(projectId, name, ownerId, kind);
    db.prepare(
      "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)",
    ).run(projectId, ownerId, grantId);
    return { projectId, grantId };
  };
  const grantUser = (projectId: string, userId: string) => {
    const grantId = randomUUID();
    db.prepare(
      "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)",
    ).run(projectId, userId, grantId);
    return grantId;
  };
  const cleanup = () => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { db, generation, addUser, addSharedProject, grantUser, cleanup };
}

it("migrates legacy inbox_tasks and inbox_private_links idempotently and blocks Inbox sharing", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const other = ctx.addUser("other-1", "other@example.test");

    const openTaskId = randomUUID();
    const doneTaskId = randomUUID();
    const linkUrls = ["https://example.test/spec"];
    ctx.db.prepare(
      "INSERT INTO inbox_tasks (owner_id, id, body, completed) VALUES (?, ?, ?, 0)",
    ).run(owner.ownerId, openTaskId, "Read spec");
    ctx.db.prepare(
      "INSERT INTO inbox_private_links (owner_id, task_id, urls) VALUES (?, ?, ?)",
    ).run(owner.ownerId, openTaskId, JSON.stringify(linkUrls));
    ctx.db.prepare(
      "INSERT INTO inbox_tasks (owner_id, id, body, completed) VALUES (?, ?, ?, 1)",
    ).run(owner.ownerId, doneTaskId, "Finished item");

    const first = ensureInboxProject(ctx.db, owner.ownerId);
    const second = ensureInboxProject(ctx.db, owner.ownerId);
    expect(second).toEqual(first);

    const grants = listWorkspaceGrants(ctx.db, owner.ownerId, owner, null);
    expect(grants.more).toBe(false);
    expect(grants.projects).toHaveLength(1);
    expect(grants.projects[0]).toMatchObject({
      projectId: first.projectId,
      grantId: first.grantId,
      name: "Inbox",
      kind: "inbox",
      ownerId: owner.ownerId,
      parentId: null,
      archived: false,
      version: 1,
      openTaskCount: 1,
    });

    const snapshot = listProjectSnapshot(
      ctx.db,
      owner.ownerId,
      { ...owner, ...first },
      null,
    );
    const openTask = snapshot.tasks.find(t => t.id === openTaskId);
    const doneTask = snapshot.tasks.find(t => t.id === doneTaskId);
    expect(openTask).toMatchObject({
      title: "Read spec",
      completed: false,
      deleted: false,
      privateUrls: linkUrls,
    });
    expect(doneTask).toMatchObject({
      title: "Finished item",
      completed: true,
      deleted: false,
    });
    expect("privateUrls" in doneTask!).toBe(false);

    // Sharing trigger rejects both INSERT and UPDATE of a non-owner grant on Inbox.
    expect(() =>
      ctx.db.prepare(
        "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)",
      ).run(first.projectId, other.ownerId, randomUUID()),
    ).toThrow(/Cannot share personal Inbox/);

    expect(() =>
      ctx.db.prepare(
        "UPDATE project_grants SET user_id = ? WHERE project_id = ? AND user_id = ?",
      ).run(other.ownerId, first.projectId, owner.ownerId),
    ).toThrow(/Cannot share personal Inbox/);
  } finally {
    ctx.cleanup();
  }
});

it("manages personal projects, enforces depth 4, rejects cycles, and protects Inbox and non-owned projects", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const member = ctx.addUser("member-1", "member@example.test");
    const inbox = ensureInboxProject(ctx.db, owner.ownerId);

    const p1 = { projectId: randomUUID(), grantId: randomUUID() };
    const p2 = { projectId: randomUUID(), grantId: randomUUID() };
    const p3 = { projectId: randomUUID(), grantId: randomUUID() };
    const p4 = { projectId: randomUUID(), grantId: randomUUID() };
    const p5 = { projectId: randomUUID(), grantId: randomUUID() };

    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: p1.projectId,
        grantId: p1.grantId,
        name: "Depth 1",
        parentId: null,
        description: "Root note with https://example.test",
      }),
    ).toMatchObject({ outcome: "applied" });

    // Duplicate projectId or grantId throws Conflict.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: p1.projectId,
        grantId: randomUUID(),
        name: "Dup ID",
        parentId: null,
      }),
    ).toThrow("Conflict");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: randomUUID(),
        grantId: p1.grantId,
        name: "Dup grant",
        parentId: null,
      }),
    ).toThrow("Conflict");

    // Cannot nest under Inbox.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: randomUUID(),
        grantId: randomUUID(),
        name: "Bad child",
        parentId: inbox.projectId,
      }),
    ).toThrow("Invalid");

    // Nest to depth 4 cleanly.
    for (const [child, parent, name] of [
      [p2, p1.projectId, "Depth 2"],
      [p3, p2.projectId, "Depth 3"],
      [p4, p3.projectId, "Depth 4"],
    ] as const) {
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: child.projectId,
        grantId: child.grantId,
        name,
        parentId: parent,
      });
    }

    // Depth 5 is rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "project.create",
        projectId: p5.projectId,
        grantId: p5.grantId,
        name: "Depth 5",
        parentId: p4.projectId,
      }),
    ).toThrow("Invalid");

    // Self-parent and cycle are rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...p1 }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: p1.projectId,
        baseVersion: 1,
        parentId: p1.projectId,
      }),
    ).toThrow("Invalid");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...p1 }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: p1.projectId,
        baseVersion: 1,
        parentId: p3.projectId,
      }),
    ).toThrow("Invalid");

    // Moving a branch whose subtree height would push any descendant past depth 4 is rejected.
    const branch = { projectId: randomUUID(), grantId: randomUUID() };
    const branchChild = { projectId: randomUUID(), grantId: randomUUID() };
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...branch,
      name: "Branch",
      parentId: null,
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...branchChild,
      name: "Branch child",
      parentId: branch.projectId,
    });
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...branch }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: branch.projectId,
        baseVersion: 1,
        parentId: p3.projectId,
      }),
    ).toThrow("Invalid");

    // Archive and stale version conflict.
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...p4 }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: p4.projectId,
        baseVersion: 1,
        name: "Archived leaf",
        archived: true,
      }),
    ).toMatchObject({ outcome: "applied" });
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...p4 }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: p4.projectId,
        baseVersion: 1,
        name: "Stale rename",
      }),
    ).toMatchObject({ outcome: "conflict" });

    // Reject editing Inbox.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...inbox }, {
        id: randomUUID(),
        kind: "project.update",
        projectId: inbox.projectId,
        baseVersion: 1,
        name: "Renamed Inbox",
      }),
    ).toThrow("Invalid");

    // Non-owner collaborator cannot edit a shared project.
    const shared = ctx.addSharedProject(owner.ownerId, "Shared Studio");
    const memberGrant = ctx.grantUser(shared.projectId, member.ownerId);
    expect(() =>
      applyWorkspaceOperation(
        ctx.db,
        member.ownerId,
        { ...member, projectId: shared.projectId, grantId: memberGrant },
        {
          id: randomUUID(),
          kind: "project.update",
          projectId: shared.projectId,
          baseVersion: 1,
          name: "Hijacked",
        },
      ),
    ).toThrow("Forbidden");
  } finally {
    ctx.cleanup();
  }
});

it("handles sections CRUD, cross-project rejection, and shared description link blocking", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const projA = ctx.addSharedProject(owner.ownerId, "Project A");
    const projB = ctx.addSharedProject(owner.ownerId, "Project B");
    const scopeA = { ...owner, ...projA };
    const scopeB = { ...owner, ...projB };

    const secA = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "section.create",
      sectionId: secA,
      projectId: projA.projectId,
      name: "Backlog",
      description: "Plain notes",
    });

    // Shared section rejects URLs in description.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "section.create",
        sectionId: randomUUID(),
        projectId: projA.projectId,
        name: "Links",
        description: "See https://example.test",
      }),
    ).toThrow("Invalid");

    // Update section and detect stale differing update.
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "section.update",
        sectionId: secA,
        projectId: projA.projectId,
        baseVersion: 1,
        name: "Ready",
        collapsed: true,
        sortOrder: 2,
      }),
    ).toMatchObject({ outcome: "applied" });
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "section.update",
        sectionId: secA,
        projectId: projA.projectId,
        baseVersion: 1,
        name: "Stale Name",
      }),
    ).toMatchObject({ outcome: "conflict" });

    // Cross-project update rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeB, {
        id: randomUUID(),
        kind: "section.update",
        sectionId: secA,
        projectId: projB.projectId,
        baseVersion: 2,
        name: "Cross project",
      }),
    ).toThrow("Conflict");

    // Cross-project sectionId on task.create rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeB, {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: projB.projectId,
        sectionId: secA,
        title: "Wrong section",
      }),
    ).toThrow("Invalid");

    const snapA = listProjectSnapshot(ctx.db, owner.ownerId, scopeA, null);
    expect(snapA.sections).toEqual([
      {
        id: secA,
        projectId: projA.projectId,
        name: "Ready",
        description: "Plain notes",
        sortOrder: 2,
        collapsed: true,
        archived: false,
        version: 2,
      },
    ]);
  } finally {
    ctx.cleanup();
  }
});

it("isolates personal labels from collaborators while exposing shared project labels", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const member = ctx.addUser("member-1", "member@example.test");
    const inbox = ensureInboxProject(ctx.db, owner.ownerId);
    const shared = ctx.addSharedProject(owner.ownerId, "Shared Board", "team");
    const memberGrant = ctx.grantUser(shared.projectId, member.ownerId);
    const ownerScope = { ...owner, ...shared };
    const memberScope = { ...member, projectId: shared.projectId, grantId: memberGrant };

    const ownerPersonal = randomUUID();
    const memberPersonal = randomUUID();
    const sharedLabel = randomUUID();

    // Cannot create a shared label on Inbox.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...inbox }, {
        id: randomUUID(),
        kind: "label.create",
        labelId: randomUUID(),
        projectId: inbox.projectId,
        name: "Bad Inbox Label",
      }),
    ).toThrow("Invalid");

    // Create personal labels with account scope.
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "label.create",
      labelId: ownerPersonal,
      projectId: null,
      name: "Secret",
      color: "violet",
    });
    // Case-insensitive duplicate throws Conflict.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "label.create",
        labelId: randomUUID(),
        projectId: null,
        name: "secret",
      }),
    ).toThrow("Conflict");

    applyWorkspaceOperation(ctx.db, member.ownerId, member, {
      id: randomUUID(),
      kind: "label.create",
      labelId: memberPersonal,
      projectId: null,
      name: "Focus",
      color: "emerald",
    });

    // Create shared project label.
    applyWorkspaceOperation(ctx.db, owner.ownerId, ownerScope, {
      id: randomUUID(),
      kind: "label.create",
      labelId: sharedLabel,
      projectId: shared.projectId,
      name: "Urgent",
      color: "vermilion",
    });

    // Create task with owner's personal + shared label.
    const taskId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, ownerScope, {
      id: randomUUID(),
      kind: "task.create",
      taskId,
      projectId: shared.projectId,
      title: "Ship release",
      labelIds: [ownerPersonal, sharedLabel],
    });

    // Member attaches own personal label without disturbing owner's personal label.
    applyWorkspaceOperation(ctx.db, member.ownerId, memberScope, {
      id: randomUUID(),
      kind: "task.setLabels",
      taskId,
      projectId: shared.projectId,
      addLabelIds: [memberPersonal],
    });

    // Member cannot attach or remove owner's personal label.
    expect(() =>
      applyWorkspaceOperation(ctx.db, member.ownerId, memberScope, {
        id: randomUUID(),
        kind: "task.setLabels",
        taskId,
        projectId: shared.projectId,
        removeLabelIds: [ownerPersonal],
      }),
    ).toThrow("Forbidden");

    // Member snapshot sees ONLY shared label + member's own personal label.
    const memberSnap = listProjectSnapshot(ctx.db, member.ownerId, memberScope, null);
    expect(memberSnap.labels.map(l => l.id)).toEqual([sharedLabel]);
    expect(memberSnap.tasks[0].labelIds.sort()).toEqual([memberPersonal, sharedLabel].sort());

    // Owner snapshot sees shared label + owner's own personal label, NOT member's.
    const ownerSnap = listProjectSnapshot(ctx.db, owner.ownerId, ownerScope, null);
    expect(ownerSnap.tasks[0].labelIds.sort()).toEqual([ownerPersonal, sharedLabel].sort());

    // Personal label lists are strictly per user.
    expect(listPersonalLabels(ctx.db, owner.ownerId, owner).labels.map(l => l.id)).toEqual([ownerPersonal]);
    expect(listPersonalLabels(ctx.db, member.ownerId, member).labels.map(l => l.id)).toEqual([memberPersonal]);

    // Update personal label via InboxScope and shared label via ProjectScope.
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "label.update",
      labelId: ownerPersonal,
      color: "cobalt",
      archived: true,
    });
    expect(() =>
      applyWorkspaceOperation(ctx.db, member.ownerId, member, {
        id: randomUUID(),
        kind: "label.update",
        labelId: ownerPersonal,
        name: "Stolen",
      }),
    ).toThrow("Forbidden");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
        id: randomUUID(),
        kind: "label.update",
        labelId: sharedLabel,
        name: "Needs project scope",
      }),
    ).toThrow("Forbidden");
    applyWorkspaceOperation(ctx.db, member.ownerId, memberScope, {
      id: randomUUID(),
      kind: "label.update",
      labelId: sharedLabel,
      name: "Critical",
    });
    expect(listProjectSnapshot(ctx.db, owner.ownerId, ownerScope, null).labels[0].name).toBe("Critical");
  } finally {
    ctx.cleanup();
  }
});

it("blocks links on shared projects, preserves owner-only private links and personal labels on move, and verifies both grants", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const member = ctx.addUser("member-1", "member@example.test");
    const inbox = ensureInboxProject(ctx.db, owner.ownerId);
    const sourcePersonal = { projectId: randomUUID(), grantId: randomUUID() };
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...sourcePersonal,
      name: "Personal Source",
      parentId: null,
    });
    const shared = ctx.addSharedProject(owner.ownerId, "Shared Target");
    const memberGrant = ctx.grantUser(shared.projectId, member.ownerId);
    const sharedOwnerScope = { ...owner, ...shared };
    const sharedMemberScope = { ...member, projectId: shared.projectId, grantId: memberGrant };

    // Shared task.create blocks URLs in title, description, and privateUrls.
    for (const bad of [
      { title: "Check https://secret.test" },
      { title: "Clean title", description: "See www.secret.test" },
      { title: "Clean title", privateUrls: ["https://secret.test"] },
    ]) {
      expect(() =>
        applyWorkspaceOperation(ctx.db, owner.ownerId, sharedOwnerScope, {
          id: randomUUID(),
          kind: "task.create",
          taskId: randomUUID(),
          projectId: shared.projectId,
          ...bad,
        }),
      ).toThrow("Invalid");
    }

    // Create personal label and shared source label on personal project.
    const personalLabel = randomUUID();
    const sourceSharedLabel = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "label.create",
      labelId: personalLabel,
      projectId: null,
      name: "KeepMe",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...sourcePersonal }, {
      id: randomUUID(),
      kind: "label.create",
      labelId: sourceSharedLabel,
      projectId: sourcePersonal.projectId,
      name: "DropMe",
    });

    // Clean-title task with privateUrls moves from Inbox to shared project; links stay owner-only.
    const privateUrls = ["https://private.example.test/doc"];
    const moveTaskId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...inbox }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: moveTaskId,
      projectId: inbox.projectId,
      title: "Review doc",
      privateUrls,
      labelIds: [personalLabel],
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...inbox }, {
      id: randomUUID(),
      kind: "task.move",
      taskId: moveTaskId,
      fromProjectId: inbox.projectId,
      toProjectId: shared.projectId,
      toGrantId: shared.grantId,
      toSectionId: null,
    });

    const ownerView = listProjectSnapshot(ctx.db, owner.ownerId, sharedOwnerScope, null);
    const memberView = listProjectSnapshot(ctx.db, member.ownerId, sharedMemberScope, null);
    const ownerMoved = ownerView.tasks.find(t => t.id === moveTaskId)!;
    const memberMoved = memberView.tasks.find(t => t.id === moveTaskId)!;
    expect(ownerMoved.privateUrls).toEqual(privateUrls);
    expect(ownerMoved.labelIds).toEqual([personalLabel]);
    expect("privateUrls" in memberMoved).toBe(false);
    expect(memberMoved.labelIds).toEqual([]);

    // Moving a task with a URL in title or description into a shared project is rejected.
    const linkTitleTask = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...sourcePersonal }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: linkTitleTask,
      projectId: sourcePersonal.projectId,
      title: "Read https://example.test",
      labelIds: [personalLabel, sourceSharedLabel],
    });
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...sourcePersonal }, {
        id: randomUUID(),
        kind: "task.move",
        taskId: linkTitleTask,
        fromProjectId: sourcePersonal.projectId,
        toProjectId: shared.projectId,
        toGrantId: shared.grantId,
      }),
    ).toThrow("Invalid");

    // Moving a task from personal project into another personal project strips source project label and keeps personal label.
    const destPersonal = { projectId: randomUUID(), grantId: randomUUID() };
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...destPersonal,
      name: "Personal Dest",
      parentId: null,
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...sourcePersonal }, {
      id: randomUUID(),
      kind: "task.move",
      taskId: linkTitleTask,
      fromProjectId: sourcePersonal.projectId,
      toProjectId: destPersonal.projectId,
      toGrantId: destPersonal.grantId,
    });
    const destSnap = listProjectSnapshot(ctx.db, owner.ownerId, { ...owner, ...destPersonal }, null);
    expect(destSnap.tasks.find(t => t.id === linkTitleTask)!.labelIds).toEqual([personalLabel]);

    // Wrong destination grant is rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...destPersonal }, {
        id: randomUUID(),
        kind: "task.move",
        taskId: linkTitleTask,
        fromProjectId: destPersonal.projectId,
        toProjectId: shared.projectId,
        toGrantId: randomUUID(),
      }),
    ).toThrow("Forbidden");
  } finally {
    ctx.cleanup();
  }
});

it("merges independent task field updates, flags same-field conflicts, respects deletions, and replays receipts", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Sync Lab");
    const scope = { ...owner, ...shared };

    const taskId = randomUUID();
    const createOp = {
      id: randomUUID(),
      kind: "task.create" as const,
      taskId,
      projectId: shared.projectId,
      title: "Original title",
      description: "Initial",
      priority: 4 as const,
    };
    const r1 = applyWorkspaceOperation(ctx.db, owner.ownerId, scope, createOp);
    expect(r1).toEqual({ receipt: createOp.id, outcome: "applied" });
    // Exact receipt replay succeeds without duplicating.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, createOp)).toEqual(r1);
    // Modified payload with same op ID throws Conflict.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scope, { ...createOp, title: "Tampered" }),
    ).toThrow("Conflict");

    // Concurrent title + priority edits on baseVersion 1 both apply cleanly.
    const titleOp = {
      id: randomUUID(),
      kind: "task.update" as const,
      taskId,
      projectId: shared.projectId,
      title: { value: "New title", baseVersion: 1 },
    };
    const priorityOp = {
      id: randomUUID(),
      kind: "task.update" as const,
      taskId,
      projectId: shared.projectId,
      priority: { value: 1 as const, baseVersion: 1 },
    };
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, titleOp)).toEqual({
      receipt: titleOp.id,
      outcome: "applied",
    });
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, priorityOp)).toEqual({
      receipt: priorityOp.id,
      outcome: "applied",
    });

    // Partial merge + conflict: description merges cleanly while stale differing title conflicts.
    const mixedOp = {
      id: randomUUID(),
      kind: "task.update" as const,
      taskId,
      projectId: shared.projectId,
      title: { value: "Conflicting title", baseVersion: 1 },
      description: { value: "Merged desc", baseVersion: 1 },
      completed: { value: true, baseVersion: 1 },
    };
    const mixedRes = applyWorkspaceOperation(ctx.db, owner.ownerId, scope, mixedOp);
    expect(mixedRes).toEqual({
      receipt: mixedOp.id,
      outcome: "conflict",
      conflicts: ["title"],
    });
    // Replay preserves exact conflicts array.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, mixedOp)).toEqual(mixedRes);

    let snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    let task = snap.tasks.find(t => t.id === taskId)!;
    expect(task).toMatchObject({
      title: "New title",
      titleVersion: 2,
      description: "Merged desc",
      descriptionVersion: 2,
      priority: 1,
      priorityVersion: 2,
      completed: true,
      completedVersion: 2,
      deleted: false,
    });
    expect(task.completedAt).toBeTruthy();

    // Converging stale update does not conflict or bump version.
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
        id: randomUUID(),
        kind: "task.update",
        taskId,
        projectId: shared.projectId,
        title: { value: "New title", baseVersion: 1 },
      }),
    ).toMatchObject({ outcome: "applied" });
    snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    expect(snap.tasks.find(t => t.id === taskId)!.titleVersion).toBe(2);

    // Delete task and confirm it stays deleted on subsequent updates (conflict: ["deleted"]).
    const delOp = { id: randomUUID(), kind: "task.delete" as const, taskId, projectId: shared.projectId };
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, delOp)).toEqual({
      receipt: delOp.id,
      outcome: "applied",
    });
    const postDeleteUpdate = {
      id: randomUUID(),
      kind: "task.update" as const,
      taskId,
      projectId: shared.projectId,
      title: { value: "Ghost edit", baseVersion: 2 },
    };
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, postDeleteUpdate)).toEqual({
      receipt: postDeleteUpdate.id,
      outcome: "conflict",
      conflicts: ["deleted"],
    });
    snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    task = snap.tasks.find(t => t.id === taskId)!;
    expect(task.deleted).toBe(true);
    expect(task.title).toBe("New title");

    // Empty task.update rejected with Invalid.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
        id: randomUUID(),
        kind: "task.update",
        taskId,
        projectId: shared.projectId,
      }),
    ).toThrow("Invalid");

    // Secret unused reference check avoided; make sure generation check works.
    expect(() =>
      listProjectSnapshot(ctx.db, owner.ownerId, { ...scope, generation: randomBytes(8).toString("hex") }, null),
    ).toThrow("Generation");
  } finally {
    ctx.cleanup();
  }
});

it("paginates snapshots at 50 tasks and returns sections and labels only on the first page", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Big Project");
    const scope = { ...owner, ...shared };

    const secId = randomUUID();
    const labelId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "section.create",
      sectionId: secId,
      projectId: shared.projectId,
      name: "Section One",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "label.create",
      labelId,
      projectId: shared.projectId,
      name: "Shared One",
    });

    for (let i = 0; i < 55; i++) {
      applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: shared.projectId,
        sectionId: secId,
        title: `Task ${i}`,
      });
    }

    const page1 = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    expect(page1.tasks).toHaveLength(50);
    expect(page1.more).toBe(true);
    expect(page1.sections).toHaveLength(1);
    expect(page1.labels).toHaveLength(1);

    const lastId = page1.tasks[page1.tasks.length - 1].id;
    const page2 = listProjectSnapshot(ctx.db, owner.ownerId, scope, lastId);
    expect(page2.tasks).toHaveLength(5);
    expect(page2.more).toBe(false);
    expect(page2.sections).toEqual([]);
    expect(page2.labels).toEqual([]);
  } finally {
    ctx.cleanup();
  }
});
