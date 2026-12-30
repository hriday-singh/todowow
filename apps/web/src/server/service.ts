import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { betterAuth } from "better-auth";

export function createService(file: string, baseURL: string, secret: string) {
  if (!existsSync(file) || !secret || secret.length < 32 || new URL(baseURL).origin !== baseURL) {
    throw new Error("Check the database path and Better Auth configuration");
  }
  const origin = new URL(baseURL);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(origin.hostname)) {
    throw new Error("Use HTTPS outside localhost");
  }
  const db = new DatabaseSync(file);
  // Better Auth owns its own transactions. Inbox writes must never join them.
  const authDb = new DatabaseSync(file);
  for (const connection of [db, authDb]) {
    connection.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  }
  const auth = betterAuth({
    database: authDb,
    baseURL,
    secret,
    emailAndPassword: { enabled: true },
    session: { disableSessionRefresh: true },
    // Only the explicit routes below are mounted. They enforce limits in SQLite.
    rateLimit: { enabled: false },
  });
  return { db, auth, baseURL, ownerId: process.env.TODOWOW_OWNER_ID?.trim(), close() { authDb.close(); db.close(); } };
}

export type Service = ReturnType<typeof createService>;
let instance: Service | undefined;
export function service() {
  return instance ??= createService(
    process.env.TODOWOW_DB ?? "", process.env.BETTER_AUTH_URL ?? "", process.env.BETTER_AUTH_SECRET ?? "",
  );
}
