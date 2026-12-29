import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const urlPattern = /(?:https?:|mailto:|javascript:|www\.|[a-z][a-z0-9+.-]*:\/\/)/i;
const controlPattern = /[\p{Cc}\u2028\u2029]/u;
const loneSurrogatePattern = /[\ud800-\udfff]/u;

function parseEmail(raw) {
  if (typeof raw !== "string" || controlPattern.test(raw) || loneSurrogatePattern.test(raw)) {
    throw new Error("Provide a valid email address.");
  }
  const email = raw.trim().toLowerCase();
  if (!email || !emailPattern.test(email) || email.length > 254) {
    throw new Error("Provide a valid email address.");
  }
  return email;
}

function parseProjectId(raw) {
  if (typeof raw !== "string" || !uuidV4.test(raw)) {
    throw new Error("Provide a valid project UUID.");
  }
  return raw;
}

function parseProjectName(raw) {
  if (typeof raw !== "string" || controlPattern.test(raw) || loneSurrogatePattern.test(raw)) {
    throw new Error("Invalid project name.");
  }
  const name = raw.trim();
  if (!name || name.length > 120) {
    throw new Error("Project name must be 1 to 120 characters.");
  }
  if (urlPattern.test(name)) {
    throw new Error("Project name must not contain URLs.");
  }
  return name;
}

function parseCommand(args) {
  const [command, first, second, ...extra] = args;
  if (extra.length > 0 || !first || !second) {
    throw new Error("Usage: project.mjs create <name> <owner-email> | grant <project-id> <email> | revoke <project-id> <email>");
  }
  if (command === "create") return { command, name: parseProjectName(first), email: parseEmail(second) };
  if (command === "grant" || command === "revoke") {
    return { command, projectId: parseProjectId(first), email: parseEmail(second) };
  }
  throw new Error("Unknown command.");
}

function openExistingDb(dbPath) {
  if (!dbPath || !existsSync(dbPath) || !statSync(dbPath).isFile()) {
    throw new Error("Set TODOWOW_DB to the migrated database.");
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return db;
}

function main() {
  const parsed = parseCommand(process.argv.slice(2));
  const db = openExistingDb(process.env.TODOWOW_DB);
  try {
    db.exec("BEGIN IMMEDIATE");
    let output;
    try {
      const user = db.prepare('SELECT id FROM "user" WHERE email = ?').get(parsed.email);
      if (!user) throw new Error("User not found.");
      const userId = String(user.id);

      if (parsed.command === "create") {
        const projectId = randomUUID();
        const ownerGrantId = randomUUID();
        db.prepare("INSERT INTO projects (id, name, owner_id) VALUES (?, ?, ?)").run(
          projectId,
          parsed.name,
          userId,
        );
        db.prepare("INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)").run(
          projectId,
          userId,
          ownerGrantId,
        );
        output = projectId;
      } else {
        const project = db.prepare("SELECT owner_id FROM projects WHERE id = ?").get(parsed.projectId);
        if (!project) throw new Error("Project not found.");

        if (parsed.command === "grant") {
          const existing = db
            .prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?")
            .get(parsed.projectId, userId);
          if (existing) {
            output = String(existing.grant_id);
          } else {
            const grantId = randomUUID();
            db.prepare("INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)").run(
              parsed.projectId,
              userId,
              grantId,
            );
            output = grantId;
          }
        } else {
          if (userId === String(project.owner_id)) {
            throw new Error("Cannot revoke project owner.");
          }
          const result = db
            .prepare("DELETE FROM project_grants WHERE project_id = ? AND user_id = ?")
            .run(parsed.projectId, userId);
          if (result.changes === 0) throw new Error("Grant not found.");
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure when transaction is not active.
      }
      throw error;
    }
    if (output !== undefined) console.log(output);
  } finally {
    db.close();
  }
}

main();
