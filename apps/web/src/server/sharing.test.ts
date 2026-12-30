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
  "010-project-sharing", "011-invitation-links",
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
    db.exec("INSERT INTO teams VALUES ('studio', 'Studio')");
    db.prepare("INSERT INTO team_members VALUES ('studio', ?, 'admin'), ('studio', ?, 'member')")
      .run(owner.userId, a.userId);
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
