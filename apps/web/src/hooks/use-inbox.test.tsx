import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboxOperation, InboxPage, InboxScope, InboxTask } from "@todowow/shared";
import type { InboxRemote } from "@/lib/inbox";
import { InboxRemoteError } from "@/lib/inbox-remote";
import { useInbox, type InboxStore } from "./use-inbox";

const { openInboxMock, remoteMock } = vi.hoisted(() => ({
  openInboxMock: vi.fn(),
  remoteMock: {
    scope: vi.fn(),
    apply: vi.fn(),
    pull: vi.fn(),
  } satisfies InboxRemote,
}));

vi.mock("@/lib/inbox", () => ({
  openInbox: openInboxMock,
}));

vi.mock("@/lib/inbox-remote", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/inbox-remote")>();
  return {
    ...actual,
    inboxRemote: remoteMock,
  };
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeTasks(count: number, completed: boolean, prefix: string): InboxTask[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${String(index).padStart(4, "0")}`,
    text: `Task ${prefix} ${index}`,
    completed,
  }));
}

function createFakeStore(initialTasks: InboxTask[] = [], onSync?: (remote: InboxRemote) => Promise<void>) {
  const tasks = new Map(initialTasks.map((task) => [task.id, task]));
  const close = vi.fn();
  const list = vi.fn(async (after?: string) => {
    const sorted = [...tasks.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const filtered = after ? sorted.filter((task) => task.id > after) : sorted;
    return filtered.slice(0, 50);
  });
  const sync = vi.fn(async (remote: InboxRemote) => {
    if (onSync) {
      await onSync(remote);
      return;
    }
    const current = await remote.scope();
    if (current.ownerId !== scope.ownerId || current.generation !== scope.generation) {
      throw new Error("Inbox changed");
    }
  });
  const create = vi.fn(async (text: string): Promise<InboxTask> => {
    const task: InboxTask = {
      id: `z-new-${String(tasks.size).padStart(4, "0")}`,
      text,
      completed: false,
    };
    tasks.set(task.id, task);
    return task;
  });
  const complete = vi.fn(async (id: string) => {
    const existing = tasks.get(id);
    if (existing) tasks.set(id, { ...existing, completed: true });
  });

  const store: InboxStore = { create, complete, list, sync, close, draft: vi.fn(), saveDraft: vi.fn(), capture: vi.fn() };
  return { store, tasks, create, complete, list, sync, close };
}

const scope: InboxScope = {
  ownerId: "owner-synthetic",
  generation: "gen-1",
};

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value,
  });
}

function setVisibility(value: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  setOnline(true);
  setVisibility("visible");
  openInboxMock.mockReset();
  remoteMock.scope.mockReset().mockResolvedValue(scope);
  remoteMock.apply.mockReset();
  remoteMock.pull.mockReset().mockResolvedValue({ tasks: [], cursor: null, more: false } satisfies InboxPage);
});

afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
  setVisibility("visible");
});

describe("useInbox", () => {
  it("paginates active tasks in groups of 50 across completed items and keeps expanded limit", async () => {
    const initial = [
      ...makeTasks(60, true, "a-done"),
      ...makeTasks(60, false, "b-open"),
    ];
    const fake = createFakeStore(initial);
    openInboxMock.mockResolvedValue(fake.store);

    const { result, unmount } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.store).toBe(fake.store);
    expect(result.current.status).toBe("synced");
    expect(result.current.tasks).toHaveLength(50);
    expect(result.current.tasks.every((task) => !task.completed)).toBe(true);
    expect(result.current.more).toBe(true);

    await act(async () => {
      result.current.loadMore();
      await flushMicrotasks();
    });

    expect(result.current.tasks).toHaveLength(60);
    expect(result.current.more).toBe(false);

    // Adding a task and calling changed() keeps the expanded page size of 100.
    await act(async () => {
      await fake.create("Fresh active task");
      result.current.changed();
      await flushMicrotasks();
    });

    expect(result.current.tasks).toHaveLength(61);
    unmount();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("reports local-error when openInbox fails and retries on retry()", async () => {
    const fake = createFakeStore();
    openInboxMock.mockRejectedValueOnce(new Error("IndexedDB unavailable"));
    openInboxMock.mockResolvedValueOnce(fake.store);

    const { result } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.store).toBeNull();
    expect(result.current.status).toBe("local-error");
    expect(remoteMock.scope).not.toHaveBeenCalled();

    await act(async () => {
      result.current.retry();
      await flushMicrotasks();
    });

    expect(result.current.store).toBe(fake.store);
    expect(result.current.status).toBe("synced");
  });

  it("serializes sync and coalesces changed() calls while syncing", async () => {
    const firstGate = deferred<InboxScope>();
    const secondGate = deferred<InboxScope>();
    let callCount = 0;

    remoteMock.scope.mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return firstGate.promise;
      if (callCount === 2) return secondGate.promise;
      return Promise.resolve(scope);
    });

    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.status).toBe("syncing");
    expect(fake.sync).toHaveBeenCalledTimes(1);

    await act(async () => {
      await fake.create("Task one");
      result.current.changed();
      await fake.create("Task two");
      result.current.changed();
      await flushMicrotasks();
    });

    // Still only one sync in flight, while local tasks update immediately.
    expect(fake.sync).toHaveBeenCalledTimes(1);
    expect(result.current.tasks).toHaveLength(2);

    await act(async () => {
      firstGate.resolve(scope);
      await flushMicrotasks();
    });

    // Coalesced into a single follow-up sync.
    expect(fake.sync).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("syncing");

    await act(async () => {
      secondGate.resolve(scope);
      await flushMicrotasks();
    });

    expect(fake.sync).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("synced");
  });

  it("stops sync without replay when scope check mismatches", async () => {
    const onSignedOut = vi.fn();
    remoteMock.scope.mockResolvedValue({ ownerId: scope.ownerId, generation: "gen-2" });
    const fake = createFakeStore([], async (remote) => {
      const current = await remote.scope();
      if (current.ownerId !== scope.ownerId || current.generation !== scope.generation) {
        throw new Error("Inbox changed");
      }
      await remote.apply(scope, {
        id: "11111111-1111-4111-8111-111111111111",
        taskId: "22222222-2222-4222-8222-222222222222",
        kind: "create",
        text: "Should never replay",
      } satisfies InboxOperation);
    });
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, onSignedOut));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.status).toBe("blocked");
    expect(onSignedOut).not.toHaveBeenCalled();
    expect(remoteMock.apply).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });

    expect(fake.sync).toHaveBeenCalledTimes(1);
  });

  it("calls onSignedOut once and blocks sync on HTTP 401/403", async () => {
    const onSignedOut = vi.fn();
    remoteMock.scope.mockRejectedValue(new InboxRemoteError("auth", "Sign in required", 401));
    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, onSignedOut));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.status).toBe("blocked");
    expect(onSignedOut).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.changed();
      window.dispatchEvent(new Event("focus"));
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(fake.sync).toHaveBeenCalledTimes(1);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });

  it("blocks on HTTP 409 without signing out and keeps local updates visible", async () => {
    const onSignedOut = vi.fn();
    remoteMock.scope.mockRejectedValueOnce(new InboxRemoteError("blocked", "Conflict", 409));
    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, onSignedOut));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.status).toBe("blocked");
    expect(onSignedOut).not.toHaveBeenCalled();

    await act(async () => {
      await fake.create("Local draft saved while blocked");
      result.current.changed();
      await flushMicrotasks();
    });

    expect(result.current.tasks).toHaveLength(1);
    expect(fake.sync).toHaveBeenCalledTimes(1);

    remoteMock.scope.mockResolvedValueOnce(scope);
    await act(async () => {
      result.current.retry();
      await flushMicrotasks();
    });

    expect(fake.sync).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("synced");
  });

  it("backs off transient errors and recovers on retry/periodic/online", async () => {
    remoteMock.scope
      .mockRejectedValueOnce(new InboxRemoteError("transient", "Down", 503))
      .mockRejectedValueOnce(new InboxRemoteError("transient", "Down", 503))
      .mockResolvedValue(scope);

    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.status).toBe("offline");
    expect(fake.sync).toHaveBeenCalledTimes(1);

    // First backoff: 1s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
    });
    expect(fake.sync).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("offline");

    // Second backoff: 2s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_999);
    });
    expect(fake.sync).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(3);
    expect(result.current.status).toBe("synced");
  });

  it("responds to offline, online, focus, visibilitychange and periodic checks", async () => {
    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { result } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(1);

    // Periodic check at 30s while visible.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(2);

    // Hidden tabs pause periodic polling and resume on visibilitychange.
    await act(async () => {
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fake.sync).toHaveBeenCalledTimes(2);

    await act(async () => {
      setVisibility("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(3);

    // Focus triggers sync.
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(4);

    // Offline pauses sync until online fires.
    await act(async () => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
      await flushMicrotasks();
    });
    expect(result.current.status).toBe("offline");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fake.sync).toHaveBeenCalledTimes(4);

    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
      await flushMicrotasks();
    });
    expect(fake.sync).toHaveBeenCalledTimes(5);
    expect(result.current.status).toBe("synced");
  });

  it("cancels further sync calls and closes store cleanly after unmount", async () => {
    const scopeGate = deferred<InboxScope>();
    remoteMock.scope.mockReturnValue(scopeGate.promise);
    const fake = createFakeStore([], async (remote) => {
      await remote.scope();
      await remote.pull(scope, null);
    });
    openInboxMock.mockResolvedValue(fake.store);

    const { unmount } = renderHook(() => useInbox(scope, vi.fn()));

    await act(async () => {
      await flushMicrotasks();
    });

    unmount();
    expect(fake.close).not.toHaveBeenCalled();

    await act(async () => {
      scopeGate.resolve(scope);
      await flushMicrotasks();
    });

    expect(remoteMock.pull).not.toHaveBeenCalled();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("does not reopen store when onSignedOut identity changes", async () => {
    const fake = createFakeStore();
    openInboxMock.mockResolvedValue(fake.store);

    const { rerender } = renderHook(
      ({ callback }) => useInbox(scope, callback),
      { initialProps: { callback: vi.fn() } },
    );

    await act(async () => {
      await flushMicrotasks();
    });

    rerender({ callback: vi.fn() });

    await act(async () => {
      await flushMicrotasks();
    });

    expect(openInboxMock).toHaveBeenCalledTimes(1);
    expect(fake.sync).toHaveBeenCalledTimes(1);
  });
});
