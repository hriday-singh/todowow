import type { LocalWorkspaceProject } from "./workspace";
import type { InboxScope, ProjectScope } from "@todowow/shared";
import {
  DEFAULT_ATTACHMENT_LIMIT,
  type Attachment,
  type AttachmentTarget,
} from "./attachment-types";
import { read } from "./inbox";

const UUID_V4_RE = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const GRANTS_PAGE_LIMIT = 50;
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const BLOB_TIMEOUT_MS = 60_000;
const DB_VERSION = 1;
const QUEUE_STORE = "queue";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

export type AttachmentErrorKind =
  | "invalid"
  | "session"
  | "revoked"
  | "forbidden"
  | "not_found"
  | "stale"
  | "too_large"
  | "unsupported"
  | "rate_limit"
  | "transient"
  | "offline"
  | "blocked";

const ERROR_MESSAGES: Record<AttachmentErrorKind, string> = {
  invalid: "The request could not be accepted. Check the image and try again.",
  session: "Your session expired. Sign in again to continue.",
  revoked: "Access to this project was revoked. Queued images were removed.",
  forbidden: "You do not have permission to change images in this project.",
  not_found: "This task or project is no longer available.",
  stale: "Your workspace changed on the server. Reload before trying again.",
  too_large: "This file is larger than the allowed size limit.",
  unsupported: "Only valid PNG, JPEG, WebP, and HEIC images are supported.",
  rate_limit: "Too many requests. Wait a moment and try again.",
  transient: "The server is temporarily unavailable. This image will retry automatically.",
  offline: "You are offline. This image is saved locally and will upload when you reconnect.",
  blocked: "The server returned an unexpected response.",
};

export class AttachmentApiError extends Error {
  readonly kind: AttachmentErrorKind;
  readonly status: number | null;

  constructor(kind: AttachmentErrorKind, status: number | null = null, message?: string) {
    super(message ?? ERROR_MESSAGES[kind]);
    this.name = "AttachmentApiError";
    this.kind = kind;
    this.status = status;
  }
}

export interface QueuedAttachment {
  id: string;
  ownerId: string;
  generation: string;
  grantId: string;
  projectId: string;
  taskId: string | null;
  targetKey: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  status: "pending" | "failed";
  error?: string;
  createdAt: number;
}

export interface AttachmentGrantRef {
  grantId: string;
  projectId: string;
  role?: "viewer" | "editor";
}

export interface AttachmentListPage {
  items: Attachment[];
  after: string | null;
  limit: number;
}

export interface AttachmentAudienceResult {
  count: number;
  audience: string[];
  confirmation: string;
}

export interface AttachmentQueueChangeEvent {
  type: "changed" | "revoked" | "uploaded";
  targetKey?: string;
  grantIds?: string[];
  attachment?: Attachment;
}

export interface AttachmentSyncOptions {
  projects?: LocalWorkspaceProject[];
  onlyIds?: string[];
  active?: () => boolean;
  onChange?: (event: AttachmentQueueChangeEvent) => void;
}

export interface AttachmentSyncResult {
  uploaded: number;
  purged: number;
  failed: number;
  pending: number;
  error: AttachmentApiError | null;
}

type QueueChangeListener = (event: AttachmentQueueChangeEvent) => void;

const localListeners = new Map<string, Set<QueueChangeListener>>();
const inProcessLocks = new Map<string, Promise<void>>();

export function dbNameForAttachments(scope: InboxScope): string {
  return "todowow:attachments:" + JSON.stringify([scope.ownerId, scope.generation]);
}

export function makeAttachmentTargetKey(target: AttachmentTarget): string {
  return JSON.stringify([target.scope.grantId, target.scope.projectId, target.taskId]);
}

function makeGrantPairKey(grantId: string, projectId: string): string {
  return JSON.stringify([grantId, projectId]);
}

function isValidInboxScope(scope: InboxScope | null | undefined): scope is InboxScope {
  return Boolean(
    scope &&
      typeof scope.ownerId === "string" &&
      scope.ownerId.length > 0 &&
      typeof scope.generation === "string" &&
      scope.generation.length > 0,
  );
}

