// @vitest-environment node
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { attachmentsRequest } from "./attachments-http";
import { actor, authenticate } from "./auth";
import { inboxRequest } from "./inbox-http";
import { projectRequest } from "./project-http";
import { createService } from "./service";
import { workspaceRequest } from "./workspace-http";

const ORIGIN = "http://127.0.0.1:3000";
const MIGRATIONS = [
  "001-private-inbox",
  "002-auth",
  "003-private-links",
  "004-projects",
  "005-workspace",
  "006-scheduling",
  "007-views-and-subtasks",
  "008-table-and-focus",
  "009-attachments",
  "010-project-sharing", "011-invitation-links", "012-team-workspaces", "013-project-guests",
];

function post(path: string, body: unknown, cookie = "", source = ORIGIN) {
  return new Request(ORIGIN + "/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: source, cookie },
    body: JSON.stringify(body),
  });
}

async function setupEnv() {
  const dir = mkdtempSync(join(tmpdir(), "tw-sharing-"));
  const file = join(dir, "test.sqlite");
  const attachDir = join(dir, "images");
  writeFileSync(file, "");
  const env = { ...process.env, BETTER_AUTH_URL: ORIGIN, TODOWOW_DB: file };
  const service = createService(file, ORIGIN, randomBytes(32).toString("hex"));
  for (const migration of MIGRATIONS) {
    service.db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
  }
  const pngBytes = await sharp({
    create: { width: 16, height: 16, channels: 4, background: { r: 220, g: 76, b: 62, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const createSession = async (email: string, password: string) => {
    const link = execFileSync(process.execPath, ["scripts/invite.mjs", email], {
      env,
      encoding: "utf8",
    });
    const invite = new URL(link.trim()).hash.slice("#invite=".length);
    const acceptRes = await authenticate(
      service,
      post("auth/accept-invite", { email, password, invite }),
    );
    expect(acceptRes.status).toBe(200);
    const cookie = acceptRes.headers.getSetCookie()[0].split(";")[0];
    const userId = await actor(service, new Headers({ cookie }));
    expect(userId).toBeTruthy();
    const scopeRes = await inboxRequest(
      service,
      new Request(ORIGIN + "/api/inbox/scope", { headers: { cookie } }),
    );
    expect(scopeRes.status).toBe(200);
    const scope = (await scopeRes.json()) as { ownerId: string; generation: string };
    return { userId: userId!, cookie, scope };
  };

  const attachConfig = { dir: attachDir, maxBytes: 25_000_000 };
  return { dir, service, pngBytes, attachConfig, createSession };
}

it("reviews URLs, blocks unextractable links, detaches sub-projects, enforces non-enumeration and stale confirmations", async () => {
  const { dir, service, pngBytes, attachConfig, createSession } = await setupEnv();
  const ws = (resource: string, body: unknown, cookie: string, source = ORIGIN) =>
    workspaceRequest(service, post("workspace/" + resource, body, cookie, source));
  const att = (action: string, body: unknown, cookie: string) =>
    attachmentsRequest(service, post("attachments/" + action, body, cookie), { config: attachConfig });

  try {
    const owner = await createSession("owner@example.test", "StrongPass!123");
    const viewer = await createSession("viewer@example.test", "StrongPass!456");
    const editor = await createSession("editor@example.test", "StrongPass!789");

    // Ensure owner inbox and create personal project + nested sub-project.
    expect((await ws("grants", { scope: owner.scope, after: null }, owner.cookie)).status).toBe(200);
    const projectId = randomUUID();
    const ownerGrantId = randomUUID();
    const childProjectId = randomUUID();
    const childGrantId = randomUUID();
    const projectScope = { ...owner.scope, projectId, grantId: ownerGrantId };

    expect((await ws("operations", {
      scope: owner.scope,
      operation: {
        id: randomUUID(),
        kind: "project.create",
        projectId,
        grantId: ownerGrantId,
        name: "Launch Plan",
        parentId: null,
        description: "See https://example.test/project?a=1&b=2 before kickoff.",
      },
    }, owner.cookie)).status).toBe(200);

    expect((await ws("operations", {
      scope: owner.scope,
      operation: {
        id: randomUUID(),
        kind: "project.create",
        projectId: childProjectId,
        grantId: childGrantId,
        name: "Private Child",
        parentId: projectId,
      },
    }, owner.cookie)).status).toBe(200);

    const sectionId = randomUUID();
    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "section.create",
        sectionId,
        projectId,
        name: "Research",
        description: "Notes at https://example.test/sec",
      },
    }, owner.cookie)).status).toBe(200);

    const gluedTaskId = randomUUID();
    const blockedTaskId = randomUUID();
    const deletedTaskId = randomUUID();

    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: gluedTaskId,
        projectId,
        sectionId,
        title: "Readhttps://example.test/spec?v=2",
        description: "Keep https://example.test/desc?x=1&y=2 private",
      },
    }, owner.cookie)).status).toBe(200);

    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: blockedTaskId,
        projectId,
        title: "Visit www.example.test soon",
      },
    }, owner.cookie)).status).toBe(200);

    // Soft-deleted pre-sharing task with URL stays hidden from collaborators, intact for owner.
    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: deletedTaskId,
        projectId,
        title: "Deleted https://example.test/old",
      },
    }, owner.cookie)).status).toBe(200);
    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "task.delete",
        taskId: deletedTaskId,
        projectId,
      },
    }, owner.cookie)).status).toBe(200);

    // Upload image to project so review reports images: 1.
    const imageId = randomUUID();
    const uploadRes = await attachmentsRequest(
      service,
      new Request(ORIGIN + "/api/attachments/upload", {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          origin: ORIGIN,
          cookie: owner.cookie,
          "x-todowow-upload": encodeURIComponent(
            JSON.stringify({ scope: projectScope, taskId: null, id: imageId, name: "brief.png" }),
          ),
        },
        body: new Uint8Array(pngBytes),
      }),
      { config: attachConfig },
    );
    expect(uploadRes.status).toBe(200);

    // Invalid origin rejected with 403.
    expect((await ws("sharing", { scope: projectScope, action: "review" }, owner.cookie, "https://evil.test")).status).toBe(403);

    // Review reports blocked item, edits, image count, and detached sub-project.
    const blockedReviewRes = await ws("sharing", { scope: projectScope, action: "review" }, owner.cookie);
    expect(blockedReviewRes.status).toBe(200);
    const blockedReview = (await blockedReviewRes.json()) as {
      confirmation: string;
      images: number;
      blocked: string;
      blockedItems: Array<{ label: string; reason: string }>;
      detachedSubprojects: number;
      edits: Array<{ target: string; field: string; original: string; text: string; urls: string[]; ambiguous: boolean }>;
    };
    expect(blockedReview.images).toBe(1);
    expect(blockedReview.detachedSubprojects).toBe(1);
    expect(blockedReview.blockedItems).toHaveLength(1);
    expect(blockedReview.blockedItems[0]?.label).toContain("www.example.test");
    expect(blockedReview.edits.some(e => e.ambiguous && e.urls.includes("https://example.test/spec?v=2"))).toBe(true);

    // Inviting while blocked fails with 409.
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "viewer@example.test",
      role: "viewer",
      confirmation: blockedReview.confirmation,
    }, owner.cookie)).status).toBe(409);

    // Fix blocked task title.
    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "task.update",
        taskId: blockedTaskId,
        projectId,
        title: { value: "Visit vendor office soon", baseVersion: 1 },
      },
    }, owner.cookie)).status).toBe(200);

    // Stale confirmation returns 409.
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "viewer@example.test",
      role: "viewer",
      confirmation: blockedReview.confirmation,
    }, owner.cookie)).status).toBe(409);

    // Fresh review clears blocked items.
    const freshReview = (await (await ws("sharing", { scope: projectScope, action: "review" }, owner.cookie)).json()) as {
      confirmation: string;
      blocked: string;
      blockedItems: unknown[];
      edits: Array<{ target: string; field: string; urls: string[] }>;
    };
    expect(freshReview.blocked).toBe("");
    expect(freshReview.blockedItems).toHaveLength(0);
    expect(freshReview.edits).toHaveLength(4);

    // Unknown and self recipients return 422.
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "nobody@example.test",
      role: "viewer",
      confirmation: freshReview.confirmation,
    }, owner.cookie)).status).toBe(422);
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "OWNER@example.test",
      role: "editor",
      confirmation: freshReview.confirmation,
    }, owner.cookie)).status).toBe(422);

    // Invite Viewer by email (trimmed & case-insensitive).
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "  Viewer@Example.test  ",
      role: "viewer",
      confirmation: freshReview.confirmation,
    }, owner.cookie)).status).toBe(200);

    // Child project stayed personal and detached at top level.
    const childRow = service.db.prepare("SELECT kind, parent_id FROM projects WHERE id = ?").get(childProjectId);
    expect(childRow).toEqual({ kind: "personal", parent_id: null });

    // Owner cannot nest restricted project back under a personal parent.
    expect((await ws("operations", {
      scope: projectScope,
      operation: {
        id: randomUUID(),
        kind: "project.update",
        projectId,
        baseVersion: 2,
        parentId: childProjectId,
      },
    }, owner.cookie)).status).toBe(400);

    // Private links stored owner-only.
    const afterInviteReview = (await (await ws("sharing", { scope: projectScope, action: "review" }, owner.cookie)).json()) as {
      confirmation: string;
      links: string[];
      people: Array<{ id: string; email: string; role: string; pending: boolean }>;
    };
    expect(afterInviteReview.links).toEqual([
      "https://example.test/project?a=1&b=2",
      "https://example.test/sec",
    ]);
    expect(afterInviteReview.people).toHaveLength(1);
    expect(afterInviteReview.people[0]).toMatchObject({
      email: "viewer@example.test",
      role: "viewer",
      pending: true,
    });

    // Duplicate invitation returns 422.
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "viewer@example.test",
      role: "editor",
      confirmation: afterInviteReview.confirmation,
    }, owner.cookie)).status).toBe(422);

    // Invite Editor as well.
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "editor@example.test",
      role: "editor",
      confirmation: afterInviteReview.confirmation,
    }, owner.cookie)).status).toBe(200);

    // DB triggers prevent inviting owner or setting owner grant role to viewer.
    expect(() =>
      service.db
        .prepare("INSERT INTO project_invitations (id, project_id, recipient, role) VALUES (?, ?, ?, ?)")
        .run(randomUUID(), projectId, owner.userId, "viewer"),
    ).toThrow();
    expect(() =>
      service.db
        .prepare("UPDATE project_grants SET role = 'viewer' WHERE project_id = ? AND user_id = ?")
        .run(projectId, owner.userId),
    ).toThrow();

    // Viewer accepts invitation.
    const viewerInvites = (await (await ws("sharing", { scope: viewer.scope, action: "invitations" }, viewer.cookie)).json()) as {
      items: Array<{ id: string; role: string; name: string; email: string }>;
    };
    expect(viewerInvites.items).toHaveLength(1);
    expect(viewerInvites.items[0]).toMatchObject({
      role: "viewer",
      name: "Launch Plan",
      email: "owner@example.test",
    });
    expect((await ws("sharing", {
      scope: viewer.scope,
      action: "accept",
      id: viewerInvites.items[0]!.id,
    }, viewer.cookie)).status).toBe(200);

    const viewerGrants = (await (await ws("grants", { scope: viewer.scope, after: null }, viewer.cookie)).json()) as {
      projects: Array<{ projectId: string; grantId: string; role: string; parentId: string | null }>;
    };
    const viewerGrant = viewerGrants.projects.find(p => p.projectId === projectId)!;
    expect(viewerGrant.role).toBe("viewer");
    expect(viewerGrant.parentId).toBeNull();
    const viewerProjectScope = { ...viewer.scope, projectId, grantId: viewerGrant.grantId };

    // Viewer snapshot hides soft-deleted pre-sharing tasks and private links.
    const viewerSnap = (await (await ws("snapshot", { scope: viewerProjectScope, after: null }, viewer.cookie)).json()) as {
      tasks: Array<{ id: string; title: string; deleted: boolean; privateUrls?: string[] }>;
    };
    expect(viewerSnap.tasks.some(t => t.id === deletedTaskId)).toBe(false);
    expect(viewerSnap.tasks.every(t => !t.privateUrls?.length)).toBe(true);
    expect(viewerSnap.tasks.find(t => t.id === gluedTaskId)?.title).toBe("Read");

    // Owner still sees soft-deleted task with its original URL.
    const ownerSnap = (await (await ws("snapshot", { scope: projectScope, after: null }, owner.cookie)).json()) as {
      tasks: Array<{ id: string; title: string; deleted: boolean; privateUrls?: string[] }>;
    };
    expect(ownerSnap.tasks.find(t => t.id === deletedTaskId)?.deleted).toBe(true);
    expect(ownerSnap.tasks.find(t => t.id === gluedTaskId)?.privateUrls).toEqual([
      "https://example.test/spec?v=2",
      "https://example.test/desc?x=1&y=2",
    ]);

    // Viewer writes return 403 { error: "forbidden" } on workspace, projects, attachments, sharing.
    const viewerWriteRes = await ws("operations", {
      scope: viewerProjectScope,
      operation: { id: randomUUID(), kind: "task.create", taskId: randomUUID(), projectId, title: "Nope" },
    }, viewer.cookie);
    expect(viewerWriteRes.status).toBe(403);
    expect(await viewerWriteRes.json()).toEqual({ error: "forbidden" });

    const viewerLegacyRes = await projectRequest(
      service,
      post("projects/operations", {
        scope: viewerProjectScope,
        operation: { id: randomUUID(), taskId: randomUUID(), kind: "create", title: "Nope" },
      }, viewer.cookie),
    );
    expect(viewerLegacyRes.status).toBe(403);
    expect(await viewerLegacyRes.json()).toEqual({ error: "forbidden" });

    const viewerRemoveImgRes = await att("remove", { scope: viewerProjectScope, taskId: null, id: imageId }, viewer.cookie);
    expect(viewerRemoveImgRes.status).toBe(403);
    expect(await viewerRemoveImgRes.json()).toEqual({ error: "forbidden" });

    // Viewer can read attachment list (canRemove: false), preview, and download original.
    const viewerList = (await (await att("list", { scope: viewerProjectScope, taskId: null, after: null }, viewer.cookie)).json()) as {
      items: Array<{ id: string; canRemove: boolean }>;
    };
    expect(viewerList.items).toEqual([{ id: imageId, name: "brief.png", type: "image/png", size: pngBytes.byteLength, canRemove: false }]);
    expect((await att("preview", { scope: viewerProjectScope, taskId: null, id: imageId }, viewer.cookie)).status).toBe(200);
    expect((await att("download", { scope: viewerProjectScope, taskId: null, id: imageId }, viewer.cookie)).status).toBe(200);

    // Viewer can record a private focus session and leave the project.
    expect((await ws("operations", {
      scope: viewerProjectScope,
      operation: {
        id: randomUUID(),
        kind: "focus.recordSession",
        sessionId: randomUUID(),
        taskId: gluedTaskId,
        projectId,
        mode: "stopwatch",
        startedAt: "2026-12-30T10:00:00.000Z",
        completedAt: "2026-12-30T10:05:00.000Z",
        durationSeconds: 300,
        plannedSeconds: null,
      },
    }, viewer.cookie)).status).toBe(200);

    expect((await ws("sharing", { scope: viewerProjectScope, action: "leave" }, viewer.cookie)).status).toBe(200);
    const afterLeave = await ws("snapshot", { scope: viewerProjectScope, after: null }, viewer.cookie);
    expect(afterLeave.status).toBe(403);
    expect(await afterLeave.json()).toEqual({ error: "revoked" });

    // Editor accepts, uploads an image, leaves, then returns as Viewer -> canRemove MUST be false!
    const editorInvites = (await (await ws("sharing", { scope: editor.scope, action: "invitations" }, editor.cookie)).json()) as {
      items: Array<{ id: string; role: string }>;
    };
    expect((await ws("sharing", { scope: editor.scope, action: "accept", id: editorInvites.items[0]!.id }, editor.cookie)).status).toBe(200);
    const editorGrants = (await (await ws("grants", { scope: editor.scope, after: null }, editor.cookie)).json()) as {
      projects: Array<{ projectId: string; grantId: string; role: string }>;
    };
    const editorGrant = editorGrants.projects.find(p => p.projectId === projectId)!;
    const editorProjectScope = { ...editor.scope, projectId, grantId: editorGrant.grantId };
    const editorImgId = randomUUID();
    const editorUpload = await attachmentsRequest(
      service,
      new Request(ORIGIN + "/api/attachments/upload", {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          origin: ORIGIN,
          cookie: editor.cookie,
          "x-todowow-upload": encodeURIComponent(
            JSON.stringify({ scope: editorProjectScope, taskId: null, id: editorImgId, name: "ed.png" }),
          ),
        },
        body: new Uint8Array(pngBytes),
      }),
      { config: attachConfig },
    );
    expect(editorUpload.status).toBe(200);

    // Owner removes editor, re-invites as viewer.
    expect((await ws("sharing", { scope: projectScope, action: "remove", id: editorGrant.grantId }, owner.cookie)).status).toBe(200);
    const reviewForReinvite = (await (await ws("sharing", { scope: projectScope, action: "review" }, owner.cookie)).json()) as {
      confirmation: string;
    };
    expect((await ws("sharing", {
      scope: projectScope,
      action: "invite",
      email: "editor@example.test",
      role: "viewer",
      confirmation: reviewForReinvite.confirmation,
    }, owner.cookie)).status).toBe(200);
    const reInvites = (await (await ws("sharing", { scope: editor.scope, action: "invitations" }, editor.cookie)).json()) as {
      items: Array<{ id: string }>;
    };
    expect((await ws("sharing", { scope: editor.scope, action: "accept", id: reInvites.items[0]!.id }, editor.cookie)).status).toBe(200);
    const reGrants = (await (await ws("grants", { scope: editor.scope, after: null }, editor.cookie)).json()) as {
      projects: Array<{ projectId: string; grantId: string; role: string }>;
    };
    const reGrant = reGrants.projects.find(p => p.projectId === projectId)!;
    const reScope = { ...editor.scope, projectId, grantId: reGrant.grantId };
    const reList = (await (await att("list", { scope: reScope, taskId: null, after: null }, editor.cookie)).json()) as {
      items: Array<{ id: string; canRemove: boolean }>;
    };
    expect(reList.items.find(item => item.id === editorImgId)?.canRemove).toBe(false);
    expect((await att("remove", { scope: reScope, taskId: null, id: editorImgId }, editor.cookie)).status).toBe(403);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("paginates more than 50 invitations and review rows cleanly", async () => {
  const { dir, service, createSession } = await setupEnv();
  const ws = (resource: string, body: unknown, cookie: string) =>
    workspaceRequest(service, post("workspace/" + resource, body, cookie));
  try {
    const owner = await createSession("owner@example.test", "StrongPass!123");
    const guest = await createSession("guest@example.test", "StrongPass!456");
    expect((await ws("grants", { scope: owner.scope, after: null }, owner.cookie)).status).toBe(200);

    const projectId = randomUUID();
    const grantId = randomUUID();
    const projectScope = { ...owner.scope, projectId, grantId };
    expect((await ws("operations", {
      scope: owner.scope,
      operation: { id: randomUUID(), kind: "project.create", projectId, grantId, name: "Bulk", parentId: null },
    }, owner.cookie)).status).toBe(200);

    for (let i = 0; i < 55; i += 1) {
      const pid = randomUUID();
      service.db.prepare("INSERT INTO projects (id, name, owner_id, kind) VALUES (?, ?, ?, 'restricted')").run(pid, `P-${i}`, owner.userId);
      service.db.prepare("INSERT INTO project_invitations (id, project_id, recipient, role) VALUES (?, ?, ?, 'viewer')").run(randomUUID(), pid, guest.userId);
      service.db.prepare("INSERT INTO project_private_links (project_id, owner_id, url) VALUES (?, ?, ?)").run(projectId, owner.userId, `https://example.test/link-${String(i).padStart(2, "0")}`);
    }

    const page1 = (await (await ws("sharing", { scope: guest.scope, action: "invitations", offset: 0 }, guest.cookie)).json()) as { items: unknown[]; more: boolean };
    const page2 = (await (await ws("sharing", { scope: guest.scope, action: "invitations", offset: 50 }, guest.cookie)).json()) as { items: unknown[]; more: boolean };
    expect(page1.items).toHaveLength(50);
    expect(page1.more).toBe(true);
    expect(page2.items).toHaveLength(5);
    expect(page2.more).toBe(false);

    const r1 = (await (await ws("sharing", { scope: projectScope, action: "review", offset: 0 }, owner.cookie)).json()) as { links: string[]; more: boolean };
    const r2 = (await (await ws("sharing", { scope: projectScope, action: "review", offset: 50 }, owner.cookie)).json()) as { links: string[]; more: boolean };
    expect(r1.links).toHaveLength(50);
    expect(r1.more).toBe(true);
    expect(r2.links).toHaveLength(5);
    expect(r2.more).toBe(false);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("requires current seven-day links, preserves existing grants and excludes removed accounts", async () => {
  const { dir, service, createSession } = await setupEnv();
  try {
    const { db } = service;
    const owner = await createSession("owner@example.test", "StrongPass!123");
    const a = await createSession("a@example.test", "StrongPass!456");
    const b = await createSession("b@example.test", "StrongPass!789");
    const projectId = randomUUID();
    const scope = { ...owner.scope, projectId, grantId: randomUUID() };
    db.prepare("INSERT INTO projects (id, name, owner_id, kind, description) VALUES (?, 'Launch', ?, 'personal', ?)")
      .run(projectId, owner.userId, "Reference https://example.test/private");
    db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id) VALUES (?, ?, ?)")
      .run(projectId, owner.userId, scope.grantId);
    const call = (user: typeof owner, action: string, args = {}) =>
      workspaceRequest(service, post("workspace/sharing", { scope: user.scope, action, ...args }, user.cookie));
    const review = async () => (await call(owner, "review", { scope })).json();
    const create = async () => (await call(owner, "createLink", {
      scope, role: "viewer", confirmation: (await review()).confirmation,
    })).json();
    const grant = (id: string) => db.prepare("SELECT grant_id, role FROM project_grants WHERE project_id=? AND user_id=?")
      .get(projectId, id);
    const initial = await review();
    expect(initial.edits).toHaveLength(1);
    const first = await create();
    expect(first.token).toMatch(/^[0-9a-f]{64}$/);
    const current = await review();
    expect(current.edits).toHaveLength(0);
    expect(JSON.stringify(current)).not.toContain(first.token);
    expect(Date.parse(current.inviteLink.expiresAt) - Date.now()).toBeCloseTo(604800000, -4);
    expect(db.prepare("SELECT digest FROM project_invite_links").get()?.digest).not.toBe(first.token);
    expect((await call(owner, "createLink", { scope, role: "editor", confirmation: initial.confirmation })).status).toBe(409);
    const token = { token: first.token };
    expect((await call({ ...a, cookie: "" }, "previewLink", token)).status).toBe(401);
    expect((await call(a, "previewLink", { token: "x" })).status).toBe(400);
    expect(await (await call(a, "previewLink", token)).json()).toEqual({ name: "Launch", role: "viewer" });
    expect(grant(a.userId)).toBeUndefined();
    expect((await call(a, "joinLink", { ...token, role: "editor" })).status).toBe(400);
    expect((await call(a, "joinLink", token)).status).toBe(200);
    expect((await call(b, "joinLink", token)).status).toBe(200);
    expect(grant(a.userId)?.role).toBe("viewer");
    const aScope = { ...a.scope, projectId, grantId: grant(a.userId)?.grant_id };
    expect((await call(a, "revokeLink", { scope: aScope, id: first.id })).status).toBe(403);
    expect((await call(owner, "remove", { scope, id: aScope.grantId })).status).toBe(200);
    expect((await call(a, "joinLink", token)).status).toBe(409);
    const second = await create();
    expect((await call(a, "previewLink", token)).status).toBe(409);
    expect((await call(owner, "revokeLink", { scope, id: first.id })).status).toBe(409);
    expect((await call(a, "previewLink", { token: second.token })).status).toBe(200);
    db.exec("UPDATE project_invite_links SET expires_at = unixepoch()");
    expect((await call(a, "joinLink", { token: second.token })).status).toBe(409);
    const third = await create();
    expect((await call(owner, "revokeLink", { scope, id: third.id })).status).toBe(200);
    expect((await call(a, "joinLink", { token: third.token })).status).toBe(409);
    expect(grant(b.userId)?.role).toBe("viewer");

    const invite = async () => call(owner, "invite", {
      scope, email: "a@example.test", role: "editor", confirmation: (await review()).confirmation,
    });
    expect((await (await call(a, "invitations")).json()).autoAccept).toBe(false);
    expect((await call(a, "setAutoAccept", { enabled: true })).status).toBe(200);
    expect((await invite()).status).toBe(200);
    expect(grant(a.userId)).toBeUndefined();
    const pending = await (await call(a, "invitations")).json();
    expect(pending.autoAccept).toBe(true);
    expect((await call(a, "decline", { id: pending.items[0].id })).status).toBe(200);
    service.ownerId = owner.userId;
    const teams = (user: typeof owner, action: string, args = {}) =>
      workspaceRequest(service, post("workspace/teams", { scope: user.scope, action, ...args }, user.cookie));
    const { teamId } = await (await teams(owner, "create", { name: "Studio" })).json();
    expect((await teams(owner, "invite", { teamId, email: "a@example.test" })).status).toBe(200);
    const { invitations } = await (await teams(a, "list", { offset: 0 })).json();
    expect((await teams(a, "accept", { id: invitations[0].id })).status).toBe(200);
    expect((await invite()).status).toBe(200);
    expect(grant(a.userId)?.role).toBe("editor");
    expect(grant(a.userId)?.grant_id).not.toBe(aScope.grantId);
    expect((await call(owner, "remove", { scope, id: grant(a.userId)?.grant_id })).status).toBe(200);
    expect((await call(a, "setAutoAccept", { enabled: false })).status).toBe(200);
    expect((await invite()).status).toBe(200);
    expect(grant(a.userId)).toBeUndefined();
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("keeps installation ownership separate and rechecks every team entry and admin change", async () => {
  const { dir, service, createSession } = await setupEnv();
  try {
    const a = await createSession("a@example.test", "StrongPass!123");
    const b = await createSession("b@example.test", "StrongPass!456");
    const c = await createSession("c@example.test", "StrongPass!789");
    const call = async (who: typeof a, action: string, args = {}, status = 200) => {
      const response = await workspaceRequest(service, post("workspace/teams",
        { scope: who.scope, action, ...args }, who.cookie));
      expect(response.status, action).toBe(status);
      return response.json();
    };
    service.ownerId = undefined;
    await call(a, "create", { name: "Alpha" }, 403);
    service.ownerId = b.userId;
    await call(a, "create", { name: "Alpha" }, 403);
    await call(b, "create", { name: "https://example.test" }, 400);
    const team = await call(b, "create", { name: "Alpha" });
    const other = await call(b, "create", { name: "Beta" });
    const detail = { ...team, offset: 0 };
    await call(a, "detail", detail, 403);
    await call(a, "list", { offset: -1 }, 400);
    await call(a, "list", { offset: 0, scope: b.scope }, 401);
    expect((await call(b, "leave", team, 409)).error).toBe("lastAdmin");
    await call(b, "setAdmin", { ...team, userId: b.userId, role: "member" }, 409);
    await call(b, "invite", { ...team, email: "A@example.test" });
    const invite = (await call(a, "list", { offset: 0 })).invitations[0];
    await call(c, "accept", { id: invite.id }, 409);
    await call(b, "cancel", { ...team, id: invite.id });
    await call(a, "accept", { id: invite.id }, 409);
    const first = await call(b, "createLink", team);
    expect(JSON.stringify(await call(b, "detail", detail))).not.toContain(first.token);
    const second = await call(b, "createLink", team);
    await call(a, "joinLink", { token: first.token }, 409);
    await call(b, "revokeLink", { ...team, id: first.id }, 409);
    expect(await call(a, "previewLink", { token: second.token })).toEqual({ name: "Alpha" });
    expect((await call(a, "list", { offset: 0 })).teams).toEqual([]);
    await call(b, "revokeLink", { ...team, id: second.id });
    await call(a, "joinLink", { token: second.token }, 409);
    const expired = await call(b, "createLink", team);
    service.db.exec("UPDATE team_invite_links SET expires_at = unixepoch()");
    await call(a, "previewLink", { token: expired.token }, 409);
    const { token } = await call(b, "createLink", team);
    await call(a, "joinLink", { token, role: "admin" }, 400);
    await call(a, "joinLink", { token });
    const member = await call(a, "detail", detail);
    expect(member.role).toBe("member");
    expect(member.link).toBeNull();
    await call(a, "detail", { ...other, offset: 0 }, 403);
    await call(a, "createLink", team, 403);
    await call(a, "setVisibilityDefault", { ...team, visibility: "team" }, 403);
    const promote = { ...team, userId: a.userId, role: "admin" };
    await call(a, "setAdmin", promote, 403);
    service.ownerId = undefined;
    await call(b, "setAdmin", promote, 403);
    service.ownerId = b.userId;
    await call(b, "setAdmin", promote);
    await call(a, "setAdmin", { ...team, userId: b.userId, role: "member" }, 403);
    await call(a, "remove", { ...team, userId: b.userId }, 403);
    await call(b, "leave", team);
    await call(b, "joinLink", { token }, 409);
    await call(a, "leave", team, 409);
    await call(c, "joinLink", { token });
    await call(b, "setAdmin", { ...team, userId: c.userId, role: "admin" });
    await call(a, "leave", team);
    await call(a, "joinLink", { token }, 409);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("separates team previews, defaults, invitations, ownership and fresh grants", async () => {
  const { dir, service, createSession } = await setupEnv();
  try {
    const { db } = service;
    const a = await createSession("admin@example.test", "StrongPass!123");
    const b = await createSession("creator@example.test", "StrongPass!456");
    const c = await createSession("reader@example.test", "StrongPass!789");
    const d = await createSession("later@example.test", "StrongPass!000");
    service.ownerId = a.userId;
    const api = async (who: typeof a, resource: string, args: object, status = 200) => {
      const response = await workspaceRequest(service, post("workspace/" + resource,
        { scope: who.scope, ...args }, who.cookie));
      expect(response.status, resource).toBe(status);
      return response.json();
    };
    const team = await api(a, "teams", { action: "create", name: "Studio" });
    const run = (who: typeof a, action: string, args = {}, status = 200) =>
      api(who, "teams", { ...team, action, ...args }, status);
    const details = (who: typeof a) => run(who, "detail", { offset: 0 });
    const add = async (who: typeof a, email: string) => {
      await run(a, "invite", { email });
      const { invitations } = await api(who, "teams", { action: "list", offset: 0 });
      await api(who, "teams", { action: "accept", id: invitations[0].id });
    };
    await add(b, "creator@example.test");
    await add(c, "reader@example.test");
    const original = await details(b);
    expect(original.visibility).toBe("restricted");
    const draft = { name: "Draft", description: "Launch plans", visibility: "restricted", confirmation: original.confirmation };
    await run(b, "createProject", { ...draft, description: "https://example.test" }, 400);
    await run(b, "createProject", draft);
    expect((await details(a)).projects).toEqual([]);
    const restricted = (await details(b)).projects[0];
    const target = { projectId: restricted.id, version: restricted.version };
    await run(a, "joinProject", target, 403);
    await run(a, "setDefault", { userId: c.userId, role: "viewer" });
    await run(a, "setDefault", { userId: a.userId, role: "editor" });
    await run(a, "setVisibilityDefault", { visibility: "team" });
    await run(b, "createProject", draft, 409);
    const { confirmation, visibility } = await details(b);
    expect(visibility).toBe("team");
    await run(b, "createProject", { ...draft, name: "Visible", confirmation, visibility });
    const visible = (await details(c)).projects[0];
    expect(visible.role).toBe("viewer");
    expect((await details(a)).projects[0].role).toBe("editor");
    await run(a, "setDefault", { userId: c.userId, role: null });
    expect((await details(c)).projects[0].role).toBe("viewer");
    const own = { ...target, grantId: restricted.ownerGrant };
    const scope = { ...b.scope, projectId: own.projectId, grantId: own.grantId };
    const review = await api(b, "sharing", { action: "review", scope });
    await api(b, "sharing", { action: "invite", role: "editor", email: "later@example.test",
      scope, confirmation: review.confirmation }, 422);
    const { token } = await api(b, "sharing", { action: "createLink", role: "viewer", scope, confirmation: review.confirmation });
    await api(d, "sharing", { action: "previewLink", token }, 409);
    await api(c, "sharing", { action: "setAutoAccept", enabled: true });
    const snapshot = (await details(b)).confirmation;
    expect(await run(b, "inviteAll", { ...own, role: "editor", confirmation: snapshot })).toEqual({ count: 2 });
    expect((await details(c)).projects).toHaveLength(1);
    const invitations = async (who: typeof a) => (await api(who, "sharing", { action: "invitations" })).items;
    const pending = (await invitations(c))[0];
    await add(d, "later@example.test");
    expect(await invitations(d)).toEqual([]);
    await run(b, "inviteAll", { ...own, role: "editor", confirmation: snapshot }, 409);
    const preview = (await details(d)).projects[0];
    expect(preview).toEqual({ id: visible.id, version: visible.version, name: "Visible", description: "Launch plans",
      visibility: "team", owner: "creator@example.test", role: null, ownerGrant: null });
    const grant = (user: typeof a, projectId: string) => db.prepare(
      "SELECT grant_id FROM project_grants WHERE user_id = ? AND project_id = ?").get(user.userId, projectId)?.grant_id;
    expect(grant(d, visible.id)).toBeUndefined();
    const forged = { ...d.scope, projectId: visible.id, grantId: grant(b, visible.id) };
    await api(d, "snapshot", { scope: forged, after: null }, 403);
    const access = { projectId: visible.id, version: visible.version, grantId: grant(b, visible.id) };
    await run(a, "setVisibility", { ...access, visibility: "restricted" }, 403);
    await run(b, "setVisibility", { ...access, visibility: "restricted" });
    await run(d, "joinProject", { projectId: visible.id, version: visible.version }, 403);
    await run(b, "setVisibility", { ...access, version: visible.version + 1, visibility: "team" });
    await run(d, "joinProject", { projectId: visible.id, version: visible.version }, 409);
    await run(d, "joinProject", { projectId: visible.id, version: visible.version + 2 });
    expect((await details(d)).projects[0].role).toBe("editor");
    expect((await run(b, "leave", {}, 409)).error).toBe("ownsProjects");
    await run(a, "remove", { userId: b.userId }, 409);
    await run(b, "transfer", { ...own, email: "reader@example.test" }, 422);
    const stale = { ...c.scope, projectId: visible.id, grantId: grant(c, visible.id) };
    await run(a, "remove", { userId: c.userId });
    await api(c, "sharing", { action: "accept", id: pending.id }, 409);
    await add(c, "reader@example.test");
    await api(c, "sharing", { action: "joinLink", token }, 409);
    await run(c, "joinProject", { projectId: visible.id, version: visible.version + 2 });
    expect(grant(c, visible.id)).not.toBe(stale.grantId);
    await api(c, "snapshot", { scope: stale, after: null }, 403);
    await api(a, "sharing", { action: "accept", id: (await invitations(a))[0].id });
    await run(b, "transfer", { ...own, email: "admin@example.test" });
    await api(b, "sharing", { action: "review", scope }, 403);
    await run(b, "transfer", { ...access, version: visible.version + 2, email: "admin@example.test" });
    await run(b, "leave");
    expect(grant(b, visible.id)).toBeUndefined();
    expect(grant(b, restricted.id)).toBeUndefined();
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("requires admin approval and guest consent, isolates projects and revokes grants, files and receipts", async () => {
  const { dir, service, createSession, attachConfig, pngBytes } = await setupEnv();
  try {
    const { db } = service;
    const a = await createSession("admin@example.test", "StrongPass!123");
    const b = await createSession("creator@example.test", "StrongPass!456");
    const c = await createSession("reader@example.test", "StrongPass!789");
    const d = await createSession("later@example.test", "StrongPass!000");
    service.ownerId = a.userId;
    const api = async (who: typeof a, resource: string, args: object, status = 200) => {
      const response = await workspaceRequest(service, post("workspace/" + resource,
        { scope: who.scope, ...args }, who.cookie));
      expect(response.status, resource).toBe(status);
      return response.json();
    };
    const team = await api(a, "teams", { action: "create", name: "Studio" });
    const run = (who: typeof a, action: string, args = {}, status = 200) =>
      api(who, "teams", { ...team, action, ...args }, status);
    const details = (who: typeof a) => run(who, "detail", { offset: 0 });
    const add = async (who: typeof a, email: string) => {
      await run(a, "invite", { email });
      const { invitations } = await api(who, "teams", { action: "list", offset: 0 });
      await api(who, "teams", { action: "accept", id: invitations[0].id });
    };
    await add(b, "creator@example.test");

    const draft = { description: "", visibility: "restricted", confirmation: (await details(b)).confirmation };
    await run(b, "createProject", { ...draft, name: "Brief" });
    await run(b, "createProject", { ...draft, name: "Secret", visibility: "team" });
    const [project, sibling] = (await details(b)).projects;
    const projectId = project.id;
    const scope = { ...b.scope, projectId, grantId: project.ownerGrant };
    const review = () => api(b, "sharing", { action: "review", scope });
    const request = async (email = "reader@example.test", role = "editor", status = 200) =>
      api(b, "sharing", { action: "requestGuest", email, role, scope, confirmation: (await review()).confirmation }, status);
    const invites = async (who: typeof a) => (await api(who, "sharing", { action: "invitations" })).items;
    const respond = (who: typeof a, id: string, status = 200) => api(who, "sharing", { action: "accept", id }, status);
    const grant = () => db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(projectId, c.userId)?.grant_id;
    const ban = async () => run(a, "banGuests", { confirmation: (await details(a)).guestConfirmation });
    await api(c, "sharing", { action: "setAutoAccept", enabled: true });
    const { token: projectLinkToken } = await api(b, "sharing", {
      action: "createLink", role: "viewer", scope, confirmation: (await review()).confirmation,
    });
    await api(c, "sharing", { action: "previewLink", token: projectLinkToken }, 409);
    await api(c, "sharing", { action: "joinLink", token: projectLinkToken }, 409);
    await request("admin@example.test", "editor", 422);
    await request();
    const [entry] = (await details(a)).guests;
    expect(entry).toMatchObject({ status: "requested", project: null, email: "reader@example.test" });
    expect((await details(b)).guests).toEqual([]);
    expect((await review()).people[0].guest).toBe("requested");
    expect(await invites(c)).toEqual([]);
    expect(() => db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role, guest_invite_id) VALUES (?, ?, ?, 'editor', ?)")
      .run(projectId, c.userId, randomUUID(), entry.id)).toThrow(/approved guest/);
    await respond(c, entry.id, 409);
    await run(b, "approveGuest", { id: entry.id }, 403);
    await run(c, "detail", { offset: 0 }, 403);
    await run(c, "joinProject", { projectId: sibling.id, version: sibling.version }, 403);
    const other = await api(a, "teams", { action: "create", name: "Other" });
    await api(a, "teams", { ...other, action: "approveGuest", id: entry.id }, 409);
    await run(a, "approveGuest", { id: entry.id });
    await run(a, "approveGuest", { id: entry.id }, 409);
    expect(grant()).toBeUndefined();
    expect((await invites(c))[0]).toMatchObject({ guest: true, role: "editor", name: "Brief" });
    expect(() => db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id) VALUES (?, ?, ?)")
      .run(projectId, c.userId, randomUUID())).toThrow(/approved guest/);
    await respond(d, entry.id, 409);
    await respond(c, entry.id);
    const old = { ...c.scope, projectId, grantId: grant() };
    expect(old.grantId).toBeTruthy();
    expect((await api(c, "teams", { action: "list", offset: 0 })).teams).toEqual([]);
    expect((await api(c, "grants", { after: null })).projects.some((p: { projectId: string }) => p.projectId === sibling.id)).toBe(false);
    const people = await api(c, "sharing", { action: "collaborators", scope: old });
    expect(people.items).toEqual([{ email: "creator@example.test", role: "owner" }]);
    const currentProject = (await details(b)).projects.find((p: { id: string }) => p.id === projectId);
    await run(b, "transfer", { projectId, version: currentProject.version, grantId: project.ownerGrant, email: "reader@example.test" }, 422);
    await api(c, "sharing", { action: "review", scope: old }, 403);
    await api(c, "sharing", { action: "collaborators", scope: { ...old, projectId: sibling.id } }, 403);
    const operation = { id: randomUUID(), kind: "task.create", taskId: randomUUID(), projectId, title: "Guest task" };
    await api(c, "operations", { scope: old, operation });
    const image = randomUUID();
    const upload = () => attachmentsRequest(service, new Request(ORIGIN + "/api/attachments/upload", {
      method: "POST", headers: { origin: ORIGIN, cookie: c.cookie, "content-type": "application/octet-stream",
        "x-todowow-upload": encodeURIComponent(JSON.stringify({ scope: old, taskId: null, id: image, name: "guest.png" })) },
      body: new Uint8Array(pngBytes),
    }), { config: attachConfig });
    const file = (action: string, target = old) => attachmentsRequest(service,
      post("attachments/" + action, { scope: target, taskId: null, id: image }, c.cookie), { config: attachConfig });
    expect((await upload()).status).toBe(200);
    expect((await file("download")).status).toBe(200);
    await run(a, "removeGuest", { id: old.grantId });
    expect((await file("preview")).status).toBe(403);
    await respond(c, entry.id, 409);
    await request();
    const fresh = (await details(a)).guests[0];
    await run(a, "approveGuest", { id: fresh.id });
    await respond(c, fresh.id);
    const current = { ...old, grantId: grant() };
    expect(current.grantId).not.toBe(old.grantId);
    await api(c, "operations", { scope: old, operation }, 403);
    await api(c, "operations", { scope: current, operation }, 409);
    await api(c, "snapshot", { scope: old, after: null }, 403);
    expect((await upload()).status).toBe(403);
    expect((await file("download")).status).toBe(403);
    expect((await file("preview", current)).status).toBe(200);
    const before = (await details(a)).guestConfirmation;
    await request("later@example.test", "viewer");
    const pending = (await details(a)).guests.find((g: { status: string }) => g.status === "requested");
    await run(a, "approveGuest", { id: pending.id });
    await api(b, "sharing", { action: "requestGuest", email: "later@example.test", role: "editor",
      scope: { ...b.scope, projectId: sibling.id, grantId: sibling.ownerGrant },
      confirmation: (await api(b, "sharing", { action: "review", scope: { ...b.scope, projectId: sibling.id, grantId: sibling.ownerGrant } })).confirmation });
    await run(a, "banGuests", { confirmation: before }, 409);
    await run(b, "banGuests", { confirmation: before }, 403);
    await run(a, "banGuests", {}, 400);
    expect(grant()).toBe(current.grantId);
    await ban();
    expect((await details(a)).guests).toEqual([]);
    expect((await review()).guestsBanned).toBe(true);
    expect(() => db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role) VALUES (?, ?, ?, 'viewer')")
      .run(projectId, d.userId, randomUUID())).toThrow(/approved guest/);
    expect(grant()).toBeUndefined();
    expect((await file("download", current)).status).toBe(403);
    await api(c, "snapshot", { scope: current, after: null }, 403);
    await request("reader@example.test", "editor", 409);
    expect(await invites(d)).toEqual([]);
    await run(a, "allowGuests", { confirmation: (await details(a)).guestConfirmation });
    await respond(d, pending.id, 409);
    expect(grant()).toBeUndefined();
    const emptyBefore = (await details(a)).guestConfirmation;
    expect((await details(a)).guests).toEqual([]);
    await ban();
    expect((await details(a)).guestConfirmation).not.toBe(emptyBefore);
    await run(a, "allowGuests", { confirmation: emptyBefore }, 409);
    await run(a, "allowGuests", { confirmation: (await details(a)).guestConfirmation });
    await request("reader@example.test", "viewer");
    const viewer = (await details(a)).guests[0];
    await run(a, "approveGuest", { id: viewer.id });
    await respond(c, viewer.id);
    const viewerScope = { ...old, grantId: grant() };
    await api(c, "operations", { scope: viewerScope, operation: { ...operation, id: randomUUID() } }, 403);
    await add(c, "reader@example.test");
    await ban();
    expect(grant()).toBe(viewerScope.grantId);
    await run(a, "remove", { userId: c.userId });
    expect(grant()).toBeUndefined();
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
