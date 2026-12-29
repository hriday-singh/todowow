// @vitest-environment node
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { actor, authenticate } from "./auth";
import { inboxRequest } from "./inbox-http";
import { createService } from "./service";
import { workspaceRequest } from "./workspace-http";

it("enforces HTTP origin, session, shape, isolation, revocation, conflicts, and rate limits for workspace", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-workspace-http-"));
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
    workspaceRequest(service, post("workspace/" + resource, body, cookie, source));

  try {
    for (const migration of [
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
    ]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }

    const ownerEmail = "owner@example.test";
    const memberEmail = "member@example.test";
    const ownerCookie = await enroll(ownerEmail);
    const memberCookie = await enroll(memberEmail);

    const ownerId = await actor(service, new Headers({ cookie: ownerCookie }));
    const memberId = await actor(service, new Headers({ cookie: memberCookie }));
    expect(ownerId && memberId).toBeTruthy();

    const scopeFor = async (cookie: string) => {
      const res = await inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
      expect(res.status).toBe(200);
      return await res.json() as { ownerId: string; generation: string };
    };

    const ownerInbox = await scopeFor(ownerCookie);
    const memberInbox = await scopeFor(memberCookie);

    const sharedProjectId = projectCli("create", "Studio", ownerEmail);
    const memberGrant = projectCli("grant", sharedProjectId, memberEmail);
    const memberScope = { ...memberInbox, projectId: sharedProjectId, grantId: memberGrant };

    // 1. Bad Origin returns 403 with null body.
    const badOrigin = await call("grants", { scope: ownerInbox, after: null }, ownerCookie, "https://elsewhere.test");
    expect(badOrigin.status).toBe(403);
    expect(await badOrigin.json()).toBeNull();

    // 2. Missing or mismatched session returns 401.
    expect((await call("grants", { scope: ownerInbox, after: null })).status).toBe(401);
    expect((await call("grants", { scope: ownerInbox, after: null }, memberCookie)).status).toBe(401);

    // 3. Shape validation returns 400 and unknown resource returns 404.
    expect((await call("grants", { scope: ownerInbox, after: null, extra: 1 }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: { ...ownerInbox, extra: 1 }, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("grants", { scope: ownerInbox, after: "bad-id" }, ownerCookie)).status).toBe(400);
    expect((await call("labels", { scope: ownerInbox, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("labels", { scope: memberScope }, memberCookie)).status).toBe(400);
    expect((await call("snapshot", { scope: ownerInbox, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("snapshot", { scope: memberScope, after: "bad-id" }, memberCookie)).status).toBe(400);
    expect((await call("unknown", { scope: ownerInbox }, ownerCookie)).status).toBe(404);

    // 4. Grants auto-create Inbox and return shared project.
    const ownerGrantsRes = await call("grants", { scope: ownerInbox, after: null }, ownerCookie);
    expect(ownerGrantsRes.status).toBe(200);
    const ownerGrants = await ownerGrantsRes.json() as {
      projects: Array<{ projectId: string; grantId: string; kind: string; name: string }>;
      more: boolean;
    };
    expect(ownerGrants.more).toBe(false);
    expect(ownerGrants.projects.map(p => p.kind).sort()).toEqual(["inbox", "restricted"]);
    const sharedGrant = ownerGrants.projects.find(p => p.projectId === sharedProjectId)!;
    const ownerSharedScope = { ...ownerInbox, projectId: sharedProjectId, grantId: sharedGrant.grantId };

    // 5. Personal labels and shared project snapshot work over HTTP.
    const personalLabelId = randomUUID();
    const labelRes = await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "label.create",
        labelId: personalLabelId,
        projectId: null,
        name: "Private",
        color: "amber",
      },
    }, ownerCookie);
    expect(labelRes.status).toBe(200);

    const ownerLabelsRes = await call("labels", { scope: ownerInbox }, ownerCookie);
    expect(ownerLabelsRes.status).toBe(200);
    expect(await ownerLabelsRes.json()).toEqual({
      labels: [{ id: personalLabelId, name: "Private", color: "amber", projectId: null, archived: false }],
    });

    const memberLabelsRes = await call("labels", { scope: memberInbox }, memberCookie);
    expect(memberLabelsRes.status).toBe(200);
    expect(await memberLabelsRes.json()).toEqual({ labels: [] });

    // Create task and verify receipt replay + conflict on tampered payload.
    const createOp = {
      id: randomUUID(),
      kind: "task.create" as const,
      taskId: randomUUID(),
      projectId: sharedProjectId,
      title: "Draft roadmap",
      labelIds: [personalLabelId],
    };
    expect((await call("operations", { scope: ownerSharedScope, operation: createOp }, ownerCookie)).status).toBe(200);
    expect((await call("operations", { scope: ownerSharedScope, operation: createOp }, ownerCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: ownerSharedScope,
      operation: { ...createOp, title: "Changed" },
    }, ownerCookie)).status).toBe(409);

    // Member sees task without owner's personal label.
    const memberSnapRes = await call("snapshot", { scope: memberScope, after: null }, memberCookie);
    expect(memberSnapRes.status).toBe(200);
    const memberSnap = await memberSnapRes.json() as { tasks: Array<{ id: string; labelIds: string[] }> };
    expect(memberSnap.tasks).toHaveLength(1);
    expect(memberSnap.tasks[0].labelIds).toEqual([]);

    // Link in shared task returns 400.
    expect((await call("operations", {
      scope: ownerSharedScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: sharedProjectId,
        title: "Visit https://example.test",
      },
    }, ownerCookie)).status).toBe(400);

    // Stale generation returns 409.
    expect((await call("snapshot", { scope: { ...ownerSharedScope, generation: "stale" }, after: null }, ownerCookie)).status).toBe(409);

    // Revoked member gets explicit 403 { error: "revoked" } across snapshot and operations.
    projectCli("revoke", sharedProjectId, memberEmail);
    const revokedSnap = await call("snapshot", { scope: memberScope, after: null }, memberCookie);
    expect(revokedSnap.status).toBe(403);
    expect(await revokedSnap.json()).toEqual({ error: "revoked" });

    const revokedOp = await call("operations", {
      scope: memberScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: sharedProjectId,
        title: "Blocked",
      },
    }, memberCookie);
    expect(revokedOp.status).toBe(403);
    expect(await revokedOp.json()).toEqual({ error: "revoked" });

    // Exhausted workspace rate limit bucket returns 429.
    db.exec("UPDATE request_limits SET hits = 1200, minute = unixepoch() / 60 WHERE bucket = 'workspace'");
    expect((await call("grants", { scope: ownerInbox, after: null }, ownerCookie)).status).toBe(429);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("supports scheduling fields, task.completeOccurrence, validation, C24/C34, and revocation over HTTP", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-workspace-sched-http-"));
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
    workspaceRequest(service, post("workspace/" + resource, body, cookie, source));

  try {
    for (const migration of [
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
    ]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }

    const ownerEmail = "sched-owner@example.test";
    const memberEmail = "sched-member@example.test";
    const ownerCookie = await enroll(ownerEmail);
    const memberCookie = await enroll(memberEmail);

    const scopeFor = async (cookie: string) => {
      const res = await inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
      expect(res.status).toBe(200);
      return await res.json() as { ownerId: string; generation: string };
    };

    const ownerInbox = await scopeFor(ownerCookie);
    const memberInbox = await scopeFor(memberCookie);
    const sharedProjectId = projectCli("create", "Calendar Team", ownerEmail);
    const memberGrant = projectCli("grant", sharedProjectId, memberEmail);
    const memberScope = { ...memberInbox, projectId: sharedProjectId, grantId: memberGrant };

    const ownerGrants = await (await call("grants", { scope: ownerInbox, after: null }, ownerCookie)).json() as {
      projects: Array<{ projectId: string; grantId: string }>;
    };
    const ownerSharedGrant = ownerGrants.projects.find(p => p.projectId === sharedProjectId)!;
    const ownerScope = { ...ownerInbox, projectId: sharedProjectId, grantId: ownerSharedGrant.grantId };

    // Invalid scheduling payloads return 400.
    expect((await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: sharedProjectId,
        title: "Missing date",
        dueTime: "09:00",
      },
    }, ownerCookie)).status).toBe(400);

    expect((await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: randomUUID(),
        projectId: sharedProjectId,
        title: "Bad tz",
        dueDate: "2026-12-30",
        dueTz: "Not/A_Zone",
      },
    }, ownerCookie)).status).toBe(400);

    // Create scheduled recurring task with reminder.
    const taskId = randomUUID();
    const createRes = await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId,
        projectId: sharedProjectId,
        title: "Weekly sync",
        dueDate: "2026-12-28",
        dueTime: "10:00",
        dueTz: "UTC",
        durationMinutes: 30,
        deadlineDate: "2027-01-10",
        recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
        reminders: [{ id: "r1", kind: "relative", offsetMinutes: 15 }],
      },
    }, ownerCookie);
    expect(createRes.status).toBe(200);

    const snap1 = await (await call("snapshot", { scope: ownerScope, after: null }, ownerCookie)).json() as {
      tasks: Array<{
        id: string;
        dueDate: string | null;
        dueTime: string | null;
        dueTz: string | null;
        durationMinutes: number | null;
        deadlineDate: string | null;
        occurrenceId: string | null;
        scheduleVersion: number;
        remindersPaused: boolean;
      }>;
    };
    const task1 = snap1.tasks.find(t => t.id === taskId)!;
    expect(task1).toMatchObject({
      dueDate: "2026-12-28",
      dueTime: "10:00",
      dueTz: "UTC",
      durationMinutes: 30,
      deadlineDate: "2027-01-10",
      scheduleVersion: 1,
      remindersPaused: false,
    });
    expect(task1.occurrenceId).toBeTruthy();

    // Complete occurrence once, then repeat with same occurrenceId (C24 idempotent).
    const firstOcc = task1.occurrenceId!;
    const complete1 = await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId,
        projectId: sharedProjectId,
        occurrenceId: firstOcc,
        completedOnDate: "2026-12-29",
        expectedScheduleVersion: 1,
      },
    }, ownerCookie);
    expect(complete1.status).toBe(200);
    expect(await complete1.json()).toMatchObject({ outcome: "applied" });

    const completeDup = await call("operations", {
      scope: memberScope,
      operation: {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId,
        projectId: sharedProjectId,
        occurrenceId: firstOcc,
        completedOnDate: "2026-12-29",
        expectedScheduleVersion: 1,
      },
    }, memberCookie);
    expect(completeDup.status).toBe(200);
    expect(await completeDup.json()).toMatchObject({ outcome: "applied" });

    const snap2 = await (await call("snapshot", { scope: memberScope, after: null }, memberCookie)).json() as {
      tasks: Array<{ id: string; dueDate: string | null; occurrenceId: string | null; scheduleVersion: number }>;
    };
    const task2 = snap2.tasks.find(t => t.id === taskId)!;
    expect(task2.dueDate).toBe("2027-01-04");
    expect(task2.scheduleVersion).toBe(2);

    // Stale expectedScheduleVersion triggers C34 conflict and pauses reminders.
    const conflictRes = await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId,
        projectId: sharedProjectId,
        occurrenceId: task2.occurrenceId!,
        completedOnDate: "2027-01-04",
        expectedScheduleVersion: 1,
      },
    }, ownerCookie);
    expect(conflictRes.status).toBe(200);
    expect(await conflictRes.json()).toMatchObject({
      outcome: "conflict",
      conflicts: ["completed-vs-reschedule"],
    });

    // Revoked member gets 403 { error: "revoked" } on task.completeOccurrence.
    projectCli("revoke", sharedProjectId, memberEmail);
    const revokedComplete = await call("operations", {
      scope: memberScope,
      operation: {
        id: randomUUID(),
        kind: "task.completeOccurrence",
        taskId,
        projectId: sharedProjectId,
        occurrenceId: task2.occurrenceId!,
        completedOnDate: "2027-01-04",
      },
    }, memberCookie);
    expect(revokedComplete.status).toBe(403);
    expect(await revokedComplete.json()).toEqual({ error: "revoked" });
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("supports view.setPreference, POST /api/workspace/preferences, validation, shared labels, and revocation over HTTP", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-workspace-prefs-http-"));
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
    workspaceRequest(service, post("workspace/" + resource, body, cookie, source));

  try {
    for (const migration of [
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
    ]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }

    const ownerEmail = "prefs-owner@example.test";
    const memberEmail = "prefs-member@example.test";
    const ownerCookie = await enroll(ownerEmail);
    const memberCookie = await enroll(memberEmail);

    const scopeFor = async (cookie: string) => {
      const res = await inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
      expect(res.status).toBe(200);
      return await res.json() as { ownerId: string; generation: string };
    };

    const ownerInbox = await scopeFor(ownerCookie);
    const memberInbox = await scopeFor(memberCookie);
    const sharedProjectId = projectCli("create", "Views Team", ownerEmail);
    const memberGrant = projectCli("grant", sharedProjectId, memberEmail);
    const memberScope = { ...memberInbox, projectId: sharedProjectId, grantId: memberGrant };

    const ownerGrants = await (await call("grants", { scope: ownerInbox, after: null }, ownerCookie)).json() as {
      projects: Array<{ projectId: string; grantId: string }>;
    };
    const ownerSharedGrant = ownerGrants.projects.find(p => p.projectId === sharedProjectId)!;
    const ownerScope = { ...ownerInbox, projectId: sharedProjectId, grantId: ownerSharedGrant.grantId };

    // Create owner personal label and shared label.
    const ownerPersonalLabelId = randomUUID();
    const sharedLabelId = randomUUID();
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "label.create",
        labelId: ownerPersonalLabelId,
        projectId: null,
        name: "OwnerOnly",
      },
    }, ownerCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "label.create",
        labelId: sharedLabelId,
        projectId: sharedProjectId,
        name: "TeamTag",
      },
    }, ownerCookie)).status).toBe(200);

    // Shape validation returns 400 on /api/workspace/preferences and view.setPreference.
    expect((await call("preferences", { scope: ownerInbox, extra: true }, ownerCookie)).status).toBe(400);
    expect((await call("preferences", { scope: memberScope }, memberCookie)).status).toBe(400);
    for (const badOp of [
      {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "invalid-key",
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
      {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "grid",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
      {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "calendar",
        groupBy: "section",
        calendarSpan: "year",
        boardGroupKey: null,
      },
      {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "board",
        groupBy: "priority",
        calendarSpan: null,
        boardGroupKey: "",
      },
      {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        extra: 1,
      },
    ]) {
      expect((await call("operations", { scope: memberInbox, operation: badOp }, memberCookie)).status).toBe(400);
    }

    // Member saves preferences for today, shared project, and shared label.
    expect((await call("operations", {
      scope: memberInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "calendar",
        groupBy: "priority",
        calendarSpan: "month",
        boardGroupKey: null,
      },
    }, memberCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: memberInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `project:${sharedProjectId}`,
        layout: "board",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: "section:none",
      },
    }, memberCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: memberInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `label:${sharedLabelId}`,
        layout: "list",
        groupBy: "label",
        calendarSpan: null,
        boardGroupKey: null,
      },
    }, memberCookie)).status).toBe(200);

    // Member cannot save preference for owner's personal label.
    const deniedLabel = await call("operations", {
      scope: memberInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `label:${ownerPersonalLabelId}`,
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
    }, memberCookie);
    expect(deniedLabel.status).toBe(403);
    expect(await deniedLabel.json()).toEqual({ error: "revoked" });

    const memberPrefsRes = await call("preferences", { scope: memberInbox }, memberCookie);
    expect(memberPrefsRes.status).toBe(200);
    expect(await memberPrefsRes.json()).toEqual({
      preferences: [
        {
          viewKey: `label:${sharedLabelId}`,
          layout: "list",
          groupBy: "label",
          calendarSpan: null,
          boardGroupKey: null,
        },
        {
          viewKey: `project:${sharedProjectId}`,
          layout: "board",
          groupBy: "section",
          calendarSpan: null,
          boardGroupKey: "section:none",
        },
        {
          viewKey: "today",
          layout: "calendar",
          groupBy: "priority",
          calendarSpan: "month",
          boardGroupKey: null,
        },
      ],
    });

    // Revoking member hides project and shared label preferences and blocks writes with 403.
    projectCli("revoke", sharedProjectId, memberEmail);
    const revokedWrite = await call("operations", {
      scope: memberInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: `project:${sharedProjectId}`,
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
    }, memberCookie);
    expect(revokedWrite.status).toBe(403);
    expect(await revokedWrite.json()).toEqual({ error: "revoked" });

    const afterRevokeRes = await call("preferences", { scope: memberInbox }, memberCookie);
    expect(afterRevokeRes.status).toBe(200);
    expect(await afterRevokeRes.json()).toEqual({
      preferences: [
        {
          viewKey: "today",
          layout: "calendar",
          groupBy: "priority",
          calendarSpan: "month",
          boardGroupKey: null,
        },
      ],
    });

    // Snapshot includes parentVersion on tasks.
    const parentTaskId = randomUUID();
    expect((await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId: parentTaskId,
        projectId: sharedProjectId,
        title: "Root task",
      },
    }, ownerCookie)).status).toBe(200);
    const snap = await (await call("snapshot", { scope: ownerScope, after: null }, ownerCookie)).json() as {
      tasks: Array<{ id: string; parentId: string | null; parentVersion: number }>;
    };
    expect(snap.tasks.find(t => t.id === parentTaskId)).toMatchObject({
      parentId: null,
      parentVersion: 1,
    });
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("supports tableColumns, focus.recordSession, POST /api/workspace/focus-sessions, privacy, validation, and revocation over HTTP", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-workspace-focus-http-"));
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
    workspaceRequest(service, post("workspace/" + resource, body, cookie, source));

  try {
    for (const migration of [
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
    ]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }

    const ownerEmail = "focus-owner@example.test";
    const memberEmail = "focus-member@example.test";
    const ownerCookie = await enroll(ownerEmail);
    const memberCookie = await enroll(memberEmail);

    const scopeFor = async (cookie: string) => {
      const res = await inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
      expect(res.status).toBe(200);
      return await res.json() as { ownerId: string; generation: string };
    };

    const ownerInbox = await scopeFor(ownerCookie);
    const memberInbox = await scopeFor(memberCookie);
    const sharedProjectId = projectCli("create", "Focus Team", ownerEmail);
    const memberGrant = projectCli("grant", sharedProjectId, memberEmail);
    const memberScope = { ...memberInbox, projectId: sharedProjectId, grantId: memberGrant };

    const ownerGrants = await (await call("grants", { scope: ownerInbox, after: null }, ownerCookie)).json() as {
      projects: Array<{ projectId: string; grantId: string }>;
    };
    const ownerSharedGrant = ownerGrants.projects.find(p => p.projectId === sharedProjectId)!;
    const ownerScope = { ...ownerInbox, projectId: sharedProjectId, grantId: ownerSharedGrant.grantId };

    // Bad Origin returns 403 with null body.
    const badOrigin = await call("focus-sessions", { scope: ownerInbox, after: null }, ownerCookie, "https://elsewhere.test");
    expect(badOrigin.status).toBe(403);
    expect(await badOrigin.json()).toBeNull();

    // Missing or mismatched session returns 401.
    expect((await call("focus-sessions", { scope: ownerInbox, after: null })).status).toBe(401);
    expect((await call("focus-sessions", { scope: ownerInbox, after: null }, memberCookie)).status).toBe(401);

    // Invalid shapes return 400.
    expect((await call("focus-sessions", { scope: ownerInbox, after: "bad-id" }, ownerCookie)).status).toBe(400);
    expect((await call("focus-sessions", { scope: ownerScope, after: null }, ownerCookie)).status).toBe(400);
    expect((await call("focus-sessions", { scope: ownerInbox, after: null, extra: 1 }, ownerCookie)).status).toBe(400);

    // tableColumns persist, preserve when omitted, clear on null, and reject invalid values with 400.
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: ["project", "due"],
      },
    }, ownerCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
    }, ownerCookie)).status).toBe(200);
    expect(await (await call("preferences", { scope: ownerInbox }, ownerCookie)).json()).toEqual({
      preferences: [
        {
          viewKey: "today",
          layout: "list",
          groupBy: "section",
          calendarSpan: null,
          boardGroupKey: null,
          tableColumns: ["project", "due"],
        },
      ],
    });
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: ["due", "due"],
      },
    }, ownerCookie)).status).toBe(400);
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: ["invalid"],
      },
    }, ownerCookie)).status).toBe(400);
    expect((await call("operations", {
      scope: ownerInbox,
      operation: {
        id: randomUUID(),
        kind: "view.setPreference",
        viewKey: "today",
        layout: "table",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
        tableColumns: null,
      },
    }, ownerCookie)).status).toBe(200);
    expect(await (await call("preferences", { scope: ownerInbox }, ownerCookie)).json()).toEqual({
      preferences: [
        {
          viewKey: "today",
          layout: "table",
          groupBy: "section",
          calendarSpan: null,
          boardGroupKey: null,
        },
      ],
    });

    // Create a shared task for focus sessions.
    const taskId = randomUUID();
    expect((await call("operations", {
      scope: ownerScope,
      operation: {
        id: randomUUID(),
        kind: "task.create",
        taskId,
        projectId: sharedProjectId,
        title: "Deep work",
      },
    }, ownerCookie)).status).toBe(200);

    // Invalid focus.recordSession payloads return 400.
    const baseOp = {
      id: randomUUID(),
      kind: "focus.recordSession" as const,
      sessionId: randomUUID(),
      taskId,
      projectId: sharedProjectId,
      mode: "countdown" as const,
      startedAt: "2026-12-29T09:00:00.000Z",
      completedAt: "2026-12-29T09:25:00.000Z",
      durationSeconds: 1500,
      plannedSeconds: 1500,
    };
    for (const bad of [
      { mode: "stopwatch", plannedSeconds: 1500 },
      { mode: "countdown", plannedSeconds: null },
      { durationSeconds: 0 },
      { durationSeconds: 86_401 },
      { startedAt: "2026-12-29T10:00:00.000Z", completedAt: "2026-12-29T09:00:00.000Z" },
      { completedAt: "2026-12-29T09:25:00+05:30" },
    ]) {
      expect((await call("operations", {
        scope: ownerScope,
        operation: { ...baseOp, id: randomUUID(), sessionId: randomUUID(), ...bad },
      }, ownerCookie)).status).toBe(400);
    }

    // Missing task returns 409.
    expect((await call("operations", {
      scope: ownerScope,
      operation: { ...baseOp, id: randomUUID(), sessionId: randomUUID(), taskId: randomUUID() },
    }, ownerCookie)).status).toBe(409);

    // Record owner countdown session and member stopwatch session.
    expect((await call("operations", { scope: ownerScope, operation: baseOp }, ownerCookie)).status).toBe(200);
    expect((await call("operations", { scope: ownerScope, operation: baseOp }, ownerCookie)).status).toBe(200);
    expect((await call("operations", {
      scope: ownerScope,
      operation: { ...baseOp, id: randomUUID() },
    }, ownerCookie)).status).toBe(409);

    const memberSessionId = randomUUID();
    expect((await call("operations", {
      scope: memberScope,
      operation: {
        id: randomUUID(),
        kind: "focus.recordSession",
        sessionId: memberSessionId,
        taskId,
        projectId: sharedProjectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T10:00:00.000Z",
        completedAt: "2026-12-29T10:12:00.000Z",
        durationSeconds: 720,
        plannedSeconds: null,
      },
    }, memberCookie)).status).toBe(200);

    // Strict owner privacy over HTTP.
    const ownerSessionsRes = await call("focus-sessions", { scope: ownerInbox, after: null }, ownerCookie);
    expect(ownerSessionsRes.status).toBe(200);
    expect(await ownerSessionsRes.json()).toEqual({
      sessions: [
        {
          id: baseOp.sessionId,
          taskId,
          projectId: sharedProjectId,
          mode: "countdown",
          startedAt: baseOp.startedAt,
          completedAt: baseOp.completedAt,
          durationSeconds: 1500,
          plannedSeconds: 1500,
        },
      ],
      more: false,
    });

    const memberSessionsRes = await call("focus-sessions", { scope: memberInbox, after: null }, memberCookie);
    expect(memberSessionsRes.status).toBe(200);
    expect(await memberSessionsRes.json()).toEqual({
      sessions: [
        {
          id: memberSessionId,
          taskId,
          projectId: sharedProjectId,
          mode: "stopwatch",
          startedAt: "2026-12-29T10:00:00.000Z",
          completedAt: "2026-12-29T10:12:00.000Z",
          durationSeconds: 720,
          plannedSeconds: null,
        },
      ],
      more: false,
    });

    // Revoking member unlinks their session and returns 403 revoked for stale grant writes.
    projectCli("revoke", sharedProjectId, memberEmail);
    const revokedOp = await call("operations", {
      scope: memberScope,
      operation: {
        id: randomUUID(),
        kind: "focus.recordSession",
        sessionId: randomUUID(),
        taskId,
        projectId: sharedProjectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T11:00:00.000Z",
        completedAt: "2026-12-29T11:05:00.000Z",
        durationSeconds: 300,
        plannedSeconds: null,
      },
    }, memberCookie);
    expect(revokedOp.status).toBe(403);
    expect(await revokedOp.json()).toEqual({ error: "revoked" });

    const afterRevokeRes = await call("focus-sessions", { scope: memberInbox, after: null }, memberCookie);
    expect(afterRevokeRes.status).toBe(200);
    expect(await afterRevokeRes.json()).toEqual({
      sessions: [
        {
          id: memberSessionId,
          taskId: null,
          projectId: null,
          mode: "stopwatch",
          startedAt: "2026-12-29T10:00:00.000Z",
          completedAt: "2026-12-29T10:12:00.000Z",
          durationSeconds: 720,
          plannedSeconds: null,
        },
      ],
      more: false,
    });
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
