import { createHash, randomBytes } from "node:crypto";
import { renameSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { ProjectScope } from "@todowow/shared";
import { DEFAULT_ATTACHMENT_LIMIT, type Attachment } from "../lib/attachment-types";

export const ATTACHMENT_PAGE_SIZE = 50;
export const PREVIEW_MAX_EDGE = 1200;
export const PREVIEW_JPEG_QUALITY = 82;
export const MAX_INPUT_PIXELS = 64_000_000;

const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export type SupportedImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/heic";

export type AttachmentErrorCode =
  | "Invalid"
  | "Session"
  | "Forbidden"
  | "NotAuthorized"
  | "NotFound"
  | "Conflict"
  | "TooLarge"
  | "Unsupported"
  | "Unavailable";

export class AttachmentError extends Error {
  readonly code: AttachmentErrorCode;

  constructor(code: AttachmentErrorCode) {
    super(code);
    this.name = "AttachmentError";
    this.code = code;
  }
}

export interface AttachmentConfig {
  dir: string;
  maxBytes: number;
}

export interface AttachmentAudience {
  count: number;
  audience: string[];
  confirmation: string;
}

export interface AttachmentListResult {
  items: Attachment[];
  after: string | null;
  limit: number;
}

export interface UploadAttachmentInput {
  id: string;
  taskId: string | null;
  name: string;
  bytes: Buffer;
}

export type HeicDecodeFn = (input: { buffer: Buffer | Uint8Array }) => Promise<{
  width: number;
  height: number;
  data: Uint8ClampedArray;
}>;

export interface AttachmentTestHooks {
  beforeConvert?: () => void | Promise<void>;
  afterRead?: () => void | Promise<void>;
  decodeHeic?: HeicDecodeFn;
}

interface AttachmentRow {
  id: string;
  project_id: string;
  task_id: string | null;
  uploaded_by: string;
  name: string;
  mime_type: SupportedImageMime;
  byte_size: number;
  sha256: string;
  storage_key: string;
  preview_key: string;
  removed: number;
}

interface ProjectRow {
  id: string;
  owner_id: string;
}

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && UUID_V4.test(value);
}

export function validAttachmentName(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 255) return false;
  if (trimmed !== value) return false;
  if (trimmed === "." || trimmed === "..") return false;
  if (CONTROL_CHARS.test(trimmed) || trimmed.includes("/") || trimmed.includes("\\")) return false;
  return true;
}

export function resolveAttachmentConfig(env: Record<string, string | undefined> = process.env): AttachmentConfig {
  const rawDir = env.TODOWOW_ATTACHMENT_DIR?.trim();
  const rawDb = env.TODOWOW_DB?.trim();
  const dir = rawDir ? resolve(rawDir) : rawDb ? resolve(join(dirname(rawDb), "attachments")) : "";
  if (!dir) {
    throw new AttachmentError("Unavailable");
  }

  const rawMax = env.TODOWOW_ATTACHMENT_MAX_BYTES?.trim();
  let maxBytes = DEFAULT_ATTACHMENT_LIMIT;
  if (rawMax) {
    if (!/^\d+$/.test(rawMax)) {
      throw new AttachmentError("Unavailable");
    }
    const parsed = Number(rawMax);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new AttachmentError("Unavailable");
    }
    maxBytes = parsed;
  }

  return { dir, maxBytes };
}

export function detectImageType(buffer: Uint8Array): SupportedImageMime | null {
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    buffer.byteLength >= 12 &&
    buffer[0] === 0x52 && // R
    buffer[1] === 0x49 && // I
    buffer[2] === 0x46 && // F
    buffer[3] === 0x46 && // F
    buffer[8] === 0x57 && // W
    buffer[9] === 0x45 && // E
    buffer[10] === 0x42 && // B
    buffer[11] === 0x50 // P
  ) {
    return "image/webp";
  }

  if (
    buffer.byteLength >= 12 &&
    buffer[4] === 0x66 && // f
    buffer[5] === 0x74 && // t
    buffer[6] === 0x79 && // y
    buffer[7] === 0x70 // p
  ) {
    const brand = String.fromCharCode(buffer[8], buffer[9], buffer[10], buffer[11])
      .replace(/\0/g, " ")
      .trim();
    if (HEIC_BRANDS.has(brand)) {
      return "image/heic";
    }
  }

  return null;
}

