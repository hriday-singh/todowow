// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { attachmentAudience } from "./attachments";
import {
  applyWorkspaceOperation,
  ensureInboxProject,
  listFocusSessions,
  listPersonalLabels,
  listProjectSnapshot,
  listViewPreferences,
  listWorkspaceGrants,
} from "./workspace";

const migrations = [
  "001-private-inbox",
  "002-auth",
  "003-private-links",
  "004-projects",
  "005-workspace",
  "006-scheduling",
  "007-views-and-subtasks",
  "008-table-and-focus",
  "009-attachments",
  "010-project-sharing",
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

it("requires a fresh audience confirmation for images on a moved subtask", () => {
  const ctx = createWorkspaceDb();
  try {
    const { db } = ctx;
    const actor = ctx.addUser("owner", "owner@example.test");
    const source = ctx.addSharedProject(actor.ownerId, "Source");
    const dest = ctx.addSharedProject(actor.ownerId, "Destination");
    const parent = randomUUID();
    const child = randomUUID();
    const insert = db.prepare("INSERT INTO tasks (id, title, project_id, created_by, parent_id) VALUES (?, ?, ?, ?, ?)");
    insert.run(parent, "Plan launch", source.projectId, actor.ownerId, null);
    insert.run(child, "Review brief", source.projectId, actor.ownerId, parent);
    db.prepare(`INSERT INTO attachments
      (id, project_id, task_id, uploaded_by, name, mime_type, byte_size, sha256, storage_key, preview_key)
      VALUES (?, ?, ?, ?, 'brief.png', 'image/png', 100, ?, 'original', 'preview')`)
      .run(randomUUID(), source.projectId, child, actor.ownerId, "a".repeat(64));

    const op = {
      id: randomUUID(), kind: "task.move", taskId: parent,
      fromProjectId: source.projectId, toProjectId: dest.projectId, toGrantId: dest.grantId,
    };
    const preview = () => attachmentAudience(db, parent, source.projectId, dest.projectId);
    const move = (attachmentConfirmation?: string) => applyWorkspaceOperation(
      db, actor.ownerId, { ...actor, ...source }, { ...op, ...(attachmentConfirmation && { attachmentConfirmation }) },
    );
    const project = () => db.prepare("SELECT project_id FROM attachments WHERE task_id = ?").get(child)?.project_id;
    expect(preview().count).toBe(1);
    expect(() => move()).toThrow("Conflict");
    const stale = preview().confirmation;
    const member = ctx.addUser("member", "member@example.test");
    ctx.grantUser(dest.projectId, member.ownerId);
    expect(() => move(stale)).toThrow("Conflict");
    expect(project()).toBe(source.projectId);
    const current = preview();
    expect(current.audience).toContain("member@example.test");
    expect(move(current.confirmation).outcome).toBe("applied");
    expect(project()).toBe(dest.projectId);
    expect(move(current.confirmation).outcome).toBe("applied");
  } finally {
    ctx.cleanup();
  }
});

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

it("handles C03, C04, and C05 scheduling fields, independent versions, and clearing dueDate", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Schedule Lab");
    const scope = { ...owner, ...shared };

    // C05: durationMinutes alone without a dueDate.
    const estimateOnlyId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: estimateOnlyId,
      projectId: shared.projectId,
      title: "Draft outline",
      durationMinutes: 45,
    });
    let snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    const estimateTask = snap.tasks.find(t => t.id === estimateOnlyId)!;
    expect(estimateTask).toMatchObject({
      dueDate: null,
      dueTime: null,
      dueTz: null,
      durationMinutes: 45,
      deadlineDate: null,
      recurrence: null,
      occurrenceId: null,
      scheduleVersion: 1,
      durationVersion: 1,
      deadlineVersion: 1,
      reminders: [],
      reminderVersion: 1,
      remindersPaused: false,
    });

    // C03: plan 2026-12-30 with deadline 2027-01-01, then move work date to 2026-12-31.
    const plannedId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: plannedId,
      projectId: shared.projectId,
      title: "Submit report",
      dueDate: "2026-12-30",
      dueTime: "10:00",
      dueTz: "UTC",
      deadlineDate: "2027-01-01",
      recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
    });
    snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    let planned = snap.tasks.find(t => t.id === plannedId)!;
    const firstOccId = planned.occurrenceId;
    expect(firstOccId).toBeTruthy();
    expect(planned.recurrence).toMatchObject({
      frequency: "weekly",
      mode: "schedule",
      interval: 1,
      anchorDate: "2026-12-30",
    });

    // Concurrent duration and schedule edits on baseVersion 1 both succeed independently.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: plannedId,
      projectId: shared.projectId,
      durationMinutes: { value: 60, baseVersion: 1 },
    })).toMatchObject({ outcome: "applied" });
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: plannedId,
      projectId: shared.projectId,
      schedule: {
        value: {
          dueDate: "2026-12-31",
          dueTime: "11:00",
          dueTz: "UTC",
          recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
        },
        baseVersion: 1,
      },
    })).toMatchObject({ outcome: "applied" });

    snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    planned = snap.tasks.find(t => t.id === plannedId)!;
    expect(planned.dueDate).toBe("2026-12-31");
    expect(planned.dueTime).toBe("11:00");
    expect(planned.occurrenceId).not.toBe(firstOccId);
    expect(planned.durationMinutes).toBe(60);
    expect(planned.deadlineDate).toBe("2027-01-01");
    expect(planned.scheduleVersion).toBe(2);
    expect(planned.durationVersion).toBe(2);
    expect(planned.deadlineVersion).toBe(1);

    // C04: clear dueDate -> clears dueTime, dueTz, recurrence, occurrenceId while preserving deadlineDate.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: plannedId,
      projectId: shared.projectId,
      schedule: {
        value: {
          dueDate: null,
          dueTime: null,
          dueTz: null,
          recurrence: null,
        },
        baseVersion: 2,
      },
    });
    snap = listProjectSnapshot(ctx.db, owner.ownerId, scope, null);
    planned = snap.tasks.find(t => t.id === plannedId)!;
    expect(planned).toMatchObject({
      dueDate: null,
      dueTime: null,
      dueTz: null,
      recurrence: null,
      occurrenceId: null,
      deadlineDate: "2027-01-01",
      scheduleVersion: 3,
      deadlineVersion: 1,
    });

    // Validation rejections.
    for (const bad of [
      {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: shared.projectId,
        title: "Time without date",
        dueTime: "09:00",
      },
      {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: shared.projectId,
        title: "Repeat without date",
        recurrence: { frequency: "daily", mode: "schedule", interval: 1 },
      },
      {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: shared.projectId,
        title: "Bad zone",
        dueDate: "2026-12-30",
        dueTz: "Mars/Olympus",
      },
      {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: shared.projectId,
        title: "Bad duration",
        durationMinutes: 1441,
      },
      {
        id: randomUUID(),
        kind: "task.update",
        taskId: plannedId,
        projectId: shared.projectId,
        clearRemindersPaused: false,
      },
      {
        id: randomUUID(),
        kind: "task.update",
        taskId: plannedId,
        projectId: shared.projectId,
        schedule: {
          value: {
            dueDate: null,
            dueTime: "10:00",
            dueTz: null,
            recurrence: null,
          },
          baseVersion: 3,
        },
      },
      {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId: plannedId,
        projectId: shared.projectId,
        occurrenceId: "   ",
        completedOnDate: "2026-12-30",
      },
    ]) {
      expect(() => applyWorkspaceOperation(ctx.db, owner.ownerId, scope, bad)).toThrow("Invalid");
    }

    // Converging stale schedule update does not conflict.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: plannedId,
      projectId: shared.projectId,
      schedule: {
        value: { dueDate: null, dueTime: null, dueTz: null, recurrence: null },
        baseVersion: 1,
      },
    })).toMatchObject({ outcome: "applied" });
    // Diverging stale schedule update conflicts.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: plannedId,
      projectId: shared.projectId,
      schedule: {
        value: { dueDate: "2027-01-05", dueTime: null, dueTz: null, recurrence: null },
        baseVersion: 1,
      },
    })).toMatchObject({ outcome: "conflict", conflicts: ["schedule"] });
  } finally {
    ctx.cleanup();
  }
});

