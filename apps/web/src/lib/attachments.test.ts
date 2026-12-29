import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboxScope } from "@todowow/shared";
import { DEFAULT_ATTACHMENT_LIMIT, type Attachment, type AttachmentTarget } from "./attachment-types";
import {
  AttachmentApiError,
  dbNameForAttachments,
  fetchAttachmentAudience,
  hasQueuedAttachments,
  normalizeAttachmentMimeType,
  openAttachmentQueue,
  syncQueuedAttachments,
} from "./attachments";
import type { LocalWorkspaceProject } from "./workspace";
import { useAttachments, useAttachmentSync } from "@/hooks/use-attachments";

// Deterministic synthetic v4 UUIDs.
const ID = {
  projectA: "11111111-1111-4111-8111-111111111111",
  projectB: "22222222-2222-4222-8222-222222222222",
  grantA1: "33333333-3333-4333-8333-333333333333",
  grantA2: "44444444-4444-4444-8444-444444444444",
  grantB1: "55555555-5555-4555-8555-555555555555",
  taskReviewBrief: "66666666-6666-4666-8666-666666666666",
  taskOther: "77777777-7777-4777-8777-777777777777",
  attachmentSaved1: "88888888-8888-4888-8888-888888888888",
  attachmentSaved2: "99999999-9999-4999-8999-999999999999",
  attachmentDraft1: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  attachmentDraft2: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  attachmentDraft3: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

const SYNTHETIC_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const SYNTHETIC_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const OWNER_SCOPE: InboxScope = { ownerId: "user-owner", generation: "gen-1" };
const OTHER_OWNER_SCOPE: InboxScope = { ownerId: "user-other", generation: "gen-1" };
const NEXT_GEN_SCOPE: InboxScope = { ownerId: "user-owner", generation: "gen-2" };

const REVIEW_BRIEF_TARGET: AttachmentTarget = {
  scope: {
    ownerId: OWNER_SCOPE.ownerId,
    generation: OWNER_SCOPE.generation,
    projectId: ID.projectA,
    grantId: ID.grantA1,
  },
  taskId: ID.taskReviewBrief,
};

const PROJECT_LEVEL_TARGET: AttachmentTarget = {
  scope: REVIEW_BRIEF_TARGET.scope,
  taskId: null,
};

const PROJECT_B_TARGET: AttachmentTarget = {
  scope: {
    ownerId: OWNER_SCOPE.ownerId,
    generation: OWNER_SCOPE.generation,
    projectId: ID.projectB,
    grantId: ID.grantB1,
  },
  taskId: ID.taskOther,
};

function makeProject(
  projectId: string,
  grantId: string,
  name = "Synthetic Project",
): LocalWorkspaceProject {
  return {
    projectId,
    grantId,
    name,
    kind: "restricted",
    ownerId: OWNER_SCOPE.ownerId,
    parentId: null,
    description: "",
    sortOrder: 1,
    archived: false,
    version: 1,
    openTaskCount: 1,
    tasks: [
      {
        id: ID.taskReviewBrief,
        projectId,
        sectionId: null,
        parentId: null,
        parentVersion: 1,
        sortOrder: 1,
        title: "Review brief",
        titleVersion: 1,
        description: "",
        descriptionVersion: 1,
        priority: 4,
        priorityVersion: 1,
        sectionVersion: 1,
        completed: false,
        completedVersion: 1,
        completedAt: null,
        dueDate: null,
        dueTime: null,
        dueTz: null,
        durationMinutes: null,
        deadlineDate: null,
        recurrence: null,
        occurrenceId: null,
        scheduleVersion: 1,
        durationVersion: 1,
        deadlineVersion: 1,
        reminders: [],
        reminderVersion: 1,
        remindersPaused: false,
        deleted: false,
        labelIds: [],
      },
    ],
    sections: [],
    labels: [],
    loaded: true,
    pending: [],
    drafts: {},
    conflicts: {},
  };
}

function makePngFile(name = "brief.png", bytes: Uint8Array = SYNTHETIC_PNG): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], name, { type: "image/png" });
}

