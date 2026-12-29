"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createIdleFocusTimerState,
  getTaskDescendantIds,
  localTodayDate,
  type ActiveFocusTimerState,
  type InboxScope,
  type LabelColor,
  type Priority,
  type RecurrenceSpec,
  type TaskReminder,
  type WorkspaceConflictDraft,
  type WorkspaceFocusSession,
  type WorkspaceLabel,
  type WorkspaceOperation,
  type WorkspaceProjectGrant,
  type WorkspaceTask,
  type WorkspaceViewPreference,
} from "@todowow/shared";
import {
  buildConflictResolutionOp,
  moveWithAudience,
  openWorkspace,
  sortWorkspaceProjects,
  visibleFocusSessions,
  WorkspaceSyncError,
  type InboxCaptureScheduleOptions,
  type LocalWorkspaceProject,
  type WorkspaceBroadcastMessage,
  type WorkspaceView,
} from "@/lib/workspace";
import { hasQueuedAttachments } from "@/lib/attachments";

type Status = "loading" | "syncing" | "synced" | "offline" | "blocked" | "storage";
type Store = Awaited<ReturnType<typeof openWorkspace>>;

export function useWorkspace(scope: InboxScope, onSignedOut: () => void) {
  const { ownerId, generation } = scope;
  const [projects, setProjects] = useState<LocalWorkspaceProject[]>([]);
  const [personalLabels, setPersonalLabels] = useState<WorkspaceLabel[]>([]);
  const [viewPreferences, setViewPreferences] = useState<Record<string, WorkspaceViewPreference>>({});
  const [focusSessions, setFocusSessions] = useState<WorkspaceFocusSession[]>([]);
  const [activeFocusTimer, setActiveFocusTimerState] = useState<ActiveFocusTimerState | null>(null);
  const [hasPendingFocus, setHasPendingFocus] = useState(false);
  const [inboxDraft, setInboxDraft] = useState("");
  const [inboxDraftLoaded, setInboxDraftLoaded] = useState(false);
  const [selectedView, setSelectedView] = useState<WorkspaceView>({ kind: "today" });
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);

  const controller = useRef<{ store: Store; sync: () => void } | null>(null);
  const currentView = useRef<WorkspaceView>(selectedView);
  const logout = useRef(onSignedOut);

  useEffect(() => {
    logout.current = onSignedOut;
  }, [onSignedOut]);

  useEffect(() => {
    let closed = false;
    let running = false;
    let queued = false;
    let delay = 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let store: Store | undefined;

    function fallbackIfRevoked(rows: LocalWorkspaceProject[]) {
      const view = currentView.current;
      if (view.kind === "project" && !rows.some(row => row.grantId === view.grantId)) {
        const next: WorkspaceView = { kind: "inbox" };
        currentView.current = next;
        setSelectedView(next);
      }
    }

    function display(
      rows: LocalWorkspaceProject[],
      labels: WorkspaceLabel[],
      preferences: Record<string, WorkspaceViewPreference>,
      sessions?: WorkspaceFocusSession[],
      timer?: ActiveFocusTimerState | null,
    ) {
      if (closed) return;
      const sorted = sortWorkspaceProjects(rows);
      setProjects(sorted);
      setPersonalLabels(labels);
      setViewPreferences(preferences);
      if (sessions !== undefined) {
        setFocusSessions(sessions);
      }
      if (timer !== undefined) {
        setActiveFocusTimerState(timer);
      }
      fallbackIfRevoked(sorted);
    }

    async function refreshFromLocal() {
      if (!store || closed) return;
      try {
        const snapshot = await store.getState();
        if (closed) return;
        setProjects(snapshot.projects);
        setPersonalLabels(snapshot.meta.personalLabels);
        setViewPreferences(snapshot.meta.viewPreferences);
        setFocusSessions(visibleFocusSessions(snapshot.meta));
        setActiveFocusTimerState(snapshot.meta.activeFocusTimer);
        setHasPendingFocus(snapshot.meta.focusPending.length > 0);
        setInboxDraft(snapshot.meta.inboxDraft);
        setInboxDraftLoaded(true);
        fallbackIfRevoked(snapshot.projects);
      } catch {
        // Ignore transient local read errors during teardown.
      }
    }

    async function sync() {
      clearTimeout(timer);
      if (closed || !store) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setStatus("offline");
        return;
      }
      if (running) {
        queued = true;
        return;
      }
      running = true;
      queued = false;
      setStatus("syncing");
      let wait = 30_000;
      try {
        await store.sync(currentView.current, display, () => !closed);
        delay = 1000;
        if (!closed) {
          await refreshFromLocal();
          setStatus(typeof navigator === "undefined" || navigator.onLine ? "synced" : "offline");
        }
      } catch (error) {
        if (closed) return;
        if (error instanceof WorkspaceSyncError && error.message === "session") {
          logout.current();
          return;
        }
        if (error instanceof WorkspaceSyncError && error.message === "blocked") {
          setStatus("blocked");
          return;
        }
        await refreshFromLocal();
        setStatus("offline");
        wait = delay;
        delay = Math.min(delay * 2, 30_000);
      } finally {
        running = false;
        if (closed) store.close();
      }
      if (closed) return;
      if (queued) {
        void sync();
      } else if (!document.hidden && (typeof navigator === "undefined" || navigator.onLine)) {
        timer = setTimeout(() => {
          void sync();
        }, wait);
      }
    }

    function resume() {
      clearTimeout(timer);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setStatus("offline");
      } else if (!document.hidden) {
        void sync();
      }
    }

    openWorkspace({ ownerId, generation })
      .then(async opened => {
        if (closed) {
          opened.close();
          return;
        }
        store = opened;
        controller.current = { store, sync };

        if (store.channel) {
          store.channel.onmessage = (event: MessageEvent<WorkspaceBroadcastMessage>) => {
            if (closed) return;
            const data = event.data;
            if (!data || typeof data !== "object") return;
            if (data.type === "revoked" && Array.isArray(data.grantIds)) {
              const removed = new Set(data.grantIds);
              setProjects(rows => {
                const kept = rows.filter(row => !removed.has(row.grantId));
                fallbackIfRevoked(kept);
                return kept;
              });
              const view = currentView.current;
              if (view.kind === "project" && removed.has(view.grantId)) {
                const next: WorkspaceView = { kind: "inbox" };
                currentView.current = next;
                setSelectedView(next);
              }
              void refreshFromLocal();
            } else if (data.type === "changed") {
              void refreshFromLocal();
            }
          };
        }

        await refreshFromLocal();
        if (!closed) void sync();
      })
      .catch(() => {
        if (!closed) {
          setInboxDraftLoaded(true);
          setStatus("storage");
        }
      });

    for (const event of ["online", "offline", "focus"]) {
      window.addEventListener(event, resume);
    }
    document.addEventListener("visibilitychange", resume);

    return () => {
      closed = true;
      clearTimeout(timer);
      controller.current = null;
      if (!running) store?.close();
      for (const event of ["online", "offline", "focus"]) {
        window.removeEventListener(event, resume);
      }
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ownerId, generation, attempt]);

  const requireActive = useCallback(() => {
    const active = controller.current;
    if (!active) throw new Error("Workspace closed");
    return active;
  }, []);

  const syncLocalState = useCallback(async (active: { store: Store; sync: () => void }) => {
    const snapshot = await active.store.getState();
    if (active !== controller.current) return;
    setProjects(snapshot.projects);
    setPersonalLabels(snapshot.meta.personalLabels);
    setViewPreferences(snapshot.meta.viewPreferences);
    setFocusSessions(visibleFocusSessions(snapshot.meta));
    setActiveFocusTimerState(snapshot.meta.activeFocusTimer);
    setHasPendingFocus(snapshot.meta.focusPending.length > 0);
    setInboxDraft(snapshot.meta.inboxDraft);
  }, []);

  const setActiveFocusTimer = useCallback(
    async (next: ActiveFocusTimerState | null) => {
      const active = requireActive();
      const nextMeta = await active.store.saveActiveFocusTimer(next);
      if (active !== controller.current) return;
      setActiveFocusTimerState(nextMeta.activeFocusTimer);
    },
    [requireActive],
  );

  const startFocusOnTask = useCallback(
    async (
      project: Pick<LocalWorkspaceProject, "projectId" | "grantId">,
      task: Pick<WorkspaceTask, "id">,
    ): Promise<ActiveFocusTimerState> => {
      const active = requireActive();
      const { meta } = await active.store.getState();
      const current = meta.activeFocusTimer;
      if (
        current &&
        current.taskId === task.id &&
        current.projectId === project.projectId &&
        current.grantId === project.grantId
      ) {
        if (active === controller.current) {
          setActiveFocusTimerState(current);
        }
        return current;
      }
      const next = createIdleFocusTimerState(
        { taskId: task.id, projectId: project.projectId, grantId: project.grantId },
        Date.now(),
        { mode: "countdown", presetMinutes: 25 },
      );
      const nextMeta = await active.store.saveActiveFocusTimer(next);
      if (active === controller.current) {
        setActiveFocusTimerState(nextMeta.activeFocusTimer);
      }
      return next;
    },
    [requireActive],
  );

  const recordFocusSession = useCallback(
    async (
      grantId: string,
      session: WorkspaceFocusSession,
      nextTimerState: ActiveFocusTimerState | null,
    ) => {
      if (session.taskId === null || session.projectId === null) {
        throw new Error("Focus session requires a task and project.");
      }
      const active = requireActive();
      const op: Extract<WorkspaceOperation, { kind: "focus.recordSession" }> = {
        id: crypto.randomUUID(),
        kind: "focus.recordSession",
        sessionId: session.id,
        taskId: session.taskId,
        projectId: session.projectId,
        mode: session.mode,
        startedAt: session.startedAt,
        completedAt: session.completedAt,
        durationSeconds: session.durationSeconds,
        plannedSeconds: session.plannedSeconds,
      };
      await active.store.enqueueFocusSession(grantId, op, nextTimerState);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const setViewPreference = useCallback(
    async (pref: WorkspaceViewPreference) => {
      const active = requireActive();
      const nextMeta = await active.store.enqueueViewPreference(pref);
      if (active !== controller.current) return;
      setViewPreferences(nextMeta.viewPreferences);
      active.sync();
    },
    [requireActive],
  );

  const selectView = useCallback((view: WorkspaceView) => {
    currentView.current = view;
    setSelectedView(view);
    controller.current?.sync();
  }, []);

  const retry = useCallback(() => {
    if (controller.current) controller.current.sync();
    else {
      setInboxDraftLoaded(false);
      setAttempt(value => value + 1);
    }
  }, []);

  const saveInboxDraft = useCallback(
    async (value: string) => {
      const active = requireActive();
      await active.store.updateMeta(meta => {
        meta.inboxDraft = value;
      });
      if (active === controller.current) setInboxDraft(value);
    },
    [requireActive],
  );

  const captureInbox = useCallback(
    async (
      titles: string[],
      privateUrls: string[] = [],
      scheduleOptions?: InboxCaptureScheduleOptions,
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const inbox = stored.find(project => project.kind === "inbox");
      if (!inbox) throw new Error("Inbox is not ready");
      const { project } = await active.store.captureInbox(
        inbox.grantId,
        titles,
        privateUrls,
        scheduleOptions,
      );
      if (active !== controller.current) return;
      setInboxDraft("");
      setProjects(rows => sortWorkspaceProjects(rows.map(row => (row.grantId === project.grantId ? project : row))));
      active.sync();
    },
    [requireActive],
  );

  const createProject = useCallback(
    async (input: { name: string; parentId: string | null; description?: string }) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const projectId = crypto.randomUUID();
      const grantId = crypto.randomUUID();
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "project.create",
        projectId,
        grantId,
        name: input.name,
        parentId: input.parentId,
        ...(input.description !== undefined ? { description: input.description } : {}),
      };
      const grant: WorkspaceProjectGrant = {
        projectId,
        grantId,
        name: input.name,
        kind: "personal",
        ownerId,
        parentId: input.parentId,
        description: input.description ?? "",
        sortOrder: stored.length + 1,
        archived: false,
        version: 1,
        openTaskCount: 0,
      };
      const { project } = await active.store.enqueueAccountOp(op, grant);
      await syncLocalState(active);
      active.sync();
      if (!project) throw new Error("Failed to create local project");
      return project;
    },
    [ownerId, requireActive, syncLocalState],
  );

  const updateProject = useCallback(
    async (
      grantId: string,
      input: {
        baseVersion: number;
        name?: string;
        description?: string;
        parentId?: string | null;
        archived?: boolean;
      },
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "project.update",
        projectId: project.projectId,
        baseVersion: input.baseVersion,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const createSection = useCallback(
    async (grantId: string, input: { name: string; description?: string }) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "section.create",
        sectionId: crypto.randomUUID(),
        projectId: project.projectId,
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const updateSection = useCallback(
    async (
      grantId: string,
      input: {
        sectionId: string;
        baseVersion: number;
        name?: string;
        description?: string;
        collapsed?: boolean;
        archived?: boolean;
        sortOrder?: number;
      },
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "section.update",
        sectionId: input.sectionId,
        projectId: project.projectId,
        baseVersion: input.baseVersion,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.collapsed !== undefined ? { collapsed: input.collapsed } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const createLabel = useCallback(
    async (input: { projectId: string | null; grantId?: string; name: string; color?: LabelColor }) => {
      const active = requireActive();
      const labelId = crypto.randomUUID();
      const color: LabelColor = input.color ?? "slate";
      const label: WorkspaceLabel = {
        id: labelId,
        name: input.name,
        color,
        projectId: input.projectId,
        archived: false,
      };
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "label.create",
        labelId,
        projectId: input.projectId,
        name: input.name,
        color,
      };
      if (input.projectId === null) {
        await active.store.enqueueAccountOp(op, undefined, label);
      } else {
        let targetGrantId = input.grantId;
        if (!targetGrantId) {
          const { projects: stored } = await active.store.getState();
          targetGrantId = stored.find(row => row.projectId === input.projectId)?.grantId;
        }
        if (!targetGrantId) throw new WorkspaceSyncError("revoked");
        await active.store.enqueueProjectOp(targetGrantId, op);
      }
      await syncLocalState(active);
      active.sync();
      return label;
    },
    [requireActive, syncLocalState],
  );

  const updateLabel = useCallback(
    async (input: {
      labelId: string;
      projectId: string | null;
      grantId?: string;
      name?: string;
      color?: LabelColor;
      archived?: boolean;
    }) => {
      const active = requireActive();
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "label.update",
        labelId: input.labelId,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
      };
      if (input.projectId === null) {
        const { meta } = await active.store.getState();
        const existing = meta.personalLabels.find(label => label.id === input.labelId);
        const optimisticLabel = existing
          ? {
              ...existing,
              ...(input.name !== undefined ? { name: input.name } : {}),
              ...(input.color !== undefined ? { color: input.color } : {}),
              ...(input.archived !== undefined ? { archived: input.archived } : {}),
            }
          : undefined;
        await active.store.enqueueAccountOp(op, undefined, optimisticLabel);
      } else {
        let targetGrantId = input.grantId;
        if (!targetGrantId) {
          const { projects: stored } = await active.store.getState();
          targetGrantId = stored.find(row => row.projectId === input.projectId)?.grantId;
        }
        if (!targetGrantId) throw new WorkspaceSyncError("revoked");
        await active.store.enqueueProjectOp(targetGrantId, op);
      }
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const createTask = useCallback(
    async (
      grantId: string,
      input: {
        title: string;
        sectionId?: string | null;
        parentId?: string | null;
        description?: string;
        priority?: Priority;
        labelIds?: string[];
        privateUrls?: string[];
        dueDate?: string | null;
        dueTime?: string | null;
        dueTz?: string | null;
        durationMinutes?: number | null;
        deadlineDate?: string | null;
        recurrence?: RecurrenceSpec | null;
        reminders?: TaskReminder[];
      },
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const taskId = crypto.randomUUID();
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.create",
        taskId,
        projectId: project.projectId,
        title: input.title,
        ...(input.sectionId !== undefined ? { sectionId: input.sectionId } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.labelIds !== undefined ? { labelIds: input.labelIds } : {}),
        ...(input.privateUrls !== undefined ? { privateUrls: input.privateUrls } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.dueTime !== undefined ? { dueTime: input.dueTime } : {}),
        ...(input.dueTz !== undefined ? { dueTz: input.dueTz } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        ...(input.deadlineDate !== undefined ? { deadlineDate: input.deadlineDate } : {}),
        ...(input.recurrence !== undefined ? { recurrence: input.recurrence } : {}),
        ...(input.reminders !== undefined ? { reminders: input.reminders } : {}),
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
      return taskId;
    },
    [requireActive, syncLocalState],
  );

  const completeOccurrence = useCallback(
    async (task: WorkspaceTask, opts?: { completedOnDate?: string; forever?: boolean }) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.projectId === task.projectId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.completeOccurrence",
        taskId: task.id,
        projectId: project.projectId,
        occurrenceId: task.occurrenceId ?? task.dueDate ?? task.id,
        completedOnDate: opts?.completedOnDate ?? localTodayDate(),
        ...(opts?.forever !== undefined ? { forever: opts.forever } : {}),
        expectedScheduleVersion: task.scheduleVersion,
      };
      await active.store.enqueueProjectOp(project.grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const updateTask = useCallback(
    async (
      grantId: string,
      input: Omit<Extract<WorkspaceOperation, { kind: "task.update" }>, "id" | "kind" | "projectId">,
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.update",
        projectId: project.projectId,
        ...input,
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const setTaskLabels = useCallback(
    async (
      grantId: string,
      taskId: string,
      addLabelIds?: string[],
      removeLabelIds?: string[],
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.setLabels",
        taskId,
        projectId: project.projectId,
        ...(addLabelIds !== undefined ? { addLabelIds } : {}),
        ...(removeLabelIds !== undefined ? { removeLabelIds } : {}),
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const moveTask = useCallback(
    async (
      fromGrantId: string,
      toGrantId: string,
      taskId: string,
      toSectionId?: string | null,
      attachmentConfirmation?: string,
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const fromProject = stored.find(row => row.grantId === fromGrantId);
      const toProject = stored.find(row => row.grantId === toGrantId);
      if (!fromProject || !toProject) throw new WorkspaceSyncError("revoked");
      if (fromProject.pending.length || toProject.pending.length) {
        throw new Error("Wait for both projects to sync before moving this task.");
      }
      const source = { ownerId, generation, projectId: fromProject.projectId, grantId: fromGrantId };
      for (const id of getTaskDescendantIds(fromProject.tasks, taskId)) {
        if (await hasQueuedAttachments({ scope: source, taskId: id })) {
          throw new Error("Finish uploading or remove pending images on this task and its subtasks first.");
        }
      }
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.move",
        taskId,
        fromProjectId: fromProject.projectId,
        toProjectId: toProject.projectId,
        toGrantId: toProject.grantId,
        ...(toSectionId !== undefined ? { toSectionId } : {}),
        ...(attachmentConfirmation ? { attachmentConfirmation } : {}),
      };
      try {
        return await moveWithAudience(source, op);
      } finally {
        active.sync();
      }
    },
    [requireActive, ownerId, generation],
  );

  const deleteTask = useCallback(
    async (grantId: string, taskId: string) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "task.delete",
        taskId,
        projectId: project.projectId,
      };
      await active.store.enqueueProjectOp(grantId, op);
      await syncLocalState(active);
      active.sync();
    },
    [requireActive, syncLocalState],
  );

  const resolveConflict = useCallback(
    async (
      grantId: string,
      taskId: string,
      resolution: "keep-server" | "use-local" | "save-as-new" | "discard",
      localOverrides?: Partial<WorkspaceConflictDraft>,
    ) => {
      const active = requireActive();
      const { projects: stored } = await active.store.getState();
      const project = stored.find(row => row.grantId === grantId);
      if (!project) throw new WorkspaceSyncError("revoked");
      const conflict = project.conflicts[taskId];
      if (!conflict && resolution !== "keep-server" && resolution !== "discard") return;
      const merged: WorkspaceConflictDraft | undefined = conflict
        ? { ...conflict, ...localOverrides }
        : undefined;
      const serverTask = project.tasks.find(task => task.id === taskId);

      const followupOp = buildConflictResolutionOp(
        project,
        taskId,
        resolution,
        merged,
        serverTask,
      );

      await active.store.updateProject(grantId, current => {
        delete current.conflicts[taskId];
        delete current.drafts[taskId];
        if (followupOp) {
          current.pending = [...current.pending, followupOp];
        }
      });

      await syncLocalState(active);
      if (followupOp) active.sync();
    },
    [requireActive, syncLocalState],
  );

  const saveSharedDraft = useCallback(
    async (grantId: string, key: string, draft: { title: string; baseVersion: number }) => {
      const active = requireActive();
      const updated = await active.store.updateProject(grantId, current => {
        current.drafts[key] = draft;
      });
      if (active !== controller.current) return;
      setProjects(rows => rows.map(row => (row.grantId === grantId ? updated : row)));
    },
    [requireActive],
  );

  const clearSharedDraft = useCallback(
    async (grantId: string, key: string) => {
      const active = requireActive();
      const updated = await active.store.updateProject(grantId, current => {
        delete current.drafts[key];
      });
      if (active !== controller.current) return;
      setProjects(rows => rows.map(row => (row.grantId === grantId ? updated : row)));
    },
    [requireActive],
  );

  return {
    projects,
    inboxProject: projects.find(project => project.kind === "inbox"),
    personalLabels,
    viewPreferences,
    setViewPreference,
    focusSessions,
    activeFocusTimer,
    hasPendingFocus,
    setActiveFocusTimer,
    startFocusOnTask,
    recordFocusSession,
    selectedView,
    selectView,
    status,
    retry,
    inboxDraft,
    inboxDraftLoaded,
    saveInboxDraft,
    captureInbox,
    createProject,
    updateProject,
    createSection,
    updateSection,
    createLabel,
    updateLabel,
    createTask,
    updateTask,
    completeOccurrence,
    setTaskLabels,
    moveTask,
    deleteTask,
    resolveConflict,
    saveSharedDraft,
    clearSharedDraft,
  };
}
