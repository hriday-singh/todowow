import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeFocusElapsedMs,
  createIdleFocusTimerState,
  pauseFocusTimer,
  startFocusTimer,
  type InboxScope,
  type WorkspaceFocusSession,
  type WorkspaceLabel,
  type WorkspaceOperation,
  type WorkspaceProjectGrant,
  type WorkspaceSnapshotPage,
  type WorkspaceTask,
  type WorkspaceViewPreference,
} from "@todowow/shared";
import {
  buildConflictResolutionOp,
  mergeConflictDraft,
  openWorkspace,
  sortWorkspaceProjects,
  visibleFocusSessions,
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
    parentVersion: 1,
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
        if (resource === "preferences") {
          return jsonResponse({ preferences: [] });
        }
        if (resource === "focus-sessions") {
          return jsonResponse({ sessions: [], more: false });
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
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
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
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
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
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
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

  it("validates 006 scheduling fields on snapshots and retains them", async () => {
    const grant = makeGrant({ projectId: "p-1", grantId: "g-1", name: "Schedule" });
    const scheduledTask = makeTask({
      id: "t-sched",
      projectId: "p-1",
      dueDate: "2026-01-31",
      dueTime: "09:30",
      dueTz: "Asia/Kolkata",
      durationMinutes: 45,
      deadlineDate: "2026-02-10",
      recurrence: { frequency: "monthly", mode: "schedule", interval: 1, anchorDay: 31 },
      occurrenceId: "occ-1",
      scheduleVersion: 2,
      durationVersion: 3,
      deadlineVersion: 4,
      reminders: [
        { id: "rem-1", kind: "relative", offsetMinutes: 15 },
        { id: "rem-2", kind: "fixed", date: "2026-01-31", time: "08:00", timeZone: "Asia/Kolkata" },
      ],
      reminderVersion: 5,
      remindersPaused: true,
    });

    let currentTask: Record<string, unknown> = scheduledTask as unknown as Record<string, unknown>;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const resource = String(input).replace("/api/workspace/", "");
        if (resource === "grants") return jsonResponse({ projects: [grant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [currentTask], sections: [], labels: [], more: false });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    const { projects } = await store.getState();
    expect(projects[0].tasks[0]).toEqual(scheduledTask);

    const invalidCases: Array<[string, Record<string, unknown>]> = [
      ["bad dueDate", { dueDate: "2026-02-30" }],
      ["bad dueTime", { dueTime: "24:00" }],
      ["bad dueTz", { dueTz: "Not/A_Zone" }],
      ["bad durationMinutes", { durationMinutes: 1441 }],
      ["bad deadlineDate", { deadlineDate: "invalid" }],
      ["bad recurrence", { recurrence: { frequency: "hourly", mode: "schedule", interval: 1 } }],
      ["bad occurrenceId", { occurrenceId: "" }],
      ["bad scheduleVersion", { scheduleVersion: 0 }],
      ["bad durationVersion", { durationVersion: 0 }],
      ["bad deadlineVersion", { deadlineVersion: 0 }],
      ["bad reminders", { reminders: [{ id: "bad", kind: "relative", offsetMinutes: -5 }] }],
      ["bad reminderVersion", { reminderVersion: 0 }],
      ["bad remindersPaused", { remindersPaused: "yes" }],
    ];

    for (const [label, patch] of invalidCases) {
      currentTask = { ...scheduledTask, ...patch };
      await expect(
        store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true),
        label,
      ).rejects.toMatchObject({ name: "WorkspaceSyncError", message: "blocked" });
    }

    store.close();
  });

  it("refreshes all non-archived projects for today and upcoming views and handles mid-pagination revoke", async () => {
    const inboxGrant = makeGrant({
      projectId: "p-inbox",
      grantId: "g-inbox",
      name: "Inbox",
      kind: "inbox",
      sortOrder: 0,
    });
    const activeGrant = makeGrant({
      projectId: "p-active",
      grantId: "g-active",
      name: "Active",
      sortOrder: 1,
    });
    const revokedMidGrant = makeGrant({
      projectId: "p-revoked",
      grantId: "g-revoked",
      name: "Revoked",
      sortOrder: 2,
    });
    const archivedGrant = makeGrant({
      projectId: "p-archived",
      grantId: "g-archived",
      name: "Archived",
      archived: true,
      sortOrder: 3,
    });

    const refreshed: string[] = [];
    let midRevoke = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") {
          return jsonResponse({
            projects: [activeGrant, archivedGrant, inboxGrant, revokedMidGrant],
            more: false,
          });
        }
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          const target = body.scope as { grantId: string; projectId: string };
          const after = body.after as string | null;
          refreshed.push(`${target.grantId}:${after ?? "start"}`);
          if (midRevoke && target.grantId === "g-revoked") {
            if (after === null) {
              return jsonResponse({
                tasks: [makeTask({ id: "t-page-1", projectId: target.projectId })],
                sections: [],
                labels: [],
                more: true,
              });
            }
            return jsonResponse({ error: "revoked" }, 403);
          }
          return jsonResponse({ tasks: [], sections: [], labels: [], more: false });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "today" }, () => {}, () => true);
    expect(refreshed).toEqual(["g-inbox:start", "g-active:start", "g-revoked:start"]);

    refreshed.length = 0;
    await store.sync({ kind: "upcoming" }, () => {}, () => true);
    expect(refreshed).toEqual(["g-inbox:start", "g-active:start", "g-revoked:start"]);

    refreshed.length = 0;
    midRevoke = true;
    await store.sync({ kind: "today" }, () => {}, () => true);
    expect(refreshed).toEqual([
      "g-inbox:start",
      "g-active:start",
      "g-revoked:start",
      "g-revoked:t-page-1",
    ]);

    const remaining = (await store.getState()).projects.map(project => project.grantId).sort();
    expect(remaining).toEqual(["g-active", "g-archived", "g-inbox"]);

    store.close();
  });

  it("captures inbox tasks with optional scheduling fields", async () => {
    const inboxGrant = makeGrant({
      projectId: "p-inbox",
      grantId: "g-inbox",
      name: "Inbox",
      kind: "inbox",
      sortOrder: 0,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const resource = String(input).replace("/api/workspace/", "");
        if (resource === "grants") return jsonResponse({ projects: [inboxGrant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [], sections: [], labels: [], more: false });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "inbox" }, () => {}, () => true);

    const { project, taskIds } = await store.captureInbox(
      "g-inbox",
      ["Pay rent"],
      [],
      {
        dueDate: "2026-01-31",
        dueTime: "10:00",
        dueTz: "UTC",
        durationMinutes: 30,
        deadlineDate: "2026-02-05",
        recurrence: { frequency: "monthly", mode: "schedule", interval: 1, anchorDay: 31 },
        reminders: [{ id: "r-1", kind: "relative", offsetMinutes: 10 }],
      },
    );

    expect(taskIds).toHaveLength(1);
    const projected = visibleWorkspaceTasks(project).find(task => task.id === taskIds[0])!;
    expect(projected).toMatchObject({
      dueDate: "2026-01-31",
      dueTime: "10:00",
      dueTz: "UTC",
      durationMinutes: 30,
      deadlineDate: "2026-02-05",
      occurrenceId: `local-${taskIds[0]}`,
      scheduleVersion: 1,
      durationVersion: 1,
      deadlineVersion: 1,
      reminders: [{ id: "r-1", kind: "relative", offsetMinutes: 10 }],
      reminderVersion: 1,
      remindersPaused: false,
    });

    store.close();
  });

  it("retains completed-vs-reschedule and schedule conflicts from sync receipts", async () => {
    const projectGrant = makeGrant({ projectId: "p-1", grantId: "g-1", name: "Team" });
    const serverTask = makeTask({
      id: "t-c34",
      projectId: "p-1",
      title: "Recurring report",
      dueDate: "2026-05-01",
      scheduleVersion: 2,
      completedVersion: 2,
      remindersPaused: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") return jsonResponse({ projects: [projectGrant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          return jsonResponse({
            receipt: op.id,
            outcome: "conflict",
            conflicts: ["completed-vs-reschedule", "schedule"],
          });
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
      id: "op-c34",
      kind: "task.completeOccurrence",
      taskId: "t-c34",
      projectId: "p-1",
      occurrenceId: "occ-1",
      completedOnDate: "2026-05-01",
      expectedScheduleVersion: 1,
    });

    await store.sync({ kind: "project", grantId: "g-1" }, () => {}, () => true);

    const { projects } = await store.getState();
    const conflict = projects[0].conflicts["t-c34"];
    expect(conflict).toMatchObject({
      fields: ["completed-vs-reschedule", "schedule"],
      deleted: false,
      completedVsReschedule: true,
      localCompleted: true,
      scheduleBaseVersion: 1,
    });

    store.close();
  });
});

