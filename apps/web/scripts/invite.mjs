import { randomBytes, createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
  throw new Error("Provide the invitee's email address.");
}
const url = new URL(process.env.BETTER_AUTH_URL);
if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
  throw new Error("Use HTTPS outside localhost.");
}
if (!existsSync(process.env.TODOWOW_DB)) throw new Error("Set TODOWOW_DB to the migrated database.");
const db = new DatabaseSync(process.env.TODOWOW_DB);
try {
  if (db.prepare("SELECT 1 FROM user WHERE email = ?").get(email)) throw new Error("Already registered");
  const token = randomBytes(32).toString("hex");
  const digest = createHash("sha256").update(token).digest("hex");
  db.prepare("INSERT OR REPLACE INTO invitations VALUES (?, ?, unixepoch() + 86400)").run(email, digest);
  console.log(url.origin + "/#invite=" + token);
} finally {
  db.close();
}
