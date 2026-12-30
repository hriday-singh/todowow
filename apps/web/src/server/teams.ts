import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { MAX_PROJECT_NAME_LENGTH, validDescription, validPlainName, type InboxScope } from "@todowow/shared";
import { hasExactKeys, isUuidV4, parseEmail, parseOffset } from "./sharing";
import { checkInboxScope } from "./workspace";
import type { Service } from "./service";

type Body = Record<string, unknown>;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const validRole = (role: unknown) => role === "editor" || role === "viewer";
const validVisibility = (kind: unknown) => kind === "restricted" || kind === "team";
const PAGE = 50;

function audience(db: DatabaseSync, team: string) {
  const rows = db.prepare(`
    SELECT user_id, default_role FROM team_members WHERE team_id = ? ORDER BY user_id
  `).all(team);
  return { rows, confirmation: digest(JSON.stringify(rows)) };
}

function guestAccess(db: DatabaseSync, teamId: string, admin: string, banned: boolean) {
  const rows = db.prepare(`
    WITH access AS (
      SELECT i.id, i.project_id, i.recipient AS user_id, i.role, i.guest_state AS status
      FROM project_invitations i WHERE i.guest_state IS NOT NULL
      UNION ALL
      SELECT g.grant_id, g.project_id, g.user_id, g.role, 'active'
      FROM project_grants g WHERE g.guest_invite_id IS NOT NULL
    )
    SELECT a.id, a.role, a.status, u.email, owner.email AS owner,
      CASE WHEN p.kind = 'team' OR EXISTS (
        SELECT 1 FROM project_grants WHERE project_id = p.id AND user_id = ?
      ) THEN p.name END AS project
    FROM access a JOIN projects p ON p.id = a.project_id
    JOIN user u ON u.id = a.user_id JOIN user owner ON owner.id = p.owner_id
    WHERE p.team_id = ? ORDER BY a.id
  `).all(admin, teamId);
  return { rows, confirmation: digest(JSON.stringify([teamId, banned, rows])) };
}