describe("scheduling optimistic projections", () => {
  it("projects 006 fields for task.create and clears due fields while keeping deadlineDate on C04", () => {
    const project = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [
        makeTask({
          id: "t-c04",
          projectId: "proj-a",
          dueDate: "2026-05-10",
          dueTime: "14:00",
          dueTz: "UTC",
          recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
          occurrenceId: "occ-10",
          deadlineDate: "2026-05-20",
          durationMinutes: 60,
          remindersPaused: true,
        }),
      ],
      pending: [
        {
          id: "op-create-unscheduled",
          kind: "task.create",
          taskId: "t-unsched",
          projectId: "proj-a",
          title: "Unscheduled",
        },
        {
          id: "op-create-scheduled",
          kind: "task.create",
          taskId: "t-sched",
          projectId: "proj-a",
          title: "Scheduled",
          dueDate: "2026-05-01",
          dueTime: "09:00",
          dueTz: "UTC",
          durationMinutes: 30,
          deadlineDate: "2026-05-15",
          recurrence: { frequency: "daily", mode: "schedule", interval: 1 },
          reminders: [{ id: "rem-a", kind: "relative", offsetMinutes: 5 }],
        },
        {
          id: "op-c04",
          kind: "task.update",
          taskId: "t-c04",
          projectId: "proj-a",
          schedule: {
            value: { dueDate: null, dueTime: null, dueTz: null, recurrence: null },
            baseVersion: 1,
          },
          durationMinutes: { value: 90, baseVersion: 1 },
          reminders: { value: [{ id: "rem-b", kind: "fixed", date: "2026-05-19", time: "09:00" }], baseVersion: 1 },
          clearRemindersPaused: true,
        },
      ],
    });

    const tasks = visibleWorkspaceTasks(project);
    expect(tasks.find(t => t.id === "t-unsched")).toMatchObject({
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
    });
    expect(tasks.find(t => t.id === "t-sched")).toMatchObject({
      dueDate: "2026-05-01",
      dueTime: "09:00",
      dueTz: "UTC",
      durationMinutes: 30,
      deadlineDate: "2026-05-15",
      occurrenceId: "local-t-sched",
      reminders: [{ id: "rem-a", kind: "relative", offsetMinutes: 5 }],
      remindersPaused: false,
    });
    expect(tasks.find(t => t.id === "t-c04")).toMatchObject({
      dueDate: null,
      dueTime: null,
      dueTz: null,
      recurrence: null,
      occurrenceId: null,
      deadlineDate: "2026-05-20",
      durationMinutes: 90,
      reminders: [{ id: "rem-b", kind: "fixed", date: "2026-05-19", time: "09:00" }],
      remindersPaused: false,
    });
  });

  it("advances monthly anchor across Jan 31 -> Feb 28 -> Mar 31 (C27), preserves deadlineDate (C03), and completes forever", () => {
    const baseTask = makeTask({
      id: "t-c27",
      projectId: "proj-a",
      dueDate: "2026-01-31",
      deadlineDate: "2026-04-15",
      recurrence: { frequency: "monthly", mode: "schedule", interval: 1, anchorDay: 31 },
      occurrenceId: "occ-jan",
    });

    const step1 = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [baseTask],
      pending: [
        {
          id: "op-1",
          kind: "task.completeOccurrence",
          taskId: "t-c27",
          projectId: "proj-a",
          occurrenceId: "occ-jan",
          completedOnDate: "2026-01-31",
        },
      ],
    });
    const afterJan = visibleWorkspaceTasks(step1)[0];
    expect(afterJan.dueDate).toBe("2026-02-28");
    expect(afterJan.completed).toBe(false);
    expect(afterJan.deadlineDate).toBe("2026-04-15");
    expect(afterJan.recurrence?.anchorDay).toBe(31);

    const step2 = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [baseTask],
      pending: [
        {
          id: "op-1",
          kind: "task.completeOccurrence",
          taskId: "t-c27",
          projectId: "proj-a",
          occurrenceId: "occ-jan",
          completedOnDate: "2026-01-31",
        },
        {
          id: "op-2",
          kind: "task.completeOccurrence",
          taskId: "t-c27",
          projectId: "proj-a",
          occurrenceId: "local-t-c27-2026-02-28",
          completedOnDate: "2026-02-28",
        },
      ],
    });
    const afterFeb = visibleWorkspaceTasks(step2)[0];
    expect(afterFeb.dueDate).toBe("2026-03-31");
    expect(afterFeb.completed).toBe(false);
    expect(afterFeb.deadlineDate).toBe("2026-04-15");

    const foreverProject = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [baseTask],
      pending: [
        {
          id: "op-forever",
          kind: "task.completeOccurrence",
          taskId: "t-c27",
          projectId: "proj-a",
          occurrenceId: "occ-jan",
          completedOnDate: "2026-01-31",
          forever: true,
        },
      ],
    });
    expect(visibleWorkspaceTasks(foreverProject)).toEqual([]);
    const completed = visibleWorkspaceTasks(foreverProject, true)[0];
    expect(completed.completed).toBe(true);
    expect(completed.deadlineDate).toBe("2026-04-15");
  });
});

