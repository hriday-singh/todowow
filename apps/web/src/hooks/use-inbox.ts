"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { InboxScope, InboxTask } from "@todowow/shared";
import { openInbox, type InboxRemote } from "@/lib/inbox";
import { InboxRemoteError, inboxRemote } from "@/lib/inbox-remote";

export type InboxStore = Awaited<ReturnType<typeof openInbox>>;
type Status = "loading" | "local-error" | "syncing" | "synced" | "offline" | "blocked";

interface View {
  store: InboxStore | null;
  tasks: InboxTask[];
  more: boolean;
  status: Status;
}

const initial: View = { store: null, tasks: [], more: false, status: "loading" };

export function useInbox({ ownerId, generation }: InboxScope, onSignedOut: () => void) {
  const [view, setView] = useState(initial);
  const [attempt, setAttempt] = useState(0);
  const signedOut = useRef(onSignedOut);
  const actions = useRef<{ retry(): void; changed(): void; loadMore(): void } | null>(null);
  useEffect(() => { signedOut.current = onSignedOut; }, [onSignedOut]);

  useEffect(() => {
    let disposed = false;
    let store: InboxStore | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let syncing = false;
    let blocked = false;
    let queued = false;
    let delay = 1000;
    let limit = 50;
    let readId = 0;

    function update(patch: Partial<View>) {
      if (!disposed) setView(previous => ({ ...previous, ...patch }));
    }

    function stop(status: Status) {
      blocked = true;
      clearTimeout(timer);
      update({ status });
    }

    async function refresh() {
      if (!store || disposed) return;
      const id = ++readId;
      const tasks: InboxTask[] = [];
      let after: string | undefined;
      try {
        do {
          const page = await store.list(after);
          if (disposed || id !== readId) return;
          tasks.push(...page.filter(task => !task.completed));
          if (page.length < 50) break;
          after = page.at(-1)!.id;
        } while (tasks.length <= limit);
        update({ tasks: tasks.slice(0, limit), more: tasks.length > limit });
      } catch {
        if (id === readId) stop("local-error");
      }
    }

    // A sign-out or account switch must also stop a multi-page sync between requests.
    async function guard<T>(request: Promise<T>) {
      const result = await request;
      if (disposed) throw new Error("Inbox closed");
      return result;
    }
    const remote: InboxRemote = {
      scope: async () => {
        const current = await guard(inboxRemote.scope());
        if (current.ownerId !== ownerId) throw new InboxRemoteError("auth", "Account changed");
        return current;
      },
      apply: (...args) => guard(inboxRemote.apply(...args)),
      pull: (...args) => guard(inboxRemote.pull(...args)),
    };

    async function sync() {
      if (disposed || blocked || !store || syncing) return;
      clearTimeout(timer);
      if (!navigator.onLine) return update({ status: "offline" });
      syncing = true;
      queued = false;
      update({ status: "syncing" });
      let success = false;
      try {
        await store.sync(remote);
        success = true;
        delay = 1000;
      } catch (error) {
        if (disposed) return;
        if (error instanceof InboxRemoteError) {
          if (error.kind === "auth") signedOut.current();
          if (error.kind !== "transient") stop("blocked");
        } else if (error instanceof Error && ["Inbox changed", "Unexpected receipt"].includes(error.message)) {
          stop("blocked");
        } else {
          stop("local-error");
        }
      } finally {
        if (!disposed && !blocked) await refresh();
        if (disposed) store.close();
      }
      syncing = false;
      if (disposed || blocked) return;
      if (queued && navigator.onLine) return void sync();
      update({ status: success && navigator.onLine ? "synced" : "offline" });
      if (navigator.onLine && document.visibilityState !== "hidden") {
        timer = setTimeout(sync, success ? 30_000 : delay);
        if (!success) delay = Math.min(delay * 2, 30_000);
      }
    }

    function resume() {
      if (document.visibilityState === "hidden" || !navigator.onLine) {
        clearTimeout(timer);
        if (!navigator.onLine && !blocked) update({ status: "offline" });
      } else if (!syncing) void sync();
    }

    openInbox({ ownerId, generation }).then(async opened => {
      if (disposed) return opened.close();
      store = opened;
      actions.current = {
        retry() { blocked = false; delay = 1000; void sync(); },
        changed() {
          void refresh();
          if (syncing) queued = true;
          else void sync();
        },
        loadMore() { limit += 50; void refresh(); },
      };
      update({ store });
      await refresh();
      void sync();
    }).catch(() => stop("local-error"));

    for (const event of ["online", "offline", "focus"]) window.addEventListener(event, resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      actions.current = null;
      clearTimeout(timer);
      if (!syncing) store?.close();
      for (const event of ["online", "offline", "focus"]) window.removeEventListener(event, resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ownerId, generation, attempt]);

  const retry = useCallback(() => {
    if (actions.current) actions.current.retry();
    else {
      setView(initial);
      setAttempt(value => value + 1);
    }
  }, []);
  const changed = useCallback(() => actions.current?.changed(), []);
  const loadMore = useCallback(() => actions.current?.loadMore(), []);
  return { ...view, retry, changed, loadMore };
}
