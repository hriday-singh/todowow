import { actor } from "./auth";
import { allowed, json, reply } from "./http";
import { applyProjectOperation, listGrants, listProjectTasks } from "./projects";
import type { Service } from "./service";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
function isId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

export async function projectRequest(service: Service, request: Request) {
  const { db, baseURL } = service;
  if (!allowed(service, "projects", 1200)) return reply(429);
  const body = await json(request, baseURL, 32_768);
  if (body instanceof Response) return body;
  const user = await actor(service, request.headers);
  if (!user) return reply(401);

  const { scope, after, operation } = body;
  if (Object.keys(body).length !== 2 || !scope || typeof scope !== "object" || Array.isArray(scope) ||
      !("ownerId" in scope) || typeof scope.ownerId !== "string" ||
      !("generation" in scope) || typeof scope.generation !== "string") {
    return reply(400);
  }
  if (scope.ownerId !== user) return reply(401);
  const account = { ownerId: user, generation: scope.generation };
  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/projects/grants") {
      if (Object.keys(scope).length !== 2 || !(after === null || isId(after))) return reply(400);
      return reply(200, listGrants(db, user, account, after));
    }
    if (Object.keys(scope).length !== 4 || !("projectId" in scope) || !("grantId" in scope) ||
        !isId(scope.projectId) || !isId(scope.grantId)) return reply(400);
    const project = { ...account, projectId: scope.projectId, grantId: scope.grantId };
    if (path === "/api/projects/tasks") {
      if (!(after === null || isId(after))) return reply(400);
      return reply(200, listProjectTasks(db, user, project, after));
    }
    if (path === "/api/projects/operations") {
      return reply(200, applyProjectOperation(db, user, project, operation));
    }
    return reply(404);
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "Invalid": return reply(400);
        case "Session": return reply(401);
        case "ReadOnly": return reply(403, { error: "forbidden" });
        case "Forbidden": return reply(403, { error: "revoked" });
        case "Generation":
        case "Conflict": return reply(409);
      }
    }
    return reply(503);
  }
}