function createFakeIndexedDB() {
  const databases = new Map<
    string,
    Map<string, { keyPath: string; rows: Map<string, unknown> }>
  >();

  function makeRequest<T>(executor: () => T): IDBRequest<T> {
    const request = {
      result: undefined as unknown as T,
      error: null as DOMException | null,
      onsuccess: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
      onerror: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
    } as unknown as IDBRequest<T>;
    queueMicrotask(() => {
      try {
        (request as unknown as { result: T }).result = executor();
        request.onsuccess?.call(request, new Event("success"));
      } catch (err) {
        (request as unknown as { error: DOMException }).error =
          err instanceof Error ? (err as unknown as DOMException) : new DOMException(String(err));
        request.onerror?.call(request, new Event("error"));
      }
    });
    return request;
  }

  return {
    databases,
    open(name: string) {
      const request = {
        result: undefined as unknown as IDBDatabase,
        error: null as DOMException | null,
        onsuccess: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
        onerror: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
        onupgradeneeded: null as
          | ((this: IDBOpenDBRequest, ev: IDBVersionChangeEvent) => unknown)
          | null,
      } as unknown as IDBOpenDBRequest;

      let stores = databases.get(name);
      const isNew = !stores;
      if (!stores) {
        stores = new Map();
        databases.set(name, stores);
      }

      const db = {
        objectStoreNames: {
          contains: (storeName: string) => stores!.has(storeName),
        },
        createObjectStore(storeName: string, options?: IDBObjectStoreParameters) {
          const keyPath = typeof options?.keyPath === "string" ? options.keyPath : "id";
          stores!.set(storeName, { keyPath, rows: new Map() });
          return {
            createIndex() {
              return {} as IDBIndex;
            },
          } as unknown as IDBObjectStore;
        },
        onversionchange: null,
        close() {},
        transaction(storeNames: string | string[]) {
          const names = Array.isArray(storeNames) ? storeNames : [storeNames];
          const snapshot = new Map<string, Map<string, unknown>>();
          for (const storeName of names) {
            const store = stores!.get(storeName);
            if (!store) throw new Error(`Missing object store: ${storeName}`);
            snapshot.set(storeName, new Map(store.rows));
          }

          let aborted = false;
          let finished = false;
          let pendingOps = 0;

          const tx = {
            error: null as DOMException | null,
            oncomplete: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            onabort: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            abort() {
              if (finished) return;
              aborted = true;
              finished = true;
              for (const [storeName, backup] of snapshot) {
                stores!.get(storeName)!.rows = backup;
              }
              queueMicrotask(() => tx.onabort?.call(tx, new Event("abort")));
            },
            objectStore(storeName: string) {
              const store = stores!.get(storeName);
              if (!store) throw new Error(`Missing object store: ${storeName}`);
              const run = <T>(fn: () => T) => {
                pendingOps += 1;
                return makeRequest(() => {
                  try {
                    return fn();
                  } finally {
                    pendingOps -= 1;
                    queueMicrotask(() => {
                      if (!finished && !aborted && pendingOps === 0) {
                        finished = true;
                        tx.oncomplete?.call(tx, new Event("complete"));
                      }
                    });
                  }
                });
              };
              return {
                get: (key: IDBValidKey) => run(() => store.rows.get(String(key))),
                getAll: () => run(() => [...store.rows.values()]),
                getAllKeys: () => run(() => [...store.rows.keys()]),
                put: (value: Record<string, unknown>) =>
                  run(() => {
                    const key = String(value[store.keyPath]);
                    store.rows.set(key, value);
                    return key;
                  }),
                add: (value: Record<string, unknown>) =>
                  run(() => {
                    const key = String(value[store.keyPath]);
                    if (store.rows.has(key)) throw new Error("Key already exists");
                    store.rows.set(key, value);
                    return key;
                  }),
                delete: (key: IDBValidKey) =>
                  run(() => {
                    store.rows.delete(String(key));
                  }),
              } as unknown as IDBObjectStore;
            },
          } as unknown as IDBTransaction;
          return tx;
        },
      } as unknown as IDBDatabase;

      queueMicrotask(() => {
        (request as unknown as { result: IDBDatabase }).result = db;
        if (isNew) {
          request.onupgradeneeded?.call(request, new Event("upgradeneeded") as IDBVersionChangeEvent);
        }
        request.onsuccess?.call(request, new Event("success"));
      });
      return request;
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "private, no-store" },
  });
}