it("advances recurring tasks for C14, C17, C19, C24, C27, C28, and forever completion", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Recurrence Lab");
    const scope = { ...owner, ...shared };

    const getTask = (taskId: string) =>
      listProjectSnapshot(ctx.db, owner.ownerId, scope, null).tasks.find(t => t.id === taskId)!;

    // C17: Mon 2026-12-28 weekly moved once to Tue 2026-12-29 keeps anchorDate and advances to Mon 2027-01-04.
    const c17Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c17Id,
      projectId: shared.projectId,
      title: "Weekly standup",
      dueDate: "2026-12-28",
      recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c17Id,
      projectId: shared.projectId,
      schedule: {
        value: {
          dueDate: "2026-12-29",
          dueTime: null,
          dueTz: null,
          recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
          moveMode: "occurrence",
        },
        baseVersion: 1,
      },
    });
    let c17 = getTask(c17Id);
    expect(c17.recurrence?.anchorDate).toBe("2026-12-28");
    const c17Occ = c17.occurrenceId!;
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c17Id,
      projectId: shared.projectId,
      occurrenceId: c17Occ,
      completedOnDate: "2026-12-29",
      expectedScheduleVersion: 2,
    });
    c17 = getTask(c17Id);
    expect(c17.dueDate).toBe("2027-01-04");
    expect(c17.completed).toBe(false);
    expect(c17.scheduleVersion).toBe(3);

    // C24: second offline completion of the same occurrenceId is idempotent and does not advance again.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c17Id,
      projectId: shared.projectId,
      occurrenceId: c17Occ,
      completedOnDate: "2026-12-29",
      expectedScheduleVersion: 2,
    })).toMatchObject({ outcome: "applied" });
    c17 = getTask(c17Id);
    expect(c17.dueDate).toBe("2027-01-04");
    expect(c17.scheduleVersion).toBe(3);
    const c17Rows = ctx.db.prepare(
      "SELECT COUNT(*) AS count FROM task_occurrence_completions WHERE task_id = ?",
    ).get(c17Id);
    expect(Number(c17Rows?.count)).toBe(1);

    // moveMode "rule" resets anchorDate to new dueDate.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c17Id,
      projectId: shared.projectId,
      schedule: {
        value: {
          dueDate: "2026-12-31",
          dueTime: null,
          dueTz: null,
          recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
          moveMode: "rule",
        },
        baseVersion: 3,
      },
    });
    c17 = getTask(c17Id);
    expect(c17.recurrence?.anchorDate).toBe("2026-12-31");

    // C19: Annual 10 Dec 2026 moved once to 15 Jan 2027 advances to 10 Dec 2027.
    const c19Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c19Id,
      projectId: shared.projectId,
      title: "Annual review",
      dueDate: "2026-12-10",
      recurrence: { frequency: "yearly", mode: "schedule", interval: 1 },
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c19Id,
      projectId: shared.projectId,
      schedule: {
        value: {
          dueDate: "2027-01-15",
          dueTime: null,
          dueTz: null,
          recurrence: { frequency: "yearly", mode: "schedule", interval: 1 },
          moveMode: "occurrence",
        },
        baseVersion: 1,
      },
    });
    const c19 = getTask(c19Id);
    expect(c19.recurrence?.anchorDate).toBe("2026-12-10");
    expect(c19.recurrence?.anchorDay).toBe(10);
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c19Id,
      projectId: shared.projectId,
      occurrenceId: c19.occurrenceId!,
      completedOnDate: "2027-01-15",
    });
    expect(getTask(c19Id).dueDate).toBe("2027-12-10");

    // C14: daily until 2026-12-31 finishes series when completed on 2026-12-31.
    const c14Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c14Id,
      projectId: shared.projectId,
      title: "Year-end check",
      dueDate: "2026-12-31",
      recurrence: { frequency: "daily", mode: "schedule", interval: 1, untilDate: "2026-12-31" },
      reminders: [{ id: "r1", kind: "relative", offsetMinutes: 30 }],
    });
    let c14 = getTask(c14Id);
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c14Id,
      projectId: shared.projectId,
      occurrenceId: c14.occurrenceId!,
      completedOnDate: "2026-12-31",
    });
    c14 = getTask(c14Id);
    expect(c14).toMatchObject({
      completed: true,
      completedVersion: 2,
      recurrence: null,
      occurrenceId: null,
      remindersPaused: false,
    });
    const c14Reminders = ctx.db.prepare(
      "SELECT status FROM task_reminder_instances WHERE task_id = ?",
    ).all(c14Id);
    expect(c14Reminders.every(r => r.status === "cancelled")).toBe(true);

    // C27: monthly 2027-01-31 -> 2027-02-28 -> 2027-03-31 preserving anchorDay 31.
    const c27Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c27Id,
      projectId: shared.projectId,
      title: "Month-end close",
      dueDate: "2027-01-31",
      recurrence: { frequency: "monthly", mode: "schedule", interval: 1 },
    });
    let c27 = getTask(c27Id);
    expect(c27.recurrence?.anchorDay).toBe(31);
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c27Id,
      projectId: shared.projectId,
      occurrenceId: c27.occurrenceId!,
      completedOnDate: "2027-01-31",
    });
    c27 = getTask(c27Id);
    expect(c27.dueDate).toBe("2027-02-28");
    expect(c27.recurrence?.anchorDay).toBe(31);
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c27Id,
      projectId: shared.projectId,
      occurrenceId: c27.occurrenceId!,
      completedOnDate: "2027-02-28",
    });
    expect(getTask(c27Id).dueDate).toBe("2027-03-31");

    // C28: annual 2028-02-29 -> 2029-02-28 -> ... -> 2032-02-29 preserving anchorDay 29.
    const c28Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c28Id,
      projectId: shared.projectId,
      title: "Leap day audit",
      dueDate: "2028-02-29",
      recurrence: { frequency: "yearly", mode: "schedule", interval: 1 },
    });
    let c28 = getTask(c28Id);
    expect(c28.recurrence?.anchorDay).toBe(29);
    for (const [completedDate, expectedNext] of [
      ["2028-02-29", "2029-02-28"],
      ["2029-02-28", "2030-02-28"],
      ["2030-02-28", "2031-02-28"],
      ["2031-02-28", "2032-02-29"],
    ] as const) {
      applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId: c28Id,
        projectId: shared.projectId,
        occurrenceId: c28.occurrenceId!,
        completedOnDate: completedDate,
      });
      c28 = getTask(c28Id);
      expect(c28.dueDate).toBe(expectedNext);
      expect(c28.recurrence?.anchorDay).toBe(29);
    }

    // forever: true completes the series permanently and cancels reminders.
    const foreverId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: foreverId,
      projectId: shared.projectId,
      title: "Stop repeating",
      dueDate: "2026-12-30",
      recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
      reminders: [{ id: "r-forever", kind: "relative", offsetMinutes: 15 }],
    });
    let foreverTask = getTask(foreverId);
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: foreverId,
      projectId: shared.projectId,
      occurrenceId: foreverTask.occurrenceId!,
      completedOnDate: "2026-12-30",
      forever: true,
    });
    foreverTask = getTask(foreverId);
    expect(foreverTask.completed).toBe(true);
    expect(foreverTask.remindersPaused).toBe(false);
    const completionRow = ctx.db.prepare(
      "SELECT next_due_date FROM task_occurrence_completions WHERE task_id = ?",
    ).get(foreverId);
    expect(completionRow?.next_due_date).toBeNull();
    const foreverReminders = ctx.db.prepare(
      "SELECT status FROM task_reminder_instances WHERE task_id = ?",
    ).all(foreverId);
    expect(foreverReminders.every(r => r.status === "cancelled")).toBe(true);

    // Deleting a task causes subsequent task.completeOccurrence to return conflict ["deleted"].
    const delOp = { id: randomUUID(), kind: "task.delete" as const, taskId: c27Id, projectId: shared.projectId };
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, delOp);
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c27Id,
      projectId: shared.projectId,
      occurrenceId: getTask(c27Id).occurrenceId!,
      completedOnDate: "2027-03-31",
    })).toMatchObject({ outcome: "conflict", conflicts: ["deleted"] });
  } finally {
    ctx.cleanup();
  }
});