describe("mergeConflictDraft and buildConflictResolutionOp", () => {
  it("preserves schedule, duration, deadline, reminders, and sticky completedVsReschedule (C34)", () => {
    const first = mergeConflictDraft(
      undefined,
      {
        id: "op-1",
        kind: "task.update",
        taskId: "t-1",
        projectId: "proj-1",
        schedule: {
          value: {
            dueDate: "2026-06-10",
            dueTime: "11:00",
            dueTz: "UTC",
            recurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
          },
          baseVersion: 2,
        },
        durationMinutes: { value: 45, baseVersion: 3 },
        deadlineDate: { value: "2026-06-20", baseVersion: 4 },
        reminders: {
          value: [{ id: "r-1", kind: "relative", offsetMinutes: 15 }],
          baseVersion: 5,
        },
        completed: { value: true, baseVersion: 6 },
      },
      ["completed-vs-reschedule", "durationMinutes", "deadlineDate", "reminders"],
    );

    expect(first).toMatchObject({
      fields: ["completed-vs-reschedule", "durationMinutes", "deadlineDate", "reminders"],
      deleted: false,
      completedVsReschedule: true,
      localCompleted: true,
      completedBaseVersion: 6,
      localDueDate: "2026-06-10",
      localDueTime: "11:00",
      localDueTz: "UTC",
      localRecurrence: { frequency: "weekly", mode: "schedule", interval: 1 },
      scheduleBaseVersion: 2,
      localDurationMinutes: 45,
      durationBaseVersion: 3,
      localDeadlineDate: "2026-06-20",
      deadlineBaseVersion: 4,
      localReminders: [{ id: "r-1", kind: "relative", offsetMinutes: 15 }],
      reminderBaseVersion: 5,
    });

    const second = mergeConflictDraft(
      first,
      {
        id: "op-2",
        kind: "task.update",
        taskId: "t-1",
        projectId: "proj-1",
        title: { value: "Renamed locally", baseVersion: 1 },
      },
      ["title"],
    );

    expect(second?.completedVsReschedule).toBe(true);
    expect(second?.localTitle).toBe("Renamed locally");
    expect(second?.localDueDate).toBe("2026-06-10");
  });

  it("sets clearRemindersPaused on keep-server and use-local resolution when paused or completed-vs-reschedule", () => {
    const project = makeProject({ projectId: "proj-1", kind: "team" });
    const pausedTask = makeTask({
      id: "t-1",
      projectId: "proj-1",
      titleVersion: 3,
      scheduleVersion: 4,
      completedVersion: 5,
      remindersPaused: true,
      dueDate: "2026-06-01",
      dueTime: "09:00",
      dueTz: "UTC",
    });

    const keepPaused = buildConflictResolutionOp(
      project,
      "t-1",
      "keep-server",
      undefined,
      pausedTask,
    );
    expect(keepPaused).toMatchObject({
      kind: "task.update",
      taskId: "t-1",
      projectId: "proj-1",
      clearRemindersPaused: true,
    });

    const keepC34 = buildConflictResolutionOp(
      project,
      "t-1",
      "keep-server",
      { fields: ["completed-vs-reschedule"], deleted: false, completedVsReschedule: true },
      { ...pausedTask, remindersPaused: false },
    );
    expect(keepC34).toMatchObject({
      kind: "task.update",
      taskId: "t-1",
      projectId: "proj-1",
      clearRemindersPaused: true,
    });

    const keepNormal = buildConflictResolutionOp(
      project,
      "t-1",
      "keep-server",
      { fields: ["title"], deleted: false, localTitle: "Mine" },
      { ...pausedTask, remindersPaused: false },
    );
    expect(keepNormal).toBeUndefined();

    const useLocal = buildConflictResolutionOp(
      project,
      "t-1",
      "use-local",
      {
        fields: ["completed-vs-reschedule", "title"],
        deleted: false,
        completedVsReschedule: true,
        localTitle: "Local title",
        localCompleted: true,
        localDueDate: "2026-06-15",
      },
      pausedTask,
    );
    expect(useLocal).toMatchObject({
      kind: "task.update",
      taskId: "t-1",
      projectId: "proj-1",
      title: { value: "Local title", baseVersion: 3 },
      completed: { value: true, baseVersion: 5 },
      schedule: {
        value: {
          dueDate: "2026-06-15",
          dueTime: "09:00",
          dueTz: "UTC",
          recurrence: null,
        },
        baseVersion: 4,
      },
      clearRemindersPaused: true,
    });

    const useLocalClearDue = buildConflictResolutionOp(
      project,
      "t-1",
      "use-local",
      {
        fields: ["schedule"],
        deleted: false,
        localDueDate: null,
      },
      pausedTask,
    );
    expect(useLocalClearDue).toMatchObject({
      kind: "task.update",
      schedule: {
        value: { dueDate: null, dueTime: null, dueTz: null, recurrence: null },
        baseVersion: 4,
      },
      clearRemindersPaused: true,
    });

    const saveAsNew = buildConflictResolutionOp(
      project,
      "t-1",
      "save-as-new",
      {
        fields: ["deleted"],
        deleted: true,
        localTitle: "Saved copy",
        localDueDate: "2026-07-01",
        localDurationMinutes: 25,
        localDeadlineDate: "2026-07-10",
        localReminders: [{ id: "r-new", kind: "relative", offsetMinutes: 30 }],
      },
      undefined,
    );
    expect(saveAsNew).toMatchObject({
      kind: "task.create",
      projectId: "proj-1",
      title: "Saved copy",
      dueDate: "2026-07-01",
      durationMinutes: 25,
      deadlineDate: "2026-07-10",
      reminders: [{ id: "r-new", kind: "relative", offsetMinutes: 30 }],
    });
  });

  it("merges parentId conflicts and includes parentId on use-local while omitting it on save-as-new", () => {
    const merged = mergeConflictDraft(
      undefined,
      {
        id: "op-parent",
        kind: "task.update",
        taskId: "t-child",
        projectId: "proj-1",
        parentId: { value: "t-new-parent", baseVersion: 2 },
      },
      ["parentId"],
    );

    expect(merged).toMatchObject({
      fields: ["parentId"],
      deleted: false,
      localParentId: "t-new-parent",
      parentBaseVersion: 2,
    });

    const project = makeProject({ projectId: "proj-1", kind: "team" });
    const serverTask = makeTask({
      id: "t-child",
      projectId: "proj-1",
      title: "Child task",
      parentId: "t-old-parent",
      parentVersion: 4,
    });

    const useLocal = buildConflictResolutionOp(
      project,
      "t-child",
      "use-local",
      merged,
      serverTask,
    );
    expect(useLocal).toMatchObject({
      kind: "task.update",
      taskId: "t-child",
      projectId: "proj-1",
      parentId: { value: "t-new-parent", baseVersion: 4 },
    });

    const saveAsNew = buildConflictResolutionOp(
      project,
      "t-child",
      "save-as-new",
      {
        fields: ["deleted", "parentId"],
        deleted: true,
        localTitle: "Detached copy",
        localParentId: "t-deleted-parent",
        parentBaseVersion: 2,
      },
      undefined,
    );
    expect(saveAsNew).toMatchObject({
      kind: "task.create",
      projectId: "proj-1",
      title: "Detached copy",
    });
    expect(saveAsNew && "parentId" in saveAsNew ? saveAsNew.parentId : undefined).toBeUndefined();
  });
});

