import type { Service } from "./service";

export function reply(status: number, body: unknown = null) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// A small private deployment behind a proxy. Do not trust client-supplied IP headers.
export function allowed({ db }: Service, bucket: string, limit: number) {
  const row = db.prepare(`
    INSERT INTO request_limits VALUES (?, unixepoch() / 60, 1)
    ON CONFLICT(bucket) DO UPDATE SET
      hits = CASE WHEN minute = excluded.minute THEN hits + 1 ELSE 1 END, minute = excluded.minute
    RETURNING hits
  `).get(bucket);
  return Number(row?.hits) <= limit;
}

export async function json(request: Request, baseURL: string, limit: number) {
  if (request.headers.get("origin") !== baseURL) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return reply(413);
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    return body && typeof body === "object" && !Array.isArray(body)
      ? body as Record<string, unknown> : reply(400);
  } catch {
    return reply(400);
  }
}