it("maintains reminder instances for C26, C34 conflicts, clearRemindersPaused, and delete cancellation", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Reminder Lab");
    const scope = { ...owner, ...shared };

    const getTask = (taskId: string) =>
      listProjectSnapshot(ctx.db, owner.ownerId, scope, null).tasks.find(t => t.id === taskId)!;
    const getInstances = (taskId: string) =>
      ctx.db.prepare(
        "SELECT reminder_id, fire_at_iso, status, schedule_version FROM task_reminder_instances WHERE task_id = ? ORDER BY status, reminder_id, fire_at_iso",
      ).all(taskId) as Array<{ reminder_id: string; fire_at_iso: string; status: string; schedule_version: number }>;

    // C26: fixed 12:00 reminder stays at 12:00 while relative 30m reminder moves from 15:30 to 16:30.
    const c26Id = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c26Id,
      projectId: shared.projectId,
      title: "Client call",
      dueDate: "2026-12-30",
      dueTime: "16:00",
      dueTz: "UTC",
      reminders: [
        { id: "fixed-noon", kind: "fixed", date: "2026-12-30", time: "12:00", timeZone: "UTC" },
        { id: "rel-30m", kind: "relative", offsetMinutes: 30 },
      ],
    });
    const active = getInstances(c26Id).filter(r => r.status === "scheduled");
    expect(active).toEqual([
      { reminder_id: "fixed-noon", fire_at_iso: "2026-12-30T12:00:00.000Z", status: "scheduled", schedule_version: 1 },
      { reminder_id: "rel-30m", fire_at_iso: "2026-12-30T15:30:00.000Z", status: "scheduled", schedule_version: 1 },
    ]);

    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c26Id,
      projectId: shared.projectId,
      schedule: {
        value: { dueDate: "2026-12-30", dueTime: "17:00", dueTz: "UTC", recurrence: null },
        baseVersion: 1,
      },
    });
    const allC26 = getInstances(c26Id);
    expect(allC26.filter(r => r.status === "cancelled")).toHaveLength(2);
    expect(allC26.filter(r => r.status === "scheduled")).toEqual([
      { reminder_id: "fixed-noon", fire_at_iso: "2026-12-30T12:00:00.000Z", status: "scheduled", schedule_version: 2 },
      { reminder_id: "rel-30m", fire_at_iso: "2026-12-30T16:30:00.000Z", status: "scheduled", schedule_version: 2 },
    ]);

    // C34 branch 1: completing via task.update with stale expectedScheduleVersion pauses reminders.
    const c34aRes = applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c26Id,
      projectId: shared.projectId,
      completed: { value: true, baseVersion: 1 },
      expectedScheduleVersion: 1,
    });
    expect(c34aRes).toMatchObject({ outcome: "conflict", conflicts: ["completed-vs-reschedule"] });
    expect(getTask(c26Id).completed).toBe(false);
    expect(getTask(c26Id).remindersPaused).toBe(true);
    expect(getInstances(c26Id).filter(r => r.status === "paused")).toHaveLength(2);
    expect(getInstances(c26Id).filter(r => r.status === "scheduled")).toHaveLength(0);

    // clearRemindersPaused resets remindersPaused and rebuilds scheduled instances.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c26Id,
      projectId: shared.projectId,
      clearRemindersPaused: true,
    });
    expect(getTask(c26Id).remindersPaused).toBe(false);
    expect(getInstances(c26Id).filter(r => r.status === "scheduled")).toHaveLength(2);

    // C34 via task.completeOccurrence with stale expectedScheduleVersion pauses reminders.
    const c34OccRes = applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.completeOccurrence",
      taskId: c26Id,
      projectId: shared.projectId,
      occurrenceId: getTask(c26Id).occurrenceId!,
      completedOnDate: "2026-12-30",
      expectedScheduleVersion: 1,
    });
    expect(c34OccRes).toMatchObject({ outcome: "conflict", conflicts: ["completed-vs-reschedule"] });
    expect(getTask(c26Id).completed).toBe(false);
    expect(getTask(c26Id).remindersPaused).toBe(true);
    expect(getInstances(c26Id).filter(r => r.status === "paused")).toHaveLength(2);

    // C34 branch 2: rescheduling an already-completed task with stale expectedCompletedVersion.
    const c34bId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: c34bId,
      projectId: shared.projectId,
      title: "Already finished",
      dueDate: "2026-12-30",
      dueTime: "10:00",
      dueTz: "UTC",
      reminders: [{ id: "rel-10m", kind: "relative", offsetMinutes: 10 }],
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c34bId,
      projectId: shared.projectId,
      completed: { value: true, baseVersion: 1 },
    });
    expect(getInstances(c34bId).every(r => r.status === "cancelled")).toBe(true);
    const c34bRes = applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c34bId,
      projectId: shared.projectId,
      schedule: {
        value: { dueDate: "2026-12-31", dueTime: "10:00", dueTz: "UTC", recurrence: null },
        baseVersion: 1,
      },
      expectedCompletedVersion: 1,
    });
    expect(c34bRes).toMatchObject({ outcome: "conflict", conflicts: ["completed-vs-reschedule"] });
    expect(getTask(c34bId).completed).toBe(true);
    expect(getTask(c34bId).remindersPaused).toBe(true);
    expect(getTask(c34bId).dueDate).toBe("2026-12-30");

    // Reopening a completed task rebuilds reminder instances.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.update",
      taskId: c34bId,
      projectId: shared.projectId,
      completed: { value: false, baseVersion: 2 },
      clearRemindersPaused: true,
    });
    expect(getTask(c34bId).completed).toBe(false);
    expect(getTask(c34bId).remindersPaused).toBe(false);
    expect(getInstances(c34bId).filter(r => r.status === "scheduled")).toHaveLength(1);

    // Deleting a task cancels active reminder instances.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scope, {
      id: randomUUID(),
      kind: "task.delete",
      taskId: c34bId,
      projectId: shared.projectId,
    });
    expect(getInstances(c34bId).every(r => r.status === "cancelled")).toBe(true);
  } finally {
    ctx.cleanup();
  }
});

