import { createHash } from "node:crypto";
import { allowed, json, reply } from "./http";
import type { Service } from "./service";

export async function actor({ auth }: Service, headers: Headers) {
  const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
  return session?.user.id;
}

export async function authenticate(service: Service, request: Request) {
  const { auth, db, baseURL } = service;
  const path = new URL(request.url).pathname;
  const body = await json(request, baseURL, 4096);
  if (body instanceof Response) return body;
  const headers = request.headers;
  let result: Response;
  if (path === "/api/auth/sign-out") {
    if (!allowed(service, "logout", 60)) return reply(429);
    result = await auth.api.signOut({ headers, asResponse: true });
  } else {
    if (!allowed(service, "login", 20)) return reply(429);
    const { email, password, invite } = body;
    if (typeof email !== "string" || email.length > 254 || typeof password !== "string" ||
        password.length < 8 || password.length > 128) return reply(400);
    const credentials = { email: email.trim().toLowerCase(), password };
    if (path === "/api/auth/accept-invite") {
      if (typeof invite !== "string" || !/^[0-9a-f]{64}$/.test(invite)) return reply(400);
      const digest = createHash("sha256").update(invite).digest("hex");
      const invitation = db.prepare(
        "SELECT 1 FROM invitations WHERE email = ? AND digest = ? AND expires > unixepoch()"
      ).get(credentials.email, digest);
      if (!invitation) return reply(403);
      // Only this server-side call can register an account. Email uniqueness serializes claims.
      result = await auth.api.signUpEmail({
        headers, body: { ...credentials, name: credentials.email.split("@")[0] }, asResponse: true,
      });
      if (result.ok) db.prepare("DELETE FROM invitations WHERE digest = ?").run(digest);
    } else if (path === "/api/auth/sign-in") {
      result = await auth.api.signInEmail({ headers, body: credentials, asResponse: true });
    } else {
      return reply(404);
    }
  }
  // The browser needs only the HTTP-only cookies, never the token in the JSON response.
  const response = reply(result.ok ? 200 : result.status);
  for (const cookie of result.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}
