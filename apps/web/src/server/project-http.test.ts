// @vitest-environment node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { actor, authenticate } from "./auth";
import { inboxRequest } from "./inbox-http";
import { projectRequest } from "./project-http";
import { createService } from "./service";

it("enforces HTTP origin, session, shape, grant revocation, conflict, and rate limits for projects", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-project-http-"));
  const file = join(dir, "test.sqlite");
  const origin = "http://localhost:3000";
  const password = randomBytes(20).toString("hex");
  const env = { ...process.env, BETTER_AUTH_URL: origin, TODOWOW_DB: file };

  const post = (path: string, body: unknown, cookie = "", source = origin) =>
    new Request(origin + "/api/" + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: source, cookie },
    });

  const inviteFor = (address: string) => {
    const link = execFileSync(process.execPath, ["scripts/invite.mjs", address], { env, encoding: "utf8" });
    return new URL(link.trim()).hash.slice("#invite=".length);
  };

  const projectCli = (...args: string[]) =>
    execFileSync(process.execPath, ["scripts/project.mjs", ...args], { env, encoding: "utf8" }).trim();

  writeFileSync(file, "");
  const service = createService(file, origin, randomBytes(32).toString("hex"));
  const { db } = service;

  const enroll = async (email: string) => {
    const res = await authenticate(service, post("auth/accept-invite", {
      email,
      password,
      invite: inviteFor(email),
    }));
    expect(res.status).toBe(200);
    return res.headers.getSetCookie()[0].split(";")[0];
  };

  const call = (resource: string, body: unknown, cookie = "", source = origin) =>
    projectRequest(service, post("projects/" + resource, body, cookie, source));

  try {
    for (const migration of ["001-private-inbox", "002-auth", "003-private-links", "004-projects", "010-project-sharing"]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }

    const ownerEmail = "owner@example.test";
    const memberEmail = "member@example.test";
    const outsiderEmail = "outsider@example.test";

    const ownerCookie = await enroll(ownerEmail);
    const memberCookie = await enroll(memberEmail);
    const outsiderCookie = await enroll(outsiderEmail);

    const ownerId = await actor(service, new Headers({ cookie: ownerCookie }));
    const memberId = await actor(service, new Headers({ cookie: memberCookie }));
    const outsiderId = await actor(service, new Headers({ cookie: outsiderCookie }));
    expect(ownerId && memberId && outsiderId).toBeTruthy();

    const scopeFor = async (cookie: string) => {
      const res = await inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
      expect(res.status).toBe(200);
      return await res.json() as { ownerId: string; generation: string };
    };

    const ownerInbox = await scopeFor(ownerCookie);
    const memberInbox = await scopeFor(memberCookie);
    const outsiderInbox = await scopeFor(outsiderCookie);

    const projectId = projectCli("create", "Studio", ownerEmail);
    const memberGrant = projectCli("grant", projectId, memberEmail);
    const memberScope = { ...memberInbox, projectId, grantId: memberGrant };

    // 1. Bad Origin returns 403 with null body, never { error: "revoked" }.
    const badOrigin = await call("grants", { scope: ownerInbox, after: null }, ownerCookie, "https://elsewhere.test");
    expect(badOrigin.status).toBe(403);
    expect(await badOrigin.json()).toBeNull();

    // 2. Missing session returns 401.
    expect((await call("grants", { scope: ownerInbox, after: null })).status).toBe(401);

    // 3. Mismatched ownerId returns 401; malformed shapes return 400; unknown resource returns 404.
    expect((await call("grants", { scope: ownerInbox, after: null }, memberCookie)).status).toBe(401);
    expect((await call("grants", { scope: { ownerId: 123, generation: ownerInbox.generation }, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: [ownerInbox.ownerId, ownerInbox.generation], after: null }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: ownerInbox, after: null, extra: true }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: { ...ownerInbox, extra: true }, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: ownerInbox, after: "not-a-uuid" }, ownerCookie)).status).toBe(400);
    expect((await call("tasks", { scope: memberScope, after: "not-a-uuid" }, memberCookie)).status).toBe(400);
    expect((await call("unknown", { scope: memberScope, after: null }, memberCookie)).status).toBe(404);

    // 4. Authorized owner and member succeed; outsider sees no grants and gets explicit revoked 403.
    const ownerGrantsRes = await call("grants", { scope: ownerInbox, after: null }, ownerCookie);
    expect(ownerGrantsRes.status).toBe(200);
    const ownerGrants = await ownerGrantsRes.json() as { projects: Array<{ projectId: string; grantId: string; name: string }>; more: boolean };
    expect(ownerGrants.more).toBe(false);
    expect(ownerGrants.projects).toHaveLength(1);
    expect(ownerGrants.projects[0]).toMatchObject({ projectId, name: "Studio" });
    const ownerScope = { ...ownerInbox, projectId, grantId: ownerGrants.projects[0].grantId };

    const createOp = { id: crypto.randomUUID(), taskId: crypto.randomUUID(), kind: "create" as const, title: "Draft plan" };
    const createRes = await call("operations", { scope: ownerScope, operation: createOp }, ownerCookie);
    expect(createRes.status).toBe(200);
    expect(await createRes.json()).toEqual({ receipt: createOp.id, outcome: "applied" });

    const memberTasksRes = await call("tasks", { scope: memberScope, after: null }, memberCookie);
    expect(memberTasksRes.status).toBe(200);
    expect(await memberTasksRes.json()).toEqual({
      tasks: [{ id: createOp.taskId, title: "Draft plan", version: 1, completed: false }],
      more: false,
    });

    const renameOp = { id: crypto.randomUUID(), taskId: createOp.taskId, kind: "rename" as const, title: "Updated plan", baseVersion: 1 };
    const memberWriteRes = await call("operations", { scope: memberScope, operation: renameOp }, memberCookie);
    expect(memberWriteRes.status).toBe(200);
    expect(await memberWriteRes.json()).toEqual({ receipt: renameOp.id, outcome: "applied" });

    const outsiderGrants = await call("grants", { scope: outsiderInbox, after: null }, outsiderCookie);
    expect(outsiderGrants.status).toBe(200);
    expect(await outsiderGrants.json()).toEqual({ projects: [], more: false });

    const outsiderScope = { ...outsiderInbox, projectId, grantId: memberGrant };
    const outsiderTasks = await call("tasks", { scope: outsiderScope, after: null }, outsiderCookie);
    expect(outsiderTasks.status).toBe(403);
    expect(await outsiderTasks.json()).toEqual({ error: "revoked" });

    const outsiderOp = await call("operations", {
      scope: outsiderScope,
      operation: { id: crypto.randomUUID(), taskId: crypto.randomUUID(), kind: "create", title: "Blocked" },
    }, outsiderCookie);
    expect(outsiderOp.status).toBe(403);
    expect(await outsiderOp.json()).toEqual({ error: "revoked" });

    // 5. Stale generation and reused operation ID with different payload return 409.
    expect((await call("tasks", { scope: { ...ownerScope, generation: "stale" }, after: null }, ownerCookie)).status).toBe(409);
    expect((await call("operations", { scope: ownerScope, operation: { ...createOp, title: "Changed" } }, ownerCookie)).status).toBe(409);

    // 6. Revoked member gets explicit 403 { error: "revoked" } on tasks and operations.
    projectCli("revoke", projectId, memberEmail);
    const revokedTasks = await call("tasks", { scope: memberScope, after: null }, memberCookie);
    expect(revokedTasks.status).toBe(403);
    expect(await revokedTasks.json()).toEqual({ error: "revoked" });

    const revokedOp = await call("operations", { scope: memberScope, operation: renameOp }, memberCookie);
    expect(revokedOp.status).toBe(403);
    expect(await revokedOp.json()).toEqual({ error: "revoked" });

    // 7. Expired session returns 401.
    db.prepare("UPDATE session SET expiresAt = ? WHERE userId = ?").run(new Date(0).toISOString(), ownerId!);
    expect((await call("grants", { scope: ownerInbox, after: null }, ownerCookie)).status).toBe(401);

    // 8. Exhausted request_limits bucket returns 429.
    db.exec("UPDATE request_limits SET hits = 1200, minute = unixepoch() / 60 WHERE bucket = 'projects'");
    expect((await call("grants", { scope: outsiderInbox, after: null }, outsiderCookie)).status).toBe(429);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
