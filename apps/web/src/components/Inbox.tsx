"use client";

import { useEffect, useState } from "react";
import type { InboxScope, ShowcaseTask } from "@todowow/shared";
import { useInbox, type InboxStore } from "@/hooks/use-inbox";
import { useProjects } from "@/hooks/use-projects";
import { ProjectList } from "./ProjectList";
import { AdaptiveSelect } from "./ds/ResponsiveDialog";
import { Button } from "./ui/button";
import { BrandMark } from "./ds/BrandMark";
import { QuickAddBar } from "./ds/QuickAddBar";
import { TaskTree } from "./ds/TaskTree";

const messages = {
  loading: "Opening Inbox…",
  "local-error": "Could not read this device’s storage.",
  syncing: "Syncing…",
  synced: "Saved to server",
  offline: "Offline · Changes stay on this device",
  blocked: "Sync paused · Changes stay on this device",
};

function Capture({ store, changed }: { store: InboxStore; changed(): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    store.draft().then(value => {
      if (active) setDraft(value ?? "");
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [store, attempt]);

  if (draft === null) return failed ? (
    <p role="alert">Could not load your draft. <Button onClick={() => setAttempt(value => value + 1)}>Retry</Button></p>
  ) : <p role="status">Opening draft…</p>;

  return <QuickAddBar inbox={{ initialDraft: draft, saveDraft: store.saveDraft }}
    onAdd={async ({ titles, privateUrls }) => {
      try {
        await store.capture(titles, privateUrls);
      } catch (error) {
        if (error instanceof Error && !(error instanceof DOMException)) throw error;
        throw new Error("Could not save on this device. Your draft is still here.");
      }
      changed();
    }} />;
}

interface InboxProps {
  scope: InboxScope;
  onSignedOut(): void;
  signOut(): Promise<void>;
}

export function Inbox({ scope, onSignedOut, signOut }: InboxProps) {
  const { store, tasks, status, changed, retry, more, loadMore } = useInbox(scope, onSignedOut);
  const shared = useProjects(scope, onSignedOut);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const rows: ShowcaseTask[] = tasks.map(task => ({
    id: task.id, title: task.text, completed: task.completed, projectId: "inbox",
    projectName: "Inbox", section: "", priority: 4, labels: [], subtasks: [],
  }));
  const links = Object.fromEntries(tasks.filter(task => task.privateUrls).map(task => [task.id, task.privateUrls!]));

  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b border-border bg-sidebar px-4 py-2 sm:px-8">
        <BrandMark />
        <Button variant="ghost" className="min-h-11" disabled={leaving} onClick={async () => {
          setLeaving(true);
          try { await signOut(); } catch {
            setError("Could not sign out. Reconnect and try again.");
            setLeaving(false);
          }
        }}>{leaving ? "Signing out…" : "Sign out"}</Button>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-8 sm:py-12">
        {shared.projects.length > 0 && (
          <AdaptiveSelect id="project-switcher" title="Switch project" className="sm:max-w-xs"
            value={shared.selected?.grantId ?? "inbox"} onChange={shared.select}
            options={[
              { value: "inbox", label: "Inbox", hint: "Private" },
              ...shared.projects.map(row => ({ value: row.grantId, label: row.name, hint: "Restricted" })),
            ]} />
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {shared.selected ? (
          <ProjectList key={shared.selected.grantId} project={shared.selected}
            update={shared.update} status={shared.status} retry={shared.retry} />
        ) : <>
        {(shared.status === "storage" || shared.status === "blocked" ||
          (shared.status === "offline" && status !== "offline")) && (
          <p role="status" className="text-sm text-muted-foreground">
            Project sync unavailable. <Button variant="outline" className="min-h-11" onClick={shared.retry}>Retry projects</Button>
          </p>
        )}
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span role="status">{messages[status]}</span>
            {(status === "offline" || status === "blocked") &&
              <Button variant="outline" className="min-h-11" onClick={retry}>Retry sync</Button>}
          </div>
        </div>
        {store && <Capture store={store} changed={changed} />}
        <TaskTree tasks={rows} privateLinks={links}
          dataState={status === "local-error" ? "error" : status === "loading" ? "loading" : "loaded"}
          onRetry={retry}
          onCreateFirstTask={() => document.getElementById("quick-add-input")?.focus()}
          onToggleComplete={async id => {
            if (!store) return;
            try {
              await store.complete(id);
              setError("");
              changed();
            } catch { setError("Could not complete this task on your device. Try again."); }
          }} />
        {more && <Button variant="outline" className="min-h-11 w-full" onClick={loadMore}>Show more tasks</Button>}
        </>}
      </main>
    </div>
  );
}
