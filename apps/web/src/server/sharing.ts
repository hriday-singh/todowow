import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  extractUrlsFromText,
  MAX_DESCRIPTION_LENGTH,
  MAX_SHARED_TITLE_LENGTH,
  SHARED_LINK_PATTERN,
  validDescription,
  validPrivateUrls,
  validSharedTitle,
  type InboxScope,
  type ProjectScope,
} from "@todowow/shared";
import { checkGrant, checkInboxScope } from "./workspace";

const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HEX_64 = /^[a-f0-9]{64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_PATTERN = /[\p{Cc}\u2028\u2029]/u;
const LONE_SURROGATE_PATTERN = /[\ud800-\udfff]/u;
const PAGE_SIZE = 50;

type ShareRole = "viewer" | "editor";
type ShareTarget = "project" | "section" | "task";
type ShareField = "title" | "description";

type Edit = {
  target: ShareTarget;
  id: string;
  field: ShareField;
  label: string;
  original: string;
  text: string;
  urls: string[];
  ambiguous: boolean;
};

type BlockedItem = {
  target: ShareTarget;
  id: string;
  field: ShareField;
  label: string;
  reason: string;
};

type Person = {
  id: string;
  email: string;
  role: ShareRole;
  pending: boolean;
  guest?: string;
};

export function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === expected.length && expected.every(key => Object.hasOwn(record, key));
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(record).every(key => allowedSet.has(key));
}

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && UUID_V4.test(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("errcode" in error)) return false;
  const code = Number((error as { errcode: unknown }).errcode);
  return code === 1555 || code === 2067 || code === 19;
}

export function parseOffset(body: Record<string, unknown>): number {
  if (!Object.hasOwn(body, "offset")) return 0;
  const value = body.offset;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("Invalid");
  }
  return value;
}

export function parseEmail(value: unknown): string {
  if (
    typeof value !== "string" ||
    CONTROL_PATTERN.test(value) ||
    LONE_SURROGATE_PATTERN.test(value)
  ) {
    throw new Error("Invalid");
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    throw new Error("Invalid");
  }
  return trimmed;
}