function isValidTarget(target: AttachmentTarget | null | undefined): target is AttachmentTarget {
  if (!target || !isValidInboxScope(target.scope)) return false;
  if (typeof target.scope.projectId !== "string" || target.scope.projectId.length === 0) {
    return false;
  }
  if (typeof target.scope.grantId !== "string" || target.scope.grantId.length === 0) {
    return false;
  }
  return target.taskId === null || (typeof target.taskId === "string" && target.taskId.length > 0);
}

export function isRetryableAttachmentError(kind: AttachmentErrorKind): boolean {
  return kind === "offline" || kind === "transient" || kind === "rate_limit";
}

export function sanitizeAttachmentName(rawName: string): string {
  const cleaned = rawName.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleaned) return "image.png";
  if (cleaned.length <= 255) return cleaned;
  const dot = cleaned.lastIndexOf(".");
  if (dot > 0 && cleaned.length - dot <= 16) {
    const ext = cleaned.slice(dot);
    return cleaned.slice(0, 255 - ext.length) + ext;
  }
  return cleaned.slice(0, 255);
}

export function normalizeAttachmentMimeType(file: Pick<File, "name" | "type">): string | null {
  const baseType = (file.type || "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_MIME_TYPES.has(baseType)) {
    return baseType;
  }
  if (baseType === "" || baseType === "application/octet-stream") {
    const lowerName = (file.name || "").toLowerCase();
    const dot = lowerName.lastIndexOf(".");
    if (dot >= 0) {
      const ext = lowerName.slice(dot);
      if (ext in EXTENSION_TO_MIME) {
        return EXTENSION_TO_MIME[ext];
      }
    }
  }
  return null;
}

export function encodeUploadHeader(payload: {
  scope: ProjectScope;
  taskId: string | null;
  id: string;
  name: string;
}): string {
  return encodeURIComponent(JSON.stringify(payload));
}

async function parseErrorResponse(response: Response): Promise<AttachmentApiError> {
  const status = response.status;
  switch (status) {
    case 400:
      return new AttachmentApiError("invalid", status);
    case 401:
      return new AttachmentApiError("session", status);
    case 403: {
      let payload: { error?: unknown } | null = null;
      try {
        payload = (await response.json()) as { error?: unknown };
      } catch {
        payload = null;
      }
      if (payload?.error === "revoked") {
        return new AttachmentApiError("revoked", status);
      }
      return new AttachmentApiError("forbidden", status);
    }
    case 404:
      return new AttachmentApiError("not_found", status);
    case 409:
      return new AttachmentApiError("stale", status);
    case 413:
      return new AttachmentApiError("too_large", status);
    case 415:
      return new AttachmentApiError("unsupported", status);
    case 429:
      return new AttachmentApiError("rate_limit", status);
    case 503:
      return new AttachmentApiError("transient", status);
    default:
      if (status >= 500) return new AttachmentApiError("transient", status);
      return new AttachmentApiError("blocked", status);
  }
}

function validAttachment(row: unknown): row is Attachment {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<Attachment>;
  return (
    typeof item.id === "string" &&
    UUID_V4_RE.test(item.id) &&
    typeof item.name === "string" &&
    item.name.length > 0 &&
    typeof item.size === "number" &&
    Number.isSafeInteger(item.size) &&
    item.size >= 0 &&
    typeof item.type === "string" &&
    item.type.length > 0 &&
    typeof item.canRemove === "boolean"
  );
}

function validQueuedAttachment(row: unknown, scope: InboxScope): row is QueuedAttachment {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<QueuedAttachment>;
  return (
    typeof item.id === "string" &&
    item.id.length > 0 &&
    item.ownerId === scope.ownerId &&
    item.generation === scope.generation &&
    typeof item.grantId === "string" &&
    item.grantId.length > 0 &&
    typeof item.projectId === "string" &&
    item.projectId.length > 0 &&
    (item.taskId === null || (typeof item.taskId === "string" && item.taskId.length > 0)) &&
    typeof item.targetKey === "string" &&
    typeof item.name === "string" &&
    typeof item.type === "string" &&
    typeof item.size === "number" &&
    Number.isSafeInteger(item.size) &&
    item.size >= 0 &&
    item.blob !== undefined &&
    item.blob !== null &&
    (item.status === "pending" || item.status === "failed") &&
    (item.error === undefined || typeof item.error === "string") &&
    typeof item.createdAt === "number" &&
    Number.isFinite(item.createdAt)
  );
}

