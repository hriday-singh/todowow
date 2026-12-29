import type { ProjectScope } from "@todowow/shared";
import { actor } from "./auth";
import {
  AttachmentError,
  checkUploadPrecondition,
  getAttachmentAudienceForMove,
  isUuidV4,
  listAttachments,
  readAttachmentBinary,
  removeAttachment,
  resolveAttachmentConfig,
  uploadAttachment,
  validAttachmentName,
  type AttachmentConfig,
  type AttachmentTestHooks,
} from "./attachments";
import { allowed, json, reply } from "./http";
import type { Service } from "./service";

const JSON_BODY_LIMIT = 16_384;
const MAX_UPLOAD_HEADER_LENGTH = 8_192;

export interface AttachmentsRequestOptions {
  config?: AttachmentConfig;
  hooks?: AttachmentTestHooks;
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === expected.length && expected.every(key => Object.hasOwn(record, key));
}

function parseProjectScope(raw: unknown): ProjectScope | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!hasExactKeys(record, ["ownerId", "generation", "grantId", "projectId"])) return null;
  if (
    typeof record.ownerId !== "string" ||
    typeof record.generation !== "string" ||
    !isUuidV4(record.grantId) ||
    !isUuidV4(record.projectId)
  ) {
    return null;
  }
  return {
    ownerId: record.ownerId,
    generation: record.generation,
    grantId: record.grantId,
    projectId: record.projectId,
  };
}

function parseTaskId(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (isUuidV4(value)) return value;
  return undefined;
}

function parseUploadHeader(request: Request): {
  scope: ProjectScope;
  taskId: string | null;
  id: string;
  name: string;
} | null {
  const raw = request.headers.get("x-todowow-upload");
  if (!raw || raw.length > MAX_UPLOAD_HEADER_LENGTH) return null;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (!hasExactKeys(record, ["scope", "taskId", "id", "name"])) return null;
    const scope = parseProjectScope(record.scope);
    const taskId = parseTaskId(record.taskId);
    if (!scope || taskId === undefined || !isUuidV4(record.id) || !validAttachmentName(record.name)) {
      return null;
    }
    return { scope, taskId, id: record.id, name: record.name };
  } catch {
    return null;
  }
}

async function readBinaryBody(request: Request, maxBytes: number): Promise<Buffer | Response> {
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength.trim())) return reply(400);
    const declared = Number(rawLength.trim());
    if (!Number.isSafeInteger(declared)) return reply(400);
    if (declared > maxBytes) return reply(413);
    if (declared === 0) return reply(400);
  }

  const reader = request.body?.getReader();
  if (!reader) return reply(400);

  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      return reply(413);
    }
    chunks.push(value);
  }
  if (length === 0) return reply(400);
  return Buffer.concat(chunks, length);
}

function asciiFallbackFilename(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f"\\/]/g, "_")
    .replace(/[^\x20-\x7e]/g, "_")
    .trim();
  return cleaned || "attachment";
}

function contentDisposition(name: string): string {
  const ascii = asciiFallbackFilename(name);
  const encoded = encodeURIComponent(name).replace(/['()*]/g, ch =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function binaryReply(data: Buffer, mimeType: string, downloadName?: string): Response {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": mimeType,
    "Content-Length": String(data.byteLength),
    "X-Content-Type-Options": "nosniff",
  });
  if (downloadName !== undefined) {
    headers.set("Content-Disposition", contentDisposition(downloadName));
  }
  return new Response(new Uint8Array(data), { status: 200, headers });
}

function mapError(error: unknown): Response {
  if (error instanceof AttachmentError) {
    switch (error.code) {
      case "Invalid": return reply(400);
      case "Session": return reply(401);
      case "Forbidden": return reply(403, { error: "revoked" });
      case "NotAuthorized": return reply(403, { error: "forbidden" });
      case "NotFound": return reply(404);
      case "Conflict": return reply(409);
      case "TooLarge": return reply(413);
      case "Unsupported": return reply(415);
      case "Unavailable": return reply(503);
    }
  }
  return reply(503);
}

