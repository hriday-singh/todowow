import { afterEach, describe, expect, it, vi } from "vitest";
import type { InboxOperation, InboxPage, InboxScope } from "@todowow/shared";
import { InboxRemoteError, inboxRemote } from "./inbox-remote";

const scope: InboxScope = {
  ownerId: "user-synthetic-1",
  generation: "gen-synthetic-1",
};

const operation: InboxOperation = {
  id: "11111111-1111-4111-8111-111111111111",
  taskId: "22222222-2222-4222-8222-222222222222",
  kind: "create",
  text: "Draft weekly outline",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("inboxRemote", () => {
  it("fetches scope over same-origin GET without storing credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ...scope, extra: "ignored" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await inboxRemote.scope();

    expect(result).toEqual(scope);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/inbox/scope");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("same-origin");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("posts operations and returns the receipt string", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ receipt: operation.id }));
    vi.stubGlobal("fetch", fetchMock);

    const receipt = await inboxRemote.apply(scope, operation);

    expect(receipt).toBe(operation.id);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/inbox/operations");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ scope, operation });
  });

  it("posts changes cursor and returns normalized InboxPage", async () => {
    const page: InboxPage = {
      tasks: [{ id: operation.taskId, text: "Draft weekly outline", completed: false }],
      cursor: "cursor-1",
      more: true,
    };
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        tasks: [{ ...page.tasks[0], internalNote: "hidden" }],
        cursor: page.cursor,
        more: page.more,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await inboxRemote.pull(scope, null);

    expect(result).toEqual(page);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/inbox/changes");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.cache).toBe("no-store");
    expect(JSON.parse(String(init.body))).toEqual({ scope, cursor: null });
  });

  it.each([401, 403])("classifies HTTP %i as auth error", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Denied" }, status)));

    await expect(inboxRemote.scope()).rejects.toMatchObject({
      name: "InboxRemoteError",
      kind: "auth",
      status,
    } satisfies Partial<InboxRemoteError>);
  });

  it("classifies HTTP 409 as blocked and preserves short JSON message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "Generation changed" }, 409)),
    );

    await expect(inboxRemote.apply(scope, operation)).rejects.toMatchObject({
      name: "InboxRemoteError",
      kind: "blocked",
      status: 409,
      message: "Generation changed",
    } satisfies Partial<InboxRemoteError>);
  });

  it("ignores HTML error bodies on HTTP 409", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html>Conflict</html>", {
          status: 409,
          headers: { "Content-Type": "text/html" },
        }),
      ),
    );

    await expect(inboxRemote.pull(scope, null)).rejects.toMatchObject({
      kind: "blocked",
      status: 409,
      message: "Inbox sync stopped due to a conflict",
    } satisfies Partial<InboxRemoteError>);
  });

  it.each([400, 422])("classifies HTTP %i as blocked", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Bad input" }, status)));

    await expect(inboxRemote.apply(scope, operation)).rejects.toMatchObject({
      kind: "blocked",
      status,
    } satisfies Partial<InboxRemoteError>);
  });

  it.each([408, 429, 500, 503])("classifies HTTP %i as transient", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status })));

    await expect(inboxRemote.pull(scope, "cursor-1")).rejects.toMatchObject({
      kind: "transient",
      status,
    } satisfies Partial<InboxRemoteError>);
  });

  it("classifies network rejection as transient", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(inboxRemote.scope()).rejects.toMatchObject({
      kind: "transient",
    } satisfies Partial<InboxRemoteError>);
  });

  it("rejects invalid JSON and malformed payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("not-json", { status: 200, headers: { "Content-Type": "application/json" } }),
      ),
    );
    await expect(inboxRemote.scope()).rejects.toMatchObject({ kind: "invalid" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ownerId: "", generation: "g" })));
    await expect(inboxRemote.scope()).rejects.toMatchObject({ kind: "invalid" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ receipt: 123 })));
    await expect(inboxRemote.apply(scope, operation)).rejects.toMatchObject({ kind: "invalid" });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ tasks: [{ id: "1" }], cursor: null, more: false })),
    );
    await expect(inboxRemote.pull(scope, null)).rejects.toMatchObject({ kind: "invalid" });
  });
});
