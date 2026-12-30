import type { InboxScope, ProjectScope } from "@todowow/shared";
import { actor } from "./auth";
import { allowed, json, reply } from "./http";
import { isSharingRead, shareProject } from "./sharing";
import { isTeamRead, manageTeams } from "./teams";
import type { Service } from "./service";
import {
  applyWorkspaceOperation,
  listFocusSessions,
  listPersonalLabels,
  listProjectSnapshot,
  listViewPreferences,
  listWorkspaceGrants,
} from "./workspace";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;

function isId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]) {
  const keys = Object.keys(record);
  return keys.length === expected.length && expected.every(key => Object.hasOwn(record, key));
}

function parseAccountScope(raw: unknown): InboxScope | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!hasExactKeys(record, ["ownerId", "generation"])) return null;
  if (typeof record.ownerId !== "string" || typeof record.generation !== "string") return null;
  return { ownerId: record.ownerId, generation: record.generation };
}

function parseProjectScope(raw: unknown): ProjectScope | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!hasExactKeys(record, ["ownerId", "generation", "projectId", "grantId"])) return null;
  if (
    typeof record.ownerId !== "string" ||
    typeof record.generation !== "string" ||
    !isId(record.projectId) ||
    !isId(record.grantId)
  ) {
    return null;
  }
  return {
    ownerId: record.ownerId,
    generation: record.generation,
    projectId: record.projectId,
    grantId: record.grantId,
  };
}

export async function workspaceRequest(service: Service, request: Request) {
  const { db, baseURL } = service;
  if (!allowed(service, "workspace", 1200)) return reply(429);
  const body = await json(request, baseURL, 400_000);
  if (body instanceof Response) return body;
  const user = await actor(service, request.headers);
  if (!user) return reply(401);

  if (!Object.hasOwn(body, "scope") || !body.scope || typeof body.scope !== "object" || Array.isArray(body.scope)) {
    return reply(400);
  }
  const rawScope = body.scope as Record<string, unknown>;
  if (
    !Object.hasOwn(rawScope, "ownerId") || typeof rawScope.ownerId !== "string" ||
    !Object.hasOwn(rawScope, "generation") || typeof rawScope.generation !== "string"
  ) {
    return reply(400);
  }
  if (rawScope.ownerId !== user) return reply(401);

  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/workspace/teams") {
      const scope = parseAccountScope(rawScope);
      if (!scope) return reply(400);
      const read = isTeamRead(body.action);
      if (!allowed(service, read ? "teams-read" : "teams", read ? 600 : 120)) return reply(429);
      return reply(200, manageTeams(service, user, scope, body));
    }
    if (path === "/api/workspace/sharing") {
      const scope = parseProjectScope(rawScope) ?? parseAccountScope(rawScope);
      const isRead = isSharingRead(body.action);
      if (!scope || !allowed(service, isRead ? "sharing-read" : "sharing", isRead ? 600 : 120)) {
        return reply(scope ? 429 : 400);
      }
      return reply(200, shareProject(db, user, scope, body));
    }
    if (path === "/api/workspace/grants") {
      const scope = parseAccountScope(rawScope);
      if (!scope || !hasExactKeys(body, ["scope", "after"]) || !(body.after === null || isId(body.after))) {
        return reply(400);
      }
      return reply(200, listWorkspaceGrants(db, user, scope, body.after));
    }
    if (path === "/api/workspace/labels") {
      const scope = parseAccountScope(rawScope);
      if (!scope || !hasExactKeys(body, ["scope"])) return reply(400);
      return reply(200, listPersonalLabels(db, user, scope));
    }
    if (path === "/api/workspace/preferences") {
      const scope = parseAccountScope(rawScope);
      if (!scope || !hasExactKeys(body, ["scope"])) return reply(400);
      return reply(200, listViewPreferences(db, user, scope));
    }
    if (path === "/api/workspace/focus-sessions") {
      const scope = parseAccountScope(rawScope);
      if (!scope || !hasExactKeys(body, ["scope", "after"]) || !(body.after === null || isId(body.after))) {
        return reply(400);
      }
      return reply(200, listFocusSessions(db, user, scope, body.after));
    }
    if (path === "/api/workspace/snapshot") {
      const scope = parseProjectScope(rawScope);
      if (!scope || !hasExactKeys(body, ["scope", "after"]) || !(body.after === null || isId(body.after))) {
        return reply(400);
      }
      return reply(200, listProjectSnapshot(db, user, scope, body.after));
    }
    if (path === "/api/workspace/operations") {
      if (!hasExactKeys(body, ["scope", "operation"])) return reply(400);
      const scope = parseProjectScope(rawScope) ?? parseAccountScope(rawScope);
      if (!scope) return reply(400);
      return reply(200, applyWorkspaceOperation(db, user, scope, body.operation));
    }
    return reply(404);
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "Invalid": return reply(400);
        case "Session": return reply(401);
        case "UnavailableRecipient": return reply(422);
        case "ReadOnly": return reply(403, { error: "forbidden" });
        case "Forbidden": return reply(403, { error: "revoked" });
        case "LastAdmin": return reply(409, { error: "lastAdmin" });
        case "OwnsProjects": return reply(409, { error: "ownsProjects" });
        case "Generation":
        case "Conflict": return reply(409);
      }
    }
    return reply(503);
  }
}