function execute(db: DatabaseSync, actor: string, owner: boolean, body: Body) {
  const { action, teamId, id, role, visibility, name, token, projectId } = body;
  function requireKeys(...keys: string[]) {
    if (!hasExactKeys(body, ["scope", "action", ...keys])) throw new Error("Invalid");
  }
  if (action === "list") {
    requireKeys("offset");
    const offset = parseOffset(body);
    const teams = db.prepare(`
      SELECT t.id, t.name, m.role FROM teams t
      LEFT JOIN team_members m ON m.team_id = t.id AND m.user_id = ?
      WHERE m.role IS NOT NULL OR ? ORDER BY t.name, t.id LIMIT 51 OFFSET ?
    `).all(actor, Number(owner), offset);
    const invitations = db.prepare(`
      SELECT i.id, t.name FROM team_invitations i JOIN teams t ON t.id = i.team_id
      WHERE i.recipient = ? ORDER BY i.id LIMIT 51 OFFSET ?
    `).all(actor, offset);
    return { owner, teams: teams.slice(0, PAGE), invitations: invitations.slice(0, PAGE),
      more: teams.length > PAGE || invitations.length > PAGE };
  }
  if (action === "create") {
    requireKeys("name");
    if (!owner) throw new Error("ReadOnly");
    if (!validPlainName(name, 120)) throw new Error("Invalid");
    const teamId = randomUUID();
    db.prepare("INSERT INTO teams(id, name) VALUES (?, ?)").run(teamId, name.trim());
    db.prepare("INSERT INTO team_members(team_id, user_id, role) VALUES (?, ?, 'admin')").run(teamId, actor);
    return { teamId };
  }
  if (action === "accept" || action === "decline" || action === "previewLink" || action === "joinLink") {
    let invite;
    if (action === "accept" || action === "decline") {
      requireKeys("id");
      if (!isUuidV4(id)) throw new Error("Invalid");
      invite = db.prepare("DELETE FROM team_invitations WHERE id = ? AND recipient = ? RETURNING team_id").get(id, actor);
      if (!invite) throw new Error("Conflict");
      if (action === "decline") return { ok: true };
    } else {
      requireKeys("token");
      if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) throw new Error("Invalid");
      invite = db.prepare(`
        SELECT l.team_id, t.name FROM team_invite_links l JOIN teams t ON t.id = l.team_id
        WHERE l.digest = ? AND l.expires_at > unixepoch()
          AND NOT EXISTS (SELECT 1 FROM excluded_team_link_users WHERE link_id = l.id AND user_id = ?)
          AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = l.team_id AND user_id = ?)
      `).get(digest(token), actor, actor);
      if (!invite) throw new Error("Conflict");
      if (action === "previewLink") return { name: invite.name };
      db.prepare("DELETE FROM team_invitations WHERE team_id = ? AND recipient = ?").run(invite.team_id, actor);
    }
    db.prepare("INSERT INTO team_members(team_id, user_id, role) VALUES (?, ?, 'member')").run(invite.team_id, actor);
    return { teamId: invite.team_id };
  }

  if (!isUuidV4(teamId)) throw new Error("Invalid");
  const team = db.prepare(`
    SELECT t.name, t.visibility, t.guests_banned, m.role FROM teams t
    LEFT JOIN team_members m ON m.team_id = t.id AND m.user_id = ? WHERE t.id = ?
  `).get(actor, teamId);
  if (!team || (!team.role && !owner)) throw new Error("ReadOnly");
  const admin = team.role === "admin";
  if (action === "detail") {
    requireKeys("teamId", "offset");
    const offset = parseOffset(body);
    const members = db.prepare(`
      SELECT u.id, u.email, m.role, m.default_role AS defaultRole
      FROM team_members m JOIN user u ON u.id = m.user_id
      WHERE m.team_id = ? ORDER BY u.email, u.id LIMIT 51 OFFSET ?
    `).all(teamId, offset);
    const invitations = admin ? db.prepare(`
      SELECT i.id, u.email FROM team_invitations i JOIN user u ON u.id = i.recipient
      WHERE i.team_id = ? ORDER BY i.id LIMIT 51 OFFSET ?
    `).all(teamId, offset) : [];
    const link = admin ? db.prepare(`
      SELECT id, expires_at AS expiresAt FROM team_invite_links WHERE team_id = ? AND expires_at > unixepoch()
    `).get(teamId) ?? null : null;
    const projects = team.role ? db.prepare(`
      SELECT p.id, p.name, p.description, u.email AS owner, p.kind AS visibility, p.version,
        g.role, CASE WHEN p.owner_id = ? THEN g.grant_id END AS ownerGrant
      FROM projects p JOIN user u ON u.id = p.owner_id
      LEFT JOIN project_grants g ON g.project_id = p.id AND g.user_id = ?
      WHERE p.team_id = ? AND ((p.archived = 0 AND (p.kind = 'team' OR g.grant_id IS NOT NULL)) OR p.owner_id = ?)
      ORDER BY p.name, p.id LIMIT 51 OFFSET ?
    `).all(actor, actor, teamId, actor, offset) : [];
    const guests = admin ? guestAccess(db, teamId, actor, Boolean(team.guests_banned)) : null;
    return { name: team.name, role: team.role, visibility: team.visibility, teamId, owner, link,
      guests: guests?.rows.slice(offset, offset + PAGE) ?? [], guestsBanned: Boolean(team.guests_banned),
      guestConfirmation: guests?.confirmation ?? null, confirmation: audience(db, teamId).confirmation,
      members: members.slice(0, PAGE), invitations: invitations.slice(0, PAGE), projects: projects.slice(0, PAGE),
      more: (guests?.rows.length ?? 0) > offset + PAGE || [members, invitations, projects].some(rows => rows.length > PAGE) };
  }
  if (action === "setAdmin" || action === "remove" || action === "leave" || action === "setDefault") {
    const self = action === "leave";
    requireKeys("teamId", ...(self ? [] : ["userId"]), ...(action === "setAdmin" || action === "setDefault" ? ["role"] : []));
    const target = self ? actor : body.userId;
    if (typeof target !== "string" || (!self && action === "remove" && actor === target)) throw new Error("Invalid");
    const member = db.prepare("SELECT role FROM team_members WHERE team_id = ? AND user_id = ?").get(teamId, target);
    if (!member) throw new Error("Conflict");
    if (action === "setDefault") {
      if (!admin) throw new Error("ReadOnly");
      if (role !== null && !validRole(role)) throw new Error("Invalid");
      db.prepare("UPDATE team_members SET default_role = ? WHERE team_id = ? AND user_id = ?").run(role, teamId, target);
      return { ok: true };
    }
    if (action === "setAdmin") {
      if (!owner) throw new Error("ReadOnly");
    } else if (!self && (!admin || (member.role === "admin" && !owner))) throw new Error("ReadOnly");
    if (member.role === "admin" && role !== "admin" &&
        !db.prepare("SELECT 1 FROM team_members WHERE team_id = ? AND user_id <> ? AND role = 'admin'").get(teamId, target)) {
      throw new Error("LastAdmin");
    }
    if (action === "setAdmin") {
      if (role !== "admin" && role !== "member") throw new Error("Invalid");
      db.prepare("UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?").run(role, teamId, target);
    } else {
      if (db.prepare("SELECT 1 FROM projects WHERE team_id = ? AND owner_id = ?").get(teamId, target)) {
        throw new Error("OwnsProjects");
      }
      db.prepare("DELETE FROM team_members WHERE team_id = ? AND user_id = ?").run(teamId, target);
    }
    return { ok: true };
  }
  if (!team.role) throw new Error("ReadOnly");
  if (action === "createProject") {
    requireKeys("teamId", "name", "description", "visibility", "confirmation");
    if (!validPlainName(name, MAX_PROJECT_NAME_LENGTH) || !validDescription(body.description, false) ||
        !validVisibility(visibility)) throw new Error("Invalid");
    const current = audience(db, teamId);
    if (current.confirmation !== body.confirmation) throw new Error("Conflict");
    const projectId = randomUUID();
    db.prepare("INSERT INTO projects(id, name, owner_id, team_id, kind, description) VALUES (?, ?, ?, ?, ?, ?)")
      .run(projectId, name.trim(), actor, teamId, visibility, body.description);
    const grant = db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role) VALUES (?, ?, ?, ?)");
    for (const row of current.rows) {
      const access = row.user_id === actor ? "editor" : row.default_role;
      if (access) grant.run(projectId, row.user_id, randomUUID(), access);
    }
    return { ok: true };
  }
  if (action === "joinProject" || action === "setVisibility" || action === "transfer" || action === "inviteAll") {
    const keys = ["teamId", "projectId", "version"];
    if (action !== "joinProject") keys.push("grantId");
    if (action === "transfer") keys.push("email");
    if (action === "inviteAll") keys.push("role", "confirmation");
    if (action === "setVisibility") keys.push("visibility");
    requireKeys(...keys);
    if (!isUuidV4(projectId) || !Number.isSafeInteger(body.version)) throw new Error("Invalid");
    const project = db.prepare(`
      SELECT p.owner_id, p.kind, p.archived, p.version, g.grant_id FROM projects p
      LEFT JOIN project_grants g ON g.project_id = p.id AND g.user_id = ?
      WHERE p.id = ? AND p.team_id = ?
    `).get(actor, projectId, teamId);
    if (!project) throw new Error("ReadOnly");
    if (action === "joinProject") {
      if (project.kind !== "team" || project.archived) throw new Error("ReadOnly");
      if (project.grant_id || project.version !== body.version) throw new Error("Conflict");
      db.prepare("DELETE FROM project_invitations WHERE project_id = ? AND recipient = ?").run(projectId, actor);
      db.prepare("INSERT INTO project_grants(project_id, user_id, grant_id, role) VALUES (?, ?, ?, 'editor')")
        .run(projectId, actor, randomUUID());
      return { ok: true };
    }
    if (project.owner_id !== actor || !project.grant_id || project.grant_id !== body.grantId) throw new Error("ReadOnly");
    if (project.version !== body.version) throw new Error("Conflict");
    if (action === "setVisibility") {
      if (!validVisibility(visibility)) throw new Error("Invalid");
      db.prepare("UPDATE projects SET kind = ?, version = version + 1 WHERE id = ?").run(visibility, projectId);
    } else if (action === "transfer") {
      const next = db.prepare(`
        SELECT g.user_id FROM project_grants g JOIN user u ON u.id = g.user_id
        JOIN team_members m ON m.user_id = g.user_id AND m.team_id = ?
        WHERE g.project_id = ? AND u.email = ? COLLATE NOCASE AND g.role = 'editor' AND g.user_id <> ?
      `).get(teamId, projectId, parseEmail(body.email), actor);
      if (!next) throw new Error("UnavailableRecipient");
      db.prepare("UPDATE projects SET owner_id = ?, version = version + 1 WHERE id = ?").run(next.user_id, projectId);
    } else {
      if (!validRole(role)) throw new Error("Invalid");
      if (audience(db, teamId).confirmation !== body.confirmation) throw new Error("Conflict");
      const recipients = db.prepare(`
        SELECT user_id FROM team_members m WHERE team_id = ?
        AND NOT EXISTS (SELECT 1 FROM project_grants WHERE project_id = ? AND user_id = m.user_id)
        AND NOT EXISTS (SELECT 1 FROM project_invitations WHERE project_id = ? AND recipient = m.user_id)
      `).all(teamId, projectId, projectId);
      const invite = db.prepare("INSERT INTO project_invitations(id, project_id, recipient, role) VALUES (?, ?, ?, ?)");
      for (const row of recipients) invite.run(randomUUID(), projectId, row.user_id, role);
      return { count: recipients.length };
    }
    return { ok: true };
  }
  if (!admin) throw new Error("ReadOnly");
  if (action === "banGuests" || action === "allowGuests") {
    requireKeys("teamId", "confirmation");
    const ban = action === "banGuests";
    if (Boolean(team.guests_banned) === ban || guestAccess(db, teamId, actor, Boolean(team.guests_banned)).confirmation !== body.confirmation) {
      throw new Error("Conflict");
    }
    db.prepare("UPDATE teams SET guests_banned = ? WHERE id = ?").run(Number(ban), teamId);
  } else if (action === "approveGuest" || action === "removeGuest") {
    requireKeys("teamId", "id");
    if (!isUuidV4(id)) throw new Error("Invalid");
    if (team.guests_banned) throw new Error("Conflict");
    const changed = action === "approveGuest"
      ? db.prepare(`UPDATE project_invitations SET guest_state = 'approved'
          WHERE id = ? AND guest_state = 'requested' AND project_id IN (SELECT id FROM projects WHERE team_id = ?)`)
          .run(id, teamId).changes
      : db.prepare(`DELETE FROM project_invitations WHERE id = ? AND guest_state IS NOT NULL
          AND project_id IN (SELECT id FROM projects WHERE team_id = ?)`).run(id, teamId).changes ||
        db.prepare(`DELETE FROM project_grants WHERE grant_id = ? AND guest_invite_id IS NOT NULL
          AND project_id IN (SELECT id FROM projects WHERE team_id = ?)`).run(id, teamId).changes;
    if (!changed) throw new Error("Conflict");
  } else if (action === "setVisibilityDefault") {
    requireKeys("teamId", "visibility");
    if (!validVisibility(visibility)) throw new Error("Invalid");
    db.prepare("UPDATE teams SET visibility = ? WHERE id = ?").run(visibility, teamId);
  } else if (action === "invite") {
    requireKeys("teamId", "email");
    const user = db.prepare(`
      SELECT id FROM user WHERE email = ? COLLATE NOCASE
      AND id NOT IN (SELECT user_id FROM team_members WHERE team_id = ?)
      AND id NOT IN (SELECT recipient FROM team_invitations WHERE team_id = ?)
    `).get(parseEmail(body.email), teamId, teamId);
    if (!user) throw new Error("UnavailableRecipient");
    db.prepare("INSERT INTO team_invitations(id, team_id, recipient) VALUES (?, ?, ?)").run(randomUUID(), teamId, user.id);
  } else if (action === "createLink") {
    requireKeys("teamId");
    const token = randomBytes(32).toString("hex");
    const id = randomUUID();
    db.prepare("DELETE FROM team_invite_links WHERE team_id = ?").run(teamId);
    db.prepare("INSERT INTO team_invite_links(id, team_id, digest, expires_at) VALUES (?, ?, ?, unixepoch() + 604800)")
      .run(id, teamId, digest(token));
    return { id, token };
  } else if (action === "revokeLink" || action === "cancel") {
    requireKeys("teamId", "id");
    if (!isUuidV4(id)) throw new Error("Invalid");
    const removed = db.prepare(action === "cancel"
      ? "DELETE FROM team_invitations WHERE team_id = ? AND id = ?"
      : "DELETE FROM team_invite_links WHERE team_id = ? AND id = ?").run(teamId, id);
    if (!removed.changes) throw new Error("Conflict");
  } else throw new Error("Invalid");
  return { ok: true };
}

export function isTeamRead(action: unknown) {
  return action === "list" || action === "detail" || action === "previewLink";
}

export function manageTeams({ db, ownerId }: Service, actor: string, scope: InboxScope, body: Body) {
  db.exec(isTeamRead(body.action) ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    checkInboxScope(db, actor, scope);
    const result = execute(db, actor, ownerId === actor, body);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