function binaryResponse(bytes: Uint8Array, contentType: string, status = 200): Response {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Response(copy, {
    status,
    headers: { "content-type": contentType, "cache-control": "private, no-store" },
  });
}

describe("attachments client data layer and hooks", () => {
  let fakeDb: ReturnType<typeof createFakeIndexedDB>;
  let onlineState: boolean;

  beforeEach(() => {
    fakeDb = createFakeIndexedDB();
    onlineState = true;
    vi.stubGlobal("indexedDB", fakeDb);
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => onlineState,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("isolates queued attachments by account, generation, grant, project, and task", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);
    expect(await hasQueuedAttachments(PROJECT_LEVEL_TARGET)).toBe(false);
    expect(
      await hasQueuedAttachments({
        ...REVIEW_BRIEF_TARGET,
        taskId: ID.taskOther,
      }),
    ).toBe(false);
    expect(
      await hasQueuedAttachments({
        scope: { ...REVIEW_BRIEF_TARGET.scope, grantId: ID.grantA2 },
        taskId: ID.taskReviewBrief,
      }),
    ).toBe(false);
    expect(
      await hasQueuedAttachments({
        scope: { ...REVIEW_BRIEF_TARGET.scope, projectId: ID.projectB },
        taskId: ID.taskReviewBrief,
      }),
    ).toBe(false);
    expect(
      await hasQueuedAttachments({
        scope: { ...OTHER_OWNER_SCOPE, projectId: ID.projectA, grantId: ID.grantA1 },
        taskId: ID.taskReviewBrief,
      }),
    ).toBe(false);
    expect(
      await hasQueuedAttachments({
        scope: { ...NEXT_GEN_SCOPE, projectId: ID.projectA, grantId: ID.grantA1 },
        taskId: ID.taskReviewBrief,
      }),
    ).toBe(false);
  });

  it("normalizes HEIC, PNG, JPEG, and WebP types including extension fallback", () => {
    expect(normalizeAttachmentMimeType({ name: "brief.png", type: "image/png" })).toBe("image/png");
    expect(normalizeAttachmentMimeType({ name: "photo.jpg", type: "image/jpeg" })).toBe("image/jpeg");
    expect(normalizeAttachmentMimeType({ name: "card.webp", type: "image/webp" })).toBe("image/webp");
    expect(normalizeAttachmentMimeType({ name: "phone.HEIC", type: "" })).toBe("image/heic");
    expect(normalizeAttachmentMimeType({ name: "phone.heif", type: "application/octet-stream" })).toBe(
      "image/heif",
    );
    expect(normalizeAttachmentMimeType({ name: "notes.pdf", type: "application/pdf" })).toBeNull();
  });

  it("does not discard queued drafts when active projects are empty during startup", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderHook(() => useAttachmentSync(OWNER_SCOPE, []));
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);
  });

  it("keeps images queued while a new project or task is still local", async () => {
    const project = makeProject(ID.projectA, ID.grantA1);
    project.creating = true;
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), { id: ID.attachmentDraft1 });
    } finally {
      queue.close();
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ projects: [], more: false }))
      .mockResolvedValueOnce(jsonResponse({ projects: [project], more: false }));
    vi.stubGlobal("fetch", fetchMock);
    const options = { projects: [project] };
    expect((await syncQueuedAttachments(OWNER_SCOPE, options)).pending).toBe(1);
    project.creating = false;
    project.pending.push({
      kind: "task.create", id: crypto.randomUUID(), projectId: ID.projectA,
      taskId: ID.taskReviewBrief, title: "Review brief",
    });
    expect((await syncQueuedAttachments(OWNER_SCOPE, options)).pending).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);
  });

  it("queues offline, exposes retry error on transient failure, and replays with the same v4 UUID", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    // Attempt 1: offline
    onlineState = false;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const offlineResult = await syncQueuedAttachments(OWNER_SCOPE);
    expect(offlineResult.pending).toBe(1);
    expect(offlineResult.error?.kind).toBe("offline");
    expect(fetchMock).not.toHaveBeenCalled();

    // Attempt 2: online, grants OK, upload hits 503 transient
    onlineState = true;
    const seenIds: string[] = [];
    let uploadHeader = "";
    let uploadContentType = "";
    let uploadAttempt = 0;

    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA1)],
          more: false,
        });
      }
      if (url === "/api/attachments/upload") {
        uploadAttempt += 1;
        const headers = new Headers(init?.headers);
        uploadHeader = headers.get("x-todowow-upload") ?? "";
        uploadContentType = headers.get("content-type") ?? "";
        const parsed = JSON.parse(decodeURIComponent(uploadHeader)) as {
          id: string;
          name: string;
          taskId: string | null;
          scope: typeof REVIEW_BRIEF_TARGET.scope;
        };
        seenIds.push(parsed.id);
        expect(parsed.name).toBe("brief.png");
        expect(parsed.taskId).toBe(ID.taskReviewBrief);
        expect(parsed.scope).toEqual(REVIEW_BRIEF_TARGET.scope);

        if (uploadAttempt === 1) {
          return jsonResponse({ error: "transient" }, 503);
        }
        const saved: Attachment = {
          id: parsed.id,
          name: parsed.name,
          size: SYNTHETIC_PNG.byteLength,
          type: "image/png",
          canRemove: true,
        };
        return jsonResponse(saved, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const transientResult = await syncQueuedAttachments(OWNER_SCOPE);
    expect(transientResult.uploaded).toBe(0);
    expect(transientResult.pending).toBe(1);
    expect(transientResult.error?.kind).toBe("transient");
    expect(uploadContentType).toBe("application/octet-stream");
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    // Attempt 3: server recovers; same UUID is replayed and draft is removed from queue
    const recoveredResult = await syncQueuedAttachments(OWNER_SCOPE);
    expect(recoveredResult.uploaded).toBe(1);
    expect(recoveredResult.pending).toBe(0);
    expect(recoveredResult.error).toBeNull();
    expect(seenIds).toEqual([ID.attachmentDraft1, ID.attachmentDraft1]);
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
  });

  it("purges revoked drafts before replay even after re-invite with a new grantId, while keeping authorized drafts", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
      await queue.enqueue(PROJECT_B_TARGET, makePngFile("keep.png"), {
        id: ID.attachmentDraft2,
      });
    } finally {
      queue.close();
    }

    const uploadedIds: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/workspace/grants") {
        // Project A is present again, but under a NEW grantId (re-invite).
        // Old grantA1 must still be purged without uploading a single byte.
        return jsonResponse({
          projects: [
            makeProject(ID.projectA, ID.grantA2),
            makeProject(ID.projectB, ID.grantB1),
          ],
          more: false,
        });
      }
      if (url === "/api/attachments/upload") {
        const headers = new Headers(init?.headers);
        const meta = JSON.parse(decodeURIComponent(headers.get("x-todowow-upload") ?? "")) as {
          id: string;
          name: string;
          scope: typeof REVIEW_BRIEF_TARGET.scope;
        };
        uploadedIds.push(meta.id);
        expect(meta.scope.grantId).toBe(ID.grantB1);
        return jsonResponse({
          id: meta.id,
          name: meta.name,
          size: SYNTHETIC_PNG.byteLength,
          type: "image/png",
          canRemove: true,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncQueuedAttachments(OWNER_SCOPE);

    expect(result.purged).toBe(1);
    expect(result.uploaded).toBe(1);
    expect(result.pending).toBe(0);
    expect(uploadedIds).toEqual([ID.attachmentDraft2]);
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    expect(await hasQueuedAttachments(PROJECT_B_TARGET)).toBe(false);
  });

  it("keeps authorized drafts intact when live grant check fails offline or with 401", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn(async () => jsonResponse({ error: "session" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncQueuedAttachments(OWNER_SCOPE);
    expect(result.purged).toBe(0);
    expect(result.pending).toBe(1);
    expect(result.error?.kind).toBe("session");
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);
  });

  it("marks permanent 413/415/404 errors as failed without blocking other drafts", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("corrupt.png"), {
        id: ID.attachmentDraft1,
        createdAt: 1,
      });
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft2,
        createdAt: 2,
      });
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA1)],
          more: false,
        });
      }
      if (url === "/api/attachments/upload") {
        const meta = JSON.parse(
          decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
        ) as { id: string; name: string };
        if (meta.id === ID.attachmentDraft1) {
          return jsonResponse({ error: "invalid image" }, 415);
        }
        return jsonResponse({
          id: meta.id,
          name: meta.name,
          size: SYNTHETIC_PNG.byteLength,
          type: "image/png",
          canRemove: true,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncQueuedAttachments(OWNER_SCOPE);
    expect(result.uploaded).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.pending).toBe(0);

    const reopened = await openAttachmentQueue(OWNER_SCOPE);
    try {
      const remaining = await reopened.listForTarget(REVIEW_BRIEF_TARGET);
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe(ID.attachmentDraft1);
      expect(remaining[0].status).toBe("failed");
      expect(remaining[0].error).toBeTruthy();
    } finally {
      reopened.close();
    }
  });

  it("keeps automatic retry enabled when a permanent error follows a transient one", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1, createdAt: 1,
      });
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("invalid.png"), {
        id: ID.attachmentDraft2, createdAt: 2,
      });
    } finally {
      queue.close();
    }
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(jsonResponse({ projects: [makeProject(ID.projectA, ID.grantA1)], more: false }))
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse({}, 415)));

    const result = await syncQueuedAttachments(OWNER_SCOPE);
    expect(result).toMatchObject({ pending: 1, failed: 1, error: { kind: "transient" } });
  });

  it("purges grant drafts on 403 upload response", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA1)],
          more: false,
        });
      }
      if (url === "/api/attachments/upload") {
        return jsonResponse({ error: "revoked" }, 403);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncQueuedAttachments(OWNER_SCOPE);
    expect(result.purged).toBe(1);
    expect(result.error?.kind).toBe("revoked");
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
  });

  it("fetches audience confirmation only for task targets", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("/api/attachments/audience");
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        scope: REVIEW_BRIEF_TARGET.scope,
        taskId: ID.taskReviewBrief,
        toGrantId: ID.grantB1,
        toProjectId: ID.projectB,
      });
      return jsonResponse({
        count: 1,
        audience: ["alex@example.com"],
        confirmation: "conf-token-1",
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchAttachmentAudience(PROJECT_LEVEL_TARGET, ID.grantB1, ID.projectB),
    ).rejects.toBeInstanceOf(AttachmentApiError);

    const audience = await fetchAttachmentAudience(
      REVIEW_BRIEF_TARGET,
      ID.grantB1,
      ID.projectB,
    );
    expect(audience).toEqual({
      count: 1,
      audience: ["alex@example.com"],
      confirmation: "conf-token-1",
    });
  });

  it("useAttachments handles list pagination, add/offline/retry, on-demand read without durable cache, and remove", async () => {
    const saved1: Attachment = {
      id: ID.attachmentSaved1,
      name: "first.png",
      size: SYNTHETIC_PNG.byteLength,
      type: "image/png",
      canRemove: true,
    };
    const saved2: Attachment = {
      id: ID.attachmentSaved2,
      name: "second.png",
      size: SYNTHETIC_PNG.byteLength,
      type: "image/png",
      canRemove: true,
    };

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA1)],
          more: false,
        });
      }
      if (url === "/api/attachments/list") {
        const body = JSON.parse(String(init?.body)) as { after: string | null };
        if (body.after === null) {
          return jsonResponse({ items: [saved1], after: saved1.id, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        return jsonResponse({ items: [saved2], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
      }
      if (url === "/api/attachments/upload") {
        const meta = JSON.parse(
          decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
        ) as { id: string; name: string };
        return jsonResponse({
          id: meta.id,
          name: meta.name,
          size: SYNTHETIC_PNG.byteLength,
          type: "image/png",
          canRemove: true,
        });
      }
      if (url === "/api/attachments/preview") {
        return binaryResponse(SYNTHETIC_JPEG, "image/jpeg");
      }
      if (url === "/api/attachments/download") {
        return binaryResponse(SYNTHETIC_PNG, "image/png");
      }
      if (url === "/api/attachments/remove") {
        return jsonResponse({ ok: true });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useAttachments(REVIEW_BRIEF_TARGET));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.items).toHaveLength(1);
    });
    expect(result.current.limit).toBe(DEFAULT_ATTACHMENT_LIMIT);
    expect(result.current.loadMore).toBeDefined();

    await act(async () => {
      await result.current.loadMore?.();
    });
    expect(result.current.items.map(i => i.id)).toEqual([saved1.id, saved2.id]);
    expect(result.current.loadMore).toBeUndefined();

    // Validate size boundary and unsupported file rejection before queuing.
    const oversized = new File([new Uint8Array(1)], "huge.png", { type: "image/png" });
    Object.defineProperty(oversized, "size", { value: DEFAULT_ATTACHMENT_LIMIT + 1 });
    await act(async () => {
      await expect(result.current.add(oversized)).rejects.toThrow("byte limit");
    });
    await act(async () => {
      await expect(
        result.current.add(new File(["hello"], "notes.txt", { type: "text/plain" })),
      ).rejects.toThrow("PNG, JPEG, WebP, and HEIC");
    });

    // Offline add persists brief.png as pending.
    onlineState = false;
    await act(async () => {
      await result.current.add(makePngFile("brief.png"));
    });
    const pendingItem = result.current.items.find(item => item.name === "brief.png");
    expect(pendingItem?.status).toBe("pending");
    expect(pendingItem?.error).toContain("offline");
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    // Local read works while queued without calling remote preview/download.
    const callsBeforeLocalRead = fetchMock.mock.calls.length;
    const localBlob = await result.current.read(pendingItem!.id, true);
    expect(localBlob.size).toBe(SYNTHETIC_PNG.byteLength);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeLocalRead);

    // Reconnect and retry explicitly -> becomes saved and leaves IndexedDB.
    onlineState = true;
    await act(async () => {
      await result.current.retry(pendingItem!.id);
    });
    await waitFor(() => {
      expect(result.current.items.find(item => item.id === pendingItem!.id)?.status).toBe("saved");
    });
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);

    // Read preview & original on demand without caching blobs in IndexedDB.
    const previewBlob = await result.current.read(saved1.id, true);
    const originalBlob = await result.current.read(saved1.id, false);
    expect(previewBlob.type).toBe("image/jpeg");
    expect(originalBlob.type).toBe("image/png");
    const dbStores = fakeDb.databases.get(dbNameForAttachments(OWNER_SCOPE));
    expect(dbStores?.get("queue")?.rows.size ?? 0).toBe(0);

    // Remove saved attachment calls remote endpoint and removes item.
    await act(async () => {
      await result.current.remove(saved1.id);
    });
    expect(result.current.items.some(item => item.id === saved1.id)).toBe(false);
  });

  it("useAttachmentSync keeps drafts on empty startup projects, retries on reconnect with panel closed, and purges after re-invite", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA1)],
          more: false,
        });
      }
      if (url === "/api/attachments/upload") {
        const meta = JSON.parse(
          decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
        ) as { id: string; name: string };
        return jsonResponse({
          id: meta.id,
          name: meta.name,
          size: SYNTHETIC_PNG.byteLength,
          type: "image/png",
          canRemove: true,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    // Startup offline with empty projects must NOT discard draft.
    onlineState = false;
    const { rerender } = renderHook(
      ({ projects }: { projects: LocalWorkspaceProject[] }) =>
        useAttachmentSync(OWNER_SCOPE, projects),
      { initialProps: { projects: [] as LocalWorkspaceProject[] } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    // Workspace loads active projects while still offline -> draft remains queued.
    rerender({ projects: [makeProject(ID.projectA, ID.grantA1)] });
    await waitFor(async () => {
      expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Browser reconnects with panel closed -> draft replays automatically.
    onlineState = true;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(async () => {
      expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/attachments/upload",
      expect.objectContaining({ method: "POST" }),
    );

    // Queue another draft under old grantA1, then server revokes grantA1 and re-invites with grantA2.
    const queue2 = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue2.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief-old-grant.png"), {
        id: ID.attachmentDraft3,
      });
    } finally {
      queue2.close();
    }
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/workspace/grants") {
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA2)],
          more: false,
        });
      }
      throw new Error(`Unexpected URL after revocation: ${url}`);
    });
    onlineState = false;
    rerender({ projects: [makeProject(ID.projectA, ID.grantA2)] });
    await act(async () => {
      await Promise.resolve();
    });
    // While still offline, never infer revocation from the local projects list alone.
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    // On reconnect, authoritative server grants purge grantA1 without uploading it.
    onlineState = true;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(async () => {
      expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    });
  });

  it("retry on one project preserves queued files in other authorized projects", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
      await queue.enqueue(PROJECT_B_TARGET, makePngFile("other.png"), {
        id: ID.attachmentDraft2,
      });
    } finally {
      queue.close();
    }

    const uploadedIds: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/workspace/grants") {
          return jsonResponse({
            projects: [
              makeProject(ID.projectA, ID.grantA1),
              makeProject(ID.projectB, ID.grantB1),
            ],
            more: false,
          });
        }
        if (url === "/api/attachments/list") {
          return jsonResponse({ items: [], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        if (url === "/api/attachments/upload") {
          const meta = JSON.parse(
            decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
          ) as { id: string; name: string };
          uploadedIds.push(meta.id);
          return jsonResponse({
            id: meta.id,
            name: meta.name,
            size: SYNTHETIC_PNG.byteLength,
            type: "image/png",
            canRemove: true,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const { result } = renderHook(() => useAttachments(REVIEW_BRIEF_TARGET));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.items).toHaveLength(1);
    });

    await act(async () => {
      await result.current.retry(ID.attachmentDraft1);
    });

    await waitFor(() => {
      expect(result.current.items[0]?.status).toBe("saved");
    });
    expect(uploadedIds).toEqual([ID.attachmentDraft1]);
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    // Project B draft MUST still be preserved!
    expect(await hasQueuedAttachments(PROJECT_B_TARGET)).toBe(true);
  });

  it("checks authoritative server grants on reconnect for failed-only drafts and purges revoked ones", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
      await queue.updateStatus(ID.attachmentDraft1, "failed", "Invalid image");
    } finally {
      queue.close();
    }

    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/workspace/grants") {
        // Re-invited under grantA2; failed draft under grantA1 must be purged.
        return jsonResponse({
          projects: [makeProject(ID.projectA, ID.grantA2)],
          more: false,
        });
      }
      throw new Error(`Should not upload failed-only draft: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    onlineState = false;
    renderHook(() => useAttachmentSync(OWNER_SCOPE, [makeProject(ID.projectA, ID.grantA1)]));
    await act(async () => {
      await Promise.resolve();
    });
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    onlineState = true;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(async () => {
      expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/workspace/grants", expect.anything());
  });

  it("open panel refreshes to saved automatically when background retry succeeds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let uploadAttempts = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/workspace/grants") {
          return jsonResponse({
            projects: [makeProject(ID.projectA, ID.grantA1)],
            more: false,
          });
        }
        if (url === "/api/attachments/list") {
          return jsonResponse({ items: [], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        if (url === "/api/attachments/upload") {
          uploadAttempts += 1;
          const meta = JSON.parse(
            decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
          ) as { id: string; name: string };
          if (uploadAttempts === 1) {
            return jsonResponse({ error: "transient" }, 503);
          }
          return jsonResponse({
            id: meta.id,
            name: meta.name,
            size: SYNTHETIC_PNG.byteLength,
            type: "image/png",
            canRemove: true,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const syncHook = renderHook(() =>
      useAttachmentSync(OWNER_SCOPE, [makeProject(ID.projectA, ID.grantA1)]),
    );
    const panelHook = renderHook(() => useAttachments(REVIEW_BRIEF_TARGET));

    await waitFor(() => {
      expect(panelHook.result.current.loading).toBe(false);
    });

    await act(async () => {
      await panelHook.result.current.add(makePngFile("brief.png"));
    });
    expect(panelHook.result.current.items[0]?.status).toBe("pending");
    expect(panelHook.result.current.error).toContain("temporarily unavailable");

    // Advance retry timer without dispatching online/focus events while panel stays open.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_200);
    });

    await waitFor(() => {
      expect(panelHook.result.current.items[0]?.status).toBe("saved");
      expect(panelHook.result.current.error).toBeNull();
    });
    expect(uploadAttempts).toBe(2);
    expect(syncHook.result.current.pendingCount).toBe(0);
    expect(syncHook.result.current.error).toBeNull();
  });

  it("returns empty controls when target is null", () => {
    const { result } = renderHook(() => useAttachments(null));
    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.limit).toBe(DEFAULT_ATTACHMENT_LIMIT);
    expect(result.current.loadMore).toBeUndefined();
  });

  it("clears previous target items immediately when switching targets", async () => {
    const saved1: Attachment = {
      id: ID.attachmentSaved1,
      name: "brief.png",
      size: SYNTHETIC_PNG.byteLength,
      type: "image/png",
      canRemove: true,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/attachments/list") {
          const body = JSON.parse(String(init?.body)) as { taskId: string | null };
          if (body.taskId === ID.taskReviewBrief) {
            return jsonResponse({ items: [saved1], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
          }
          return jsonResponse({ items: [], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const { result, rerender } = renderHook(
      ({ target }: { target: AttachmentTarget | null }) => useAttachments(target),
      { initialProps: { target: REVIEW_BRIEF_TARGET as AttachmentTarget | null } },
    );

    await waitFor(() => {
      expect(result.current.items).toHaveLength(1);
    });

    rerender({ target: PROJECT_LEVEL_TARGET });
    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.items).toEqual([]);
    });
  });

  it("retries queued draft automatically after panel closes when an upload fails transiently", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let uploadAttempts = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/workspace/grants") {
          return jsonResponse({
            projects: [makeProject(ID.projectA, ID.grantA1)],
            more: false,
          });
        }
        if (url === "/api/attachments/list") {
          return jsonResponse({ items: [], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        if (url === "/api/attachments/upload") {
          uploadAttempts += 1;
          const meta = JSON.parse(
            decodeURIComponent(new Headers(init?.headers).get("x-todowow-upload") ?? ""),
          ) as { id: string; name: string };
          if (uploadAttempts === 1) {
            return jsonResponse({ error: "transient" }, 503);
          }
          return jsonResponse({
            id: meta.id,
            name: meta.name,
            size: SYNTHETIC_PNG.byteLength,
            type: "image/png",
            canRemove: true,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const syncHook = renderHook(() =>
      useAttachmentSync(OWNER_SCOPE, [makeProject(ID.projectA, ID.grantA1)]),
    );
    const panelHook = renderHook(() => useAttachments(REVIEW_BRIEF_TARGET));

    await waitFor(() => {
      expect(panelHook.result.current.loading).toBe(false);
    });

    await act(async () => {
      await panelHook.result.current.add(makePngFile("brief.png"));
    });
    expect(uploadAttempts).toBe(1);
    expect(panelHook.result.current.items[0]?.status).toBe("pending");
    expect(panelHook.result.current.error).toContain("temporarily unavailable");

    // Close the panel while upload is still pending; background sync retries it.
    panelHook.unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_200);
    });

    await waitFor(async () => {
      expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
    });
    expect(uploadAttempts).toBe(2);
    expect(syncHook.result.current.pendingCount).toBe(0);
    expect(syncHook.result.current.error).toBeNull();
  });

  it("distinguishes 403 forbidden from revoked and purges queued uploads when re-invited as viewer", async () => {
    const queue = await openAttachmentQueue(OWNER_SCOPE);
    try {
      await queue.enqueue(REVIEW_BRIEF_TARGET, makePngFile("brief.png"), {
        id: ID.attachmentDraft1,
      });
    } finally {
      queue.close();
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/workspace/grants") {
          return jsonResponse({
            projects: [{ ...makeProject(ID.projectA, ID.grantA1), role: "editor" }],
            more: false,
          });
        }
        if (url === "/api/attachments/list") {
          return jsonResponse({ items: [], after: null, limit: DEFAULT_ATTACHMENT_LIMIT });
        }
        if (url === "/api/attachments/upload") {
          return jsonResponse({ error: "forbidden" }, 403);
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const { result } = renderHook(() => useAttachments(REVIEW_BRIEF_TARGET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.retry(ID.attachmentDraft1);
    });
    // Forbidden must NOT purge the queued draft.
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(true);

    // Re-invited as Viewer with a new grantId -> purge old grant draft.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/workspace/grants") {
          return jsonResponse({
            projects: [{ projectId: ID.projectA, grantId: ID.grantA2, role: "viewer" }],
            more: false,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );
    const syncRes = await syncQueuedAttachments(OWNER_SCOPE);
    expect(syncRes.purged).toBe(1);
    expect(await hasQueuedAttachments(REVIEW_BRIEF_TARGET)).toBe(false);
  });
});