it("enforces subtask depth 4, cycle checks, triggers, section inheritance, and parentId conflict merging", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const projA = ctx.addSharedProject(owner.ownerId, "Project A");
    const projB = ctx.addSharedProject(owner.ownerId, "Project B");
    const scopeA = { ...owner, ...projA };
    const scopeB = { ...owner, ...projB };

    const secId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "section.create",
      sectionId: secId,
      projectId: projA.projectId,
      name: "Active",
    });

    const t1 = randomUUID();
    const t2 = randomUUID();
    const t3 = randomUUID();
    const t4 = randomUUID();
    const t5 = randomUUID();
    const otherTask = randomUUID();

    // Create 4-level hierarchy; child omits sectionId and inherits parent sectionId.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: t1,
      projectId: projA.projectId,
      sectionId: secId,
      title: "Level 1",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: t2,
      projectId: projA.projectId,
      parentId: t1,
      title: "Level 2",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: t3,
      projectId: projA.projectId,
      parentId: t2,
      sectionId: null,
      title: "Level 3 explicit null section",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: t4,
      projectId: projA.projectId,
      parentId: t3,
      title: "Level 4",
    });

    // Level 5 is rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.create",
        taskId: t5,
        projectId: projA.projectId,
        parentId: t4,
        title: "Level 5",
      }),
    ).toThrow("Invalid");

    // Cross-project parent is rejected.
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeB, {
      id: randomUUID(),
      kind: "task.create",
      taskId: otherTask,
      projectId: projB.projectId,
      title: "Other project task",
    });
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: projA.projectId,
        parentId: otherTask,
        title: "Cross project child",
      }),
    ).toThrow("Invalid");

    // Self-cycle, 2-hop cycle, and 3-hop cycle are rejected.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: t1,
        projectId: projA.projectId,
        parentId: { value: t1, baseVersion: 1 },
      }),
    ).toThrow("Invalid");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: t1,
        projectId: projA.projectId,
        parentId: { value: t2, baseVersion: 1 },
      }),
    ).toThrow("Invalid");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: t1,
        projectId: projA.projectId,
        parentId: { value: t3, baseVersion: 1 },
      }),
    ).toThrow("Invalid");

    // Reparenting a subtree that would exceed depth 4 is rejected.
    const branchRoot = randomUUID();
    const branchChild = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: branchRoot,
      projectId: projA.projectId,
      title: "Branch root",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.create",
      taskId: branchChild,
      projectId: projA.projectId,
      parentId: branchRoot,
      title: "Branch child",
    });
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: branchRoot,
        projectId: projA.projectId,
        parentId: { value: t3, baseVersion: 1 },
      }),
    ).toThrow("Invalid");

    // Check section inheritance and parentVersion in snapshot.
    let snap = listProjectSnapshot(ctx.db, owner.ownerId, scopeA, null);
    const byId = new Map(snap.tasks.map(task => [task.id, task]));
    expect(byId.get(t1)?.sectionId).toBe(secId);
    expect(byId.get(t2)?.sectionId).toBe(secId);
    expect(byId.get(t3)?.sectionId).toBeNull();
    expect(byId.get(t4)?.sectionId).toBeNull();
    expect(byId.get(t2)?.parentId).toBe(t1);
    expect(byId.get(t2)?.parentVersion).toBe(1);

    // Direct SQL triggers reject self-parent and cross-project parent on insert and update.
    // On INSERT, SQLite evaluates same-timing triggers in reverse creation order, so the
    // cross-project check rejects the nonexistent self row before the self-parent trigger runs.
    expect(() =>
      ctx.db.prepare(
        "INSERT INTO tasks (id, project_id, parent_id, created_by, title) VALUES (?, ?, ?, ?, ?)",
      ).run("self-sql-id", projA.projectId, "self-sql-id", owner.ownerId, "Self"),
    ).toThrow(/Task cannot be its own parent|Parent task must belong to the same project/);
    expect(() =>
      ctx.db.prepare("UPDATE tasks SET parent_id = ? WHERE id = ?").run(t1, t1),
    ).toThrow(/Task cannot be its own parent/);
    expect(() =>
      ctx.db.prepare(
        "INSERT INTO tasks (id, project_id, parent_id, created_by, title) VALUES (?, ?, ?, ?, ?)",
      ).run("cross-sql-id", projA.projectId, otherTask, owner.ownerId, "Cross"),
    ).toThrow(/Parent task must belong to the same project/);
    expect(() =>
      ctx.db.prepare("UPDATE tasks SET parent_id = ? WHERE id = ?").run(otherTask, t2),
    ).toThrow(/Parent task must belong to the same project/);

    // Reparenting bumps parentVersion, and a stale parentId edit conflicts while title merges independently.
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: branchChild,
        projectId: projA.projectId,
        parentId: { value: null, baseVersion: 1 },
      }),
    ).toMatchObject({ outcome: "applied" });
    const mixedRes = applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
      id: randomUUID(),
      kind: "task.update",
      taskId: branchChild,
      projectId: projA.projectId,
      parentId: { value: t1, baseVersion: 1 },
      title: { value: "Merged child title", baseVersion: 1 },
    });
    expect(mixedRes).toMatchObject({ outcome: "conflict", conflicts: ["parentId"] });

    snap = listProjectSnapshot(ctx.db, owner.ownerId, scopeA, null);
    const updatedChild = snap.tasks.find(task => task.id === branchChild)!;
    expect(updatedChild.parentId).toBeNull();
    expect(updatedChild.parentVersion).toBe(2);
    expect(updatedChild.title).toBe("Merged child title");
    expect(updatedChild.titleVersion).toBe(2);

    // Converging stale parentId edit does not conflict.
    expect(
      applyWorkspaceOperation(ctx.db, owner.ownerId, scopeA, {
        id: randomUUID(),
        kind: "task.update",
        taskId: branchChild,
        projectId: projA.projectId,
        parentId: { value: null, baseVersion: 1 },
      }),
    ).toMatchObject({ outcome: "applied" });
  } finally {
    ctx.cleanup();
  }
});