export async function attachmentsRequest(
  service: Service,
  request: Request,
  options?: AttachmentsRequestOptions,
): Promise<Response> {
  const { db, baseURL } = service;
  if (!allowed(service, "attachments", 1200)) return reply(429);

  const path = new URL(request.url).pathname;
  const prefix = "/api/attachments/";
  if (!path.startsWith(prefix)) return reply(404);
  const action = path.slice(prefix.length);

  if (!["list", "upload", "preview", "download", "remove", "audience"].includes(action)) {
    return reply(404);
  }

  let config: AttachmentConfig;
  try {
    config = options?.config ?? resolveAttachmentConfig();
  } catch (error) {
    return mapError(error);
  }

  try {
    if (action === "upload") {
      if (!allowed(service, "attachments-upload", 240)) return reply(429);
      if (request.headers.get("origin") !== baseURL) return reply(403);
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/octet-stream") {
        return reply(415);
      }

      const meta = parseUploadHeader(request);
      if (!meta) return reply(400);

      const user = await actor(service, request.headers);
      if (!user || meta.scope.ownerId !== user) return reply(401);

      // Fail unauthorized, revoked, stale, deleted, or conflicting uploads before buffering bytes.
      checkUploadPrecondition(db, user, meta.scope, meta.taskId, meta.id, meta.name);

      const bytes = await readBinaryBody(request, config.maxBytes);
      if (bytes instanceof Response) return bytes;

      const created = await uploadAttachment(
        db,
        user,
        meta.scope,
        { id: meta.id, taskId: meta.taskId, name: meta.name, bytes },
        config,
        options?.hooks,
      );
      return reply(200, created);
    }

    const body = await json(request, baseURL, JSON_BODY_LIMIT);
    if (body instanceof Response) return body;

    const user = await actor(service, request.headers);
    if (!user) return reply(401);

    const scope = parseProjectScope(body.scope);
    if (!scope) return reply(400);
    if (scope.ownerId !== user) return reply(401);

    if (action === "list") {
      if (!hasExactKeys(body, ["scope", "taskId", "after"])) return reply(400);
      const taskId = parseTaskId(body.taskId);
      const after = body.after === null ? null : isUuidV4(body.after) ? body.after : undefined;
      if (taskId === undefined || after === undefined) return reply(400);
      return reply(200, listAttachments(db, user, scope, taskId, after, config.maxBytes));
    }

    if (action === "preview" || action === "download") {
      if (!hasExactKeys(body, ["scope", "taskId", "id"])) return reply(400);
      const taskId = parseTaskId(body.taskId);
      if (taskId === undefined || !isUuidV4(body.id)) return reply(400);
      const result = await readAttachmentBinary(
        db,
        user,
        scope,
        taskId,
        body.id,
        action,
        config,
        options?.hooks,
      );
      return binaryReply(result.data, result.mimeType, action === "download" ? result.name : undefined);
    }

    if (action === "remove") {
      if (!hasExactKeys(body, ["scope", "taskId", "id"])) return reply(400);
      const taskId = parseTaskId(body.taskId);
      if (taskId === undefined || !isUuidV4(body.id)) return reply(400);
      return reply(200, await removeAttachment(db, user, scope, taskId, body.id, config));
    }

    if (action === "audience") {
      if (!hasExactKeys(body, ["scope", "taskId", "toGrantId", "toProjectId"])) return reply(400);
      if (!isUuidV4(body.taskId) || !isUuidV4(body.toGrantId) || !isUuidV4(body.toProjectId)) {
        return reply(400);
      }
      return reply(
        200,
        getAttachmentAudienceForMove(db, user, scope, body.taskId, body.toProjectId, body.toGrantId),
      );
    }

    return reply(404);
  } catch (error) {
    return mapError(error);
  }
}
