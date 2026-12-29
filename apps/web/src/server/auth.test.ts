// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { inboxRequest } from "./inbox-http";
import { actor, authenticate } from "./auth";
import { createService } from "./service";

it("admits only invited identities and checks SQLite sessions on every request", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-auth-"));
  const file = join(dir, "test.sqlite");
  const origin = "http://localhost:3000";
  const email = "one@example.test";
  const password = randomBytes(20).toString("hex");
  const credentials = { email, password };
  const post = (path: string, body: unknown, cookie = "", source = origin) =>
    new Request(origin + "/api/" + path, {
      method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: source, cookie },
    });
  function inviteFor(address: string) {
    const link = execFileSync(process.execPath, ["scripts/invite.mjs", address], {
      env: { ...process.env, BETTER_AUTH_URL: origin, TODOWOW_DB: file }, encoding: "utf8",
    });
    return new URL(link.trim()).hash.slice("#invite=".length);
  }
  const cookieFor = async (response: Response) => {
    expect(response.status).toBe(200);
    expect(await response.json()).toBeNull();
    const cookie = response.headers.getSetCookie()[0];
    expect(cookie).toMatch(/HttpOnly/i);
    return cookie.split(";")[0];
  };

  writeFileSync(file, "");
  const service = createService(file, origin, randomBytes(32).toString("hex"));
  const { db } = service;
  const auth = (path: string, body: unknown, cookie?: string) =>
    authenticate(service, post("auth/" + path, body, cookie));
  const who = (cookie: string) => actor(service, new Headers({ cookie }));
  try {
    db.exec(readFileSync("migrations/001-private-inbox.sql", "utf8"));
    db.exec(readFileSync("migrations/003-private-links.sql", "utf8"));
    db.exec(readFileSync("migrations/002-auth.sql", "utf8"));
    expect((await auth("sign-up", credentials)).status).toBe(404);
    expect((await auth("sign-in", credentials)).ok).toBe(false);
    const old = inviteFor(email);
    db.exec("UPDATE invitations SET expires = 0");
    expect((await auth("accept-invite", { ...credentials, invite: old })).status).toBe(403);
    const invite = inviteFor(email);
    const other = "two@example.test";
    expect((await auth("accept-invite", { email: other, password, invite })).status).toBe(403);
    const cookie = await cookieFor(await auth("accept-invite", { ...credentials, invite }));
    expect((await auth("accept-invite", { ...credentials, invite })).status).toBe(403);
    const one = await who(cookie);
    expect(one).toBeTruthy();
    const second = await cookieFor(await auth("accept-invite", {
      email: other, password, invite: inviteFor(other),
    }));
    const two = await who(second);
    expect(two).toBeTruthy();
    expect(two).not.toBe(one);

    const getScope = (cookie: string) =>
      inboxRequest(service, new Request(origin + "/api/inbox/scope", { headers: { cookie } }));
    expect((await getScope("")).status).toBe(401);
    const scope = await (await getScope(cookie)).json();
    expect(scope.ownerId).toBe(one);
    const operation = { kind: "create", id: crypto.randomUUID(), taskId: crypto.randomUUID(), text: "Notes" };
    const write = (session: string, data: unknown) =>
      inboxRequest(service, post("inbox/operations", data, session));
    const pull = (session: string) => inboxRequest(service, post("inbox/changes", { scope, cursor: null }, session));
    expect((await write(second, { scope, operation })).status).toBe(403);
    expect((await write(cookie, { scope, operation, actor: two })).status).toBe(400);
    expect((await write(cookie, { scope, operation: {} })).status).toBe(400);
    expect((await write(cookie, { scope: { ...scope, generation: "old" }, operation })).status).toBe(409);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await (await write(cookie, { scope, operation })).json()).toEqual({ receipt: operation.id });
    }
    expect((await write(cookie, { scope, operation: { ...operation, text: "Different" } })).status).toBe(409);
    expect((await pull(second)).status).toBe(403);
    expect((await (await pull(cookie)).json()).tasks).toHaveLength(1);
    expect((await authenticate(service, post("auth/sign-out", {}, cookie, "https://elsewhere.test"))).status).toBe(403);
    expect((await auth("sign-out", {}, cookie)).ok).toBe(true);
    expect(await who(cookie)).toBeUndefined();
    expect((await pull(cookie)).status).toBe(401);
    expect(await who(second)).toBe(two);
    const again = await cookieFor(await auth("sign-in", credentials));
    expect(await who(again)).toBe(one);
    db.prepare("UPDATE session SET expiresAt = ? WHERE userId = ?").run(new Date(0).toISOString(), one!);
    expect(await who(again)).toBeUndefined();
    db.exec("UPDATE request_limits SET hits = 20, minute = unixepoch() / 60 WHERE bucket = 'login'");
    expect((await auth("sign-in", credentials)).status).toBe(429);
    expect((await write(again, { scope, operation })).status).toBe(401);
    expect(await who(second)).toBe(two);
  } finally {
    service.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