it("moves task subtrees atomically across projects and cascades delete with reminder cancellation", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const personalSrc = { projectId: randomUUID(), grantId: randomUUID() };
    const personalDest = { projectId: randomUUID(), grantId: randomUUID() };
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...personalSrc,
      name: "Personal Source",
      parentId: null,
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...personalDest,
      name: "Personal Dest",
      parentId: null,
    });
    const sharedDest = ctx.addSharedProject(owner.ownerId, "Shared Dest");

    const personalLabel = randomUUID();
    const srcSharedLabel = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "label.create",
      labelId: personalLabel,
      projectId: null,
      name: "PersonalKeep",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
      id: randomUUID(),
      kind: "label.create",
      labelId: srcSharedLabel,
      projectId: personalSrc.projectId,
      name: "ProjectDrop",
    });

    const grandParent = randomUUID();
    const parent = randomUUID();
    const child = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: grandParent,
      projectId: personalSrc.projectId,
      title: "Grandparent",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: parent,
      projectId: personalSrc.projectId,
      parentId: grandParent,
      title: "Parent",
      labelIds: [personalLabel, srcSharedLabel],
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: child,
      projectId: personalSrc.projectId,
      parentId: parent,
      title: "Child with https://example.test",
      labelIds: [personalLabel, srcSharedLabel],
      dueDate: "2026-12-30",
      dueTime: "10:00",
      dueTz: "UTC",
      reminders: [{ id: "r-child", kind: "relative", offsetMinutes: 15 }],
    });

    // Moving parent to a shared project fails when any descendant contains a link.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
        id: randomUUID(),
        kind: "task.move",
        taskId: parent,
        fromProjectId: personalSrc.projectId,
        toProjectId: sharedDest.projectId,
        toGrantId: sharedDest.grantId,
      }),
    ).toThrow("Invalid");

    // Verify rollback left parent and child in source project.
    const srcAfterReject = listProjectSnapshot(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, null);
    expect(srcAfterReject.tasks.find(task => task.id === parent)?.projectId).toBe(personalSrc.projectId);
    expect(srcAfterReject.tasks.find(task => task.id === child)?.projectId).toBe(personalSrc.projectId);

    // Moving parent to personalDest clears root parentId, moves child atomically, and strips shared labels.
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalSrc }, {
      id: randomUUID(),
      kind: "task.move",
      taskId: parent,
      fromProjectId: personalSrc.projectId,
      toProjectId: personalDest.projectId,
      toGrantId: personalDest.grantId,
    });

    const destSnap = listProjectSnapshot(ctx.db, owner.ownerId, { ...owner, ...personalDest }, null);
    const movedParent = destSnap.tasks.find(task => task.id === parent)!;
    const movedChild = destSnap.tasks.find(task => task.id === child)!;
    expect(movedParent.parentId).toBeNull();
    expect(movedParent.parentVersion).toBe(2);
    expect(movedParent.labelIds).toEqual([personalLabel]);
    expect(movedChild.parentId).toBe(parent);
    expect(movedChild.projectId).toBe(personalDest.projectId);
    expect(movedChild.labelIds).toEqual([personalLabel]);

    // Deleting parent cascades soft-delete and cancels reminders on descendants.
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...personalDest }, {
      id: randomUUID(),
      kind: "task.delete",
      taskId: parent,
      projectId: personalDest.projectId,
    });
    const afterDelete = listProjectSnapshot(ctx.db, owner.ownerId, { ...owner, ...personalDest }, null);
    expect(afterDelete.tasks.find(task => task.id === parent)?.deleted).toBe(true);
    expect(afterDelete.tasks.find(task => task.id === child)?.deleted).toBe(true);
    const childReminders = ctx.db.prepare(
      "SELECT status FROM task_reminder_instances WHERE task_id = ?",
    ).all(child);
    expect(childReminders.length).toBeGreaterThan(0);
    expect(childReminders.every(row => row.status === "cancelled")).toBe(true);
  } finally {
    ctx.cleanup();
  }
});

