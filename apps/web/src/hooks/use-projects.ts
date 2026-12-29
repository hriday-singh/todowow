"use client";

import { useEffect, useRef, useState } from "react";
import type { InboxScope } from "@todowow/shared";
import { openProjects, ProjectSyncError, type LocalProject } from "@/lib/projects";

type Status = "loading" | "syncing" | "synced" | "offline" | "blocked" | "storage";
type Store = Awaited<ReturnType<typeof openProjects>>;

export function useProjects(scope: InboxScope, onSignedOut: () => void) {
  const [projects, setProjects] = useState<LocalProject[]>([]);
  const [selected, setSelected] = useState("inbox");
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<{ store: Store; sync: () => void } | null>(null);
  const current = useRef(selected);
  const logout = useRef(onSignedOut);
  useEffect(() => { logout.current = onSignedOut; }, [onSignedOut]);

  useEffect(() => {
    let closed = false;
    let running = false;
    let queued = false;
    let delay = 1000;
    let timer: ReturnType<typeof setTimeout>;
    let store: Store | undefined;

    function display(rows: LocalProject[]) {
      if (closed) return;
      setProjects(rows);
      if (!rows.some(row => row.grantId === current.current)) {
        current.current = "inbox";
        setSelected("inbox");
      }
    }

    async function sync() {
      clearTimeout(timer);
      if (closed || !store) return;
      if (!navigator.onLine) return setStatus("offline");
      if (running) { queued = true; return; }
      running = true;
      queued = false;
      setStatus("syncing");
      let wait = 30000;
      try {
        await store.sync(current.current, display, () => !closed);
        delay = 1000;
        if (!closed) setStatus(navigator.onLine ? "synced" : "offline");
      } catch (error) {
        if (closed) return;
        if (error instanceof ProjectSyncError && error.message === "session") {
          logout.current();
          return;
        }
        if (error instanceof ProjectSyncError && error.message === "blocked") {
          setStatus("blocked");
        } else {
          setStatus("offline");
          wait = delay;
          delay = Math.min(delay * 2, 30000);
        }
      } finally {
        running = false;
        if (closed) store.close();
      }
      if (closed) return;
      if (queued) void sync();
      else if (!document.hidden && navigator.onLine) timer = setTimeout(sync, wait);
    }

    function resume() {
      clearTimeout(timer);
      if (!navigator.onLine) setStatus("offline");
      else if (!document.hidden) void sync();
    }

    openProjects(scope).then(opened => {
      if (closed) return opened.close();
      store = opened;
      controller.current = { store, sync };
      store.channel.onmessage = ({ data }) => {
        setProjects(rows => rows.filter(row => !data.includes(row.grantId)));
        if (data.includes(current.current)) {
          current.current = "inbox";
          setSelected("inbox");
        }
      };
      void sync();
    }).catch(() => { if (!closed) setStatus("storage"); });
    for (const event of ["online", "offline", "focus"]) window.addEventListener(event, resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      closed = true;
      clearTimeout(timer);
      controller.current = null;
      if (!running) store?.close();
      for (const event of ["online", "offline", "focus"]) window.removeEventListener(event, resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [scope, attempt]);

  function select(id: string) {
    current.current = id;
    setSelected(id);
    controller.current?.sync();
  }

  function retry() {
    if (controller.current) controller.current.sync();
    else setAttempt(value => value + 1);
  }

  async function update(edit: (project: LocalProject) => void, send = false) {
    const active = controller.current;
    if (!active) throw new Error("Project closed");
    const result = await active.store.update(selected, edit);
    if (active !== controller.current) return;
    setProjects(rows => rows.map(row => row.grantId === selected ? result : row));
    if (send) active.sync();
  }

  return { projects, selected: projects.find(row => row.grantId === selected), status, retry, select, update };
}
