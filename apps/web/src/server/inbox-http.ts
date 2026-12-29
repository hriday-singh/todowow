import { actor } from "./auth";
import { allowed, json, reply } from "./http";
import { applyInboxOperation, inboxScope, pullInbox } from "./inbox";
import type { Service } from "./service";

export async function inboxRequest(service: Service, request: Request) {
  const { db, baseURL } = service;
  const path = new URL(request.url).pathname;
  if (!allowed(service, "inbox", 1200)) return reply(429);
  const body = request.method === "GET" ? null : await json(request, baseURL, 400_000);
  if (body instanceof Response) return body;
  const owner = await actor(service, request.headers);
  if (!owner) return reply(401);
  const current = inboxScope(db, owner);
  if (!body) return path === "/api/inbox/scope" ? reply(200, current) : reply(404);

  const { scope, cursor, operation } = body;
  if (!scope || typeof scope !== "object" || !("ownerId" in scope) || !("generation" in scope) ||
      Object.keys(scope).length !== 2 || Object.keys(body).length !== 2) return reply(400);
  if (scope.ownerId !== owner) return reply(403);
  if (scope.generation !== current.generation) return reply(409);
  try {
    if (path === "/api/inbox/operations") {
      return reply(200, { receipt: applyInboxOperation(db, owner, current, operation) });
    }
    if (path === "/api/inbox/changes") {
      if (cursor !== null && (typeof cursor !== "string" || cursor.length !== 36)) return reply(400);
      return reply(200, pullInbox(db, owner, current, cursor));
    }
    return reply(404);
  } catch (error) {
    if (error instanceof Error) {
      if (["Invalid ID", "Invalid operation"].includes(error.message)) return reply(400);
      if (["Inbox changed", "Invalid cursor", "Task unavailable", "Operation ID reused"].includes(error.message) ||
          ("errcode" in error && error.errcode === 1555)) return reply(409);
    }
    return reply(503);
  }
}