function safeResolve(baseDir: string, relativeKey: string): string {
  const root = resolve(baseDir);
  const full = resolve(root, relativeKey);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new AttachmentError("Unavailable");
  }
  return full;
}

function storageKeyFor(id: string): string {
  if (!isUuidV4(id)) throw new AttachmentError("Invalid");
  return `orig/${id}`;
}

function previewKeyFor(id: string): string {
  if (!isUuidV4(id)) throw new AttachmentError("Invalid");
  return `prev/${id}.jpg`;
}

function sha256Hex(buffer: Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function isErrnoCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

async function unlinkQuietly(filePath: string | null): Promise<void> {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (error) {
    if (!isErrnoCode(error, "ENOENT")) {
      // Best-effort cleanup only.
    }
  }
}

function toAttachment(
  row: Pick<AttachmentRow, "id" | "name" | "byte_size" | "mime_type" | "uploaded_by">,
  projectOwnerId: string,
  actor: string,
  role: "viewer" | "editor",
): Attachment {
  return {
    id: String(row.id),
    name: String(row.name),
    size: Number(row.byte_size),
    type: String(row.mime_type),
    canRemove: role === "editor" && (String(row.uploaded_by) === actor || projectOwnerId === actor),
  };
}

function checkGeneration(db: DatabaseSync, actor: string, scope: ProjectScope): void {
  if (!actor || scope.ownerId !== actor) throw new AttachmentError("Session");
  const row = db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get();
  if (!row || String(row.generation) !== scope.generation) throw new AttachmentError("Conflict");
}

function checkGrant(
  db: DatabaseSync,
  actor: string,
  projectId: string,
  grantId: string,
  write = false,
): ProjectRow & { role: "viewer" | "editor" } {
  const grant = db.prepare(
    "SELECT grant_id, role FROM project_grants WHERE user_id = ? AND project_id = ?",
  ).get(actor, projectId);
  if (!grant || String(grant.grant_id) !== grantId) throw new AttachmentError("Forbidden");
  const role: "viewer" | "editor" = grant.role === "viewer" ? "viewer" : "editor";
  if (write && role !== "editor") throw new AttachmentError("NotAuthorized");
  const project = db.prepare("SELECT id, owner_id FROM projects WHERE id = ?").get(projectId);
  if (!project) throw new AttachmentError("NotFound");
  return { id: String(project.id), owner_id: String(project.owner_id), role };
}

function checkTargetTask(db: DatabaseSync, projectId: string, taskId: string | null): void {
  if (taskId === null) return;
  const task = db.prepare(
    "SELECT id FROM tasks WHERE id = ? AND project_id = ? AND deleted = 0",
  ).get(taskId, projectId);
  if (!task) throw new AttachmentError("NotFound");
}

function checkAccess(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string | null,
  write = false,
): ProjectRow & { role: "viewer" | "editor" } {
  checkGeneration(db, actor, scope);
  const project = checkGrant(db, actor, scope.projectId, scope.grantId, write);
  checkTargetTask(db, scope.projectId, taskId);
  return project;
}

function readExistingRow(db: DatabaseSync, id: string): AttachmentRow | null {
  const row = db.prepare(`
    SELECT id, project_id, task_id, uploaded_by, name, mime_type, byte_size, sha256, storage_key, preview_key, removed
    FROM attachments
    WHERE id = ?
  `).get(id);
  if (!row) return null;
  return {
    id: String(row.id),
    project_id: String(row.project_id),
    task_id: row.task_id === null ? null : String(row.task_id),
    uploaded_by: String(row.uploaded_by),
    name: String(row.name),
    mime_type: String(row.mime_type) as SupportedImageMime,
    byte_size: Number(row.byte_size),
    sha256: String(row.sha256),
    storage_key: String(row.storage_key),
    preview_key: String(row.preview_key),
    removed: Number(row.removed),
  };
}

function assertUploadMatchesOrConflict(
  existing: AttachmentRow,
  actor: string,
  projectId: string,
  taskId: string | null,
  name: string,
  byteSize: number,
  sha256: string,
  mimeType: SupportedImageMime | null,
): void {
  if (existing.removed === 1) {
    throw new AttachmentError("Conflict");
  }
  if (
    existing.project_id !== projectId ||
    existing.task_id !== taskId ||
    existing.uploaded_by !== actor ||
    existing.name !== name ||
    existing.byte_size !== byteSize ||
    existing.sha256 !== sha256 ||
    (mimeType !== null && existing.mime_type !== mimeType)
  ) {
    throw new AttachmentError("Conflict");
  }
}

async function loadHeicDecoder(): Promise<HeicDecodeFn> {
  const mod = await import("heic-decode");
  const candidate = (typeof mod.default === "function" ? mod.default : mod) as unknown;
  if (typeof candidate !== "function") {
    throw new AttachmentError("Unavailable");
  }
  return candidate as HeicDecodeFn;
}

async function generatePreview(
  buffer: Buffer,
  mimeType: SupportedImageMime,
  customHeicDecoder?: HeicDecodeFn,
): Promise<Buffer> {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default;

  if (mimeType === "image/heic") {
    const decodeHeic = customHeicDecoder ?? (await loadHeicDecoder());
    const inputBytes =
      buffer.byteOffset === 0 && buffer.byteLength === buffer.buffer.byteLength
        ? buffer
        : new Uint8Array(buffer);
    let decoded: { width: number; height: number; data: Uint8ClampedArray };
    try {
      decoded = await decodeHeic({ buffer: inputBytes });
    } catch {
      throw new AttachmentError("Unsupported");
    }
    if (
      !decoded ||
      !Number.isInteger(decoded.width) ||
      !Number.isInteger(decoded.height) ||
      decoded.width <= 0 ||
      decoded.height <= 0 ||
      decoded.width * decoded.height > MAX_INPUT_PIXELS ||
      !(decoded.data instanceof Uint8ClampedArray) ||
      decoded.data.byteLength !== decoded.width * decoded.height * 4
    ) {
      throw new AttachmentError("Unsupported");
    }
    const raw = Buffer.from(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength);
    try {
      // Sharp strips all metadata by default when withMetadata/keepMetadata is omitted.
      return await sharp(raw, {
        raw: { width: decoded.width, height: decoded.height, channels: 4 },
        limitInputPixels: MAX_INPUT_PIXELS,
      })
        .resize({
          width: PREVIEW_MAX_EDGE,
          height: PREVIEW_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: PREVIEW_JPEG_QUALITY })
        .toBuffer();
    } catch {
      throw new AttachmentError("Unsupported");
    }
  }

  const expectedFormat = mimeType === "image/png" ? "png" : mimeType === "image/jpeg" ? "jpeg" : "webp";
  try {
    const meta = await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    }).metadata();
    if (meta.format !== expectedFormat || !meta.width || !meta.height || meta.width * meta.height > MAX_INPUT_PIXELS) {
      throw new AttachmentError("Unsupported");
    }
    // autoOrient applies EXIF orientation to pixels; omitting withMetadata strips EXIF, GPS, IPTC, XMP and ICC.
    return await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    })
      .autoOrient()
      .resize({
        width: PREVIEW_MAX_EDGE,
        height: PREVIEW_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: PREVIEW_JPEG_QUALITY })
      .toBuffer();
  } catch (error) {
    if (error instanceof AttachmentError) throw error;
    throw new AttachmentError("Unsupported");
  }
}