it("persists view preferences and filters revoked projects and inaccessible labels", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const member = ctx.addUser("member-1", "member@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Shared View Project");
    const memberGrant = ctx.grantUser(shared.projectId, member.ownerId);
    const sharedOwnerScope = { ...owner, ...shared };

    const ownerPersonalLabel = randomUUID();
    const sharedLabel = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "label.create",
      labelId: ownerPersonalLabel,
      projectId: null,
      name: "OwnerPrivateLabel",
    });
    applyWorkspaceOperation(ctx.db, owner.ownerId, sharedOwnerScope, {
      id: randomUUID(),
      kind: "label.create",
      labelId: sharedLabel,
      projectId: shared.projectId,
      name: "SharedLabel",
    });

    // Save preferences for built-in view, shared project, and shared label.
    applyWorkspaceOperation(ctx.db, member.ownerId, member, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: "today",
      layout: "calendar",
      groupBy: "priority",
      calendarSpan: "week",
      boardGroupKey: null,
    });
    applyWorkspaceOperation(ctx.db, member.ownerId, { ...member, projectId: shared.projectId, grantId: memberGrant }, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: `project:${shared.projectId}`,
      layout: "board",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: "section:none",
    });
    applyWorkspaceOperation(ctx.db, member.ownerId, member, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: `label:${sharedLabel}`,
      layout: "list",
      groupBy: "label",
      calendarSpan: null,
      boardGroupKey: null,
    });

    // Upsert updates existing preference.
    applyWorkspaceOperation(ctx.db, member.ownerId, member, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: "today",
      layout: "board",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: "priority:1",
    });

    // Member cannot set preference for owner's personal label.
    expect(() =>
      applyWorkspaceOperation(ctx.db, member.ownerId, member, {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `label:${ownerPersonalLabel}`,
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      }),
    ).toThrow("Forbidden");

    expect(listViewPreferences(ctx.db, member.ownerId, member).preferences).toEqual([
      {
        viewKey: `label:${sharedLabel}`,
        layout: "list",
        groupBy: "label",
        calendarSpan: null,
        boardGroupKey: null,
      },
      {
        viewKey: `project:${shared.projectId}`,
        layout: "board",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: "section:none",
      },
      {
        viewKey: "today",
        layout: "board",
        groupBy: "priority",
        calendarSpan: null,
        boardGroupKey: "priority:1",
      },
    ]);

    // Revoking project removes both project and shared label preferences and blocks writes.
    ctx.db.prepare("DELETE FROM project_grants WHERE project_id = ? AND user_id = ?").run(
      shared.projectId,
      member.ownerId,
    );
    expect(listViewPreferences(ctx.db, member.ownerId, member).preferences).toEqual([
      {
        viewKey: "today",
        layout: "board",
        groupBy: "priority",
        calendarSpan: null,
        boardGroupKey: "priority:1",
      },
    ]);
    expect(() =>
      applyWorkspaceOperation(ctx.db, member.ownerId, member, {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `project:${shared.projectId}`,
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      }),
    ).toThrow("Forbidden");
  } finally {
    ctx.cleanup();
  }
});