function parseStoredUrls(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function blockedReason(
  field: ShareField,
  text: string,
  candidatesCount: number,
  mergedLinksValid: boolean,
): string {
  if (!mergedLinksValid) {
    return "Private link limit would be exceeded.";
  }
  if (field === "title" && text.length > MAX_SHARED_TITLE_LENGTH) {
    return "Text is too long for a shared project.";
  }
  if (field === "description" && text.length > MAX_DESCRIPTION_LENGTH) {
    return "Text is too long for a shared project.";
  }
  if (SHARED_LINK_PATTERN.test(text) || candidatesCount === 0) {
    return "Contains a link that cannot be separated automatically.";
  }
  return "Contains characters that are not allowed in a shared project.";
}

function review(
  db: DatabaseSync,
  scope: ProjectScope,
  name: string,
  description: string,
  kind: string,
  version: number,
) {
  const { projectId, ownerId } = scope;
  const edits: Edit[] = [];
  const blockedItems: BlockedItem[] = [];
  const readTaskLinks = db.prepare(
    "SELECT urls FROM task_private_links WHERE task_id = ? AND owner_id = ?",
  );

  function inspect(
    target: ShareTarget,
    id: string,
    label: string,
    field: ShareField,
    value: string,
  ) {
    const failsSharedRule =
      SHARED_LINK_PATTERN.test(value) ||
      (field === "title" ? !validSharedTitle(value) : !validDescription(value, false));
    if (!failsSharedRule) return;

    const { cleanedText, candidates } = extractUrlsFromText(value);
    const urls = candidates.map(item => item.url);
    const text = field === "title" && !cleanedText.trim() ? "Saved link" : cleanedText;
    const textValid =
      field === "title" ? validSharedTitle(text) : validDescription(text, false);

    let mergedLinksValid = true;
    if (target === "task" && urls.length > 0) {
      const previous = readTaskLinks.get(id, ownerId);
      const merged = [...new Set<string>([...parseStoredUrls(previous?.urls), ...urls])];
      mergedLinksValid = validPrivateUrls(merged, text.length > 0 ? text : " ");
    }

    if (!textValid || !mergedLinksValid) {
      blockedItems.push({
        target,
        id,
        field,
        label,
        reason: blockedReason(field, text, candidates.length, mergedLinksValid),
      });
      return;
    }

    edits.push({
      target,
      id,
      field,
      label,
      original: value,
      text,
      urls,
      ambiguous: candidates.some(item => item.ambiguousBoundary),
    });
  }

  inspect("project", projectId, name, "description", description);
  for (const row of db
    .prepare("SELECT id, name, description FROM project_sections WHERE project_id = ? ORDER BY id")
    .iterate(projectId)) {
    inspect("section", String(row.id), String(row.name), "description", String(row.description));
  }
  for (const row of db
    .prepare("SELECT id, title, description FROM tasks WHERE project_id = ? AND deleted = 0 ORDER BY id")
    .iterate(projectId)) {
    inspect("task", String(row.id), String(row.title), "title", String(row.title));
    inspect("task", String(row.id), String(row.title), "description", String(row.description));
  }

  const images = db.prepare(`
    SELECT a.id FROM attachments a
    LEFT JOIN tasks t ON a.task_id = t.id
    WHERE a.project_id = ? AND a.removed = 0 AND (a.task_id IS NULL OR t.deleted = 0)
    ORDER BY a.id
  `).all(projectId);

  const rawPeople = db.prepare(`
    SELECT g.grant_id AS id, u.email AS email, g.role AS role, 0 AS pending,
      CASE WHEN g.guest_invite_id IS NOT NULL THEN 'active' END AS guest
    FROM project_grants g
    JOIN "user" u ON g.user_id = u.id
    WHERE g.project_id = ? AND g.user_id <> ?
    UNION ALL
    SELECT i.id AS id, u.email AS email, i.role AS role, 1 AS pending, i.guest_state AS guest
    FROM project_invitations i
    JOIN "user" u ON i.recipient = u.id
    WHERE i.project_id = ?
    ORDER BY email COLLATE NOCASE, id
  `).all(projectId, ownerId, projectId);

  const people: Person[] = rawPeople.map(row => ({
    id: String(row.id),
    email: String(row.email),
    role: row.role === "viewer" ? "viewer" : "editor",
    pending: Number(row.pending) === 1,
    ...(row.guest ? { guest: String(row.guest) } : {}),
  }));

  const detachedRow = db.prepare(
    "SELECT COUNT(*) AS count FROM projects WHERE parent_id = ? AND owner_id = ?",
  ).get(projectId, ownerId);
  const detachedSubprojects = kind === "personal" ? Number(detachedRow?.count ?? 0) : 0;

  const blocked = blockedItems[0]?.label ?? "";
  const row = db.prepare(`
    SELECT id, role, expires_at FROM project_invite_links
    WHERE project_id = ? AND expires_at > unixepoch()
  `).get(projectId);
  const inviteLink = row ? {
    id: String(row.id),
    role: String(row.role),
    expiresAt: new Date(Number(row.expires_at) * 1000).toISOString(),
  } : null;
  const confirmation = createHash("sha256")
    .update(
      JSON.stringify([
        scope.grantId,
        kind,
        version,
        name,
        edits,
        blockedItems,
        images.map(row => String(row.id)),
        people,
        inviteLink,
        detachedSubprojects,
      ]),
    )
    .digest("hex");

  return {
    edits,
    blocked,
    blockedItems,
    inviteLink,
    images: images.length,
    people,
    detachedSubprojects,
    confirmation,
  };
}

function privatize(db: DatabaseSync, scope: ProjectScope, edits: Edit[]) {
  const now = new Date().toISOString();
  for (const { target, id, field, text, urls } of edits) {
    if (target === "task") {
      if (urls.length > 0) {
        const previous = db
          .prepare("SELECT urls FROM task_private_links WHERE task_id = ? AND owner_id = ?")
          .get(id, scope.ownerId);
        const links = [...new Set<string>([...parseStoredUrls(previous?.urls), ...urls])];
        db.prepare(`
          INSERT INTO task_private_links(owner_id, task_id, urls) VALUES (?, ?, ?)
          ON CONFLICT(owner_id, task_id) DO UPDATE SET urls = excluded.urls
        `).run(scope.ownerId, id, JSON.stringify(links));
      }
      if (field === "title") {
        db.prepare(
          "UPDATE tasks SET title = ?, title_version = title_version + 1, updated_at = ? WHERE id = ?",
        ).run(text, now, id);
      } else {
        db.prepare(
          "UPDATE tasks SET description = ?, description_version = description_version + 1, updated_at = ? WHERE id = ?",
        ).run(text, now, id);
      }
    } else {
      const insertLink = db.prepare(
        "INSERT OR IGNORE INTO project_private_links (project_id, owner_id, url) VALUES (?, ?, ?)",
      );
      for (const url of urls) {
        insertLink.run(scope.projectId, scope.ownerId, url);
      }
      if (target === "project") {
        db.prepare("UPDATE projects SET description = ?, version = version + 1 WHERE id = ?").run(
          text,
          id,
        );
      } else {
        db.prepare(
          "UPDATE project_sections SET description = ?, version = version + 1 WHERE id = ?",
        ).run(text, id);
      }
    }
  }
}

function execute(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope | ProjectScope,
  body: Record<string, unknown>,
) {
  const action = body.action;
  if (typeof action !== "string") throw new Error("Invalid");

  if (!("projectId" in scope)) {
    if (action === "setAutoAccept") {
      if (!hasExactKeys(body, ["scope", "action", "enabled"]) || typeof body.enabled !== "boolean") {
        throw new Error("Invalid");
      }
      db.prepare(body.enabled
        ? "INSERT OR IGNORE INTO auto_accept_teammates(user_id) VALUES (?)"
        : "DELETE FROM auto_accept_teammates WHERE user_id = ?").run(actor);
      return { ok: true };
    }

    if (action === "previewLink" || action === "joinLink") {
      if (!hasExactKeys(body, ["scope", "action", "token"]) ||
          typeof body.token !== "string" || !HEX_64.test(body.token)) throw new Error("Invalid");
      const link = db.prepare(`
        SELECT l.project_id, l.role, p.name FROM project_invite_links l
        JOIN projects p ON p.id = l.project_id
        WHERE l.digest = ? AND l.expires_at > unixepoch() AND p.kind IN ('restricted', 'team')
          AND (p.team_id IS NULL OR EXISTS (
            SELECT 1 FROM team_members WHERE team_id = p.team_id AND user_id = ?
          ))
          AND p.archived = 0 AND p.owner_id <> ?
          AND NOT EXISTS (SELECT 1 FROM project_grants WHERE project_id = p.id AND user_id = ?)
          AND NOT EXISTS (SELECT 1 FROM excluded_link_users WHERE link_id = l.id AND user_id = ?)
      `).get(createHash("sha256").update(body.token).digest("hex"), actor, actor, actor, actor);
      if (!link) throw new Error("Conflict");
      if (action === "previewLink") return { name: String(link.name), role: String(link.role) };
      db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role) VALUES (?, ?, ?, ?)")
        .run(link.project_id, actor, randomUUID(), link.role);
      db.prepare("DELETE FROM project_invitations WHERE project_id = ? AND recipient = ?")
        .run(link.project_id, actor);
      return { ok: true };
    }

    if (action === "invitations") {
      if (!hasOnlyKeys(body, ["scope", "action", "offset"])) throw new Error("Invalid");
      const offset = parseOffset(body);
      const rows = db.prepare(`
        SELECT i.id, i.role, p.name, u.email, i.guest_state
        FROM project_invitations i
        JOIN projects p ON p.id = i.project_id
        JOIN "user" u ON u.id = p.owner_id
        WHERE i.recipient = ? AND (i.guest_state IS NULL OR i.guest_state = 'approved')
        ORDER BY i.id
        LIMIT 51 OFFSET ?
      `).all(actor, offset);
      return {
        autoAccept: Boolean(db.prepare("SELECT 1 FROM auto_accept_teammates WHERE user_id = ?").get(actor)),
        items: rows.slice(0, PAGE_SIZE).map(row => ({
          id: String(row.id),
          role: (row.role === "viewer" ? "viewer" : "editor") as ShareRole,
          name: String(row.name),
          email: String(row.email),
          ...(row.guest_state ? { guest: true } : {}),
        })),
        more: rows.length > PAGE_SIZE,
      };
    }

    if (action === "accept" || action === "decline") {
      if (!hasExactKeys(body, ["scope", "action", "id"]) || !isUuidV4(body.id)) {
        throw new Error("Invalid");
      }
      const invite = db
        .prepare("SELECT project_id, role, guest_state FROM project_invitations WHERE id = ? AND recipient = ? AND (guest_state IS NULL OR guest_state = 'approved')")
        .get(body.id, actor);
      if (!invite) throw new Error("Conflict");
      if (action === "accept") {
        const existingGrant = db
          .prepare("SELECT 1 FROM project_grants WHERE project_id = ? AND user_id = ?")
          .get(invite.project_id, actor);
        if (existingGrant) throw new Error("Conflict");
        db.prepare(
          "INSERT INTO project_grants(project_id, user_id, grant_id, role, guest_invite_id) VALUES (?, ?, ?, ?, ?)",
        ).run(invite.project_id, actor, randomUUID(), invite.role, invite.guest_state ? body.id : null);
      }
      db.prepare("DELETE FROM project_invitations WHERE id = ? AND recipient = ?").run(body.id, actor);
      return { ok: true };
    }

    throw new Error("Invalid");
  }

  const { projectId, grantId } = scope;
  checkGrant(db, actor, projectId, grantId);
  const project = db
    .prepare("SELECT p.owner_id, p.name, p.description, p.kind, p.version, p.team_id, t.guests_banned FROM projects p LEFT JOIN teams t ON t.id = p.team_id WHERE p.id = ?")
    .get(projectId);
  if (!project || !["personal", "restricted", "team"].includes(String(project.kind))) {
    throw new Error("Invalid");
  }

  if (action === "collaborators") {
    if (!hasOnlyKeys(body, ["scope", "action", "offset"])) throw new Error("Invalid");
    const offset = parseOffset(body);
    if (!project.team_id) return { items: [], more: false };
    const rows = db.prepare(`
      SELECT u.email, CASE WHEN g.user_id = ? THEN 'owner' ELSE g.role END AS role
      FROM project_grants g JOIN user u ON u.id = g.user_id
      WHERE g.project_id = ? AND g.user_id <> ? ORDER BY u.email COLLATE NOCASE, g.user_id LIMIT 51 OFFSET ?
    `).all(project.owner_id, projectId, actor, offset);
    return { items: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
  }

  if (project.owner_id !== actor) {
    if (action !== "leave") throw new Error("ReadOnly");
    if (!hasExactKeys(body, ["scope", "action"])) throw new Error("Invalid");
    db.prepare("DELETE FROM project_grants WHERE grant_id = ? AND project_id = ? AND user_id = ?").run(
      grantId,
      projectId,
      actor,
    );
    return { ok: true };
  }

  if (action === "leave") {
    throw new Error("Invalid");
  }

  if (action === "revokeLink") {
    if (!hasExactKeys(body, ["scope", "action", "id"]) || !isUuidV4(body.id)) throw new Error("Invalid");
    if (!db.prepare("DELETE FROM project_invite_links WHERE id = ? AND project_id = ?")
      .run(body.id, projectId).changes) throw new Error("Conflict");
    return { ok: true };
  }

  if (action === "remove") {
    if (!hasExactKeys(body, ["scope", "action", "id"]) || !isUuidV4(body.id)) {
      throw new Error("Invalid");
    }
    const removed =
      db.prepare("DELETE FROM project_grants WHERE project_id = ? AND grant_id = ? AND user_id <> ?")
        .run(projectId, body.id, actor).changes ||
      db.prepare("DELETE FROM project_invitations WHERE project_id = ? AND id = ?")
        .run(projectId, body.id).changes;
    if (!removed) throw new Error("Conflict");
    return { ok: true };
  }

  const kind = String(project.kind);
  const version = Number(project.version);
  const name = String(project.name);
  const description = String(project.description);

  if (action === "review") {
    if (!hasOnlyKeys(body, ["scope", "action", "offset"])) throw new Error("Invalid");
    const offset = parseOffset(body);
    const page = <T>(rows: T[]) => ({
      items: rows.slice(offset, offset + PAGE_SIZE),
      more: rows.length > offset + PAGE_SIZE,
    });
    const result = review(db, scope, name, description, kind, version);
    const links = db.prepare(
      "SELECT url FROM project_private_links WHERE project_id = ? AND owner_id = ? ORDER BY url LIMIT 51 OFFSET ?",
    ).all(projectId, actor, offset);
    const peoplePage = page(result.people);
    const editsPage = page(result.edits);
    const blockedPage = page(result.blockedItems);
    return {
      teamProject: project.team_id !== null,
      guestsBanned: Boolean(project.guests_banned),
      inviteLink: result.inviteLink,
      confirmation: result.confirmation,
      images: result.images,
      blocked: result.blocked,
      blockedItems: blockedPage.items,
      detachedSubprojects: result.detachedSubprojects,
      people: peoplePage.items,
      edits: editsPage.items,
      links: links.slice(0, PAGE_SIZE).map(row => String(row.url)),
      more: peoplePage.more || editsPage.more || blockedPage.more || links.length > PAGE_SIZE,
    };
  }

  if (action === "invite" || action === "requestGuest" || action === "createLink") {
    const guest = action === "requestGuest";
    if (guest && !project.team_id) throw new Error("Invalid");
    if (guest && project.guests_banned) throw new Error("Conflict");
    const keys = ["scope", "action", "role", "confirmation"];
    if (action !== "createLink") keys.push("email");
    if (!hasExactKeys(body, keys)) throw new Error("Invalid");
    const role = body.role;
    const confirmation = body.confirmation;
    if ((role !== "viewer" && role !== "editor") || typeof confirmation !== "string" || !HEX_64.test(confirmation)) {
      throw new Error("Invalid");
    }
    const result = review(db, scope, name, description, kind, version);
    if (result.blocked || result.confirmation !== confirmation) {
      throw new Error("Conflict");
    }
    privatize(db, scope, result.edits);
    if (kind === "personal") {
      db.prepare(
        "UPDATE projects SET parent_id = NULL, version = version + 1 WHERE parent_id = ? AND owner_id = ?",
      ).run(projectId, actor);
      db.prepare(
        "UPDATE projects SET kind = 'restricted', parent_id = NULL, version = version + 1 WHERE id = ? AND kind = 'personal'",
      ).run(projectId);
    }
    if (action === "createLink") {
      const token = randomBytes(32).toString("hex");
      const id = randomUUID();
      db.prepare("DELETE FROM project_invite_links WHERE project_id = ?").run(projectId);
      db.prepare(`
        INSERT INTO project_invite_links(id, project_id, digest, role, expires_at)
        VALUES (?, ?, ?, ?, unixepoch() + 604800)
      `).run(id, projectId, createHash("sha256").update(token).digest("hex"), role);
      return { id, token };
    }
    const email = parseEmail(body.email);
    const user = db.prepare('SELECT id FROM "user" WHERE email = ? COLLATE NOCASE').get(email);
    if (!user || user.id === actor || result.people.some(row => row.email.toLowerCase() === email.toLowerCase())) {
      throw new Error("UnavailableRecipient");
    }
    if (project.team_id !== null) {
      const member = db.prepare("SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?").get(project.team_id, user.id);
      if (guest ? member : !member) throw new Error("UnavailableRecipient");
    }
    if (guest) {
      db.prepare("INSERT INTO project_invitations(id, project_id, recipient, role, guest_state) VALUES (?, ?, ?, ?, 'requested')")
        .run(randomUUID(), projectId, user.id, role);
      return { ok: true };
    }
    const autoAccept = db.prepare(`
      SELECT 1 FROM auto_accept_teammates a
      JOIN team_members recipient ON recipient.user_id = a.user_id
      JOIN team_members sender ON sender.team_id = recipient.team_id
      WHERE a.user_id = ? AND sender.user_id = ?
    `).get(user.id, actor);
    if (autoAccept) {
      db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role) VALUES (?, ?, ?, ?)")
        .run(projectId, user.id, randomUUID(), role);
    } else {
      db.prepare("INSERT INTO project_invitations (id, project_id, recipient, role) VALUES (?, ?, ?, ?)")
        .run(randomUUID(), projectId, user.id, role);
    }
    return { ok: true };
  }

  throw new Error("Invalid");
}

export function isSharingRead(action: unknown) {
  return action === "collaborators" || action === "review" || action === "invitations" || action === "previewLink";
}

export function shareProject(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope | ProjectScope,
  body: Record<string, unknown>,
) {
  db.exec(isSharingRead(body.action) ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    checkInboxScope(db, actor, scope);
    const result = execute(db, actor, scope, body);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    if (isUniqueConstraintError(error)) throw new Error("Conflict");
    throw error;
  }
}