export function attachmentAudience(
  db: DatabaseSync,
  taskId: string,
  fromProjectId: string,
  toProjectId: string,
): AttachmentAudience {
  const attachments = db.prepare(`
    WITH RECURSIVE subtree(id) AS (
      SELECT id FROM tasks
      WHERE id = ? AND project_id = ? AND deleted = 0
      UNION
      SELECT t.id FROM tasks t
      JOIN subtree s ON t.parent_id = s.id
      WHERE t.project_id = ? AND t.deleted = 0
    )
    SELECT a.id, a.task_id, a.sha256
    FROM attachments a
    JOIN subtree s ON a.task_id = s.id
    WHERE a.project_id = ? AND a.removed = 0
    ORDER BY a.id
  `).all(taskId, fromProjectId, fromProjectId, fromProjectId);

  const grants = db.prepare(`
    SELECT g.user_id, g.grant_id, u.email
    FROM project_grants g
    JOIN "user" u ON u.id = g.user_id
    WHERE g.project_id = ?
    ORDER BY u.email, g.user_id, g.grant_id
  `).all(toProjectId);

  const audience = Array.from(new Set(grants.map(row => String(row.email))));
  const confirmation = createHash("sha256")
    .update(
      JSON.stringify({
        taskId,
        fromProjectId,
        toProjectId,
        attachments: attachments.map(row => ({
          id: String(row.id),
          taskId: String(row.task_id),
          sha256: String(row.sha256),
        })),
        grants: grants.map(row => ({
          userId: String(row.user_id),
          grantId: String(row.grant_id),
        })),
      }),
    )
    .digest("hex");

  return {
    count: attachments.length,
    audience,
    confirmation,
  };
}