it("persists tableColumns, preserves them when omitted, clears on null, and rejects invalid arrays", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");

    // Set tableColumns explicitly.
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: "today",
      layout: "table",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
      tableColumns: ["project", "due", "priority"],
    });
    expect(listViewPreferences(ctx.db, owner.ownerId, owner).preferences).toEqual([
      {
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: ["project", "due", "priority"],
      },
    ]);

    // Subsequent update omitting tableColumns preserves the existing selection.
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: "today",
      layout: "list",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: null,
    });
    expect(listViewPreferences(ctx.db, owner.ownerId, owner).preferences).toEqual([
      {
        viewKey: "today",
        layout: "list",
        groupBy: "priority",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: ["project", "due", "priority"],
      },
    ]);

    // Setting tableColumns to null clears it and omits the property from the response.
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "view.setPreference",
      viewKey: "today",
      layout: "table",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
      tableColumns: null,
    });
    const cleared = listViewPreferences(ctx.db, owner.ownerId, owner).preferences;
    expect(cleared).toEqual([
      {
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
    ]);
    expect("tableColumns" in cleared[0]).toBe(false);

    // Reject invalid arrays, duplicates, unknown keys, and non-arrays.
    for (const badColumns of [
      ["due", "due"],
      ["unknown"],
      "due",
      ["project", "section", "due", "deadline", "duration", "priority", "labels", "extra"],
    ]) {
      expect(() =>
        applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
          id: randomUUID(),
          kind: "view.setPreference",
          viewKey: "today",
          layout: "table",
          groupBy: "section",
          calendarSpan: null,
          boardGroupKey: null,
          tableColumns: badColumns,
        }),
      ).toThrow("Invalid");
    }
  } finally {
    ctx.cleanup();
  }
});

