"use client";

import { useRef, useState } from "react";
import type { ProjectTask, ShowcaseTask } from "@todowow/shared";
import type { useProjects } from "@/hooks/use-projects";
import { visibleTasks, type Draft, type LocalProject } from "@/lib/projects";
import { SharedTaskEditor } from "./ds/SharedTaskEditor";
import { TaskTree } from "./ds/TaskTree";
import { EmptyState } from "./ds/EmptyState";
import { Button } from "./ui/button";

type Projects = ReturnType<typeof useProjects>;
type Props = { project: LocalProject; update: Projects["update"] };

function Editor({ project, update, task }: Props & { task?: ProjectTask }) {
  const key = task?.id ?? "new";
  const draft = project.drafts[key];
  const [title, setTitle] = useState(draft?.title ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const previous = useRef<Draft | undefined>(draft);
  const queue = useRef(Promise.resolve());
  const baseVersion = draft?.baseVersion ?? 0;
  const conflict = task && baseVersion !== task.version;
  const message = "This draft changed in another tab. Copy your changes before reloading.";

  function check(row: LocalProject) {
    const saved = row.drafts[key];
    if (saved?.title !== previous.current?.title || saved?.baseVersion !== previous.current?.baseVersion) {
      throw new Error(message);
    }
  }

  function change(value: string) {
    setTitle(value);
    setError("");
    const next = { title: value, baseVersion };
    queue.current = queue.current.then(async () => {
      try {
        await update(row => {
          check(row);
          row.drafts[key] = next;
        });
        previous.current = next;
      } catch (reason) {
        setError(reason instanceof Error && reason.message === message
          ? message : "Draft not saved. Copy it before leaving this page.");
      }
    });
  }

  async function finish(save: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await queue.current;
      await update(row => {
        check(row);
        if (save) {
          const id = crypto.randomUUID();
          row.pending.push(task
            ? { id, kind: "rename", taskId: task.id, title, baseVersion: task.version }
            : { id, kind: "create", taskId: crypto.randomUUID(), title });
        }
        delete row.drafts[key];
      }, save);
      previous.current = undefined;
      setTitle("");
      setError("");
    } catch (reason) {
      setError(reason instanceof Error && reason.message === message ? message : "Could not save on this device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <SharedTaskEditor value={title} onChange={change} busy={busy} error={error}
    currentTitle={conflict ? task.title : undefined}
    onSave={() => void finish(true)} onCancel={task ? () => void finish(false) : undefined} />;
}

export function ProjectList({ project, update, status, retry }: Props & Pick<Projects, "status" | "retry">) {
  const [limit, setLimit] = useState(50);
  const [error, setError] = useState("");
  const tasks = visibleTasks(project);
  const rows: ShowcaseTask[] = tasks.slice(0, limit).map(task => ({
    id: task.id, title: task.title, completed: false, projectId: project.projectId,
    projectName: project.name, shared: true, section: "", priority: 4, labels: [], subtasks: [],
  }));
  const editing = project.tasks.filter(task => project.drafts[task.id]);
  const failed = status === "offline" || status === "blocked";
  const pending = project.pending.length > 0;
  const conflict = editing.some(task => project.drafts[task.id].baseVersion !== task.version);

  async function act(id: string, complete: boolean) {
    setError("");
    try {
      await update(row => {
        if (complete) {
          row.pending.push({ id: crypto.randomUUID(), taskId: id, kind: "complete" });
        } else {
          const task = row.tasks.find(item => item.id === id);
          if (!task || row.pending.some(op => op.taskId === id)) throw new Error("pending");
          row.drafts[id] ??= { title: task.title, baseVersion: task.version };
        }
      }, complete);
      if (!complete) requestAnimationFrame(() => {
        document.getElementById("edit-" + id)?.querySelector("textarea")?.focus();
      });
    } catch (reason) {
      setError(reason instanceof Error && reason.message === "pending"
        ? "Wait for this task to sync before editing it again." : "Could not save on this device. Try again.");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{project.name}</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span role="status">
            {pending && "Saved on this device · "}
            {status === "blocked" ? "Sync paused" : status === "offline" ? "Offline" :
              conflict ? "Choose a version" : status === "synced" && !pending ? "Saved to server" : "Syncing…"}
          </span>
          {failed && <Button variant="outline" className="min-h-11" onClick={retry}>Retry sync</Button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {editing.map(task => (
        <div id={"edit-" + task.id} key={task.id}>
          <Editor task={task} project={project} update={update} />
        </div>
      ))}
      <Editor project={project} update={update} />
      {!project.loaded && failed && !tasks.length ? (
        <EmptyState variant="sync-error" title="Shared tasks are unavailable"
          description="Reconnect to load this project. You can still add a task on this device." />
      ) : !tasks.length && project.loaded ? (
        <EmptyState variant="project-empty" title="No open tasks"
          description="Add a task above to share it with project members." />
      ) : (
        <TaskTree tasks={rows} dataState={!project.loaded && !tasks.length ? "loading" : "loaded"}
          onEdit={task => void act(task.id, false)} onToggleComplete={id => void act(id, true)} />
      )}
      {tasks.length > limit &&
        <Button className="min-h-11 w-full" variant="outline" onClick={() => setLimit(limit + 50)}>Show more tasks</Button>}
    </>
  );
}