describe("subtasks and view preferences", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("projects 4-level subtask creation with inherited sectionId, reparenting, subtree move, and subtree delete", () => {
    const base = makeProject({
      projectId: "proj-a",
      grantId: "grant-a",
      tasks: [
        makeTask({ id: "t-root", projectId: "proj-a", sectionId: "sec-1", title: "Root" }),
      ],
      pending: [
        {
          id: "op-l2",
          kind: "task.create",
          taskId: "t-l2",
          projectId: "proj-a",
          parentId: "t-root",
          title: "Level 2",
        },
        {
          id: "op-l3",
          kind: "task.create",
          taskId: "t-l3",
          projectId: "proj-a",
          parentId: "t-l2",
          title: "Level 3",
        },
        {
          id: "op-l4",
          kind: "task.create",
          taskId: "t-l4",
          projectId: "proj-a",
          parentId: "t-l3",
          title: "Level 4",
        },
        {
          id: "op-sibling",
          kind: "task.create",
          taskId: "t-sibling",
          projectId: "proj-a",
          sectionId: "sec-2",
          title: "Sibling root",
        },
        {
          id: "op-explicit-null",
          kind: "task.create",
          taskId: "t-explicit-null",
          projectId: "proj-a",
          parentId: "t-root",
          sectionId: null,
          title: "Explicit null section",
        },
      ],
    });

    const created = visibleWorkspaceTasks(base);
    expect(created.find(t => t.id === "t-l2")).toMatchObject({
      parentId: "t-root",
      parentVersion: 1,
      sectionId: "sec-1",
    });
    expect(created.find(t => t.id === "t-l3")).toMatchObject({
      parentId: "t-l2",
      parentVersion: 1,
      sectionId: "sec-1",
    });
    expect(created.find(t => t.id === "t-l4")).toMatchObject({
      parentId: "t-l3",
      parentVersion: 1,
      sectionId: "sec-1",
    });
    expect(created.find(t => t.id === "t-explicit-null")).toMatchObject({
      parentId: "t-root",
      sectionId: null,
    });

    const reparented = makeProject({
      ...base,
      pending: [
        ...base.pending,
        {
          id: "op-reparent",
          kind: "task.update",
          taskId: "t-l3",
          projectId: "proj-a",
          parentId: { value: "t-sibling", baseVersion: 1 },
        },
      ],
    });
    expect(visibleWorkspaceTasks(reparented).find(t => t.id === "t-l3")?.parentId).toBe(
      "t-sibling",
    );

    const moved = makeProject({
      ...reparented,
      pending: [
        ...reparented.pending,
        {
          id: "op-move",
          kind: "task.move",
          taskId: "t-sibling",
          fromProjectId: "proj-a",
          toProjectId: "proj-b",
          toGrantId: "grant-b",
        },
      ],
    });
    expect(visibleWorkspaceTasks(moved).map(t => t.id)).toEqual([
      "t-root",
      "t-l2",
      "t-explicit-null",
    ]);

    const deleted = makeProject({
      ...reparented,
      pending: [
        ...reparented.pending,
        {
          id: "op-delete",
          kind: "task.delete",
          taskId: "t-root",
          projectId: "proj-a",
        },
      ],
    });
    expect(visibleWorkspaceTasks(deleted).map(t => t.id)).toEqual([
      "t-l3",
      "t-l4",
      "t-sibling",
    ]);
  });

  it("moves root and descendants optimistically across projects and adjusts openTaskCount on both", async () => {
    const sourceGrant = makeGrant({
      projectId: "proj-src",
      grantId: "grant-src",
      name: "Source",
      openTaskCount: 3,
      sortOrder: 1,
    });
    const destGrant = makeGrant({
      projectId: "proj-dst",
      grantId: "grant-dst",
      name: "Destination",
      openTaskCount: 1,
      sortOrder: 2,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") {
          return jsonResponse({ projects: [destGrant, sourceGrant], more: false });
        }
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          const target = body.scope as { projectId: string };
          if (target.projectId === "proj-src") {
            return jsonResponse({
              tasks: [
                makeTask({
                  id: "t-child-done",
                  projectId: "proj-src",
                  parentId: "t-root",
                  title: "Done child",
                  completed: true,
                }),
                makeTask({ id: "t-child-open", projectId: "proj-src", parentId: "t-root", title: "Open child" }),
                makeTask({ id: "t-root", projectId: "proj-src", sectionId: "sec-old", title: "Root" }),
                makeTask({ id: "t-stay", projectId: "proj-src", title: "Stay here" }),
              ],
              sections: [],
              labels: [],
              more: false,
            });
          }
          return jsonResponse({
            tasks: [makeTask({ id: "t-existing", projectId: "proj-dst", title: "Existing" })],
            sections: [],
            labels: [],
            more: false,
          });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "today" }, () => {}, () => true);

    const { source, destination } = await store.enqueueProjectOp("grant-src", {
      id: "op-move-tree",
      kind: "task.move",
      taskId: "t-root",
      fromProjectId: "proj-src",
      toProjectId: "proj-dst",
      toGrantId: "grant-dst",
      toSectionId: "sec-new",
    });

    expect(source.openTaskCount).toBe(1);
    expect(visibleWorkspaceTasks(source, true).map(t => t.id)).toEqual(["t-stay"]);

    expect(destination).toBeDefined();
    expect(destination?.openTaskCount).toBe(3);
    expect(destination?.tasks.find(t => t.id === "t-root")).toMatchObject({
      projectId: "proj-dst",
      sectionId: "sec-new",
      parentId: null,
    });
    expect(destination?.tasks.find(t => t.id === "t-child-open")).toMatchObject({
      projectId: "proj-dst",
      sectionId: "sec-new",
      parentId: "t-root",
    });
    expect(destination?.tasks.find(t => t.id === "t-child-done")).toMatchObject({
      projectId: "proj-dst",
      sectionId: "sec-new",
      parentId: "t-root",
      completed: true,
    });

    store.close();
  });

  it("persists view preferences across reopen, deduplicates offline updates, and preserves unsent preferences during sync", async () => {
    const projectId = "11111111-1111-4111-8111-111111111111";
    const projectGrant = makeGrant({
      projectId,
      grantId: "grant-pref",
      name: "Board Project",
    });
    const projectViewKey = `project:${projectId}`;

    let serverPreferences: WorkspaceViewPreference[] = [
      {
        viewKey: "today",
        layout: "calendar",
        groupBy: "priority",
        calendarSpan: "week",
        boardGroupKey: null,
      },
      {
        viewKey: projectViewKey,
        layout: "list",
        groupBy: "section",
        calendarSpan: null,
        boardGroupKey: null,
      },
    ];
    let failOps = true;
    const receivedPrefOps: WorkspaceOperation[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") return jsonResponse({ projects: [projectGrant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: serverPreferences });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [], sections: [], labels: [], more: false });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          if (failOps) return jsonResponse({ error: "offline" }, 503);
          receivedPrefOps.push(op);
          if (op.kind === "view.setPreference") {
            serverPreferences = [
              ...serverPreferences.filter(pref => pref.viewKey !== op.viewKey),
              {
                viewKey: op.viewKey,
                layout: op.layout,
                groupBy: op.groupBy,
                calendarSpan: op.calendarSpan,
                boardGroupKey: op.boardGroupKey,
              },
            ];
          }
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store1 = await openWorkspace(scope);
    const seenDisplays: Array<Record<string, WorkspaceViewPreference>> = [];
    await store1.sync(
      { kind: "project", grantId: "grant-pref" },
      (_projects, _labels, viewPreferences) => {
        seenDisplays.push(viewPreferences);
      },
      () => true,
    );

    expect(seenDisplays[seenDisplays.length - 1]["today"]?.layout).toBe("calendar");
    expect(seenDisplays[seenDisplays.length - 1][projectViewKey]?.layout).toBe("list");

    // Enqueue two offline updates for the same viewKey; only the latest should stay queued.
    await store1.enqueueViewPreference({
      viewKey: projectViewKey,
      layout: "board",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: "section:none",
    });
    await store1.enqueueViewPreference({
      viewKey: projectViewKey,
      layout: "board",
      groupBy: "label",
      calendarSpan: null,
      boardGroupKey: "label:none",
    });

    const beforeReopen = await store1.getState();
    expect(beforeReopen.meta.accountPending).toHaveLength(1);
    expect(beforeReopen.meta.accountPending[0]).toMatchObject({
      kind: "view.setPreference",
      viewKey: projectViewKey,
      layout: "board",
      groupBy: "label",
      boardGroupKey: "label:none",
    });
    store1.close();

    // Reopen and sync while operations still fail; local preference must persist and not be overwritten.
    const store2 = await openWorkspace(scope);
    const reopenedState = await store2.getState();
    expect(reopenedState.meta.viewPreferences[projectViewKey]).toMatchObject({
      layout: "board",
      groupBy: "label",
      boardGroupKey: "label:none",
    });

    await expect(
      store2.sync({ kind: "project", grantId: "grant-pref" }, () => {}, () => true),
    ).rejects.toMatchObject({ message: "offline" });

    const afterFailedSync = await store2.getState();
    expect(afterFailedSync.meta.viewPreferences[projectViewKey]).toMatchObject({
      layout: "board",
      groupBy: "label",
      boardGroupKey: "label:none",
    });
    expect(afterFailedSync.meta.accountPending).toHaveLength(1);

    // Once online, only the deduplicated latest op flushes to the server.
    failOps = false;
    await store2.sync({ kind: "project", grantId: "grant-pref" }, () => {}, () => true);

    expect(receivedPrefOps).toHaveLength(1);
    expect(receivedPrefOps[0]).toMatchObject({
      kind: "view.setPreference",
      viewKey: projectViewKey,
      layout: "board",
      groupBy: "label",
      boardGroupKey: "label:none",
    });
    const afterOnlineSync = await store2.getState();
    expect(afterOnlineSync.meta.accountPending).toEqual([]);
    expect(afterOnlineSync.meta.viewPreferences[projectViewKey]).toMatchObject({
      layout: "board",
      groupBy: "label",
      boardGroupKey: "label:none",
    });

    store2.close();
  });

  it("purges revoked project preferences, shared-label preferences, and pending view ops without touching unrelated keys", async () => {
    const revokedProjectId = "22222222-2222-4222-8222-222222222222";
    const keptProjectId = "33333333-3333-4333-8333-333333333333";
    const revokedLabelId = "44444444-4444-4444-8444-444444444444";
    const keptLabelId = "55555555-5555-4555-8555-555555555555";
    const personalLabelId = "66666666-6666-4666-8666-666666666666";

    const revokedGrant = makeGrant({
      projectId: revokedProjectId,
      grantId: "grant-rev",
      name: "Revoked",
      sortOrder: 1,
    });
    const keptGrant = makeGrant({
      projectId: keptProjectId,
      grantId: "grant-kept",
      name: "Kept",
      sortOrder: 2,
    });

    let revokeInGrants = false;
    let revokeInSnapshot = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") {
          return jsonResponse({
            projects: revokeInGrants ? [keptGrant] : [revokedGrant, keptGrant],
            more: false,
          });
        }
        if (resource === "labels") {
          return jsonResponse({
            labels: [
              { id: personalLabelId, name: "Personal", color: "cobalt", projectId: null, archived: false },
            ],
          });
        }
        if (resource === "preferences") {
          return jsonResponse({
            preferences: [
              {
                viewKey: "today",
                layout: "calendar",
                groupBy: "section",
                calendarSpan: "day",
                boardGroupKey: null,
              },
              {
                viewKey: `label:${personalLabelId}`,
                layout: "board",
                groupBy: "priority",
                calendarSpan: null,
                boardGroupKey: null,
              },
            ],
          });
        }
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          const target = body.scope as { grantId: string; projectId: string };
          if (target.grantId === "grant-rev") {
            if (revokeInSnapshot) return jsonResponse({ error: "revoked" }, 403);
            return jsonResponse({
              tasks: [],
              sections: [],
              labels: [
                {
                  id: revokedLabelId,
                  name: "Shared Revoked",
                  color: "amber",
                  projectId: revokedProjectId,
                  archived: false,
                },
              ],
              more: false,
            });
          }
          return jsonResponse({
            tasks: [],
            sections: [],
            labels: [
              {
                id: keptLabelId,
                name: "Shared Kept",
                color: "emerald",
                projectId: keptProjectId,
                archived: false,
              },
            ],
            more: false,
          });
        }
        if (resource === "operations") {
          return jsonResponse({ error: "offline" }, 503);
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "today" }, () => {}, () => true);

    await store.enqueueViewPreference({
      viewKey: `project:${revokedProjectId}`,
      layout: "board",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
    });
    await store.enqueueViewPreference({
      viewKey: `label:${revokedLabelId}`,
      layout: "calendar",
      groupBy: "section",
      calendarSpan: "month",
      boardGroupKey: null,
    });
    await store.enqueueViewPreference({
      viewKey: `project:${keptProjectId}`,
      layout: "board",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: null,
    });
    await store.enqueueViewPreference({
      viewKey: `label:${keptLabelId}`,
      layout: "list",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
    });

    // Test reconcileGrants revocation path first.
    revokeInGrants = true;
    await expect(
      store.sync({ kind: "today" }, () => {}, () => true),
    ).rejects.toMatchObject({ message: "offline" });

    const afterReconcile = await store.getState();
    expect(afterReconcile.meta.viewPreferences[`project:${revokedProjectId}`]).toBeUndefined();
    expect(afterReconcile.meta.viewPreferences[`label:${revokedLabelId}`]).toBeUndefined();
    expect(afterReconcile.meta.viewPreferences[`project:${keptProjectId}`]).toBeDefined();
    expect(afterReconcile.meta.viewPreferences[`label:${keptLabelId}`]).toBeDefined();
    expect(afterReconcile.meta.viewPreferences[`label:${personalLabelId}`]).toBeDefined();
    expect(afterReconcile.meta.viewPreferences["today"]).toBeDefined();
    expect(
      afterReconcile.meta.accountPending
        .map(op => (op.kind === "view.setPreference" ? op.viewKey : ""))
        .sort(),
    ).toEqual([`label:${keptLabelId}`, `project:${keptProjectId}`]);

    // Also verify removeRevokedGrant path on 403 revoked during snapshot refresh.
    revokeInGrants = false;
    revokeInSnapshot = true;
    await expect(
      store.sync({ kind: "today" }, () => {}, () => true),
    ).rejects.toMatchObject({ message: "offline" });

    const store2 = await openWorkspace(scope);
    revokeInSnapshot = false;
    await expect(store2.sync({ kind: "today" }, () => {}, () => true)).rejects.toMatchObject({
      message: "offline",
    });
    await store2.enqueueViewPreference({
      viewKey: `project:${revokedProjectId}`,
      layout: "board",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
    });
    await store2.enqueueViewPreference({
      viewKey: `label:${revokedLabelId}`,
      layout: "board",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: null,
    });
    revokeInSnapshot = true;
    const displayedAfter403: Array<Record<string, WorkspaceViewPreference>> = [];
    await expect(
      store2.sync(
        { kind: "today" },
        (_projects, _labels, prefs) => {
          displayedAfter403.push(prefs);
        },
        () => true,
      ),
    ).rejects.toMatchObject({ message: "offline" });

    const after403 = await store2.getState();
    expect(after403.meta.viewPreferences[`project:${revokedProjectId}`]).toBeUndefined();
    expect(after403.meta.viewPreferences[`label:${revokedLabelId}`]).toBeUndefined();
    expect(after403.meta.viewPreferences[`project:${keptProjectId}`]).toBeDefined();
    expect(after403.meta.viewPreferences["today"]).toBeDefined();
    expect(
      displayedAfter403[displayedAfter403.length - 1][`project:${revokedProjectId}`],
    ).toBeUndefined();
    expect(
      after403.meta.accountPending.some(
        op =>
          op.kind === "view.setPreference" &&
          (op.viewKey === `project:${revokedProjectId}` || op.viewKey === `label:${revokedLabelId}`),
      ),
    ).toBe(false);

    store.close();
    store2.close();
  });
});