function matchesTarget(item: QueuedAttachment, target: AttachmentTarget): boolean {
  return (
    item.ownerId === target.scope.ownerId &&
    item.generation === target.scope.generation &&
    item.grantId === target.scope.grantId &&
    item.projectId === target.scope.projectId &&
    item.taskId === target.taskId
  );
}

function isGrantAuthorized(
  item: Pick<QueuedAttachment, "grantId" | "projectId">,
  authorizedGrants: ReadonlyArray<AttachmentGrantRef>,
): boolean {
  return authorizedGrants.some(
    grant =>
      grant.grantId === item.grantId &&
      grant.projectId === item.projectId &&
      grant.role !== "viewer",
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
  } catch {
    throw new AttachmentApiError("offline");
  } finally {
    clearTimeout(timer);
  }
}

async function postJson(path: string, body: object, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
  const response = await fetchWithTimeout(
    path,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    timeoutMs,
  );
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  try {
    return await response.json();
  } catch {
    throw new AttachmentApiError("blocked", response.status);
  }
}

export async function fetchAuthorizedGrants(scope: InboxScope): Promise<AttachmentGrantRef[]> {
  if (!isValidInboxScope(scope)) {
    throw new AttachmentApiError("invalid");
  }
  const grants: AttachmentGrantRef[] = [];
  let after: string | null = null;
  for (;;) {
    const raw = (await postJson("/api/workspace/grants", {
      scope: { ownerId: scope.ownerId, generation: scope.generation },
      after,
    })) as { projects?: unknown; more?: unknown };
    if (
      !raw ||
      typeof raw !== "object" ||
      !Array.isArray(raw.projects) ||
      typeof raw.more !== "boolean" ||
      raw.projects.length > GRANTS_PAGE_LIMIT ||
      (raw.more && raw.projects.length === 0)
    ) {
      throw new AttachmentApiError("blocked");
    }
    for (const item of raw.projects) {
      if (!item || typeof item !== "object") throw new AttachmentApiError("blocked");
      const grant = item as Partial<AttachmentGrantRef>;
      if (
        typeof grant.projectId !== "string" ||
        grant.projectId.length === 0 ||
        typeof grant.grantId !== "string" ||
        grant.grantId.length === 0 ||
        (grant.role !== undefined && grant.role !== "viewer" && grant.role !== "editor") ||
        grant.projectId <= (after ?? "")
      ) {
        throw new AttachmentApiError("blocked");
      }
      grants.push({
        grantId: grant.grantId,
        projectId: grant.projectId,
        ...(grant.role ? { role: grant.role } : {}),
      });
      after = grant.projectId;
    }
    if (!raw.more) return grants;
  }
}

export async function fetchAttachmentList(
  target: AttachmentTarget,
  after: string | null = null,
): Promise<AttachmentListPage> {
  if (!isValidTarget(target)) {
    throw new AttachmentApiError("invalid");
  }
  if (after !== null && !UUID_V4_RE.test(after)) {
    throw new AttachmentApiError("invalid");
  }
  const raw = (await postJson("/api/attachments/list", {
    scope: target.scope,
    taskId: target.taskId,
    after,
  })) as { items?: unknown; after?: unknown; limit?: unknown };

  if (
    !raw ||
    typeof raw !== "object" ||
    !Array.isArray(raw.items) ||
    !raw.items.every(validAttachment) ||
    !(raw.after === null || (typeof raw.after === "string" && UUID_V4_RE.test(raw.after))) ||
    typeof raw.limit !== "number" ||
    !Number.isSafeInteger(raw.limit) ||
    raw.limit <= 0
  ) {
    throw new AttachmentApiError("blocked");
  }

  return {
    items: raw.items,
    after: raw.after,
    limit: raw.limit,
  };
}