export function getAttachmentAudienceForMove(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string,
  toProjectId: string,
  toGrantId: string,
): AttachmentAudience {
  if (!isUuidV4(taskId) || !isUuidV4(toProjectId) || !isUuidV4(toGrantId)) {
    throw new AttachmentError("Invalid");
  }
  db.exec("BEGIN");
  try {
    checkAccess(db, actor, scope, taskId, true);
    checkGrant(db, actor, toProjectId, toGrantId, true);
    const result = attachmentAudience(db, taskId, scope.projectId, toProjectId);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listAttachments(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string | null,
  after: string | null,
  maxBytes: number,
): AttachmentListResult {
  if ((taskId !== null && !isUuidV4(taskId)) || (after !== null && !isUuidV4(after))) {
    throw new AttachmentError("Invalid");
  }
  db.exec("BEGIN");
  try {
    const project = checkAccess(db, actor, scope, taskId);
    const rows = db.prepare(`
      SELECT id, name, byte_size, mime_type, uploaded_by
      FROM attachments
      WHERE project_id = ? AND task_id IS ? AND removed = 0 AND id > ?
      ORDER BY id
      LIMIT ?
    `).all(scope.projectId, taskId, after ?? "", ATTACHMENT_PAGE_SIZE + 1);
    db.exec("COMMIT");

    const hasMore = rows.length > ATTACHMENT_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, ATTACHMENT_PAGE_SIZE) : rows;
    return {
      items: page.map(row =>
        toAttachment(
          {
            id: String(row.id),
            name: String(row.name),
            byte_size: Number(row.byte_size),
            mime_type: String(row.mime_type) as SupportedImageMime,
            uploaded_by: String(row.uploaded_by),
          },
          project.owner_id,
          actor,
          project.role,
        ),
      ),
      after: hasMore ? String(page[page.length - 1].id) : null,
      limit: maxBytes,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function checkUploadPrecondition(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string | null,
  id: string,
  name: string,
): void {
  if (!isUuidV4(id) || (taskId !== null && !isUuidV4(taskId)) || !validAttachmentName(name)) {
    throw new AttachmentError("Invalid");
  }
  db.exec("BEGIN");
  try {
    checkAccess(db, actor, scope, taskId, true);
    const existing = readExistingRow(db, id);
    if (existing) {
      if (
        existing.removed === 1 ||
        existing.project_id !== scope.projectId ||
        existing.task_id !== taskId ||
        existing.uploaded_by !== actor ||
        existing.name !== name
      ) {
        throw new AttachmentError("Conflict");
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function uploadAttachment(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  input: UploadAttachmentInput,
  config: AttachmentConfig,
  hooks?: AttachmentTestHooks,
): Promise<Attachment> {
  if (!isUuidV4(input.id) || (input.taskId !== null && !isUuidV4(input.taskId)) || !validAttachmentName(input.name)) {
    throw new AttachmentError("Invalid");
  }
  if (input.bytes.byteLength === 0) {
    throw new AttachmentError("Invalid");
  }
  if (input.bytes.byteLength > config.maxBytes) {
    throw new AttachmentError("TooLarge");
  }

  const digest = sha256Hex(input.bytes);
  const mimeType = detectImageType(input.bytes);

  db.exec("BEGIN");
  try {
    const project = checkAccess(db, actor, scope, input.taskId, true);
    const existing = readExistingRow(db, input.id);
    if (existing) {
      assertUploadMatchesOrConflict(
        existing,
        actor,
        scope.projectId,
        input.taskId,
        input.name,
        input.bytes.byteLength,
        digest,
        mimeType,
      );
      db.exec("COMMIT");
      return toAttachment(existing, project.owner_id, actor, project.role);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  if (!mimeType) {
    throw new AttachmentError("Unsupported");
  }

  if (hooks?.beforeConvert) {
    await hooks.beforeConvert();
  }

  const previewBytes = await generatePreview(input.bytes, mimeType, hooks?.decodeHeic);

  const origKey = storageKeyFor(input.id);
  const prevKey = previewKeyFor(input.id);
  const origDir = safeResolve(config.dir, "orig");
  const prevDir = safeResolve(config.dir, "prev");
  const tmpDir = safeResolve(config.dir, "tmp");
  const origPath = safeResolve(config.dir, origKey);
  const prevPath = safeResolve(config.dir, prevKey);
  const nonce = randomBytes(8).toString("hex");
  const tmpOrigPath = safeResolve(config.dir, `tmp/${input.id}-${nonce}.orig.part`);
  const tmpPrevPath = safeResolve(config.dir, `tmp/${input.id}-${nonce}.prev.part`);

  let stagedOrig = false;
  let stagedPrev = false;
  let movedOrig = false;
  let movedPrev = false;
  let txOpen = false;

  try {
    try {
      await mkdir(origDir, { recursive: true, mode: 0o700 });
      await mkdir(prevDir, { recursive: true, mode: 0o700 });
      await mkdir(tmpDir, { recursive: true, mode: 0o700 });
      await writeFile(tmpOrigPath, input.bytes, { flag: "wx", mode: 0o600 });
      stagedOrig = true;
      await writeFile(tmpPrevPath, previewBytes, { flag: "wx", mode: 0o600 });
      stagedPrev = true;
    } catch {
      throw new AttachmentError("Unavailable");
    }

    // Re-check access, generation, task state, and ID conflicts after async conversion and staging.
    db.exec("BEGIN IMMEDIATE");
    txOpen = true;
    const project = checkAccess(db, actor, scope, input.taskId, true);
    const existing = readExistingRow(db, input.id);
    if (existing) {
      assertUploadMatchesOrConflict(
        existing,
        actor,
        scope.projectId,
        input.taskId,
        input.name,
        input.bytes.byteLength,
        digest,
        mimeType,
      );
      db.exec("COMMIT");
      txOpen = false;
      return toAttachment(existing, project.owner_id, actor, project.role);
    }

    db.prepare(`
      INSERT INTO attachments (id, project_id, task_id, uploaded_by, name, mime_type, byte_size, sha256, storage_key, preview_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.id,
      scope.projectId,
      input.taskId,
      actor,
      input.name,
      mimeType,
      input.bytes.byteLength,
      digest,
      origKey,
      prevKey,
    );

    try {
      renameSync(tmpOrigPath, origPath);
      movedOrig = true;
      stagedOrig = false;
      renameSync(tmpPrevPath, prevPath);
      movedPrev = true;
      stagedPrev = false;
    } catch {
      throw new AttachmentError("Unavailable");
    }

    db.exec("COMMIT");
    txOpen = false;

    return toAttachment(
      {
        id: input.id,
        name: input.name,
        byte_size: input.bytes.byteLength,
        mime_type: mimeType,
        uploaded_by: actor,
      },
      project.owner_id,
      actor,
      project.role,
    );
  } catch (error) {
    if (txOpen) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure when propagating original error.
      }
    }
    if (movedOrig) await unlinkQuietly(origPath);
    if (movedPrev) await unlinkQuietly(prevPath);
    if (error instanceof AttachmentError) throw error;
    throw new AttachmentError("Unavailable");
  } finally {
    if (stagedOrig) await unlinkQuietly(tmpOrigPath);
    if (stagedPrev) await unlinkQuietly(tmpPrevPath);
  }
}

export async function readAttachmentBinary(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string | null,
  id: string,
  kind: "preview" | "download",
  config: AttachmentConfig,
  hooks?: AttachmentTestHooks,
): Promise<{ data: Buffer; mimeType: string; name: string }> {
  if (!isUuidV4(id) || (taskId !== null && !isUuidV4(taskId))) {
    throw new AttachmentError("Invalid");
  }

  let key: string;
  let mimeType: string;
  let name: string;

  db.exec("BEGIN");
  try {
    checkAccess(db, actor, scope, taskId);
    const existing = readExistingRow(db, id);
    if (!existing || existing.removed === 1 || existing.project_id !== scope.projectId || existing.task_id !== taskId) {
      throw new AttachmentError("NotFound");
    }
    key = kind === "preview" ? existing.preview_key : existing.storage_key;
    mimeType = kind === "preview" ? "image/jpeg" : existing.mime_type;
    name = existing.name;
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  const targetPath = safeResolve(config.dir, key);
  let data: Buffer;
  try {
    data = await readFile(targetPath);
  } catch (error) {
    if (isErrnoCode(error, "ENOENT")) throw new AttachmentError("NotFound");
    throw new AttachmentError("Unavailable");
  }

  if (hooks?.afterRead) {
    await hooks.afterRead();
  }

  // Re-check current access and attachment state before sending any bytes.
  db.exec("BEGIN");
  try {
    checkAccess(db, actor, scope, taskId);
    const existing = readExistingRow(db, id);
    if (!existing || existing.removed === 1 || existing.project_id !== scope.projectId || existing.task_id !== taskId) {
      throw new AttachmentError("NotFound");
    }
    const currentKey = kind === "preview" ? existing.preview_key : existing.storage_key;
    if (currentKey !== key) {
      throw new AttachmentError("Conflict");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { data, mimeType, name };
}

export async function removeAttachment(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  taskId: string | null,
  id: string,
  config: AttachmentConfig,
): Promise<{ ok: true }> {
  if (!isUuidV4(id) || (taskId !== null && !isUuidV4(taskId))) {
    throw new AttachmentError("Invalid");
  }

  let origKey: string;
  let prevKey: string;

  db.exec("BEGIN IMMEDIATE");
  try {
    const project = checkAccess(db, actor, scope, taskId, true);
    const existing = readExistingRow(db, id);
    if (!existing || existing.project_id !== scope.projectId || existing.task_id !== taskId) {
      throw new AttachmentError("NotFound");
    }
    if (existing.uploaded_by !== actor && project.owner_id !== actor) {
      throw new AttachmentError("NotAuthorized");
    }
    if (existing.removed === 0) {
      const now = new Date().toISOString();
      db.prepare(
        "UPDATE attachments SET removed = 1, removed_at = ? WHERE id = ?",
      ).run(now, id);
    }
    origKey = existing.storage_key;
    prevKey = existing.preview_key;
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  // Delete files after the tombstone is committed so no reader can ever serve them again.
  await unlinkQuietly(safeResolve(config.dir, origKey));
  await unlinkQuietly(safeResolve(config.dir, prevKey));

  return { ok: true };
}