describe("focus sessions, active timer, and tableColumns preferences", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", createFakeIndexedDB());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists activeFocusTimer start and pause timestamps across reopen without drift", async () => {
    const startMs = Date.parse("2026-12-29T10:00:00.000Z");
    const pauseMs = startMs + 123_456;
    const resumeMs = pauseMs + 300_000;
    const checkMs = resumeMs + 40_000;

    const idle = createIdleFocusTimerState(
      { taskId: "task-timer-1", projectId: "proj-timer-1", grantId: "grant-timer-1" },
      startMs,
      { mode: "countdown", presetMinutes: 25 },
    );
    const running = startFocusTimer(idle, startMs);

    const store1 = await openWorkspace(scope);
    await store1.saveActiveFocusTimer(running);
    store1.close();

    const store2 = await openWorkspace(scope);
    const reopenedRunning = (await store2.getState()).meta.activeFocusTimer;
    expect(reopenedRunning).toEqual(running);
    expect(computeFocusElapsedMs(reopenedRunning!, pauseMs)).toBe(123_456);

    const paused = pauseFocusTimer(reopenedRunning!, pauseMs);
    await store2.saveActiveFocusTimer(paused);
    store2.close();

    const store3 = await openWorkspace(scope);
    const reopenedPaused = (await store3.getState()).meta.activeFocusTimer;
    expect(reopenedPaused).toEqual(paused);
    expect(computeFocusElapsedMs(reopenedPaused!, resumeMs)).toBe(123_456);

    const resumed = startFocusTimer(reopenedPaused!, resumeMs);
    await store3.saveActiveFocusTimer(resumed);
    store3.close();

    const store4 = await openWorkspace(scope);
    const reopenedResumed = (await store4.getState()).meta.activeFocusTimer;
    expect(reopenedResumed).toEqual(resumed);
    expect(computeFocusElapsedMs(reopenedResumed!, checkMs)).toBe(163_456);
    store4.close();
  });

  it("queues focus.recordSession until offline task.create succeeds and merges visibleFocusSessions", async () => {
    const projectId = "11111111-1111-4111-8111-111111111111";
    const taskId = "22222222-2222-4222-8222-222222222222";
    const sessionId = "33333333-3333-4333-8333-333333333333";
    const olderSessionId = "44444444-4444-4444-8444-444444444444";
    const grant = makeGrant({
      projectId,
      grantId: "grant-focus",
      name: "Deep Work",
      kind: "personal",
    });

    const callOrder: string[] = [];
    let taskCreated = false;
    let failTaskCreate = true;
    const serverSessions: WorkspaceFocusSession[] = [
      {
        id: olderSessionId,
        taskId: null,
        projectId: null,
        mode: "stopwatch",
        startedAt: "2026-12-28T08:00:00.000Z",
        completedAt: "2026-12-28T08:15:00.000Z",
        durationSeconds: 900,
        plannedSeconds: null,
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") return jsonResponse({ projects: [grant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") {
          const ordered = [...serverSessions].sort((a, b) => a.id.localeCompare(b.id));
          return jsonResponse({ sessions: ordered, more: false });
        }
        if (resource === "snapshot") {
          return jsonResponse({
            tasks: taskCreated ? [makeTask({ id: taskId, projectId, title: "Write spec" })] : [],
            sections: [],
            labels: [],
            more: false,
          });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          callOrder.push(op.kind);
          if (op.kind === "task.create") {
            if (failTaskCreate) return jsonResponse({ error: "offline" }, 503);
            taskCreated = true;
            return jsonResponse({ receipt: op.id, outcome: "applied" });
          }
          if (op.kind === "focus.recordSession") {
            serverSessions.push({
              id: op.sessionId,
              taskId: op.taskId,
              projectId: op.projectId,
              mode: op.mode,
              startedAt: op.startedAt,
              completedAt: op.completedAt,
              durationSeconds: op.durationSeconds,
              plannedSeconds: op.plannedSeconds,
            });
            return jsonResponse({ receipt: op.id, outcome: "applied" });
          }
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "project", grantId: "grant-focus" }, () => {}, () => true);

    await store.enqueueProjectOp("grant-focus", {
      id: "op-task-create-focus",
      kind: "task.create",
      taskId,
      projectId,
      title: "Write spec",
    });

    await store.enqueueFocusSession(
      "grant-focus",
      {
        id: "op-focus-record",
        kind: "focus.recordSession",
        sessionId,
        taskId,
        projectId,
        mode: "countdown",
        startedAt: "2026-12-29T09:00:00.000Z",
        completedAt: "2026-12-29T09:25:00.000Z",
        durationSeconds: 1500,
        plannedSeconds: 1500,
      },
      null,
    );

    const localMeta = (await store.getState()).meta;
    expect(localMeta.focusPending).toHaveLength(1);
    expect(visibleFocusSessions(localMeta).map(session => session.id)).toEqual([
      sessionId,
      olderSessionId,
    ]);

    // While task.create fails, focus.recordSession must remain queued and must not be sent.
    await expect(
      store.sync({ kind: "project", grantId: "grant-focus" }, () => {}, () => true),
    ).rejects.toMatchObject({ message: "offline" });
    expect(callOrder).toEqual(["task.create"]);
    expect((await store.getState()).meta.focusPending).toHaveLength(1);

    // Once task.create succeeds, focus.recordSession sends right after it.
    failTaskCreate = false;
    callOrder.length = 0;
    const displayedSessions: WorkspaceFocusSession[][] = [];
    await store.sync(
      { kind: "project", grantId: "grant-focus" },
      (_projects, _labels, _prefs, sessions) => {
        if (sessions) displayedSessions.push(sessions);
      },
      () => true,
    );

    expect(callOrder).toEqual(["task.create", "focus.recordSession"]);
    const finalMeta = (await store.getState()).meta;
    expect(finalMeta.focusPending).toEqual([]);
    expect(finalMeta.focusSessions.map(session => session.id)).toEqual([sessionId, olderSessionId]);
    expect(displayedSessions[displayedSessions.length - 1].map(session => session.id)).toEqual([
      sessionId,
      olderSessionId,
    ]);

    store.close();
  });

  it("clears activeFocusTimer, purges focusPending, and unlinks matching focusSessions on revocation without affecting unrelated state", async () => {
    const revokedProjectId = "11111111-1111-4111-8111-111111111111";
    const personalProjectId = "22222222-2222-4222-8222-222222222222";
    const revokedTaskId = "33333333-3333-4333-8333-333333333333";
    const personalTaskId = "44444444-4444-4444-8444-444444444444";
    const revokedSessionId = "55555555-5555-4555-8555-555555555555";
    const personalSessionId = "66666666-6666-4666-8666-666666666666";
    const revokedPendingSessionId = "77777777-7777-4777-8777-777777777777";
    const personalPendingSessionId = "88888888-8888-4888-8888-888888888888";

    const revokedGrant = makeGrant({
      projectId: revokedProjectId,
      grantId: "grant-revoked-focus",
      name: "Shared Team",
      kind: "team",
      sortOrder: 1,
    });
    const personalGrant = makeGrant({
      projectId: personalProjectId,
      grantId: "grant-personal-focus",
      name: "Personal",
      kind: "personal",
      sortOrder: 2,
    });

    const serverSessions: WorkspaceFocusSession[] = [
      {
        id: revokedSessionId,
        taskId: revokedTaskId,
        projectId: revokedProjectId,
        mode: "countdown",
        startedAt: "2026-12-29T07:00:00.000Z",
        completedAt: "2026-12-29T07:25:00.000Z",
        durationSeconds: 1500,
        plannedSeconds: 1500,
      },
      {
        id: personalSessionId,
        taskId: personalTaskId,
        projectId: personalProjectId,
        mode: "stopwatch",
        startedAt: "2026-12-29T08:00:00.000Z",
        completedAt: "2026-12-29T08:10:00.000Z",
        durationSeconds: 600,
        plannedSeconds: null,
      },
    ];

    let revokeInGrants = false;
    let failFocusOps = false;
    let revokeOnFocusOp = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") {
          return jsonResponse({
            projects: revokeInGrants ? [personalGrant] : [revokedGrant, personalGrant],
            more: false,
          });
        }
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") {
          if (failFocusOps || revokeOnFocusOp) return jsonResponse({ error: "offline" }, 503);
          return jsonResponse({ sessions: serverSessions, more: false });
        }
        if (resource === "snapshot") {
          const target = body.scope as { grantId: string; projectId: string };
          if (target.grantId === "grant-revoked-focus") {
            return jsonResponse({
              tasks: [makeTask({ id: revokedTaskId, projectId: revokedProjectId })],
              sections: [],
              labels: [],
              more: false,
            });
          }
          return jsonResponse({
            tasks: [makeTask({ id: personalTaskId, projectId: personalProjectId })],
            sections: [],
            labels: [],
            more: false,
          });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          const target = body.scope as { grantId?: string };
          if (revokeOnFocusOp && target.grantId === "grant-revoked-focus") {
            return jsonResponse({ error: "revoked" }, 403);
          }
          if (failFocusOps) return jsonResponse({ error: "offline" }, 503);
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "today" }, () => {}, () => true);

    const revokedTimer = createIdleFocusTimerState(
      { taskId: revokedTaskId, projectId: revokedProjectId, grantId: "grant-revoked-focus" },
      1000,
    );
    await store.enqueueFocusSession(
      "grant-revoked-focus",
      {
        id: "op-rev-focus",
        kind: "focus.recordSession",
        sessionId: revokedPendingSessionId,
        taskId: revokedTaskId,
        projectId: revokedProjectId,
        mode: "countdown",
        startedAt: "2026-12-29T09:00:00.000Z",
        completedAt: "2026-12-29T09:15:00.000Z",
        durationSeconds: 900,
        plannedSeconds: 900,
      },
      revokedTimer,
    );

    const personalTimer = createIdleFocusTimerState(
      { taskId: personalTaskId, projectId: personalProjectId, grantId: "grant-personal-focus" },
      2000,
    );
    await store.enqueueFocusSession(
      "grant-personal-focus",
      {
        id: "op-pers-focus",
        kind: "focus.recordSession",
        sessionId: personalPendingSessionId,
        taskId: personalTaskId,
        projectId: personalProjectId,
        mode: "countdown",
        startedAt: "2026-12-29T09:30:00.000Z",
        completedAt: "2026-12-29T09:45:00.000Z",
        durationSeconds: 900,
        plannedSeconds: 900,
      },
      revokedTimer,
    );

    // Path A: reconcileGrants removes the revoked grant.
    revokeInGrants = true;
    failFocusOps = true;
    await expect(store.sync({ kind: "today" }, () => {}, () => true)).rejects.toMatchObject({
      message: "offline",
    });

    const afterReconcile = (await store.getState()).meta;
    expect(afterReconcile.activeFocusTimer).toBeNull();
    expect(afterReconcile.focusPending.map(entry => entry.operation.sessionId)).toEqual([
      personalPendingSessionId,
    ]);
    expect(afterReconcile.focusSessions.find(s => s.id === revokedSessionId)).toMatchObject({
      taskId: null,
      projectId: null,
    });
    expect(afterReconcile.focusSessions.find(s => s.id === personalSessionId)).toMatchObject({
      taskId: personalTaskId,
      projectId: personalProjectId,
    });

    // Re-seed revoked project and verify unrelated activeFocusTimer survives revocation.
    revokeInGrants = false;
    failFocusOps = false;
    await store.sync({ kind: "today" }, () => {}, () => true);
    await store.enqueueFocusSession(
      "grant-revoked-focus",
      {
        id: "op-rev-focus-2",
        kind: "focus.recordSession",
        sessionId: revokedPendingSessionId,
        taskId: revokedTaskId,
        projectId: revokedProjectId,
        mode: "countdown",
        startedAt: "2026-12-29T10:00:00.000Z",
        completedAt: "2026-12-29T10:15:00.000Z",
        durationSeconds: 900,
        plannedSeconds: 900,
      },
      personalTimer,
    );

    // Path B: 403 revoked returned during focus.recordSession upload.
    revokeOnFocusOp = true;
    const displayedTimers: Array<unknown> = [];
    await expect(
      store.sync(
        { kind: "today" },
        (_projects, _labels, _prefs, _sessions, timer) => {
          displayedTimers.push(timer);
        },
        () => true,
      ),
    ).rejects.toMatchObject({ message: "offline" });

    const after403 = (await store.getState()).meta;
    expect(after403.activeFocusTimer).toEqual(personalTimer);
    expect(after403.focusPending).toEqual([]);
    expect(after403.focusSessions.find(s => s.id === revokedSessionId)).toMatchObject({
      taskId: null,
      projectId: null,
    });
    expect(after403.focusSessions.find(s => s.id === personalSessionId)).toMatchObject({
      taskId: personalTaskId,
      projectId: personalProjectId,
    });
    expect(displayedTimers[displayedTimers.length - 1]).toEqual(personalTimer);

    store.close();
  });

  it("persists tableColumns view preferences across reopen, syncs, and purges on revocation", async () => {
    const revokedProjectId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const keptProjectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const revokedGrant = makeGrant({
      projectId: revokedProjectId,
      grantId: "grant-table-rev",
      name: "Revoked Table",
      sortOrder: 1,
    });
    const keptGrant = makeGrant({
      projectId: keptProjectId,
      grantId: "grant-table-kept",
      name: "Kept Table",
      sortOrder: 2,
    });

    let serverPreferences: WorkspaceViewPreference[] = [];
    let revokeInGrants = false;
    let failOps = true;
    const sentPrefOps: WorkspaceOperation[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const resource = String(input).replace("/api/workspace/", "");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (resource === "grants") {
          return jsonResponse({
            projects: revokeInGrants ? [keptGrant] : [revokedGrant, keptGrant],
            more: false,
          });
        }
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: serverPreferences });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [], sections: [], labels: [], more: false });
        }
        if (resource === "operations") {
          const op = body.operation as WorkspaceOperation;
          if (failOps) return jsonResponse({ error: "offline" }, 503);
          sentPrefOps.push(op);
          if (op.kind === "view.setPreference") {
            serverPreferences = [
              ...serverPreferences.filter(pref => pref.viewKey !== op.viewKey),
              {
                viewKey: op.viewKey,
                layout: op.layout,
                groupBy: op.groupBy,
                calendarSpan: op.calendarSpan,
                boardGroupKey: op.boardGroupKey,
                ...(op.tableColumns !== undefined ? { tableColumns: op.tableColumns } : {}),
              },
            ];
          }
          return jsonResponse({ receipt: op.id, outcome: "applied" });
        }
        throw new Error(`Unexpected resource: ${resource}`);
      }),
    );

    const store1 = await openWorkspace(scope);
    await store1.sync({ kind: "today" }, () => {}, () => true);

    await store1.enqueueViewPreference({
      viewKey: `project:${keptProjectId}`,
      layout: "table",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
      tableColumns: ["due", "duration", "priority"],
    });
    await store1.enqueueViewPreference({
      viewKey: `project:${revokedProjectId}`,
      layout: "table",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: null,
      tableColumns: ["due", "deadline"],
    });
    store1.close();

    const store2 = await openWorkspace(scope);
    const reopened = await store2.getState();
    expect(reopened.meta.viewPreferences[`project:${keptProjectId}`]?.tableColumns).toEqual([
      "due",
      "duration",
      "priority",
    ]);
    expect(reopened.meta.viewPreferences[`project:${revokedProjectId}`]?.tableColumns).toEqual([
      "due",
      "deadline",
    ]);

    // Syncing an update that omits tableColumns preserves the existing tableColumns locally.
    await store2.enqueueViewPreference({
      viewKey: `project:${keptProjectId}`,
      layout: "board",
      groupBy: "priority",
      calendarSpan: null,
      boardGroupKey: null,
    });
    expect(
      (await store2.getState()).meta.viewPreferences[`project:${keptProjectId}`]?.tableColumns,
    ).toEqual(["due", "duration", "priority"]);

    // Restore explicit tableColumns and revoke the other project.
    await store2.enqueueViewPreference({
      viewKey: `project:${keptProjectId}`,
      layout: "table",
      groupBy: "section",
      calendarSpan: null,
      boardGroupKey: null,
      tableColumns: ["due", "labels"],
    });
    revokeInGrants = true;
    failOps = false;
    await store2.sync({ kind: "today" }, () => {}, () => true);

    expect(sentPrefOps).toHaveLength(1);
    expect(sentPrefOps[0]).toMatchObject({
      kind: "view.setPreference",
      viewKey: `project:${keptProjectId}`,
      layout: "table",
      tableColumns: ["due", "labels"],
    });
    const afterSync = await store2.getState();
    expect(afterSync.meta.viewPreferences[`project:${revokedProjectId}`]).toBeUndefined();
    expect(afterSync.meta.viewPreferences[`project:${keptProjectId}`]?.tableColumns).toEqual([
      "due",
      "labels",
    ]);

    store2.close();
  });

  it("marks viewer tasks as readOnly and accepts soft-deleted tasks with URLs in restricted snapshots", async () => {
    const restrictedGrant = makeGrant({
      projectId: "proj-shared",
      grantId: "grant-viewer",
      kind: "restricted",
      role: "viewer",
      name: "Shared Viewer",
      openTaskCount: 1,
    });
    const openTask = makeTask({
      id: "t-open",
      projectId: "proj-shared",
      title: "Shared note",
    });
    const deletedWithUrl = makeTask({
      id: "t-deleted-url",
      projectId: "proj-shared",
      title: "Old https://example.test/deleted",
      deleted: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const resource = String(input).replace("/api/workspace/", "");
        if (resource === "grants") return jsonResponse({ projects: [restrictedGrant], more: false });
        if (resource === "labels") return jsonResponse({ labels: [] });
        if (resource === "preferences") return jsonResponse({ preferences: [] });
        if (resource === "focus-sessions") return jsonResponse({ sessions: [], more: false });
        if (resource === "snapshot") {
          return jsonResponse({ tasks: [deletedWithUrl, openTask], sections: [], labels: [], more: false });
        }
        throw new Error("Unexpected " + resource);
      }),
    );

    const store = await openWorkspace(scope);
    await store.sync({ kind: "project", grantId: "grant-viewer" }, () => {}, () => true);
    const state = await store.getState();
    const project = state.projects.find(p => p.grantId === "grant-viewer")!;
    expect(project.role).toBe("viewer");
    const visible = visibleWorkspaceTasks(project);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.readOnly).toBe(true);
    store.close();
  });
});
