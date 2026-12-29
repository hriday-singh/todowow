import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  InboxScope,
  WorkspaceLabel,
  WorkspaceOperation,
  WorkspaceProjectGrant,
  WorkspaceSnapshotPage,
  WorkspaceTask,
} from "@todowow/shared";
import {
  openWorkspace,
  sortWorkspaceProjects,
  visibleWorkspaceTasks,
  WorkspaceSyncError,
  type LocalWorkspaceProject,
} from "./workspace";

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
          return {} as IDBObjectStore;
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
              if (finished || aborted) return;
              aborted = true;
              finished = true;
              for (const [storeName, rows] of snapshot) {
                stores!.get(storeName)!.rows = rows;
              }
              queueMicrotask(() => {
                tx.onabort?.call(tx, new Event("abort"));
              });
            },
            objectStore(storeName: string) {
              const store = stores!.get(storeName);
              if (!store) throw new Error(`Missing object store: ${storeName}`);

              const track = <T>(fn: () => T): IDBRequest<T> => {
                pendingOps += 1;
                const req = makeRequest(() => {
                  if (aborted) throw new Error("Transaction aborted");
                  return fn();
                });
                const origSuccess = () => {
                  pendingOps -= 1;
                  if (!aborted && !finished && pendingOps === 0) {
                    queueMicrotask(() => {
                      if (!aborted && !finished && pendingOps === 0) {
                        finished = true;
                        tx.oncomplete?.call(tx, new Event("complete"));
                      }
                    });
                  }
                };
                const wrapped = new Proxy(req, {
                  set(target, prop, value) {
                    if (prop === "onsuccess" && typeof value === "function") {
                      (target as unknown as Record<string, unknown>)[prop] = function (
                        this: IDBRequest<T>,
                        ev: Event,
                      ) {
                        value.call(this, ev);
                        origSuccess();
                      };
                      return true;
                    }
                    (target as unknown as Record<string | symbol, unknown>)[prop] = value;
                    return true;
                  },
                });
                return wrapped;
              };

              return {
                get: (key: IDBValidKey) =>
                  track(() => {
                    const value = store.rows.get(String(key));
                    return value === undefined ? undefined : structuredClone(value);
                  }),
                getAll: () =>
                  track(() => [...store.rows.values()].map(value => structuredClone(value))),
                getAllKeys: () => track(() => [...store.rows.keys()]),
                put: (value: unknown) =>
                  track(() => {
                    const key = String((value as Record<string, unknown>)[store.keyPath]);
                    store.rows.set(key, structuredClone(value));
                    return key;
                  }),
                add: (value: unknown) =>
                  track(() => {
                    const key = String((value as Record<string, unknown>)[store.keyPath]);
                    if (store.rows.has(key)) throw new Error(`Duplicate key: ${key}`);
                    store.rows.set(key, structuredClone(value));
                    return key;
                  }),
                delete: (key: IDBValidKey) =>
                  track(() => {
                    store.rows.delete(String(key));
                    return undefined;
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
  } as unknown as IDBFactory;
}

const scope: InboxScope = {
  ownerId: "user-1",
  generation: "gen-1",
};

function makeGrant(overrides: Partial<WorkspaceProjectGrant> = {}): WorkspaceProjectGrant {
  return {
    projectId: "proj-1",
    grantId: "grant-1",
    name: "Roadmap",
    kind: "team",
    ownerId: "user-1",
    parentId: null,
    description: "",
    sortOrder: 1,
    archived: false,
    version: 1,
    openTaskCount: 0,
    ...overrides,
  };
}

function makeProject(overrides: Partial<LocalWorkspaceProject> = {}): LocalWorkspaceProject {
  return {
    ...makeGrant(),
    tasks: [],
    sections: [],
    labels: [],
    loaded: true,
    pending: [],
    drafts: {},
    conflicts: {},
    ...overrides,
  };
}

function makeTask(overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
  return {
    id: "task-1",
    projectId: "proj-1",
    sectionId: null,
    parentId: null,
    sortOrder: 1,
    title: "Initial task",
    titleVersion: 1,
    description: "",
    descriptionVersion: 1,
    priority: 4,
    priorityVersion: 1,
    sectionVersion: 1,
    completed: false,
    completedVersion: 1,
    completedAt: null,
    deleted: false,
    labelIds: [],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("visibleWorkspaceTasks", () => {
  it("projects create, update, setLabels, move, delete, and completed filter", () => {
    const project = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [
        makeTask({ id: "t-1", projectId: "proj-a", title: "Original", labelIds: ["l-old", "l-keep"] }),
        makeTask({ id: "t-2", projectId: "proj-a", title: "Moved task" }),
        makeTask({ id: "t-3", projectId: "proj-a", title: "Deleted task" }),
        makeTask({ id: "t-4", projectId: "proj-a", title: "Already done", completed: true }),
      ],
      pending: [
        {
          id: "op-1",
          kind: "task.create",
          taskId: "t-new",
          projectId: "proj-a",
          title: "New offline task",
          priority: 2,
          labelIds: ["l-new"],
        },
        {
          id: "op-2",
          kind: "task.update",
          taskId: "t-1",
          projectId: "proj-a",
          title: { value: "Updated title", baseVersion: 1 },
          description: { value: "Updated notes", baseVersion: 1 },
          priority: { value: 1, baseVersion: 1 },
          sectionId: { value: "sec-1", baseVersion: 1 },
        },
        {
          id: "op-3",
          kind: "task.setLabels",
          taskId: "t-1",
          projectId: "proj-a",
          addLabelIds: ["l-added"],
          removeLabelIds: ["l-old"],
        },
        {
          id: "op-4",
          kind: "task.move",
          taskId: "t-2",
          fromProjectId: "proj-a",
          toProjectId: "proj-b",
          toGrantId: "grant-b",
        },
        {
          id: "op-5",
          kind: "task.delete",
          taskId: "t-3",
          projectId: "proj-a",
        },
      ],
    });

    const open = visibleWorkspaceTasks(project);
    expect(open.map(task => task.id)).toEqual(["t-1", "t-new"]);
    const updated = open.find(task => task.id === "t-1")!;
    expect(updated.title).toBe("Updated title");
    expect(updated.description).toBe("Updated notes");
    expect(updated.priority).toBe(1);
    expect(updated.sectionId).toBe("sec-1");
    expect(updated.labelIds).toEqual(["l-keep", "l-added"]);

    const withCompleted = visibleWorkspaceTasks(project, true);
    expect(withCompleted.map(task => task.id)).toEqual(["t-1", "t-4", "t-new"]);
  });
});

describe("sortWorkspaceProjects", () => {
  it("always puts Inbox first, then sorts by sortOrder, name, and projectId", () => {
    const sorted = sortWorkspaceProjects([
      makeProject({ projectId: "p-3", grantId: "g-3", name: "Beta", kind: "team", sortOrder: 1 }),
      makeProject({ projectId: "p-inbox", grantId: "g-inbox", name: "Inbox", kind: "inbox", sortOrder: 99 }),
      makeProject({ projectId: "p-2", grantId: "g-2", name: "Alpha", kind: "personal", sortOrder: 1 }),
      makeProject({ projectId: "p-0", grantId: "g-0", name: "Zero", kind: "personal", sortOrder: 0 }),
    ]);

    expect(sorted.map(project => project.projectId)).toEqual(["p-inbox", "p-0", "p-2", "p-3"]);
  });
});

describe("openWorkspace sync", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps offline project.create rows during reconcile and flushes them before child tasks", async () => {
    const inboxGrant = makeGrant({
      projectId: "p-inbox",
      grantId: "g-inbox",
      name: "Inbox",
      kind: "inbox",
      sortOrder: 0,
    });
    const newGrant = makeGrant({
      projectId: "p-new",
      grantId: "g-new",
      name: "Errands",
      kind: "personal",
      sortOrder: 1,
    });

    const callOrder: Array<{ resource: string; body: Record<string, unknown> }> = [];
    let createdOnServer = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        callOrder.push({ resource, body });

        if (resource === "grants") {
          const projects = createdOnServer ? [inboxGrant, newGrant] : [inboxGrant];
          return jsonResponse({ projects, more: false });
        }
        if (resource === "labels") {
          return jsonResponse({ labels: [] });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          if (op.kind === "project.create") createdOnServer = true;
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        if (resource === "snapshot") {
          const target = body.scope as { projectId: string };
          const tasks: WorkspaceTask[] =
            target.projectId === "p-new"
              ? [makeTask({ id: "t-child", projectId: "p-new", title: "Buy milk" })]
              : [];
          const page: WorkspaceSnapshotPage = { tasks, sections: [], labels: [], more: false };
          return jsonResponse(page);
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.enqueueAccountOp(
      {
        id: "op-create-proj",
        kind: "project.create",
        projectId: "p-new",
        grantId: "g-new",
        name: "Errands",
        parentId: null,
      },
      newGrant,
    );
    await store.enqueueProjectOp("g-new", {
      id: "op-create-task",
      kind: "task.create",
      taskId: "t-child",
      projectId: "p-new",
      title: "Buy milk",
    });

    const snapshots: LocalWorkspaceProject[][] = [];
    await store.sync({ kind: "inbox" }, projects => snapshots.push(projects), () => true);

    const opCalls = callOrder.filter(call => call.resource === "operations");
    expect(opCalls).toHaveLength(2);
    expect((opCalls[0].body.operation as WorkspaceOperation).kind).toBe("project.create");
    expect(opCalls[0].body.scope).toEqual(scope);
    expect((opCalls[1].body.operation as WorkspaceOperation).kind).toBe("task.create");
    expect(opCalls[1].body.scope).toEqual({
      ...scope,
      projectId: "p-new",
      grantId: "g-new",
    });

    const finalState = await store.getState();
    const errands = finalState.projects.find(project => project.grantId === "g-new");
    expect(errands).toBeDefined();
    expect(errands?.pending).toEqual([]);
    expect(errands?.tasks.map(task => task.id)).toEqual(["t-child"]);
    expect(snapshots[0].some(project => project.grantId === "g-new")).toBe(true);

    store.close();
  });

  it("retains local draft values on title and deleted conflicts", async () => {
    const projectGrant = makeGrant({ projectId: "p-1", grantId: "g-1", name: "Team" });
    const serverTask = makeTask({
      id: "t-title",
      projectId: "p-1",
      title: "Server title",
      titleVersion: 2,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") return jsonResponse({ projects: [projectGrant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          if (op.id === "op-title") {
            return jsonResponse({ receipt: op.id, outcome: "conflict", conflicts: ["title"] });
          }
          return jsonResponse({ receipt: op.id, outcome: "conflict", conflicts: ["deleted"] });
        }
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [serverTask], sections: [], labels: [], more: false });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    await store.enqueueProjectOp("g-1", {
      id: "op-title",
      kind: "task.update",
      taskId: "t-title",
      projectId: "p-1",
      title: { value: "My local title", baseVersion: 1 },
    });
    await store.enqueueProjectOp("g-1", {
      id: "op-del",
      kind: "task.update",
      taskId: "t-deleted",
      projectId: "p-1",
      title: { value: "Edited before delete", baseVersion: 1 },
      priority: { value: 2, baseVersion: 1 },
    });

    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    const { projects } = await store.getState();
    const project = projects.find(row => row.grantId === "g-1")!;
    expect(project.pending).toEqual([]);
    expect(project.conflicts["t-title"]).toMatchObject({
      fields: ["title"],
      deleted: false,
      localTitle: "My local title",
      titleBaseVersion: 1,
    });
    expect(project.conflicts["t-deleted"]).toMatchObject({
      fields: ["deleted"],
      deleted: true,
      localTitle: "Edited before delete",
      localPriority: 2,
      titleBaseVersion: 1,
      priorityBaseVersion: 1,
    });

    store.close();
  });

  it("purges only revoked grant on 403 revoked and never deletes data on 401, 409, or network errors", async () => {
    const inboxGrant = makeGrant({
      projectId: "p-inbox",
      grantId: "g-inbox",
      name: "Inbox",
      kind: "inbox",
      sortOrder: 0,
    });
    const revokedGrant = makeGrant({
      projectId: "p-revoked",
      grantId: "g-revoked",
      name: "Shared A",
      sortOrder: 1,
    });
    const keptGrant = makeGrant({
      projectId: "p-kept",
      grantId: "g-kept",
      name: "Shared B",
      sortOrder: 2,
    });

    let mode: "seed" | "revoke" | "401" | "409" | "network" = "seed";
    const personalLabels: WorkspaceLabel[] = [
      { id: "lbl-1", name: "Focus", color: "cobalt", projectId: null, archived: false },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;

        if (mode === "401") return jsonResponse({ error: "unauthorized" }, 401);
        if (mode === "409") return jsonResponse({ error: "conflict" }, 409);
        if (mode === "network") throw new TypeError("Offline");

        if (resource === "grants") {
          return jsonResponse({ projects: [inboxGrant, keptGrant, revokedGrant], more: false });
        }
        if (resource === "labels") return jsonResponse({ labels: personalLabels });
        if (resource === "snapshot") {
          const target = body.scope as { grantId: string; projectId: string };
          if (mode === "revoke" && target.grantId === "g-revoked") {
            return jsonResponse({ error: "revoked" }, 403);
          }
          return jsonResponse({
            tasks: [makeTask({ id: `t-${target.grantId}`, projectId: target.projectId })],
            sections: [],
            labels: [],
            more: false,
          });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "label", labelId: "lbl-1" }, () => {}, () => true);

    mode = "401";
    await expect(store.sync({ kind: "inbox" }, () => {}, () => true)).rejects.toMatchObject({
      name: "WorkspaceSyncError",
      message: "session",
    } satisfies Partial<WorkspaceSyncError>);
    expect((await store.getState()).projects).toHaveLength(3);

    mode = "409";
    await expect(store.sync({ kind: "inbox" }, () => {}, () => true)).rejects.toMatchObject({
      name: "WorkspaceSyncError",
      message: "blocked",
    } satisfies Partial<WorkspaceSyncError>);
    expect((await store.getState()).projects).toHaveLength(3);

    mode = "network";
    await expect(store.sync({ kind: "inbox" }, () => {}, () => true)).rejects.toMatchObject({
      name: "WorkspaceSyncError",
      message: "offline",
    } satisfies Partial<WorkspaceSyncError>);
    expect((await store.getState()).projects).toHaveLength(3);

    mode = "revoke";
    await store.sync({ kind: "label", labelId: "lbl-1" }, () => {}, () => true);

    const remaining = (await store.getState()).projects.map(project => project.grantId).sort();
    expect(remaining).toEqual(["g-inbox", "g-kept"]);

    store.close();
  });

  it("reuses the exact operation.id after a lost acknowledgement or failed snapshot", async () => {
    const grant = makeGrant({ projectId: "p-1", grantId: "g-1", name: "Work" });
    const receivedIds: string[] = [];
    let attempt = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") return jsonResponse({ projects: [grant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          receivedIds.push(op.id);
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        if (resource === "snapshot") {
          attempt += 1;
          if (attempt === 2) {
            return jsonResponse({ error: "temporary" }, 503);
          }
          return jsonResponse({
            tasks: attempt > 2 ? [makeTask({ id: "t-retry", projectId: "p-1", title: "Saved" })] : [],
            sections: [],
            labels: [],
            more: false,
          });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    await store.enqueueProjectOp("g-1", {
      id: "fixed-op-id-123",
      kind: "task.create",
      taskId: "t-retry",
      projectId: "p-1",
      title: "Saved",
    });

    await expect(
      store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true),
    ).rejects.toMatchObject({ message: "offline" });

    const afterFail = await store.getState();
    expect(afterFail.projects[0].pending.map(op => op.id)).toEqual(["fixed-op-id-123"]);

    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    const afterRetry = await store.getState();
    expect(afterRetry.projects[0].pending).toEqual([]);
    expect(afterRetry.projects[0].tasks.map(task => task.id)).toEqual(["t-retry"]);
    expect(receivedIds).toEqual(["fixed-op-id-123", "fixed-op-id-123"]);

    store.close();
  });
});