it("records private focus sessions, validates payloads, handles conflicts, paginates, unlinks on revoke, and updates on task.move", () => {
  const ctx = createWorkspaceDb();
  try {
    const owner = ctx.addUser("owner-1", "owner@example.test");
    const member = ctx.addUser("member-1", "member@example.test");
    const shared = ctx.addSharedProject(owner.ownerId, "Shared Focus Project");
    const memberGrant = ctx.grantUser(shared.projectId, member.ownerId);
    const ownerSharedScope = { ...owner, ...shared };
    const memberSharedScope = { ...member, projectId: shared.projectId, grantId: memberGrant };

    const ownerPersonal = { projectId: randomUUID(), grantId: randomUUID() };
    applyWorkspaceOperation(ctx.db, owner.ownerId, owner, {
      id: randomUUID(),
      kind: "project.create",
      ...ownerPersonal,
      name: "Owner Personal",
      parentId: null,
    });

    const sharedTaskId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: sharedTaskId,
      projectId: shared.projectId,
      title: "Shared focus task",
    });

    const personalTaskId = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...ownerPersonal }, {
      id: randomUUID(),
      kind: "task.create",
      taskId: personalTaskId,
      projectId: ownerPersonal.projectId,
      title: "Personal focus task",
    });

    // Record countdown session for owner and stopwatch session for member.
    const ownerSessionId = randomUUID();
    const ownerOp = {
      id: randomUUID(),
      kind: "focus.recordSession" as const,
      sessionId: ownerSessionId,
      taskId: sharedTaskId,
      projectId: shared.projectId,
      mode: "countdown" as const,
      startedAt: "2026-12-29T10:00:00.000Z",
      completedAt: "2026-12-29T10:25:00.000Z",
      durationSeconds: 1500,
      plannedSeconds: 1500,
    };
    const r1 = applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, ownerOp);
    expect(r1).toEqual({ receipt: ownerOp.id, outcome: "applied" });

    // Idempotent retry returns the same receipt.
    expect(applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, ownerOp)).toEqual(r1);

    // Duplicate sessionId with a new operation id throws Conflict.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
        ...ownerOp,
        id: randomUUID(),
      }),
    ).toThrow("Conflict");

    // Cross-project and missing task references throw Conflict.
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
        ...ownerOp,
        id: randomUUID(),
        sessionId: randomUUID(),
        taskId: personalTaskId,
      }),
    ).toThrow("Conflict");
    expect(() =>
      applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
        ...ownerOp,
        id: randomUUID(),
        sessionId: randomUUID(),
        taskId: randomUUID(),
      }),
    ).toThrow("Conflict");

    // Validation rejections.
    for (const bad of [
      { mode: "stopwatch", plannedSeconds: 600 },
      { mode: "countdown", plannedSeconds: null },
      { durationSeconds: 0 },
      { durationSeconds: 86_401 },
      { startedAt: "2026-12-29T11:00:00.000Z", completedAt: "2026-12-29T10:00:00.000Z" },
      { startedAt: "2026-12-29T10:00:00+02:00" },
    ]) {
      expect(() =>
        applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
          ...ownerOp,
          id: randomUUID(),
          sessionId: randomUUID(),
          ...bad,
        }),
      ).toThrow("Invalid");
    }

    const memberSessionId = randomUUID();
    applyWorkspaceOperation(ctx.db, member.ownerId, memberSharedScope, {
      id: randomUUID(),
      kind: "focus.recordSession",
      sessionId: memberSessionId,
      taskId: sharedTaskId,
      projectId: shared.projectId,
      mode: "stopwatch",
      startedAt: "2026-12-29T11:00:00.000Z",
      completedAt: "2026-12-29T11:10:00.000Z",
      durationSeconds: 600,
      plannedSeconds: null,
    });

    // Strict owner privacy: owner and member only see their own sessions.
    expect(listFocusSessions(ctx.db, owner.ownerId, owner, null).sessions).toEqual([
      {
        id: ownerSessionId,
        taskId: sharedTaskId,
        projectId: shared.projectId,
        mode: "countdown",
        startedAt: "2026-12-29T10:00:00.000Z",
        completedAt: "2026-12-29T10:25:00.000Z",
        durationSeconds: 1500,
        plannedSeconds: 1500,
      },
    ]);
    expect(listFocusSessions(ctx.db, member.ownerId, member, null).sessions).toEqual([
      {
        id: memberSessionId,
        taskId: sharedTaskId,
        projectId: shared.projectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T11:00:00.000Z",
        completedAt: "2026-12-29T11:10:00.000Z",
        durationSeconds: 600,
        plannedSeconds: null,
      },
    ]);

    // Moving sharedTaskId to owner's personal project relinks owner session and unlinks member session.
    applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
      id: randomUUID(),
      kind: "task.move",
      taskId: sharedTaskId,
      fromProjectId: shared.projectId,
      toProjectId: ownerPersonal.projectId,
      toGrantId: ownerPersonal.grantId,
    });
    expect(listFocusSessions(ctx.db, owner.ownerId, owner, null).sessions[0]).toMatchObject({
      id: ownerSessionId,
      taskId: sharedTaskId,
      projectId: ownerPersonal.projectId,
    });
    expect(listFocusSessions(ctx.db, member.ownerId, member, null).sessions[0]).toMatchObject({
      id: memberSessionId,
      taskId: null,
      projectId: null,
    });

    // Record another member session on a second shared task, then revoke and re-invite.
    const sharedTask2 = randomUUID();
    applyWorkspaceOperation(ctx.db, owner.ownerId, ownerSharedScope, {
      id: randomUUID(),
      kind: "task.create",
      taskId: sharedTask2,
      projectId: shared.projectId,
      title: "Second shared task",
    });
    const memberSession2 = randomUUID();
    applyWorkspaceOperation(ctx.db, member.ownerId, memberSharedScope, {
      id: randomUUID(),
      kind: "focus.recordSession",
      sessionId: memberSession2,
      taskId: sharedTask2,
      projectId: shared.projectId,
      mode: "countdown",
      startedAt: "2026-12-29T12:00:00.000Z",
      completedAt: "2026-12-29T12:15:00.000Z",
      durationSeconds: 900,
      plannedSeconds: 900,
    });

    ctx.db.prepare("DELETE FROM project_grants WHERE project_id = ? AND user_id = ?").run(
      shared.projectId,
      member.ownerId,
    );
    const afterRevoke = listFocusSessions(ctx.db, member.ownerId, member, null).sessions.find(
      s => s.id === memberSession2,
    );
    expect(afterRevoke).toMatchObject({ taskId: null, projectId: null });

    // Stale grant fails with Forbidden.
    expect(() =>
      applyWorkspaceOperation(ctx.db, member.ownerId, memberSharedScope, {
        id: randomUUID(),
        kind: "focus.recordSession",
        sessionId: randomUUID(),
        taskId: sharedTask2,
        projectId: shared.projectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T13:00:00.000Z",
        completedAt: "2026-12-29T13:05:00.000Z",
        durationSeconds: 300,
        plannedSeconds: null,
      }),
    ).toThrow("Forbidden");

    // Re-inviting with a new grant leaves old session unlinked.
    ctx.grantUser(shared.projectId, member.ownerId);
    const afterReinvite = listFocusSessions(ctx.db, member.ownerId, member, null).sessions.find(
      s => s.id === memberSession2,
    );
    expect(afterReinvite).toMatchObject({ taskId: null, projectId: null });

    // Pagination (>50 rows) ordered by id ASC with more flag.
    for (let i = 0; i < 54; i += 1) {
      applyWorkspaceOperation(ctx.db, owner.ownerId, { ...owner, ...ownerPersonal }, {
        id: randomUUID(),
        kind: "focus.recordSession",
        sessionId: randomUUID(),
        taskId: personalTaskId,
        projectId: ownerPersonal.projectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T14:00:00.000Z",
        completedAt: "2026-12-29T14:01:00.000Z",
        durationSeconds: 60,
        plannedSeconds: null,
      });
    }
    const page1 = listFocusSessions(ctx.db, owner.ownerId, owner, null);
    expect(page1.sessions).toHaveLength(50);
    expect(page1.more).toBe(true);
    const ids1 = page1.sessions.map(s => s.id);
    expect(ids1).toEqual([...ids1].sort());

    const page2 = listFocusSessions(ctx.db, owner.ownerId, owner, ids1[ids1.length - 1]);
    expect(page2.sessions).toHaveLength(5);
    expect(page2.more).toBe(false);
    expect(page2.sessions[0].id > ids1[ids1.length - 1]).toBe(true);
  } finally {
    ctx.cleanup();
  }
});
