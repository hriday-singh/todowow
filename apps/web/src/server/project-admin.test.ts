// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function createFixtureDb() {
  const dir = mkdtempSync(join(tmpdir(), "tw-project-admin-"));
  const file = join(dir, "test.sqlite");
  writeFileSync(file, "");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(readFileSync("migrations/002-auth.sql", "utf8"));
  db.exec(readFileSync("migrations/004-projects.sql", "utf8"));
  const now = new Date("2026-12-29T00:00:00.000Z").toISOString();
  const insertUser = db.prepare(
    'INSERT INTO "user" (id, name, email, emailVerified, image, createdAt, updatedAt) VALUES (?, ?, ?, 1, NULL, ?, ?)',
  );
  insertUser.run("user-owner", "Synthetic Owner", "owner@example.test", now, now);
  insertUser.run("user-member", "Synthetic Member", "member@example.test", now, now);
  return { dir, file, db };
}

function runCli(file: string, args: string[]) {
  return execFileSync(process.execPath, ["scripts/project.mjs", ...args], {
    env: { ...process.env, TODOWOW_DB: file },
    encoding: "utf8",
  }).trim();
}

function runCliExpectFail(file: string, args: string[]) {
  const result = spawnSync(process.execPath, ["scripts/project.mjs", ...args], {
    env: { ...process.env, TODOWOW_DB: file },
    encoding: "utf8",
  });
  expect(result.status).not.toBe(0);
  expect(result.stdout).toBe("");
  return result.stderr;
}

it("creates a restricted project with an explicit owner grant, prevents duplicate rotation, rotates on rejoin, and protects the owner", () => {
  const { dir, file, db } = createFixtureDb();
  try {
    const projectId = runCli(file, ["create", "  Roadmap Alpha  ", "OWNER@EXAMPLE.TEST"]);
    expect(projectId).toMatch(uuidV4);

    const project = db.prepare("SELECT id, name, owner_id FROM projects WHERE id = ?").get(projectId);
    expect(project).toEqual({ id: projectId, name: "Roadmap Alpha", owner_id: "user-owner" });

    const ownerGrantRow = db
      .prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?")
      .get(projectId, "user-owner");
    expect(String(ownerGrantRow?.grant_id)).toMatch(uuidV4);
    expect(runCli(file, ["grant", projectId, "owner@example.test"])).toBe(String(ownerGrantRow?.grant_id));

    const firstGrant = runCli(file, ["grant", projectId, "member@example.test"]);
    expect(firstGrant).toMatch(uuidV4);
    expect(firstGrant).not.toBe(String(ownerGrantRow?.grant_id));

    const duplicateGrant = runCli(file, ["grant", projectId, "MEMBER@example.test"]);
    expect(duplicateGrant).toBe(firstGrant);

    const ownerRevokeError = runCliExpectFail(file, ["revoke", projectId, "owner@example.test"]);
    expect(ownerRevokeError).toMatch(/owner/i);
    expect(
      db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(projectId, "user-owner"),
    ).toEqual(ownerGrantRow);

    expect(runCli(file, ["revoke", projectId, "member@example.test"])).toBe("");
    expect(
      db.prepare("SELECT grant_id FROM project_grants WHERE project_id = ? AND user_id = ?").get(projectId, "user-member"),
    ).toBeUndefined();
    runCliExpectFail(file, ["revoke", projectId, "member@example.test"]);

    const rejoinedGrant = runCli(file, ["grant", projectId, "member@example.test"]);
    expect(rejoinedGrant).toMatch(uuidV4);
    expect(rejoinedGrant).not.toBe(firstGrant);

    expect(
      db.prepare("SELECT COUNT(*) AS count FROM project_grants WHERE project_id = ?").get(projectId),
    ).toEqual({ count: 2 });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("validates inputs, rejects unknown records, and never creates a database file", () => {
  const { dir, file, db } = createFixtureDb();
  try {
    const missingDb = join(dir, "does-not-exist.sqlite");
    runCliExpectFail(missingDb, ["create", "Alpha", "owner@example.test"]);
    expect(existsSync(missingDb)).toBe(false);
    runCliExpectFail(dir, ["create", "Alpha", "owner@example.test"]);

    for (const badName of [
      "",
      "   ",
      "a".repeat(121),
      "https://example.test",
      "http://example.test/path",
      "Visit www.example.test",
      "ftp://example.test/file",
      "mailto:owner@example.test",
      "javascript:alert(1)",
      "Line one\nLine two",
      "Carriage\rReturn",
      "Tab\tName",
      "Bell\x07Name",
      "Del\x7fName",
      "Escape\x1bSeq",
      "Line\u2028Sep",
    ]) {
      runCliExpectFail(file, ["create", badName, "owner@example.test"]);
    }

    const maxName = "Q".repeat(120);
    const projectId = runCli(file, ["create", maxName, "owner@example.test"]);
    expect(projectId).toMatch(uuidV4);

    runCliExpectFail(file, ["create", "Alpha", "not-an-email"]);
    runCliExpectFail(file, ["create", "Alpha", "missing@example.test"]);
    runCliExpectFail(file, ["create", "Alpha", "owner@example.test", "extra"]);
    runCliExpectFail(file, ["delete", projectId, "owner@example.test"]);
    runCliExpectFail(file, ["grant", "not-a-uuid", "member@example.test"]);
    runCliExpectFail(file, ["grant", crypto.randomUUID(), "member@example.test"]);
    runCliExpectFail(file, ["grant", projectId, "missing@example.test"]);
    runCliExpectFail(file, ["revoke", projectId, "missing@example.test"]);
    runCliExpectFail(file, ["revoke", crypto.randomUUID(), "member@example.test"]);

    expect(db.prepare("SELECT COUNT(*) AS count FROM projects").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM project_grants").get()).toEqual({ count: 1 });

    db.exec(`CREATE TRIGGER fail_owner_grant BEFORE INSERT ON project_grants
             BEGIN SELECT RAISE(ABORT, 'grant failed'); END`);
    runCliExpectFail(file, ["create", "Rollback Check", "owner@example.test"]);
    db.exec("DROP TRIGGER fail_owner_grant");
    expect(db.prepare("SELECT COUNT(*) AS count FROM projects").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM project_grants").get()).toEqual({ count: 1 });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