export async function uploadAttachment(
  target: AttachmentTarget,
  draft: { id: string; name: string; blob: Blob },
): Promise<Attachment> {
  if (!isValidTarget(target) || !UUID_V4_RE.test(draft.id)) {
    throw new AttachmentApiError("invalid");
  }
  const cleanName = sanitizeAttachmentName(draft.name);
  const bytes = await draft.blob.arrayBuffer();
  const response = await fetchWithTimeout(
    "/api/attachments/upload",
    {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "x-todowow-upload": encodeUploadHeader({
          scope: target.scope,
          taskId: target.taskId,
          id: draft.id,
          name: cleanName,
        }),
      },
      body: bytes,
    },
    UPLOAD_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AttachmentApiError("blocked", response.status);
  }
  if (!validAttachment(payload) || payload.id !== draft.id) {
    throw new AttachmentApiError("blocked", response.status);
  }
  return payload;
}

export async function fetchAttachmentBlob(
  target: AttachmentTarget,
  id: string,
  preview: boolean,
): Promise<Blob> {
  if (!isValidTarget(target) || !UUID_V4_RE.test(id)) {
    throw new AttachmentApiError("invalid");
  }
  const action = preview ? "preview" : "download";
  const response = await fetchWithTimeout(
    `/api/attachments/${action}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scope: target.scope,
        taskId: target.taskId,
        id,
      }),
    },
    BLOB_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  try {
    return await response.blob();
  } catch {
    throw new AttachmentApiError("blocked", response.status);
  }
}

export async function removeRemoteAttachment(
  target: AttachmentTarget,
  id: string,
): Promise<void> {
  if (!isValidTarget(target) || !UUID_V4_RE.test(id)) {
    throw new AttachmentApiError("invalid");
  }
  const payload = (await postJson("/api/attachments/remove", {
    scope: target.scope,
    taskId: target.taskId,
    id,
  })) as { ok?: unknown };
  if (!payload || typeof payload !== "object" || payload.ok !== true) {
    throw new AttachmentApiError("blocked");
  }
}

export async function fetchAttachmentAudience(
  target: AttachmentTarget,
  toGrantId: string,
  toProjectId: string,
): Promise<AttachmentAudienceResult> {
  if (!isValidTarget(target) || target.taskId === null || !toGrantId || !toProjectId) {
    throw new AttachmentApiError("invalid");
  }
  const payload = (await postJson("/api/attachments/audience", {
    scope: target.scope,
    taskId: target.taskId,
    toGrantId,
    toProjectId,
  })) as { count?: unknown; audience?: unknown; confirmation?: unknown };
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.count !== "number" ||
    !Number.isSafeInteger(payload.count) ||
    payload.count < 0 ||
    !Array.isArray(payload.audience) ||
    !payload.audience.every(entry => typeof entry === "string") ||
    typeof payload.confirmation !== "string"
  ) {
    throw new AttachmentApiError("blocked");
  }
  return {
    count: payload.count,
    audience: payload.audience,
    confirmation: payload.confirmation,
  };
}

function getOrCreateChannel(name: string): BroadcastChannel | null {
  if (typeof BroadcastChannel !== "function") return null;
  return new BroadcastChannel(name);
}

export function subscribeAttachmentChanges(
  scope: InboxScope,
  listener: QueueChangeListener,
): () => void {
  if (!isValidInboxScope(scope)) return () => {};
  const name = dbNameForAttachments(scope);
  let set = localListeners.get(name);
  if (!set) {
    set = new Set();
    localListeners.set(name, set);
  }
  set.add(listener);

  const channel = getOrCreateChannel(name);
  if (channel) {
    channel.onmessage = (event: MessageEvent<AttachmentQueueChangeEvent>) => {
      const data = event.data;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;
      listener(data);
    };
  }

  return () => {
    const current = localListeners.get(name);
    if (current) {
      current.delete(listener);
      if (current.size === 0) localListeners.delete(name);
    }
    try {
      channel?.close();
    } catch {
      // Ignore closed channel errors during teardown.
    }
  };
}

export function notifyAttachmentChanges(
  scope: InboxScope,
  event: AttachmentQueueChangeEvent,
): void {
  if (!isValidInboxScope(scope)) return;
  const name = dbNameForAttachments(scope);
  const listeners = localListeners.get(name);
  if (listeners) {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // Ignore subscriber errors so queue state remains consistent.
      }
    }
  }
  const channel = getOrCreateChannel(name);
  if (channel) {
    try {
      channel.postMessage(event);
    } catch {
      // Ignore closed channel errors during teardown.
    } finally {
      try {
        channel.close();
      } catch {
        // Ignore closed channel errors during teardown.
      }
    }
  }
}

async function withAttachmentLock<T>(scope: InboxScope, work: () => Promise<T>): Promise<T> {
  const name = dbNameForAttachments(scope);
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks && typeof locks.request === "function") {
    return locks.request(name, work);
  }
  const previous = inProcessLocks.get(name) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>(resolve => {
    release = resolve;
  });
  const chained = previous.then(() => next);
  inProcessLocks.set(name, chained);
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (inProcessLocks.get(name) === chained) {
      inProcessLocks.delete(name);
    }
  }
}

export async function openAttachmentQueue(scope: InboxScope) {
  if (!isValidInboxScope(scope)) {
    throw new Error("Missing attachment scope");
  }
  const normalizedScope: InboxScope = {
    ownerId: scope.ownerId,
    generation: scope.generation,
  };
  const name = dbNameForAttachments(normalizedScope);
  const request = indexedDB.open(name, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(QUEUE_STORE)) {
      const store = db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      store.createIndex("targetKey", "targetKey", { unique: false });
      store.createIndex("grantId", "grantId", { unique: false });
    }
  };
  const db = await read(request);
  db.onversionchange = () => db.close();

  async function transaction<T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const tx = db.transaction(QUEUE_STORE, mode, { durability: "strict" });
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Local attachment save aborted"));
    });
    try {
      const result = await work(tx.objectStore(QUEUE_STORE));
      await done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // Already aborted.
      }
      await done.catch(() => {});
      throw error;
    }
  }

  async function getAll(): Promise<QueuedAttachment[]> {
    const rows = (await transaction("readonly", store => read(store.getAll()))) as unknown[];
    return rows
      .filter((row): row is QueuedAttachment => validQueuedAttachment(row, normalizedScope))
      .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)));
  }

  async function get(id: string): Promise<QueuedAttachment | null> {
    const row = (await transaction("readonly", store => read(store.get(id)))) as unknown;
    return validQueuedAttachment(row, normalizedScope) ? row : null;
  }

  async function listForTarget(target: AttachmentTarget): Promise<QueuedAttachment[]> {
    if (!isValidTarget(target)) return [];
    if (
      target.scope.ownerId !== normalizedScope.ownerId ||
      target.scope.generation !== normalizedScope.generation
    ) {
      return [];
    }
    const all = await getAll();
    return all.filter(item => matchesTarget(item, target));
  }

  async function enqueue(
    target: AttachmentTarget,
    file: File,
    options?: { id?: string; type?: string; createdAt?: number },
  ): Promise<QueuedAttachment> {
    if (!isValidTarget(target)) {
      throw new AttachmentApiError("invalid");
    }
    if (
      target.scope.ownerId !== normalizedScope.ownerId ||
      target.scope.generation !== normalizedScope.generation
    ) {
      throw new AttachmentApiError("invalid");
    }
    const id = options?.id ?? crypto.randomUUID();
    if (!UUID_V4_RE.test(id)) {
      throw new AttachmentApiError("invalid");
    }
    const nameValue = sanitizeAttachmentName(file.name);
    const mimeType = options?.type ?? normalizeAttachmentMimeType(file) ?? "application/octet-stream";
    const entry: QueuedAttachment = {
      id,
      ownerId: normalizedScope.ownerId,
      generation: normalizedScope.generation,
      grantId: target.scope.grantId,
      projectId: target.scope.projectId,
      taskId: target.taskId,
      targetKey: makeAttachmentTargetKey(target),
      name: nameValue,
      type: mimeType,
      size: file.size,
      blob: file,
      status: "pending",
      createdAt: options?.createdAt ?? Date.now(),
    };
    await transaction("readwrite", store => read(store.put(entry)));
    notifyAttachmentChanges(normalizedScope, { type: "changed", targetKey: entry.targetKey });
    return entry;
  }

  async function updateStatus(
    id: string,
    status: "pending" | "failed",
    error?: string,
  ): Promise<QueuedAttachment | null> {
    const updated = await transaction("readwrite", async store => {
      const current = (await read(store.get(id))) as unknown;
      if (!validQueuedAttachment(current, normalizedScope)) return null;
      const next: QueuedAttachment = {
        ...current,
        status,
        ...(error !== undefined ? { error } : {}),
      };
      if (error === undefined) {
        delete next.error;
      }
      await read(store.put(next));
      return next;
    });
    if (updated) {
      notifyAttachmentChanges(normalizedScope, { type: "changed", targetKey: updated.targetKey });
    }
    return updated;
  }

  async function remove(id: string): Promise<QueuedAttachment | null> {
    const removed = await transaction("readwrite", async store => {
      const current = (await read(store.get(id))) as unknown;
      if (!validQueuedAttachment(current, normalizedScope)) return null;
      await read(store.delete(id));
      return current;
    });
    if (removed) {
      notifyAttachmentChanges(normalizedScope, { type: "changed", targetKey: removed.targetKey });
    }
    return removed;
  }

  async function purgeUnauthorized(
    authorizedGrants: ReadonlyArray<AttachmentGrantRef>,
    candidates?: Set<string>,
  ): Promise<string[]> {
    const revokedGrantIds = await transaction("readwrite", async store => {
      const rows = (await read(store.getAll())) as unknown[];
      const revoked = new Set<string>();
      for (const row of rows) {
        if (!validQueuedAttachment(row, normalizedScope)) continue;
        if (candidates && !candidates.has(row.id)) continue;
        if (!isGrantAuthorized(row, authorizedGrants)) {
          await read(store.delete(row.id));
          revoked.add(row.grantId);
        }
      }
      return [...revoked];
    });
    if (revokedGrantIds.length > 0) {
      notifyAttachmentChanges(normalizedScope, { type: "revoked", grantIds: revokedGrantIds });
    }
    return revokedGrantIds;
  }

  async function purgeGrantPair(grantId: string, projectId: string): Promise<number> {
    const pairKey = makeGrantPairKey(grantId, projectId);
    const removedCount = await transaction("readwrite", async store => {
      const rows = (await read(store.getAll())) as unknown[];
      let count = 0;
      for (const row of rows) {
        if (!validQueuedAttachment(row, normalizedScope)) continue;
        if (makeGrantPairKey(row.grantId, row.projectId) === pairKey) {
          await read(store.delete(row.id));
          count += 1;
        }
      }
      return count;
    });
    if (removedCount > 0) {
      notifyAttachmentChanges(normalizedScope, { type: "revoked", grantIds: [grantId] });
    }
    return removedCount;
  }

  return {
    getAll,
    get,
    listForTarget,
    enqueue,
    updateStatus,
    remove,
    purgeUnauthorized,
    purgeGrantPair,
    close() {
      db.close();
    },
  };
}

export async function hasQueuedAttachments(target: AttachmentTarget): Promise<boolean> {
  if (!isValidTarget(target)) return false;
  const queue = await openAttachmentQueue({
    ownerId: target.scope.ownerId,
    generation: target.scope.generation,
  });
  try {
    const items = await queue.listForTarget(target);
    return items.length > 0;
  } finally {
    queue.close();
  }
}

/**
 * Call only with a complete, authoritative grant list fetched from the server.
 * Never pass a partial or stale local project list.
 */
export async function purgeRevokedAttachmentDrafts(
  scope: InboxScope,
  authorizedGrants: ReadonlyArray<AttachmentGrantRef>,
): Promise<string[]> {
  if (!isValidInboxScope(scope)) return [];
  return withAttachmentLock(scope, async () => {
    const queue = await openAttachmentQueue(scope);
    try {
      return await queue.purgeUnauthorized(authorizedGrants);
    } finally {
      queue.close();
    }
  });
}

export async function syncQueuedAttachments(
  scope: InboxScope,
  options?: AttachmentSyncOptions,
): Promise<AttachmentSyncResult> {
  if (!isValidInboxScope(scope)) {
    return { uploaded: 0, purged: 0, failed: 0, pending: 0, error: null };
  }
  const active = options?.active ?? (() => true);
  const onlySet = options?.onlyIds ? new Set(options.onlyIds) : null;

  return withAttachmentLock(scope, async () => {
    if (!active()) {
      return { uploaded: 0, purged: 0, failed: 0, pending: 0, error: null };
    }

    const queue = await openAttachmentQueue(scope);
    try {
      let purged = 0;
      let uploaded = 0;
      let lastError: AttachmentApiError | null = null;

      const allDrafts = await queue.getAll();
      if (allDrafts.length === 0) {
        return { uploaded: 0, purged: 0, failed: 0, pending: 0, error: null };
      }

      const replayCandidates = allDrafts.filter(item =>
        onlySet ? onlySet.has(item.id) : item.status === "pending",
      );

      // Step 1: Do not talk to the network while offline. Keep all drafts intact.
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const offlineErr = new AttachmentApiError("offline");
        for (const item of replayCandidates) {
          await queue.updateStatus(item.id, "pending", offlineErr.message);
        }
        if (replayCandidates.length > 0) {
          options?.onChange?.({ type: "changed" });
        }
        const rest = await queue.getAll();
        return {
          uploaded,
          purged,
          failed: rest.filter(item => item.status === "failed").length,
          pending: rest.filter(item => item.status === "pending").length,
          error: replayCandidates.length > 0 ? offlineErr : null,
        };
      }

      // Step 2: Always check authoritative live server grants whenever ANY draft exists
      // (including failed-only drafts) before replaying any bytes or inferring revocation.
      let liveGrants: AttachmentGrantRef[];
      try {
        liveGrants = await fetchAuthorizedGrants(scope);
      } catch (error) {
        const err =
          error instanceof AttachmentApiError ? error : new AttachmentApiError("offline");
        if (err.kind === "revoked") {
          const allNow = await queue.getAll();
          const revoked = await queue.purgeUnauthorized([]);
          purged += allNow.length;
          if (revoked.length > 0) {
            options?.onChange?.({ type: "revoked", grantIds: revoked });
          }
        } else {
          for (const item of replayCandidates) {
            if (item.status === "pending" || isRetryableAttachmentError(err.kind)) {
              await queue.updateStatus(item.id, "pending", err.message);
            }
          }
          if (replayCandidates.length > 0) {
            options?.onChange?.({ type: "changed" });
          }
        }
        const rest = await queue.getAll();
        return {
          uploaded,
          purged,
          failed: rest.filter(item => item.status === "failed").length,
          pending: rest.filter(item => item.status === "pending").length,
          error: replayCandidates.length > 0 || err.kind === "revoked" ? err : null,
        };
      }

      if (!active()) {
        const rest = await queue.getAll();
        return {
          uploaded,
          purged,
          failed: rest.filter(item => item.status === "failed").length,
          pending: rest.filter(item => item.status === "pending").length,
          error: null,
        };
      }

      // Step 3: Purge ANY draft (pending or failed) whose exact (grantId, projectId) is
      // absent from authoritative live grants (handles revocation even after re-invite).
      const beforeLivePurge = await queue.getAll();
      // A new local project or task can still be waiting for its first server write.
      const eligible = new Set(allDrafts.filter(item => {
        if (onlySet && !onlySet.has(item.id)) return false;
        const project = options?.projects?.find(p => p.grantId === item.grantId);
        if (project?.creating) return false;
        if (!isGrantAuthorized(item, liveGrants)) return true;
        return !project?.pending.some(op => op.kind === "task.create" && op.taskId === item.taskId);
      }).map(item => item.id));
      const liveRevoked = await queue.purgeUnauthorized(liveGrants, eligible);
      if (liveRevoked.length > 0) {
        const afterLivePurge = await queue.getAll();
        purged += beforeLivePurge.length - afterLivePurge.length;
        options?.onChange?.({ type: "revoked", grantIds: liveRevoked });
      }

      // Step 4: Replay each still-authorized eligible draft sequentially.
      const authorizedQueue = (await queue.getAll()).filter(item =>
        eligible.has(item.id) && (onlySet || item.status === "pending"),
      );

      for (const draft of authorizedQueue) {
        if (!active()) break;
        const fresh = await queue.get(draft.id);
        if (!fresh) continue;

        const target: AttachmentTarget = {
          scope: {
            ownerId: fresh.ownerId,
            generation: fresh.generation,
            grantId: fresh.grantId,
            projectId: fresh.projectId,
          },
          taskId: fresh.taskId,
        };

        try {
          const saved = await uploadAttachment(target, fresh);
          await queue.remove(fresh.id);
          uploaded += 1;
          const event: AttachmentQueueChangeEvent = {
            type: "uploaded",
            targetKey: fresh.targetKey,
            attachment: saved,
          };
          notifyAttachmentChanges(scope, event);
          options?.onChange?.(event);
        } catch (error) {
          const err =
            error instanceof AttachmentApiError ? error : new AttachmentApiError("offline");
          // A later invalid file must not cancel the retry timer for an earlier upload.
          if (!lastError || !isRetryableAttachmentError(lastError.kind)) lastError = err;

          if (err.kind === "revoked") {
            const count = await queue.purgeGrantPair(fresh.grantId, fresh.projectId);
            purged += count;
            options?.onChange?.({ type: "revoked", grantIds: [fresh.grantId] });
            continue;
          }

          if (err.kind === "session" || err.kind === "stale") {
            await queue.updateStatus(fresh.id, "pending", err.message);
            options?.onChange?.({ type: "changed", targetKey: fresh.targetKey });
            break;
          }

          if (isRetryableAttachmentError(err.kind)) {
            await queue.updateStatus(fresh.id, "pending", err.message);
            options?.onChange?.({ type: "changed", targetKey: fresh.targetKey });
            if (err.kind === "offline" || err.kind === "rate_limit") {
              break;
            }
            continue;
          }

          // Permanent target/file error: keep draft intact so the user can inspect or remove it.
          await queue.updateStatus(fresh.id, "failed", err.message);
          options?.onChange?.({ type: "changed", targetKey: fresh.targetKey });
        }
      }

      const finalItems = await queue.getAll();
      return {
        uploaded,
        purged,
        failed: finalItems.filter(item => item.status === "failed").length,
        pending: finalItems.filter(item => item.status === "pending").length,
        error: lastError,
      };
    } finally {
      queue.close();
    }
  });
}

export async function uploadQueuedDraftNow(
  target: AttachmentTarget,
  id: string,
): Promise<{ attachment?: Attachment; error?: AttachmentApiError }> {
  if (!isValidTarget(target)) {
    return { error: new AttachmentApiError("invalid") };
  }
  const scope: InboxScope = {
    ownerId: target.scope.ownerId,
    generation: target.scope.generation,
  };
  return withAttachmentLock(scope, async () => {
    const queue = await openAttachmentQueue(scope);
    try {
      const draft = await queue.get(id);
      if (!draft || !matchesTarget(draft, target)) {
        return {};
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const offlineErr = new AttachmentApiError("offline");
        await queue.updateStatus(draft.id, "pending", offlineErr.message);
        return { error: offlineErr };
      }
      try {
        const saved = await uploadAttachment(target, draft);
        await queue.remove(draft.id);
        notifyAttachmentChanges(scope, {
          type: "uploaded",
          targetKey: draft.targetKey,
          attachment: saved,
        });
        return { attachment: saved };
      } catch (error) {
        const err =
          error instanceof AttachmentApiError ? error : new AttachmentApiError("offline");
        if (err.kind === "revoked") {
          await queue.purgeGrantPair(draft.grantId, draft.projectId);
          return { error: err };
        }
        if (
          err.kind === "session" ||
          err.kind === "stale" ||
          isRetryableAttachmentError(err.kind)
        ) {
          await queue.updateStatus(draft.id, "pending", err.message);
          return { error: err };
        }
        await queue.updateStatus(draft.id, "failed", err.message);
        return { error: err };
      }
    } finally {
      queue.close();
    }
  });
}

export { DEFAULT_ATTACHMENT_LIMIT };
