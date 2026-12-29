import {
  validSharedTitle, type InboxScope, type ProjectGrant, type ProjectOperation,
  type ProjectScope, type ProjectTask,
} from "@todowow/shared";
import { read } from "./inbox";

export interface Draft {
  title: string;
  baseVersion: number;
}

export interface LocalProject extends ProjectGrant {
  tasks: ProjectTask[];
  loaded: boolean;
  pending: ProjectOperation[];
  drafts: Record<string, Draft>;
}

export class ProjectSyncError extends Error {}

async function post(resource: string, body: object) {
  const response = await fetch("/api/projects/" + resource, {
    method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) throw new ProjectSyncError("session");
  if (response.status === 403 && (await response.json())?.error === "revoked") {
    throw new ProjectSyncError("revoked");
  }
  if (response.status === 409 || response.status === 400) throw new ProjectSyncError("blocked");
  if (!response.ok) throw new ProjectSyncError("offline");
  return response.json();
}

async function pages<T>(scope: InboxScope | ProjectScope, key: "projects" | "tasks",
  id: (row: T) => string, valid: (row: T) => boolean) {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await post(key === "projects" ? "grants" : "tasks", { scope, after });
    if (!Array.isArray(page?.[key]) || typeof page.more !== "boolean" ||
        page[key].length > 50 || (page.more && !page[key].length)) throw new ProjectSyncError("blocked");
    for (const item of page[key]) {
      if (!item || !valid(item) || typeof id(item) !== "string" || id(item) <= (after ?? "")) {
        throw new ProjectSyncError("blocked");
      }
      rows.push(item);
      after = id(item);
    }
    if (!page.more) return rows;
  }
}

export async function openProjects(scope: InboxScope) {
  const name = "todowow:projects:" + JSON.stringify([scope.ownerId, scope.generation]);
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("projects", { keyPath: "grantId" });
  const db = await read(request);
  db.onversionchange = () => db.close();

  async function write<T>(work: (rows: IDBObjectStore) => Promise<T>) {
    const tx = db.transaction("projects", "readwrite", { durability: "strict" });
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Local save aborted"));
    });
    try {
      const value = await work(tx.objectStore("projects"));
      await done;
      return value;
    } catch (error) {
      try { tx.abort(); } catch { /* Already closed. */ }
      await done.catch(() => {});
      throw error;
    }
  }

  function update(grantId: string, edit: (project: LocalProject) => void) {
    return write(async rows => {
      const current: LocalProject | undefined = await read(rows.get(grantId));
      if (!current) throw new ProjectSyncError("revoked");
      edit(current);
      await read(rows.put(current));
      return current;
    });
  }

  // Only a freshly authenticated membership list can create a local project.
  async function reconcile() {
    const grants = await pages<ProjectGrant>(scope, "projects", row => row.projectId,
      row => typeof row.grantId === "string" && !!row.grantId && typeof row.name === "string");
    return write(async rows => {
      const allowed = new Set(grants.map(grant => grant.grantId));
      const removed: string[] = [];
      for (const key of await read(rows.getAllKeys())) {
        if (!allowed.has(String(key))) {
          await read(rows.delete(key));
          removed.push(String(key));
        }
      }
      const projects: LocalProject[] = [];
      for (const grant of grants) {
        const existing = await read(rows.get(grant.grantId));
        const project = existing ?? { ...grant, tasks: [], pending: [], drafts: {}, loaded: false };
        if (!existing) await read(rows.add(project));
        projects.push(project);
      }
      return { projects, removed };
    });
  }

  // shortcut: refresh a full project in pages, switch to a change feed for large projects.
  async function refresh({ projectId, grantId, pending }: LocalProject, active: () => boolean) {
    const target = { ...scope, projectId, grantId };
    const conflicts = new Set<string>();
    for (const operation of pending) {
      if (!active()) return;
      const result = await post("operations", { scope: target, operation });
      if (result?.receipt !== operation.id || !["applied", "conflict"].includes(result.outcome)) {
        throw new ProjectSyncError("blocked");
      }
      if (result.outcome === "conflict") conflicts.add(operation.id);
    }
    if (!active()) return;
    const tasks = await pages<ProjectTask>(target, "tasks", row => row.id,
      row => validSharedTitle(row.title) && Number.isSafeInteger(row.version) && row.version > 0 &&
        typeof row.completed === "boolean");
    // A lost response or interrupted snapshot keeps the original operation IDs for retry.
    return update(grantId, project => {
      project.tasks = tasks;
      project.loaded = true;
      const sent = new Set(pending.map(op => op.id));
      project.pending = project.pending.filter(op => !sent.has(op.id));
      for (const op of pending) {
        if (op.kind === "rename" && conflicts.has(op.id)) {
          project.drafts[op.taskId] = { title: op.title, baseVersion: op.baseVersion };
        }
      }
    });
  }

  const channel = new BroadcastChannel(name);
  async function sync(selected: string, display: (projects: LocalProject[]) => void, active: () => boolean) {
    // Serialize snapshots across tabs so a late response cannot recreate a removed grant.
    await navigator.locks.request(name, async () => {
      if (!active()) return;
      const { projects, removed } = await reconcile();
      if (removed.length) channel.postMessage(removed);
      if (!active()) return;
      display([...projects]);
      let failure: unknown;
      for (const project of projects) {
        if (!active()) return;
        if (project.grantId !== selected && !project.pending.length) continue;
        try {
          await refresh(project, active);
        } catch (error) {
          if (error instanceof ProjectSyncError && error.message === "revoked") {
            await write(rows => read(rows.delete(project.grantId)));
            removed.push(project.grantId);
            channel.postMessage([project.grantId]);
            display(projects.filter(row => !removed.includes(row.grantId)));
          } else if (error instanceof ProjectSyncError && error.message === "session") throw error;
          else failure = error;
        }
      }
      if (active()) {
        const latest: LocalProject[] = await read(db.transaction("projects").objectStore("projects").getAll());
        if (active()) display(latest.sort((a, b) => a.projectId.localeCompare(b.projectId)));
      }
      if (failure) throw failure;
    });
  }

  return { sync, update, channel, close() { channel.close(); db.close(); } };
}

export function visibleTasks(project: LocalProject) {
  const tasks = new Map(project.tasks.map(task => [task.id, task]));
  for (const op of project.pending) {
    const task = tasks.get(op.taskId);
    if (op.kind === "create") tasks.set(op.taskId, { id: op.taskId, title: op.title, version: 1, completed: false });
    else if (task && op.kind === "rename") tasks.set(task.id, { ...task, title: op.title });
    else if (task) tasks.set(task.id, { ...task, completed: true });
  }
  return [...tasks.values()].filter(task => !task.completed);
}
