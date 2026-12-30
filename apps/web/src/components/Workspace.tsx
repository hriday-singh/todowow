"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderPlus,
  Lock,
  Mail,
  Menu,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Timer,
  Users,
} from "lucide-react";
import {
  addCivilDays,
  buildTaskTree,
  DEFAULT_MULTI_PROJECT_TABLE_COLUMNS,
  DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS,
  flattenTaskTreeForTable,
  formatClockSeconds,
  formatDurationMinutes,
  formatRecurrenceSummary,
  formatTimeInViewerZone,
  getWorkspaceViewKey,
  groupRootItemsForBoard,
  localTodayDate,
  MAX_PROJECT_DEPTH,
  resetFocusTimer,
  type ActiveFocusTimerState,
  type BoardTaskGroup,
  type CalendarSpan,
  type FocusSessionRecord,
  type GroupByOption,
  type InboxScope,
  type LabelColor,
  type LiveLayoutView,
  type ProjectTreeNode,
  type ShowcaseTask,
  type TableColumnKey,
  type TaskTreeNode,
  type WorkspaceConflictDraft,
  type WorkspaceFocusSession,
  type WorkspaceLabel,
  type WorkspaceProjectGrant,
  type WorkspaceSection,
  type WorkspaceTask,
  type WorkspaceViewPreference,
} from "@todowow/shared";
import { useIsMobile } from "@/hooks/use-mobile";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAttachments, useAttachmentSync } from "@/hooks/use-attachments";
import { AttachmentPanel } from "./ds/AttachmentPanel";
import { visibleWorkspaceTasks, type LocalWorkspaceProject } from "@/lib/workspace";
import { syncQueuedAttachments } from "@/lib/attachments";
import {
  createInviteLink,
  previewInviteLink,
  updateInvitation,
  fetchCollaborators,
  type Collaborator,
  fetchInvitations,
  fetchShareReview,
  leaveSharedProject,
  removeProjectAccess,
  respondToInvitation,
  sendProjectInvitation,
  ShareApiError,
  type ProjectInvitation,
  type ShareReviewResult,
  type ShareRole,
} from "@/lib/sharing";
import { changeTeam, loadTeams, type TeamView } from "@/lib/teams";
import { IconTrigger, ReactiveIcon } from "./icons";
import {
  BoardView,
  CalendarView,
  FocusTimerStrip,
  TeamsDialog,
  InvitationsDialog,
  JoinProjectDialog,
  ProjectSharingDialog,
  TableView,
  WorkspaceViewBar,
  type BoardCardNode,
  type CalendarTaskItem,
  type TableTaskGroup,
  type TableTaskRow,
} from "./ds";
import { BrandMark } from "./ds/BrandMark";
import { EmptyState } from "./ds/EmptyState";
import { ProjectDialog, type ProjectDialogProps } from "./ds/ProjectDialog";
import { ProjectTree } from "./ds/ProjectTree";
import { QuickAddBar } from "./ds/QuickAddBar";
import { ResponsiveDialog } from "./ds/ResponsiveDialog";
import { SharedTaskEditor } from "./ds/SharedTaskEditor";
import { TaskDetailPanel } from "./ds/TaskDetailPanel";
import { TaskTree } from "./ds/TaskTree";
import { Badge } from "./reui/badge";
import { Button } from "./ui/button";
import { civilDateToLocalNoon, cn, formatCivilDateLabel } from "@/lib/utils";

interface WorkspaceProps {
  scope: InboxScope;
  onSignedOut(): void;
  signOut(): Promise<void>;
}

const LABEL_COLOR_TEXT: Record<LabelColor, string> = {
  vermilion: "text-brand-accent",
  amber: "text-warning",
  cobalt: "text-priority-3",
  emerald: "text-success",
  violet: "text-info",
  slate: "text-muted-foreground",
};

function isSharedProject(project: WorkspaceProjectGrant | undefined): boolean {
  return project?.kind === "restricted" || project?.kind === "team";
}

function isViewerProject(project: WorkspaceProjectGrant | undefined): boolean {
  return project?.role === "viewer";
}

function isProjectOwner(project: WorkspaceProjectGrant | undefined, ownerId: string): boolean {
  return Boolean(project && project.ownerId === ownerId);
}

function getLiveOpenCount(project: LocalWorkspaceProject): number {
  return project.loaded ? visibleWorkspaceTasks(project, false).length : project.openTaskCount;
}

function buildProjectTreeNodes(projects: LocalWorkspaceProject[]): ProjectTreeNode[] {
  const active = projects.filter(project => !project.archived);
  const inbox = active.find(project => project.kind === "inbox");
  const personal = active.filter(project => project.kind === "personal");
  const shared = active.filter(project => isSharedProject(project));

  const childrenByParent = new Map<string, LocalWorkspaceProject[]>();
  for (const project of personal) {
    const parentExists =
      project.parentId !== null && personal.some(item => item.projectId === project.parentId);
    const key = parentExists ? project.parentId! : "__root__";
    const list = childrenByParent.get(key) ?? [];
    list.push(project);
    childrenByParent.set(key, list);
  }

  function mapPersonal(project: LocalWorkspaceProject, depth: number): ProjectTreeNode {
    const children =
      depth < MAX_PROJECT_DEPTH
        ? (childrenByParent.get(project.projectId) ?? []).map(child =>
            mapPersonal(child, depth + 1),
          )
        : [];
    return {
      id: project.grantId,
      name: project.name,
      kind: "project",
      visibility: "personal",
      taskCount: getLiveOpenCount(project),
      ...(children.length > 0 ? { children } : {}),
    };
  }

  const nodes: ProjectTreeNode[] = [];
  if (inbox) {
    nodes.push({
      id: "inbox",
      name: "Inbox",
      kind: "personal",
      visibility: "personal",
      taskCount: getLiveOpenCount(inbox),
    });
  }
  for (const project of childrenByParent.get("__root__") ?? []) {
    nodes.push(mapPersonal(project, 1));
  }
  for (const project of shared) {
    nodes.push({
      id: project.grantId,
      name: project.name,
      kind: "project",
      visibility: project.kind === "team" ? "team" : "restricted",
      taskCount: getLiveOpenCount(project),
    });
  }
  return nodes;
}

function getPersonalParentDepth(
  projects: LocalWorkspaceProject[],
  projectId: string,
): number {
  const byId = new Map(projects.map(project => [project.projectId, project]));
  let depth = 1;
  let cursor = byId.get(projectId)?.parentId ?? null;
  const seen = new Set<string>([projectId]);
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    depth += 1;
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return depth;
}

function getDescendantIds(
  projects: LocalWorkspaceProject[],
  rootProjectId: string,
): Set<string> {
  const excluded = new Set<string>([rootProjectId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const project of projects) {
      if (project.parentId && excluded.has(project.parentId) && !excluded.has(project.projectId)) {
        excluded.add(project.projectId);
        changed = true;
      }
    }
  }
  return excluded;
}

function formatUpcomingDayHeading(dateStr: string, todayStr: string, tomorrowStr: string): string {
  if (dateStr === todayStr) return "Today";
  if (dateStr === tomorrowStr) return "Tomorrow";
  const date = civilDateToLocalNoon(dateStr);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(date);
}

function getViewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function formatFocusCompletedLabel(iso: string, todayStr: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const localDateStr = `${String(date.getFullYear()).padStart(4, "0")}-${String(
    date.getMonth() + 1,
  ).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const yesterdayStr = addCivilDays(todayStr, -1);
  if (localDateStr === todayStr) return `Today, ${hh}:${mm}`;
  if (localDateStr === yesterdayStr) return `Yesterday, ${hh}:${mm}`;
  const formattedDay = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
  }).format(date);
  return `${formattedDay}, ${hh}:${mm}`;
}

function toShowcaseTask(
  task: WorkspaceTask,
  project: LocalWorkspaceProject,
  labelNameById: Map<string, string>,
  sectionName: string,
  todayStr: string,
  tomorrowStr: string,
  viewerTz: string,
): ShowcaseTask {
  let dueLabel: string | undefined;
  let dueTime: string | undefined;
  if (task.dueDate) {
    const baseLabel = formatCivilDateLabel(task.dueDate, todayStr, tomorrowStr);
    const repeat = formatRecurrenceSummary(task.recurrence);
    dueLabel = repeat ? `${baseLabel} · ${repeat}` : baseLabel;
    if (task.dueTime) {
      dueTime = task.dueTz
        ? formatTimeInViewerZone(task.dueDate, task.dueTime, task.dueTz, viewerTz).time
        : task.dueTime;
    }
  }
  const showDeadline =
    task.deadlineDate !== null &&
    !(task.recurrence !== null && task.deadlineDate < todayStr);
  return {
    id: task.id,
    title: task.title,
    projectId: project.projectId,
    projectName: project.name,
    section: sectionName,
    priority: task.priority,
    completed: task.completed,
    ...(dueLabel ? { dueLabel } : {}),
    ...(dueTime ? { dueTime } : {}),
    overdue: Boolean(task.dueDate && task.dueDate < todayStr && !task.completed),
    ...(showDeadline && task.deadlineDate
      ? { deadlineLabel: formatCivilDateLabel(task.deadlineDate, todayStr, tomorrowStr) }
      : {}),
    ...(task.durationMinutes !== null && task.durationMinutes > 0
      ? { durationMinutes: task.durationMinutes }
      : {}),
    labels: task.labelIds
      .map(id => labelNameById.get(id))
      .filter((name): name is string => Boolean(name)),
    shared: isSharedProject(project),
    hasPrivateLink: Boolean(task.privateUrls?.length),
    readOnly: Boolean(task.readOnly || isViewerProject(project)),
    subtasks: [],
  };
}

function collectTreeTasks(nodes: TaskTreeNode[]): WorkspaceTask[] {
  const collected: WorkspaceTask[] = [];
  const walk = (list: TaskTreeNode[]) => {
    for (const node of list) {
      collected.push(node.task);
      if (node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return collected;
}

function collectParentHints(nodes: TaskTreeNode[]): Record<string, string> {
  const hints: Record<string, string> = {};
  const walk = (list: TaskTreeNode[]) => {
    for (const node of list) {
      if (node.orphanedParentTitle) {
        hints[node.task.id] = node.orphanedParentTitle;
      }
      if (node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return hints;
}

function toShowcaseTaskNode(
  node: TaskTreeNode,
  projectById: Map<string, LocalWorkspaceProject>,
  labelNameById: Map<string, string>,
  sectionNameForTask: (task: WorkspaceTask) => string,
  todayStr: string,
  tomorrowStr: string,
  viewerTz: string,
): ShowcaseTask | null {
  const project = projectById.get(node.task.projectId);
  if (!project) return null;
  const base = toShowcaseTask(
    node.task,
    project,
    labelNameById,
    sectionNameForTask(node.task),
    todayStr,
    tomorrowStr,
    viewerTz,
  );
  return {
    ...base,
    subtasks: node.children
      .map(child =>
        toShowcaseTaskNode(
          child,
          projectById,
          labelNameById,
          sectionNameForTask,
          todayStr,
          tomorrowStr,
          viewerTz,
        ),
      )
      .filter((child): child is ShowcaseTask => child !== null),
  };
}

function toBoardCardNode(
  node: TaskTreeNode,
  projectById: Map<string, LocalWorkspaceProject>,
): BoardCardNode | null {
  const project = projectById.get(node.task.projectId);
  if (!project) return null;
  return {
    task: node.task,
    grantId: project.grantId,
    projectName: project.name,
    isShared: isSharedProject(project),
    depth: node.depth,
    children: node.children
      .map(child => toBoardCardNode(child, projectById))
      .filter((child): child is BoardCardNode => child !== null),
    ...(node.orphanedParentTitle ? { orphanedParentTitle: node.orphanedParentTitle } : {}),
  };
}

function dedupeTasksById(
  items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>,
): WorkspaceTask[] {
  const seen = new Set<string>();
  const tasks: WorkspaceTask[] = [];
  for (const { task } of items) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    tasks.push(task);
  }
  return tasks;
}

function SharedComposer({
  project,
  onCreate,
  onSaveDraft,
  onClearDraft,
}: {
  project: LocalWorkspaceProject;
  onCreate: (title: string) => Promise<void>;
  onSaveDraft: (draft: { title: string; baseVersion: number }) => Promise<void>;
  onClearDraft: () => Promise<void>;
}) {
  const initial = project.drafts["new"];
  const [title, setTitle] = useState(initial?.title ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const queue = useRef(Promise.resolve());

  function handleChange(value: string) {
    setTitle(value);
    setError("");
    const next = { title: value, baseVersion: 0 };
    queue.current = queue.current.then(async () => {
      try {
        await onSaveDraft(next);
      } catch {
        setError("Draft not saved. Copy it before leaving this page.");
      }
    });
  }

  async function handleSave() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await queue.current;
      await onCreate(title);
      await onClearDraft();
      setTitle("");
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message.trim()
          ? caught.message
          : "Could not save on this device. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SharedTaskEditor
      value={title}
      onChange={handleChange}
      onSave={() => void handleSave()}
      busy={busy}
      error={error || undefined}
    />
  );
}

function ConflictCard({
  taskId,
  conflict,
  serverTask,
  onResolve,
}: {
  taskId: string;
  conflict: WorkspaceConflictDraft;
  serverTask: WorkspaceTask | undefined;
  onResolve: (
    resolution: "keep-server" | "use-local" | "save-as-new" | "discard",
    localOverrides?: Partial<WorkspaceConflictDraft>,
  ) => Promise<void>;
}) {
  const [localTitle, setLocalTitle] = useState(conflict.localTitle ?? serverTask?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function resolve(
    resolution: "keep-server" | "use-local" | "save-as-new" | "discard",
    overrides?: Partial<WorkspaceConflictDraft>,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onResolve(resolution, overrides);
    } catch {
      setError("Could not resolve this conflict. Try again.");
      setBusy(false);
    }
  }

  if (conflict.deleted) {
    return (
      <div
        role="alert"
        data-conflict-task-id={taskId}
        className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            className="size-4 text-warning"
          />
          <Badge variant="warning-light" radius="full">
            Task was deleted
          </Badge>
          <span className="text-xs text-foreground">
            This task was deleted on another device. Your edits are still saved here.
          </span>
        </div>
        {(conflict.localTitle || conflict.localDescription) && (
          <div className="space-y-1 rounded-lg border border-border bg-background p-3 text-sm">
            {conflict.localTitle && (
              <p className="font-medium text-foreground [overflow-wrap:anywhere]">
                {conflict.localTitle}
              </p>
            )}
            {conflict.localDescription && (
              <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
                {conflict.localDescription}
              </p>
            )}
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button
            type="button"
            disabled={busy}
            onClick={() => void resolve("save-as-new")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Save as new task
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void resolve("discard")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Discard draft
          </Button>
        </div>
      </div>
    );
  }

  if (conflict.completedVsReschedule) {
    return (
      <div
        role="alert"
        data-conflict-task-id={taskId}
        className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            className="size-4 text-warning"
          />
          <Badge variant="warning-light" radius="full">
            Schedule conflict
          </Badge>
          <span className="text-xs text-foreground">
            This task was both completed and rescheduled while offline. Reminders are paused until you choose which version to keep.
          </span>
        </div>
        {serverTask && (
          <div className="space-y-1 rounded-lg border border-border bg-background p-3 text-sm">
            <p className="font-medium text-foreground [overflow-wrap:anywhere]">
              {serverTask.title}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              Server state: {serverTask.completed ? "Completed" : "Open"}
              {serverTask.dueDate ? ` · Due ${serverTask.dueDate}` : " · No due date"}
              {serverTask.dueTime ? ` ${serverTask.dueTime}` : ""}
            </p>
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button
            type="button"
            disabled={busy}
            onClick={() => void resolve("use-local")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Use my version
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void resolve("keep-server")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Keep server schedule
          </Button>
        </div>
      </div>
    );
  }

  if (!conflict.fields.includes("title")) {
    return (
      <div
        role="alert"
        data-conflict-task-id={taskId}
        className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            className="size-4 text-warning"
          />
          <Badge variant="warning-light" radius="full">
            Version conflict
          </Badge>
          <span className="text-xs text-foreground">
            {serverTask?.title ?? "This task"} changed on another device ({conflict.fields.join(", ")}).
          </span>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button
            type="button"
            disabled={busy}
            onClick={() => void resolve("use-local")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Use my version
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void resolve("keep-server")}
            className="min-h-11 w-full sm:w-auto sm:min-h-9"
          >
            Keep server version
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div data-conflict-task-id={taskId}>
      <SharedTaskEditor
        value={localTitle}
        onChange={setLocalTitle}
        currentTitle={serverTask?.title ?? ""}
        busy={busy}
        error={error || undefined}
        onSave={() => void resolve("use-local", { localTitle })}
        onCancel={() => void resolve("keep-server")}
      />
    </div>
  );
}

function Images({ scope, project, taskId }: {
  scope: InboxScope;
  project: LocalWorkspaceProject;
  taskId: string | null;
}) {
  const { projectId, grantId } = project;
  const target = useMemo(() => ({
    scope: { ...scope, projectId, grantId },
    taskId,
  }), [scope, projectId, grantId, taskId]);
  const waiting = project.creating || project.pending.some(op => op.kind === "task.create" && op.taskId === taskId);
  const controls = useAttachments(target, waiting);
  return (
    <AttachmentPanel
      controls={controls}
      shared={isSharedProject(project)}
      readOnly={isViewerProject(project)}
    />
  );
}

function ProjectLink({ token, scope, onClose, onJoined, onSignedOut }: {
  token: string;
  scope: InboxScope;
  onClose: () => void;
  onJoined: () => void;
  onSignedOut: () => void;
}) {
  const [preview, setPreview] = useState<{ name: string; role: ShareRole } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fail = useCallback((error: unknown) => {
    if (error instanceof ShareApiError && error.kind === "session") {
      onSignedOut();
      return;
    }
    setPreview(null);
    setError(error instanceof ShareApiError && error.kind === "offline"
      ? error.message
      : "You may already have access, or the link is unavailable. Check your projects or ask for a new link.");
  }, [onSignedOut]);
  useEffect(() => {
    let active = true;
    void previewInviteLink(scope, token).then(
      result => { if (active) setPreview(result); },
      error => { if (active) fail(error); },
    );
    return () => { active = false; };
  }, [attempt, fail, scope, token]);
  return <JoinProjectDialog preview={preview} busy={busy} error={error} onClose={onClose}
    onRetry={() => { setError(null); setAttempt(value => value + 1); }}
    onJoin={async () => {
      setBusy(true);
      try {
        await updateInvitation({ scope, action: "joinLink", token });
        onJoined();
      } catch (error) {
        fail(error);
        setBusy(false);
      }
    }} />;
}

function TeamWorkspace({ scope, token, onClose, onSignedOut, onChanged }: {
  scope: InboxScope;
  token: string;
  onClose: () => void;
  onSignedOut: () => void;
  onChanged: () => void;
}) {
  const [view, setView] = useState<TeamView | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const team = view && "teamId" in view ? view : null;
  const fail = useCallback((cause: unknown) => {
    if (cause instanceof ShareApiError && cause.kind === "session") return onSignedOut();
    setError(cause instanceof Error ? cause.message : "Could not reach TodoWow.");
    setBusy(false);
  }, [onSignedOut]);
  useEffect(() => {
    let active = true;
    void loadTeams(scope, undefined, token).then(
      data => { if (active) { setView(data); setBusy(false); } },
      cause => { if (active) fail(cause); },
    );
    return () => { active = false; };
  }, [scope, token, fail]);

  async function open(teamId?: string, preview?: string) {
    setBusy(true);
    setError("");
    setMessage("");
    setLink(null);
    try {
      setView(await loadTeams(scope, teamId, preview));
      setBusy(false);
    } catch (cause) { fail(cause); }
  }

  return <TeamsDialog view={view} actor={scope.ownerId} busy={busy} error={error} message={message}
    url={link && team?.link?.id === link.id ? link.url : ""} onClose={onClose} onOpen={open}
    onRetry={() => open(team?.teamId, !view || "preview" in view ? token : undefined)}
    onAction={async (action, fields = {}) => {
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const result = await changeTeam(scope, action, action === "joinLink" ? { token } : fields);
        if (result.token && result.id) setLink({ id: result.id, url: location.origin + "/#teamInvite=" + result.token });
        onChanged();
        const next = action === "leave" ? undefined : result.teamId ?? team?.teamId;
        setView(await loadTeams(scope, next));
        if (result.count !== undefined) setMessage(result.count ? `Invitations sent · ${result.count}` : "Everyone already has access or an invitation.");
        setBusy(false);
        return true;
      } catch (cause) { fail(cause); return false; }
    }} />;
}

export function Workspace({ scope, onSignedOut, signOut }: WorkspaceProps) {
  const isMobile = useIsMobile();
  const {
    projects,
    inboxProject,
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
    createTask,
    updateTask,
    completeOccurrence,
    setTaskLabels,
    moveTask,
    deleteTask,
    resolveConflict,
    saveSharedDraft,
    clearSharedDraft,
  } = useWorkspace(scope, onSignedOut);

  const [navOpen, setNavOpen] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [overdueCollapsed, setOverdueCollapsed] = useState(false);
  const [unscheduledCollapsed, setUnscheduledCollapsed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [focusError, setFocusError] = useState("");
  const [focusHistoryOpen, setFocusHistoryOpen] = useState(false);
  const [imageGrant, setImageGrant] = useState<string | null>(null);
  const [sharingGrantId, setSharingGrantId] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [shareReview, setShareReview] = useState<ShareReviewResult | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [autoAccept, setAutoAccept] = useState(false);
  const [teamToken, setTeamToken] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState("");
  const [invitationsOpen, setInvitationsOpen] = useState(false);
  const [invitations, setInvitations] = useState<ProjectInvitation[] | null>(null);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [invitationsError, setInvitationsError] = useState<string | null>(null);
  const [viewerCollapsedSections, setViewerCollapsedSections] = useState<Record<string, boolean>>({});
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [detailTarget, setDetailTarget] = useState<{ grantId: string; taskId: string } | null>(null);
  const [dialogMode, setDialogMode] = useState<ProjectDialogProps["mode"] | null>(null);
  const [anchorDateByView, setAnchorDateByView] = useState<Record<string, string>>({});

  const todayStr = localTodayDate();
  const tomorrowStr = addCivilDays(todayStr, 1);
  const viewerTz = useMemo(() => getViewerTimeZone(), []);

  const activeProjects = useMemo(
    () => projects.filter(project => !project.archived),
    [projects],
  );
  useAttachmentSync(scope, activeProjects);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    function readLink() {
      const params = new URLSearchParams(location.hash.slice(1));
      const team = params.get("teamInvite");
      if (team !== null) {
        history.replaceState(history.state, "", location.pathname + location.search);
        setTeamToken(team || "invalid");
        return;
      }
      const token = params.get("projectInvite");
      if (token === null) return;
      history.replaceState(history.state, "", location.pathname + location.search);
      setLinkToken(token || "invalid");
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);

  const loadInvitations = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setInvitationsLoading(true);
    setInvitationsError(null);
    try {
      const { items, autoAccept } = await fetchInvitations(scope);
      setAutoAccept(autoAccept);
      setInvitations(items);
    } catch (caught) {
      if (caught instanceof ShareApiError && caught.kind === "session") {
        onSignedOut();
        return;
      }
      setInvitationsError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not load invitations. Try again.",
      );
    } finally {
      setInvitationsLoading(false);
    }
  }, [scope, onSignedOut]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      void fetchInvitations(scope).then(
        ({ items, autoAccept }) => {
          if (!active) return;
          setAutoAccept(autoAccept);
          setInvitations(items);
          setInvitationsError(null);
        },
        caught => {
          if (!active) return;
          if (caught instanceof ShareApiError && caught.kind === "session") {
            onSignedOut();
            return;
          }
          setInvitationsError(
            caught instanceof Error && caught.message.trim().length > 0
              ? caught.message
              : "Could not load invitations. Try again.",
          );
        },
      );
    };
    refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) refresh();
    }, 30_000);
    const handleResume = () => {
      if (!document.hidden && navigator.onLine) refresh();
    };
    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleResume);
    document.addEventListener("visibilitychange", handleResume);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [scope, onSignedOut]);

  const sharingProject = useMemo(
    () => (sharingGrantId ? projects.find(project => project.grantId === sharingGrantId) : undefined),
    [projects, sharingGrantId],
  );
  const sharingIsOwner = isProjectOwner(sharingProject, scope.ownerId);
  const sharingHasUnsynced = Boolean(
    sharingProject && (sharingProject.creating || sharingProject.pending.length > 0),
  );

  const loadShareReview = useCallback(
    async (project: LocalWorkspaceProject) => {
      if (!online || project.creating || project.pending.length > 0) return;
      setShareLoading(true);
      setShareError(null);
      try {
        const result = await fetchShareReview({
          ...scope,
          projectId: project.projectId,
          grantId: project.grantId,
        });
        setShareReview(result);
      } catch (caught) {
        if (caught instanceof ShareApiError && caught.kind === "session") {
          onSignedOut();
          return;
        }
        if (caught instanceof ShareApiError && caught.kind === "revoked") {
          setSharingGrantId(null);
          setShareReview(null);
          retry();
          return;
        }
        setShareError(
          caught instanceof Error && caught.message.trim().length > 0
            ? caught.message
            : "Could not load sharing details. Try again.",
        );
      } finally {
        setShareLoading(false);
      }
    },
    [online, onSignedOut, retry, scope],
  );

  const sharingProjectId = sharingProject?.projectId ?? null;
  const sharingProjectGrantId = sharingProject?.grantId ?? null;
  const sharingProjectVersion = sharingProject?.version ?? 0;

  useEffect(() => {
    if (!sharingProjectId || !sharingProjectGrantId || !online || (sharingIsOwner && sharingHasUnsynced)) {
      return;
    }
    let active = true;
    const target = { ...scope, projectId: sharingProjectId, grantId: sharingProjectGrantId };
    const request = sharingIsOwner ? fetchShareReview(target) : fetchCollaborators(target);
    void request.then(
      result => {
        if (!active) return;
        if (Array.isArray(result)) setCollaborators(result);
        else setShareReview(result);
        setShareError(null);
        setShareLoading(false);
      },
      caught => {
        if (!active) return;
        setShareLoading(false);
        if (caught instanceof ShareApiError && caught.kind === "session") {
          onSignedOut();
          return;
        }
        if (caught instanceof ShareApiError && caught.kind === "revoked") {
          setSharingGrantId(null);
          setShareReview(null);
          retry();
          return;
        }
        setShareError(
          caught instanceof Error && caught.message.trim().length > 0
            ? caught.message
            : "Could not load sharing details. Try again.",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [online, onSignedOut, retry, scope, sharingHasUnsynced, sharingIsOwner, sharingProjectGrantId, sharingProjectId, sharingProjectVersion]);

  const handleOpenSharing = (project: LocalWorkspaceProject) => {
    const ownerView = isProjectOwner(project, scope.ownerId);
    const syncedNow = online && !project.creating && project.pending.length === 0;
    setShareReview(null);
    setShareError(null);
    setCollaborators([]);
    setShareLoading(ownerView ? syncedNow : online);
    setSharingGrantId(project.grantId);
  };

  const handleInviteMember = async (input: {
    guest?: boolean;
    email: string;
    role: ShareRole;
    confirmation: string;
  }) => {
    if (!sharingProject) return;
    try {
      await sendProjectInvitation(
        { ...scope, projectId: sharingProject.projectId, grantId: sharingProject.grantId },
        input,
      );
      retry();
      await loadShareReview(sharingProject);
    } catch (caught) {
      if (caught instanceof ShareApiError && caught.kind === "session") {
        onSignedOut();
        return;
      }
      if (caught instanceof ShareApiError && caught.kind === "revoked") {
        setSharingGrantId(null);
        retry();
        return;
      }
      if (caught instanceof ShareApiError && caught.kind === "conflict") {
        await loadShareReview(sharingProject);
        throw new Error(
          "This project changed while you were reviewing it. Check the updated review and try again.",
        );
      }
      throw caught;
    }
  };

  const handleRemoveMember = async (id: string) => {
    if (!sharingProject) return;
    try {
      await removeProjectAccess(
        { ...scope, projectId: sharingProject.projectId, grantId: sharingProject.grantId },
        id,
      );
      retry();
      await loadShareReview(sharingProject);
    } catch (caught) {
      if (caught instanceof ShareApiError && caught.kind === "session") {
        onSignedOut();
        return;
      }
      if (caught instanceof ShareApiError && caught.kind === "revoked") {
        setSharingGrantId(null);
        retry();
        return;
      }
      throw caught;
    }
  };

  const handleLeaveSharedProject = async () => {
    if (!sharingProject) return;
    try {
      await leaveSharedProject({
        ...scope,
        projectId: sharingProject.projectId,
        grantId: sharingProject.grantId,
      });
      setSharingGrantId(null);
      setShareReview(null);
      await syncQueuedAttachments(scope, { projects: activeProjects }).catch(() => {});
      retry();
    } catch (caught) {
      if (caught instanceof ShareApiError && caught.kind === "session") {
        onSignedOut();
        return;
      }
      if (caught instanceof ShareApiError && caught.kind === "revoked") {
        setSharingGrantId(null);
        setShareReview(null);
        await syncQueuedAttachments(scope, { projects: activeProjects }).catch(() => {});
        retry();
        return;
      }
      throw caught;
    }
  };

  const handleRespondInvitation = async (id: string, action: "accept" | "decline") => {
    try {
      await respondToInvitation(scope, id, action);
      await loadInvitations();
      if (action === "accept") retry();
    } catch (caught) {
      if (caught instanceof ShareApiError && caught.kind === "session") {
        onSignedOut();
        return;
      }
      if (caught instanceof ShareApiError && caught.kind === "conflict") {
        await loadInvitations();
        throw new Error("This invitation is no longer available.");
      }
      throw caught;
    }
  };
  const treeNodes = useMemo(() => buildProjectTreeNodes(projects), [projects]);

  const activePersonalLabels = useMemo(
    () => personalLabels.filter(label => !label.archived),
    [personalLabels],
  );

  const selectedProject = useMemo(() => {
    if (selectedView.kind === "inbox") return inboxProject;
    if (selectedView.kind === "project") {
      return projects.find(project => project.grantId === selectedView.grantId);
    }
    return undefined;
  }, [inboxProject, projects, selectedView]);

  const currentViewKey = useMemo(() => {
    if (selectedView.kind === "today") return getWorkspaceViewKey({ kind: "today" });
    if (selectedView.kind === "upcoming") return getWorkspaceViewKey({ kind: "upcoming" });
    if (selectedView.kind === "inbox") return getWorkspaceViewKey({ kind: "inbox" });
    if (selectedView.kind === "label") {
      return getWorkspaceViewKey({ kind: "label", labelId: selectedView.labelId });
    }
    return selectedProject
      ? getWorkspaceViewKey({ kind: "project", projectId: selectedProject.projectId })
      : null;
  }, [selectedProject, selectedView]);

  const isGlobalView =
    selectedView.kind === "today" ||
    selectedView.kind === "upcoming" ||
    selectedView.kind === "label";

  const savedPref = currentViewKey ? viewPreferences[currentViewKey] : undefined;
  const effectiveLayout: LiveLayoutView =
    savedPref?.layout === "board" ||
    savedPref?.layout === "calendar" ||
    savedPref?.layout === "table"
      ? savedPref.layout
      : "list";
  const effectiveGroupBy: GroupByOption = savedPref?.groupBy ?? "section";
  const effectiveCalendarSpan: CalendarSpan =
    savedPref?.calendarSpan ?? (isMobile ? "day" : "week");
  const activeBoardGroupKey = savedPref?.boardGroupKey ?? null;
  const defaultTableColumns = isGlobalView
    ? DEFAULT_MULTI_PROJECT_TABLE_COLUMNS
    : DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS;
  const effectiveTableColumns: TableColumnKey[] =
    savedPref?.tableColumns !== undefined && savedPref.tableColumns !== null
      ? savedPref.tableColumns
      : [...defaultTableColumns];

  const updateViewPreference = (
    patch: Partial<
      Pick<
        WorkspaceViewPreference,
        "layout" | "groupBy" | "calendarSpan" | "boardGroupKey" | "tableColumns"
      >
    >,
  ) => {
    if (!currentViewKey) return;
    setActionError("");
    const nextTableColumns =
      patch.tableColumns !== undefined ? patch.tableColumns : savedPref?.tableColumns;
    void setViewPreference({
      viewKey: currentViewKey,
      layout: effectiveLayout,
      groupBy: effectiveGroupBy,
      calendarSpan: savedPref?.calendarSpan ?? null,
      boardGroupKey: activeBoardGroupKey,
      ...(nextTableColumns !== undefined ? { tableColumns: nextTableColumns } : {}),
      ...patch,
    }).catch(() => {
      setActionError("Could not save view preference on this device. Try again.");
    });
  };

  const showViewBar =
    currentViewKey !== null &&
    ((selectedView.kind !== "inbox" && selectedView.kind !== "project") ||
      Boolean(selectedProject));

  const projectById = useMemo(() => {
    const map = new Map<string, LocalWorkspaceProject>();
    for (const project of projects) map.set(project.projectId, project);
    return map;
  }, [projects]);

  const projectNamesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects) map.set(project.projectId, project.name);
    return map;
  }, [projects]);

  const allActiveSections = useMemo(() => {
    const list: WorkspaceSection[] = [];
    for (const project of activeProjects) {
      for (const section of project.sections) {
        if (!section.archived) list.push(section);
      }
    }
    return list;
  }, [activeProjects]);

  const sectionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects) {
      for (const section of project.sections) {
        map.set(section.id, section.name);
      }
    }
    return map;
  }, [projects]);

  const selectedSharedLabels = useMemo(() => {
    if (!selectedProject || !isSharedProject(selectedProject)) return [];
    return selectedProject.labels.filter(label => !label.archived);
  }, [selectedProject]);

  const allLabelMap = useMemo(() => {
    const map = new Map<string, WorkspaceLabel>();
    for (const label of personalLabels) map.set(label.id, label);
    for (const project of projects) {
      for (const label of project.labels) map.set(label.id, label);
    }
    return map;
  }, [personalLabels, projects]);

  const labelNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const [id, label] of allLabelMap.entries()) map.set(id, label.name);
    return map;
  }, [allLabelMap]);

  const selectedLabel =
    selectedView.kind === "label" ? allLabelMap.get(selectedView.labelId) : undefined;

  const currentHeading =
    selectedView.kind === "today"
      ? "Today"
      : selectedView.kind === "upcoming"
        ? "Upcoming"
        : selectedView.kind === "inbox"
          ? "Inbox"
          : selectedView.kind === "label"
            ? (selectedLabel?.name ?? "Label")
            : (selectedProject?.name ?? "Project");

  const selectedTreeId =
    selectedView.kind === "inbox"
      ? "inbox"
      : selectedView.kind === "project"
        ? selectedView.grantId
        : "";

  const hasPending =
    hasPendingFocus ||
    (selectedProject?.pending.length ?? 0) > 0 ||
    (isGlobalView && projects.some(project => project.pending.length > 0));

  const visibleConflicts = useMemo(() => {
    if (isGlobalView) {
      const list: Array<{
        project: LocalWorkspaceProject;
        taskId: string;
        conflict: WorkspaceConflictDraft;
      }> = [];
      for (const project of activeProjects) {
        for (const [taskId, conflict] of Object.entries(project.conflicts)) {
          list.push({ project, taskId, conflict });
        }
      }
      return list;
    }
    if (!selectedProject) return [];
    return Object.entries(selectedProject.conflicts).map(([taskId, conflict]) => ({
      project: selectedProject,
      taskId,
      conflict,
    }));
  }, [activeProjects, isGlobalView, selectedProject]);

  const hasConflicts = visibleConflicts.length > 0;
  const failed = status === "offline" || status === "blocked" || status === "storage";

  const statusText =
    status === "blocked"
      ? "Sync paused"
      : status === "offline"
        ? "Offline"
        : status === "storage"
          ? "Could not read local storage"
          : hasConflicts
            ? "Choose a version"
            : status === "synced" && !hasPending
              ? "Saved to server"
              : "Syncing…";

  const handleSelectView = (view: { kind: "today" } | { kind: "upcoming" }) => {
    selectView(view);
    setNavOpen(false);
    setActionError("");
  };

  const handleSelectTree = (id: string) => {
    if (id === "inbox") selectView({ kind: "inbox" });
    else selectView({ kind: "project", grantId: id });
    setNavOpen(false);
    setActionError("");
  };

  const handleSelectLabel = (labelId: string) => {
    selectView({ kind: "label", labelId });
    setNavOpen(false);
    setActionError("");
  };

  const openCreateProjectDialog = () => {
    const parentOptions = activeProjects
      .filter(
        project =>
          project.kind === "personal" &&
          getPersonalParentDepth(projects, project.projectId) < MAX_PROJECT_DEPTH,
      )
      .map(project => ({ value: project.projectId, label: project.name }));

    setDialogMode({
      kind: "project-create",
      parentOptions,
      onSubmit: async ({ name, parentId, description }) => {
        const created = await createProject({ name, parentId, description });
        selectView({ kind: "project", grantId: created.grantId });
        setNavOpen(false);
      },
    });
  };

  const openEditProjectDialog = (project: LocalWorkspaceProject) => {
    const excluded = getDescendantIds(projects, project.projectId);
    const parentOptions = activeProjects
      .filter(
        item =>
          item.kind === "personal" &&
          !excluded.has(item.projectId) &&
          getPersonalParentDepth(projects, item.projectId) < MAX_PROJECT_DEPTH,
      )
      .map(item => ({ value: item.projectId, label: item.name }));

    setDialogMode({
      kind: "project-edit",
      project,
      parentOptions,
      onSubmit: async ({ name, parentId, description, archived }) => {
        await updateProject(project.grantId, {
          baseVersion: project.version,
          name,
          parentId,
          description,
          archived,
        });
        if (archived) selectView({ kind: "inbox" });
      },
    });
  };

  const openCreateSectionDialog = (project: LocalWorkspaceProject) => {
    setDialogMode({
      kind: "section-create",
      projectName: project.name,
      allowLinks: !isSharedProject(project),
      onSubmit: async ({ name, description }) => {
        await createSection(project.grantId, { name, description });
      },
    });
  };

  const openEditSectionDialog = (project: LocalWorkspaceProject, section: WorkspaceSection) => {
    setDialogMode({
      kind: "section-edit",
      section,
      allowLinks: !isSharedProject(project),
      onSubmit: async ({ name, description, archived }) => {
        await updateSection(project.grantId, {
          sectionId: section.id,
          baseVersion: section.version,
          name,
          description,
          archived,
        });
      },
    });
  };

  const openCreateLabelDialog = () => {
    const sharedProject =
      selectedProject && isSharedProject(selectedProject) && !isViewerProject(selectedProject)
        ? selectedProject
        : undefined;
    setDialogMode({
      kind: "label-create",
      ...(sharedProject ? { sharedProjectName: sharedProject.name } : {}),
      onSubmit: async ({ name, color, shared }) => {
        const useShared = Boolean(sharedProject) && shared;
        await createLabel({
          projectId: useShared && sharedProject ? sharedProject.projectId : null,
          ...(useShared && sharedProject ? { grantId: sharedProject.grantId } : {}),
          name,
          color,
        });
      },
    });
  };

  const handleSignOut = async () => {
    setLeaving(true);
    setActionError("");
    try {
      await signOut();
    } catch {
      setActionError("Could not sign out. Reconnect and try again.");
      setLeaving(false);
    }
  };

  const detailProject = detailTarget
    ? projects.find(project => project.grantId === detailTarget.grantId)
    : undefined;
  const detailTask =
    detailTarget && detailProject
      ? visibleWorkspaceTasks(detailProject, true).find(task => task.id === detailTarget.taskId) ??
        detailProject.tasks.find(task => task.id === detailTarget.taskId) ??
        null
      : null;

  const projectVisibleTasks = useMemo(() => {
    if (!selectedProject) return [];
    return visibleWorkspaceTasks(selectedProject, showCompleted);
  }, [selectedProject, showCompleted]);

  const projectReferenceTasks = useMemo(() => {
    if (!selectedProject) return [];
    return visibleWorkspaceTasks(selectedProject, true);
  }, [selectedProject]);

  const projectTreeRoots = useMemo(() => {
    if (!selectedProject) return [];
    return buildTaskTree(projectVisibleTasks, projectReferenceTasks);
  }, [selectedProject, projectVisibleTasks, projectReferenceTasks]);

  const activeSections = useMemo(() => {
    if (!selectedProject) return [];
    return [...selectedProject.sections]
      .filter(section => !section.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  }, [selectedProject]);

  const activeSectionIds = useMemo(
    () => new Set(activeSections.map(section => section.id)),
    [activeSections],
  );

  const unsectionedRoots = useMemo(
    () =>
      projectTreeRoots.filter(
        node => node.task.sectionId === null || !activeSectionIds.has(node.task.sectionId),
      ),
    [activeSectionIds, projectTreeRoots],
  );

  const allReferenceTasks = useMemo(() => {
    const list: WorkspaceTask[] = [];
    for (const project of activeProjects) {
      list.push(...visibleWorkspaceTasks(project, true));
    }
    return list;
  }, [activeProjects]);

  const itemLookupById = useMemo(() => {
    const map = new Map<string, { project: LocalWorkspaceProject; task: WorkspaceTask }>();
    for (const project of projects) {
      for (const task of visibleWorkspaceTasks(project, true)) {
        map.set(task.id, { project, task });
      }
    }
    return map;
  }, [projects]);

  const allActiveItems = useMemo(() => {
    const items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }> = [];
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, showCompleted)) {
        items.push({ project, task });
      }
    }
    return items;
  }, [activeProjects, showCompleted]);

  const upcomingViewItems = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }> = [];
    for (const entry of allActiveItems) {
      const { task } = entry;
      const include =
        task.dueDate !== null || (!task.completed && (task.durationMinutes ?? 0) > 0);
      if (!include || seen.has(task.id)) continue;
      seen.add(task.id);
      items.push(entry);
    }
    return items;
  }, [allActiveItems]);

  const openOverdueItems = useMemo(() => {
    const items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }> = [];
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, false)) {
        if (task.dueDate !== null && task.dueDate < todayStr) {
          items.push({ project, task });
        }
      }
    }
    return items.sort(
      (a, b) =>
        (a.task.dueDate ?? "").localeCompare(b.task.dueDate ?? "") ||
        a.task.priority - b.task.priority,
    );
  }, [activeProjects, todayStr]);

  const todayCount = useMemo(() => {
    let count = 0;
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, false)) {
        if (task.dueDate !== null && task.dueDate <= todayStr) count += 1;
      }
    }
    return count;
  }, [activeProjects, todayStr]);

  const upcomingCount = useMemo(() => {
    let count = 0;
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, false)) {
        if (task.dueDate !== null || (task.durationMinutes ?? 0) > 0) count += 1;
      }
    }
    return count;
  }, [activeProjects]);

  const todayItems = useMemo(() => {
    return allActiveItems
      .filter(({ task }) => task.dueDate === todayStr)
      .sort(
        (a, b) =>
          (a.task.dueTime ?? "99:99").localeCompare(b.task.dueTime ?? "99:99") ||
          a.task.priority - b.task.priority,
      );
  }, [allActiveItems, todayStr]);

  const dailyCapacity = useMemo(() => {
    let estimatedMinutes = 0;
    let unestimatedCount = 0;
    const seen = new Set<string>();
    for (const { task } of [...openOverdueItems, ...todayItems]) {
      if (task.completed || seen.has(task.id)) continue;
      seen.add(task.id);
      if (task.durationMinutes !== null && task.durationMinutes > 0) {
        estimatedMinutes += task.durationMinutes;
      } else {
        unestimatedCount += 1;
      }
    }
    return { estimatedMinutes, unestimatedCount };
  }, [openOverdueItems, todayItems]);

  const upcomingWindowEnd = addCivilDays(todayStr, 14);
  const upcomingDayGroups = useMemo(() => {
    const groups: Array<{
      date: string;
      heading: string;
      offset: number;
      items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>;
    }> = [];
    for (let offset = 0; offset <= 14; offset += 1) {
      const date = addCivilDays(todayStr, offset);
      const items = allActiveItems
        .filter(({ task }) => task.dueDate === date)
        .sort(
          (a, b) =>
            (a.task.dueTime ?? "99:99").localeCompare(b.task.dueTime ?? "99:99") ||
            a.task.priority - b.task.priority,
        );
      groups.push({
        date,
        heading: formatUpcomingDayHeading(date, todayStr, tomorrowStr),
        offset,
        items,
      });
    }
    return groups;
  }, [allActiveItems, todayStr, tomorrowStr]);

  const laterItems = useMemo(() => {
    return allActiveItems
      .filter(({ task }) => task.dueDate !== null && task.dueDate > upcomingWindowEnd)
      .sort(
        (a, b) =>
          (a.task.dueDate ?? "").localeCompare(b.task.dueDate ?? "") ||
          (a.task.dueTime ?? "99:99").localeCompare(b.task.dueTime ?? "99:99"),
      );
  }, [allActiveItems, upcomingWindowEnd]);

  const unscheduledEstimateItems = useMemo(() => {
    return allActiveItems
      .filter(
        ({ task }) =>
          !task.completed && task.dueDate === null && (task.durationMinutes ?? 0) > 0,
      )
      .sort((a, b) => (b.task.durationMinutes ?? 0) - (a.task.durationMinutes ?? 0));
  }, [allActiveItems]);

  const unscheduledTotalMinutes = useMemo(
    () =>
      unscheduledEstimateItems.reduce(
        (sum, item) => sum + (item.task.durationMinutes ?? 0),
        0,
      ),
    [unscheduledEstimateItems],
  );

  const anyActiveLoaded = activeProjects.some(project => project.loaded);
  const allActiveLoaded =
    activeProjects.length > 0 && activeProjects.every(project => project.loaded);

  const labelViewItems = useMemo(() => {
    if (selectedView.kind !== "label") return [];
    const items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }> = [];
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, showCompleted)) {
        if (task.labelIds.includes(selectedView.labelId)) {
          items.push({ project, task });
        }
      }
    }
    return items;
  }, [activeProjects, selectedView, showCompleted]);

  const todayTreeRoots = useMemo(
    () => buildTaskTree(dedupeTasksById(todayItems), allReferenceTasks),
    [allReferenceTasks, todayItems],
  );

  const upcomingTreeRoots = useMemo(
    () => buildTaskTree(dedupeTasksById(upcomingViewItems), allReferenceTasks),
    [allReferenceTasks, upcomingViewItems],
  );

  const labelTreeRoots = useMemo(
    () => buildTaskTree(dedupeTasksById(labelViewItems), allReferenceTasks),
    [allReferenceTasks, labelViewItems],
  );

  const projectGroupedRoots = useMemo(
    () =>
      groupRootItemsForBoard(projectTreeRoots, {
        groupBy: effectiveGroupBy,
        sections: activeSections,
        labelsById: allLabelMap,
        singleProject: true,
        projectNamesById,
      }),
    [activeSections, allLabelMap, effectiveGroupBy, projectNamesById, projectTreeRoots],
  );

  const todayGroupedRoots = useMemo(
    () =>
      groupRootItemsForBoard(todayTreeRoots, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      }),
    [allActiveSections, allLabelMap, effectiveGroupBy, projectNamesById, todayTreeRoots],
  );

  const upcomingGroupedRoots = useMemo(
    () =>
      groupRootItemsForBoard(upcomingTreeRoots, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      }),
    [allActiveSections, allLabelMap, effectiveGroupBy, projectNamesById, upcomingTreeRoots],
  );

  const labelGroupedRoots = useMemo(
    () =>
      groupRootItemsForBoard(labelTreeRoots, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      }),
    [allActiveSections, allLabelMap, effectiveGroupBy, labelTreeRoots, projectNamesById],
  );

  const boardGroups = useMemo<BoardTaskGroup<BoardCardNode>[]>(() => {
    if (effectiveLayout !== "board") return [];

    if (selectedView.kind === "today") {
      const tasks = dedupeTasksById([...openOverdueItems, ...todayItems]);
      const cards = buildTaskTree(tasks, allReferenceTasks)
        .map(node => toBoardCardNode(node, projectById))
        .filter((node): node is BoardCardNode => node !== null);
      return groupRootItemsForBoard(cards, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      });
    }

    if (selectedView.kind === "upcoming") {
      const cards = upcomingTreeRoots
        .map(node => toBoardCardNode(node, projectById))
        .filter((node): node is BoardCardNode => node !== null);
      return groupRootItemsForBoard(cards, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      });
    }

    if (selectedView.kind === "label") {
      const cards = labelTreeRoots
        .map(node => toBoardCardNode(node, projectById))
        .filter((node): node is BoardCardNode => node !== null);
      return groupRootItemsForBoard(cards, {
        groupBy: effectiveGroupBy,
        sections: allActiveSections,
        labelsById: allLabelMap,
        singleProject: false,
        projectNamesById,
      });
    }

    if (!selectedProject) return [];
    if (projectVisibleTasks.length === 0 && activeSections.length === 0) return [];
    const cards = projectTreeRoots
      .map(node => toBoardCardNode(node, projectById))
      .filter((node): node is BoardCardNode => node !== null);
    return groupRootItemsForBoard(cards, {
      groupBy: effectiveGroupBy,
      sections: activeSections,
      labelsById: allLabelMap,
      singleProject: true,
      projectNamesById,
    });
  }, [
    activeSections,
    allActiveSections,
    allLabelMap,
    allReferenceTasks,
    effectiveGroupBy,
    effectiveLayout,
    labelTreeRoots,
    openOverdueItems,
    projectById,
    projectNamesById,
    projectTreeRoots,
    projectVisibleTasks.length,
    selectedProject,
    selectedView.kind,
    todayItems,
    upcomingTreeRoots,
  ]);

  const calendarScopeData = useMemo<{
    items: CalendarTaskItem[];
    unscheduledItems: CalendarTaskItem[];
  }>(() => {
    const toItem = (project: LocalWorkspaceProject, task: WorkspaceTask): CalendarTaskItem => ({
      task,
      grantId: project.grantId,
      projectName: project.name,
      isShared: isSharedProject(project),
      labelNames: task.labelIds
        .map(id => labelNameById.get(id))
        .filter((name): name is string => Boolean(name)),
    });

    if (selectedView.kind === "today" || selectedView.kind === "upcoming") {
      const items = allActiveItems.map(({ project, task }) => toItem(project, task));
      const unscheduledItems: CalendarTaskItem[] = [];
      for (const project of activeProjects) {
        for (const task of visibleWorkspaceTasks(project, false)) {
          if (task.dueDate === null) unscheduledItems.push(toItem(project, task));
        }
      }
      return { items, unscheduledItems };
    }

    if (selectedView.kind === "label") {
      const items = labelViewItems.map(({ project, task }) => toItem(project, task));
      const unscheduledItems = items.filter(
        entry => !entry.task.completed && entry.task.dueDate === null,
      );
      return { items, unscheduledItems };
    }

    if (!selectedProject) return { items: [], unscheduledItems: [] };
    const items = projectVisibleTasks.map(task => toItem(selectedProject, task));
    const unscheduledItems = items.filter(
      entry => !entry.task.completed && entry.task.dueDate === null,
    );
    return { items, unscheduledItems };
  }, [
    activeProjects,
    allActiveItems,
    labelNameById,
    labelViewItems,
    projectVisibleTasks,
    selectedProject,
    selectedView.kind,
  ]);

  const tableGroups = useMemo<TableTaskGroup[]>(() => {
    if (effectiveLayout !== "table") return [];

    const toTableRows = (roots: TaskTreeNode[]): TableTaskRow[] =>
      flattenTaskTreeForTable(roots)
        .map(flat => {
          const project = projectById.get(flat.task.projectId);
          if (!project) return null;
          return {
            task: flat.task,
            grantId: project.grantId,
            projectName: project.name,
            sectionName: flat.task.sectionId ? (sectionNameById.get(flat.task.sectionId) ?? null) : null,
            isShared: isSharedProject(project),
            depth: flat.depth,
            parentTitle: flat.parentTitle,
            subtaskCount: flat.subtaskCount,
            completedSubtaskCount: flat.completedSubtaskCount,
            labelNames: flat.task.labelIds
              .map(id => labelNameById.get(id))
              .filter((name): name is string => Boolean(name)),
          } satisfies TableTaskRow;
        })
        .filter((row): row is TableTaskRow => row !== null);

    const mapGroups = (grouped: BoardTaskGroup<TaskTreeNode>[]): TableTaskGroup[] =>
      grouped
        .map(group => {
          const rows = toTableRows(group.items);
          return {
            key: group.key,
            label: group.label,
            rows,
            taskCount: rows.length,
          };
        })
        .filter(group => group.rows.length > 0);

    if (selectedView.kind === "today") {
      const tasks = dedupeTasksById([...openOverdueItems, ...todayItems]);
      const roots = buildTaskTree(tasks, allReferenceTasks);
      return mapGroups(
        groupRootItemsForBoard(roots, {
          groupBy: effectiveGroupBy,
          sections: allActiveSections,
          labelsById: allLabelMap,
          singleProject: false,
          projectNamesById,
        }),
      );
    }

    if (selectedView.kind === "upcoming") {
      return mapGroups(upcomingGroupedRoots);
    }

    if (selectedView.kind === "label") {
      return mapGroups(labelGroupedRoots);
    }

    if (!selectedProject || projectVisibleTasks.length === 0) return [];
    return mapGroups(projectGroupedRoots);
  }, [
    allActiveSections,
    allLabelMap,
    allReferenceTasks,
    effectiveGroupBy,
    effectiveLayout,
    labelGroupedRoots,
    labelNameById,
    openOverdueItems,
    projectById,
    projectGroupedRoots,
    projectNamesById,
    projectVisibleTasks.length,
    sectionNameById,
    selectedProject,
    selectedView.kind,
    todayItems,
    upcomingGroupedRoots,
  ]);

  const showTableGroupHeaders =
    effectiveGroupBy !== "section" ||
    tableGroups.length > 1 ||
    (tableGroups.length === 1 && tableGroups[0].key !== "section:none");

  const focusSessionCountByTaskId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const session of focusSessions) {
      if (session.taskId) {
        counts[session.taskId] = (counts[session.taskId] ?? 0) + 1;
      }
    }
    return counts;
  }, [focusSessions]);

  const activeFocusEntry = useMemo(() => {
    if (!activeFocusTimer) return null;
    const project = projects.find(
      row =>
        row.grantId === activeFocusTimer.grantId && row.projectId === activeFocusTimer.projectId,
    );
    if (!project) return null;
    const task = visibleWorkspaceTasks(project, true).find(
      row => row.id === activeFocusTimer.taskId && !row.deleted,
    );
    if (!task) return null;
    return { project, task };
  }, [activeFocusTimer, projects]);

  const activeFocusShowcaseTask = useMemo(() => {
    if (!activeFocusEntry) return null;
    const { project, task } = activeFocusEntry;
    const sectionName = task.sectionId ? (sectionNameById.get(task.sectionId) ?? "") : "";
    return toShowcaseTask(
      task,
      project,
      labelNameById,
      sectionName,
      todayStr,
      tomorrowStr,
      viewerTz,
    );
  }, [activeFocusEntry, labelNameById, sectionNameById, todayStr, tomorrowStr, viewerTz]);

  const activeFocusTaskSessions = useMemo<FocusSessionRecord[]>(() => {
    if (!activeFocusEntry) return [];
    const { task } = activeFocusEntry;
    return focusSessions
      .filter(session => session.taskId === task.id)
      .map(session => ({
        id: session.id,
        taskId: task.id,
        taskTitle: task.title,
        mode: session.mode,
        durationSeconds: session.durationSeconds,
        ...(session.plannedSeconds !== null ? { plannedSeconds: session.plannedSeconds } : {}),
        completedAtIso: session.completedAt,
        completedLabel: formatFocusCompletedLabel(session.completedAt, todayStr),
        audience: "private" as const,
      }));
  }, [activeFocusEntry, focusSessions, todayStr]);

  const handleStartFocus = async (project: LocalWorkspaceProject, task: WorkspaceTask) => {
    setFocusError("");
    setActionError("");
    try {
      await startFocusOnTask(project, task);
    } catch {
      setFocusError("Could not start the focus timer on this device. Try again.");
    }
  };

  const handleFocusTimerStateChange = async (next: ActiveFocusTimerState) => {
    setFocusError("");
    try {
      await setActiveFocusTimer(next);
    } catch {
      setFocusError("Could not save the focus timer state on this device.");
    }
  };

  const handleRecordFocusSession = (record: FocusSessionRecord) => {
    if (!activeFocusTimer || !activeFocusEntry) return;
    setFocusError("");
    const completedMs = Number.isFinite(Date.parse(record.completedAtIso))
      ? Date.parse(record.completedAtIso)
      : Date.now();
    const fallbackStarted = new Date(
      Math.max(0, completedMs - record.durationSeconds * 1000),
    ).toISOString();
    const rawStarted = activeFocusTimer.sessionStartedAtIso ?? fallbackStarted;
    const startedAt =
      Date.parse(rawStarted) <= completedMs ? rawStarted : record.completedAtIso;
    const workspaceSession: WorkspaceFocusSession = {
      id: record.id,
      taskId: activeFocusEntry.task.id,
      projectId: activeFocusEntry.project.projectId,
      mode: record.mode,
      startedAt,
      completedAt: record.completedAtIso,
      durationSeconds: record.durationSeconds,
      plannedSeconds:
        record.mode === "countdown"
          ? (record.plannedSeconds ??
            activeFocusTimer.plannedSeconds ??
            activeFocusTimer.presetMinutes * 60)
          : null,
    };
    const nextIdle = resetFocusTimer(activeFocusTimer, completedMs);
    void recordFocusSession(activeFocusTimer.grantId, workspaceSession, nextIdle).catch(() => {
      setFocusError("Could not save this focus session on your device. Try again.");
    });
  };

  const calendarAnchorDate =
    (currentViewKey ? anchorDateByView[currentViewKey] : undefined) ?? todayStr;

  const handleCalendarAnchorDateChange = (date: string) => {
    if (!currentViewKey) return;
    setAnchorDateByView(prev => ({ ...prev, [currentViewKey]: date }));
  };

  const handleTimeBlock = async (
    grantId: string,
    task: WorkspaceTask,
    schedule: { dueDate: string; dueTime: string | null; durationMinutes: number | null },
  ) => {
    const project = projects.find(row => row.grantId === grantId);
    if (isViewerProject(project)) return;
    await updateTask(grantId, {
      taskId: task.id,
      schedule: {
        value: {
          dueDate: schedule.dueDate,
          dueTime: schedule.dueTime,
          dueTz: task.dueTz,
          recurrence: task.recurrence,
          ...(task.recurrence ? { moveMode: "occurrence" as const } : {}),
        },
        baseVersion: task.scheduleVersion,
      },
      expectedCompletedVersion: task.completedVersion,
      ...(schedule.durationMinutes !== task.durationMinutes
        ? {
            durationMinutes: {
              value: schedule.durationMinutes,
              baseVersion: task.durationVersion,
            },
          }
        : {}),
    });
  };

  const quickCreateTargetProject =
    selectedView.kind === "inbox"
      ? selectedProject
      : selectedView.kind === "project"
        ? (isViewerProject(selectedProject) ? undefined : selectedProject)
        : inboxProject;

  const handleQuickCreateBlock = quickCreateTargetProject
    ? async (input: {
        title: string;
        dueDate: string;
        dueTime: string;
        durationMinutes: number;
      }) => {
        await createTask(quickCreateTargetProject.grantId, {
          title: input.title,
          dueDate: input.dueDate,
          dueTime: input.dueTime,
          dueTz: viewerTz,
          durationMinutes: input.durationMinutes,
        });
      }
    : undefined;

  const editableOverdueItems = useMemo(
    () => openOverdueItems.filter(({ project }) => !isViewerProject(project)),
    [openOverdueItems],
  );

  const rescheduleOverdue = async (
    items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>,
  ) => {
    setActionError("");
    const writable = items.filter(({ project }) => !isViewerProject(project));
    if (writable.length === 0) return;
    try {
      for (const { project, task } of writable) {
        await updateTask(project.grantId, {
          taskId: task.id,
          schedule: {
            value: {
              dueDate: todayStr,
              dueTime: task.dueTime,
              dueTz: task.dueTz,
              recurrence: task.recurrence,
              ...(task.recurrence ? { moveMode: "occurrence" as const } : {}),
            },
            baseVersion: task.scheduleVersion,
          },
          expectedCompletedVersion: task.completedVersion,
        });
      }
    } catch {
      setActionError("Could not reschedule all overdue tasks. Try again.");
    }
  };

  const toggleComplete = async (project: LocalWorkspaceProject, task: WorkspaceTask) => {
    if (isViewerProject(project)) return;
    setActionError("");
    try {
      if (!task.completed && task.recurrence !== null && task.dueDate !== null) {
        await completeOccurrence(task);
      } else {
        await updateTask(project.grantId, {
          taskId: task.id,
          completed: { value: !task.completed, baseVersion: task.completedVersion },
          expectedScheduleVersion: task.scheduleVersion,
        });
      }
    } catch {
      setActionError("Could not update this task on your device. Try again.");
    }
  };

  const renderPrivateLinks = (tasks: WorkspaceTask[]) =>
    Object.fromEntries(
      tasks
        .filter(task => task.privateUrls && task.privateUrls.length > 0)
        .map(task => [task.id, task.privateUrls!]),
    );

  const renderTreeNodes = (
    roots: TaskTreeNode[],
    opts?: {
      showProjectName?: boolean;
      defaultExpandAll?: boolean;
      dataState?: "loaded" | "loading";
      onRetry?: () => void;
      sectionNameForTask?: (task: WorkspaceTask) => string;
    },
  ) => {
    const sectionNameForTask =
      opts?.sectionNameForTask ??
      ((task: WorkspaceTask) =>
        (task.sectionId ? sectionNameById.get(task.sectionId) : undefined) ??
        projectById.get(task.projectId)?.name ??
        "");
    const showcaseTasks = roots
      .map(node =>
        toShowcaseTaskNode(
          node,
          projectById,
          labelNameById,
          sectionNameForTask,
          todayStr,
          tomorrowStr,
          viewerTz,
        ),
      )
      .filter((task): task is ShowcaseTask => task !== null);
    const treeTasks = collectTreeTasks(roots);
    const parentHints = collectParentHints(roots);
    return (
      <TaskTree
        tasks={showcaseTasks}
        privateLinks={renderPrivateLinks(treeTasks)}
        parentHints={parentHints}
        defaultExpandAll={opts?.defaultExpandAll ?? true}
        dataState={opts?.dataState ?? "loaded"}
        showProjectName={opts?.showProjectName ?? true}
        {...(opts?.onRetry ? { onRetry: opts.onRetry } : {})}
        onEdit={row => {
          const hit = itemLookupById.get(row.id);
          if (hit) setDetailTarget({ grantId: hit.project.grantId, taskId: hit.task.id });
        }}
        onStartFocus={row => {
          const hit = itemLookupById.get(row.id);
          if (hit) void handleStartFocus(hit.project, hit.task);
        }}
        onToggleComplete={id => {
          const hit = itemLookupById.get(id);
          if (hit) void toggleComplete(hit.project, hit.task);
        }}
      />
    );
  };

  const renderItemList = (
    items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>,
    showProjectName = true,
    refTasks: WorkspaceTask[] = allReferenceTasks,
  ) => {
    const roots = buildTaskTree(dedupeTasksById(items), refTasks);
    return renderTreeNodes(roots, { showProjectName, defaultExpandAll: true });
  };

  const renderGroupedList = (
    groups: BoardTaskGroup<TaskTreeNode>[],
    showProjectName = true,
  ) => (
    <div className="space-y-6">
      {groups.map(group => (
        <section key={group.key} className="space-y-2">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
            <h2 className="text-sm font-semibold text-foreground">{group.label}</h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {group.taskCount}
            </span>
          </div>
          {group.items.length > 0 ? (
            renderTreeNodes(group.items, { showProjectName, defaultExpandAll: true })
          ) : (
            <p className="px-1 text-xs text-muted-foreground">No tasks in this group.</p>
          )}
        </section>
      ))}
    </div>
  );

  const renderBoardView = (emptyState?: ReactNode) => (
    <BoardView
      groups={boardGroups}
      activeGroupKey={activeBoardGroupKey}
      onActiveGroupChange={key => updateViewPreference({ boardGroupKey: key })}
      groupBy={effectiveGroupBy}
      showProjectName={isGlobalView}
      todayStr={todayStr}
      tomorrowStr={tomorrowStr}
      viewerTz={viewerTz}
      labelNameById={labelNameById}
      onToggleComplete={(grantId, task) => {
        const proj = projects.find(p => p.grantId === grantId);
        if (proj) void toggleComplete(proj, task);
      }}
      onEdit={(grantId, task) => setDetailTarget({ grantId, taskId: task.id })}
      onStartFocus={(grantId, task) => {
        const proj = projects.find(p => p.grantId === grantId);
        if (proj) void handleStartFocus(proj, task);
      }}
      emptyState={emptyState}
    />
  );

  const renderTableView = (emptyState?: ReactNode) => (
    <TableView
      groups={tableGroups}
      showGroupHeaders={showTableGroupHeaders}
      selectedColumns={effectiveTableColumns}
      onSelectedColumnsChange={tableColumns => updateViewPreference({ tableColumns })}
      defaultColumns={defaultTableColumns}
      showProjectColumnOption={isGlobalView}
      todayStr={todayStr}
      tomorrowStr={tomorrowStr}
      viewerTz={viewerTz}
      activeFocusTaskId={activeFocusEntry?.task.id ?? null}
      focusSessionCountByTaskId={focusSessionCountByTaskId}
      onToggleComplete={(grantId, task) => {
        const proj = projects.find(p => p.grantId === grantId);
        if (proj) void toggleComplete(proj, task);
      }}
      onEdit={(grantId, task) => setDetailTarget({ grantId, taskId: task.id })}
      onStartFocus={(grantId, task) => {
        const proj = projects.find(p => p.grantId === grantId);
        if (proj) void handleStartFocus(proj, task);
      }}
      emptyState={emptyState}
    />
  );

  const renderCalendarView = () => (
    <CalendarView
      items={calendarScopeData.items}
      unscheduledItems={calendarScopeData.unscheduledItems}
      span={effectiveCalendarSpan}
      onSpanChange={span => updateViewPreference({ calendarSpan: span })}
      anchorDate={calendarAnchorDate}
      onAnchorDateChange={handleCalendarAnchorDateChange}
      todayStr={todayStr}
      viewerTz={viewerTz}
      onToggleComplete={(grantId, task) => {
        const proj = projects.find(p => p.grantId === grantId);
        if (proj) void toggleComplete(proj, task);
      }}
      onEdit={(grantId, task) => setDetailTarget({ grantId, taskId: task.id })}
      onTimeBlock={handleTimeBlock}
      onQuickCreateBlock={handleQuickCreateBlock}
    />
  );

  const renderDailyCapacity = () => (
    <div
      aria-label="Daily capacity"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm"
    >
      <span className="inline-flex items-center gap-2 font-medium text-foreground">
        <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        Daily capacity
      </span>
      <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-muted-foreground">
        <span className="text-foreground">
          Estimated: {formatDurationMinutes(dailyCapacity.estimatedMinutes)}
        </span>
        <span>
          Unestimated: {dailyCapacity.unestimatedCount}{" "}
          {dailyCapacity.unestimatedCount === 1 ? "task" : "tasks"}
        </span>
      </div>
    </div>
  );

  const renderOverdueSection = () =>
    openOverdueItems.length > 0 ? (
      <section className="space-y-2" aria-label="Overdue tasks">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5">
          <button
            type="button"
            aria-expanded={!overdueCollapsed}
            onClick={() => setOverdueCollapsed(value => !value)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm font-semibold text-destructive focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
          >
            {overdueCollapsed ? (
              <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>Overdue</span>
            <span className="text-xs font-normal tabular-nums text-muted-foreground">
              {openOverdueItems.length}
            </span>
          </button>
          {editableOverdueItems.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void rescheduleOverdue(editableOverdueItems)}
              className="min-h-11 px-3 text-xs sm:min-h-8"
            >
              Reschedule to today
            </Button>
          )}
        </div>
        {!overdueCollapsed && renderItemList(openOverdueItems)}
      </section>
    ) : null;

  const renderNavContent = () => (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <nav aria-label="Views" className="space-y-1">
        <ul className="space-y-1">
          <li>
            <button
              type="button"
              aria-current={selectedView.kind === "today" ? "page" : undefined}
              onClick={() => handleSelectView({ kind: "today" })}
              className={cn(
                "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9",
                selectedView.kind === "today"
                  ? "bg-accent font-semibold text-accent-foreground"
                  : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
              )}
            >
              <ReactiveIcon
                icon={CalendarCheck}
                static
                className={cn(
                  "size-4 shrink-0",
                  selectedView.kind === "today" ? "text-brand-accent" : "text-muted-foreground",
                )}
              />
              <span className="min-w-0 flex-1 truncate">Today</span>
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {todayCount}
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              aria-current={selectedView.kind === "upcoming" ? "page" : undefined}
              onClick={() => handleSelectView({ kind: "upcoming" })}
              className={cn(
                "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9",
                selectedView.kind === "upcoming"
                  ? "bg-accent font-semibold text-accent-foreground"
                  : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
              )}
            >
              <ReactiveIcon
                icon={CalendarDays}
                static
                className={cn(
                  "size-4 shrink-0",
                  selectedView.kind === "upcoming" ? "text-brand-accent" : "text-muted-foreground",
                )}
              />
              <span className="min-w-0 flex-1 truncate">Upcoming</span>
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {upcomingCount}
              </span>
            </button>
          </li>
          <li>
            <IconTrigger className="block">
              <Button variant="ghost" onClick={() => { setNavOpen(false); setTeamToken(""); }}
                className="min-h-11 w-full justify-start gap-2 rounded-lg px-2.5 font-normal sm:min-h-9">
                <ReactiveIcon icon={Users} iconName="Users" className="size-4 text-muted-foreground" />
                Teams
              </Button>
            </IconTrigger>
          </li>
          <li>
            <button
              type="button"
              onClick={() => {
                setNavOpen(false);
                setInvitationsOpen(true);
                void loadInvitations();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted sm:min-h-9"
            >
              <ReactiveIcon
                icon={Mail}
                static
                className="size-4 shrink-0 text-muted-foreground"
              />
              <span className="min-w-0 flex-1 truncate">Invitations</span>
              {(invitations?.length ?? 0) > 0 && (
                <Badge variant="primary-light" size="sm" radius="full" className="tabular-nums">
                  {invitations!.length}
                </Badge>
              )}
            </button>
          </li>
        </ul>
      </nav>

      <div className="space-y-2 border-t border-border pt-3">
        <ProjectTree
          nodes={treeNodes}
          selectedId={selectedTreeId}
          onSelect={handleSelectTree}
          className="border-0 bg-transparent p-0"
        />
        <Button
          type="button"
          variant="outline"
          onClick={openCreateProjectDialog}
          className="min-h-11 w-full justify-start gap-2 px-3 sm:min-h-9"
        >
          <ReactiveIcon icon={FolderPlus} static className="size-4" />
          <span>Add project</span>
        </Button>
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Labels
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={openCreateLabelDialog}
            className="min-h-11 gap-1 px-2 text-xs sm:min-h-8"
          >
            <ReactiveIcon icon={Plus} static className="size-3.5" />
            <span>Add label</span>
          </Button>
        </div>

        {activePersonalLabels.length === 0 && selectedSharedLabels.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">
            No labels yet.
          </p>
        ) : (
          <ul className="space-y-1">
            {activePersonalLabels.map(label => {
              const selected =
                selectedView.kind === "label" && selectedView.labelId === label.id;
              return (
                <li key={label.id}>
                  <button
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => handleSelectLabel(label.id)}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9",
                      selected
                        ? "bg-accent font-semibold text-accent-foreground"
                        : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                    )}
                  >
                    <Tag
                      className={cn("size-3.5 shrink-0", LABEL_COLOR_TEXT[label.color])}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{label.name}</span>
                  </button>
                </li>
              );
            })}
            {selectedSharedLabels.map(label => {
              const selected =
                selectedView.kind === "label" && selectedView.labelId === label.id;
              return (
                <li key={label.id}>
                  <button
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => handleSelectLabel(label.id)}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9",
                      selected
                        ? "bg-accent font-semibold text-accent-foreground"
                        : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                    )}
                  >
                    <Tag
                      className={cn("size-3.5 shrink-0", LABEL_COLOR_TEXT[label.color])}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{label.name}</span>
                    <Badge variant="outline" size="sm">
                      Shared
                    </Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-sidebar">
        <div className="flex items-center border-b border-border px-4 py-3">
          <BrandMark />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavContent()}</div>
        <div className="border-t border-border p-3">
          <Button
            type="button"
            variant="ghost"
            disabled={leaving}
            onClick={() => void handleSignOut()}
            className="min-h-11 w-full justify-start sm:min-h-9"
          >
            {leaving ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile and tablet top bar */}
        <header className="flex items-center justify-between gap-2 border-b border-border bg-sidebar px-4 py-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <BrandMark compact />
            <Button
              type="button"
              variant="ghost"
              aria-label="Open navigation"
              onClick={() => setNavOpen(true)}
              className="min-h-11 max-w-[12rem] gap-1.5 px-2.5 text-sm font-medium"
            >
              <Menu className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{currentHeading}</span>
              {(invitations?.length ?? 0) > 0 && (
                <Badge variant="primary-light" size="sm" radius="full" className="shrink-0 tabular-nums">
                  {invitations!.length}
                </Badge>
              )}
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            disabled={leaving}
            onClick={() => void handleSignOut()}
            className="min-h-11 shrink-0"
          >
            {leaving ? "Signing out…" : "Sign out"}
          </Button>
        </header>

        <main
          className={cn(
            "mx-auto w-full min-w-0 space-y-5 px-4 py-6 sm:px-8 sm:py-10",
            effectiveLayout === "list" ? "max-w-3xl" : "max-w-6xl",
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
                  {currentHeading}
                </h1>
                {selectedProject && isViewerProject(selectedProject) && (
                  <Badge variant="outline" radius="full">
                    Viewer
                  </Badge>
                )}
                {selectedView.kind === "label" && selectedLabel && (
                  <Badge variant="outline" radius="full">
                    {selectedLabel.projectId ? "Shared label" : "Personal label"}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span role="status">
                  {hasPending && "Saved on this device · "}
                  {statusText}
                </span>
                {failed && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={retry}
                    className="min-h-11 gap-1.5 px-3 sm:min-h-8"
                  >
                    <ReactiveIcon icon={RefreshCw} static className="size-3.5" />
                    <span>Retry sync</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedProject && selectedProject.kind !== "inbox" && !isViewerProject(selectedProject) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openCreateSectionDialog(selectedProject)}
                  className="min-h-11 gap-1.5 px-3 sm:min-h-9"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Add section</span>
                </Button>
              )}
              {selectedProject && selectedProject.kind !== "inbox" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setImageGrant(selectedProject.grantId)}
                  className="min-h-11 gap-1.5 px-3 sm:min-h-9"
                >
                  <ReactiveIcon icon={Paperclip} className="size-3.5" />
                  Project images
                </Button>
              )}
              {selectedProject && selectedProject.kind !== "inbox" && isProjectOwner(selectedProject, scope.ownerId) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenSharing(selectedProject)}
                  className="min-h-11 gap-1.5 px-3 sm:min-h-9"
                >
                  <ReactiveIcon icon={Users} className="size-3.5" />
                  <span>Share</span>
                </Button>
              )}
              {selectedProject && !isProjectOwner(selectedProject, scope.ownerId) && isSharedProject(selectedProject) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenSharing(selectedProject)}
                  className="min-h-11 gap-1.5 px-3 sm:min-h-9"
                >
                  <ReactiveIcon icon={Users} className="size-3.5" />
                  <span>Project access</span>
                </Button>
              )}
              {selectedProject && selectedProject.kind !== "inbox" && isProjectOwner(selectedProject, scope.ownerId) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openEditProjectDialog(selectedProject)}
                  className="min-h-11 gap-1.5 px-3 sm:min-h-9"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>Edit project</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setFocusHistoryOpen(true)}
                className="min-h-11 gap-1.5 px-3 text-xs sm:min-h-9"
              >
                <Timer className="size-3.5 shrink-0 text-brand-accent" aria-hidden="true" />
                <span>Focus history</span>
                {focusSessions.length > 0 && (
                  <Badge variant="secondary" size="sm" radius="full" className="tabular-nums">
                    {focusSessions.length}
                  </Badge>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-pressed={showCompleted}
                onClick={() => setShowCompleted(value => !value)}
                className="min-h-11 px-3 text-xs sm:min-h-9"
              >
                {showCompleted ? "Hide completed" : "Show completed"}
              </Button>
            </div>
          </div>

          {showViewBar && (
            <WorkspaceViewBar
              layout={effectiveLayout}
              groupBy={effectiveGroupBy}
              showGroupBy={effectiveLayout !== "calendar"}
              onLayoutChange={layout => updateViewPreference({ layout })}
              onGroupByChange={groupBy => updateViewPreference({ groupBy })}
            />
          )}

          {activeFocusTimer && activeFocusEntry && activeFocusShowcaseTask && (
            <FocusTimerStrip
              task={activeFocusShowcaseTask}
              sessions={activeFocusTaskSessions}
              timerState={activeFocusTimer}
              onTimerStateChange={handleFocusTimerStateChange}
              onRecordSession={handleRecordFocusSession}
              onClose={() => {
                setFocusError("");
                void setActiveFocusTimer(null).catch(() => {
                  setFocusError("Could not close the focus timer on this device.");
                });
              }}
              error={focusError || undefined}
            />
          )}

          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}

          {visibleConflicts.map(({ project, taskId, conflict }) => (
            <ConflictCard
              key={`${project.grantId}:${taskId}:${conflict.fields.join(",")}`}
              taskId={taskId}
              conflict={conflict}
              serverTask={project.tasks.find(task => task.id === taskId)}
              onResolve={(resolution, overrides) =>
                resolveConflict(project.grantId, taskId, resolution, overrides)
              }
            />
          ))}

          {/* Today view */}
          {selectedView.kind === "today" && (
            <>
              {renderDailyCapacity()}

              {effectiveLayout !== "calendar" && inboxProject && (
                <QuickAddBar
                  key="today-capture"
                  inbox={{
                    initialDraft: "",
                    saveDraft: async () => {},
                    audienceLabel: "Today in Inbox",
                  }}
                  onAdd={async ({ titles, privateUrls }) => {
                    try {
                      await captureInbox(titles, privateUrls, { dueDate: todayStr });
                    } catch (error) {
                      if (error instanceof Error && !(error instanceof DOMException)) throw error;
                      throw new Error("Could not save on this device. Your draft is still here.");
                    }
                  }}
                />
              )}

              {effectiveLayout === "calendar" ? (
                renderCalendarView()
              ) : effectiveLayout === "board" ? (
                renderBoardView(
                  !anyActiveLoaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Tasks are unavailable"
                      description="Reconnect to load your schedule. You can still add a task on this device."
                    />
                  ) : (
                    <EmptyState
                      variant="inbox-clear"
                      title="All clear for today"
                      description="Nothing scheduled for today. Add a task above or check Upcoming."
                    />
                  ),
                )
              ) : effectiveLayout === "table" ? (
                renderTableView(
                  !anyActiveLoaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Tasks are unavailable"
                      description="Reconnect to load your schedule. You can still add a task on this device."
                    />
                  ) : (
                    <EmptyState
                      variant="inbox-clear"
                      title="All clear for today"
                      description="Nothing scheduled for today. Add a task above or check Upcoming."
                    />
                  ),
                )
              ) : (
                <>
                  {renderOverdueSection()}

                  {!anyActiveLoaded && failed && openOverdueItems.length === 0 && todayItems.length === 0 ? (
                    <EmptyState
                      variant="sync-error"
                      title="Tasks are unavailable"
                      description="Reconnect to load your schedule. You can still add a task on this device."
                    />
                  ) : allActiveLoaded && openOverdueItems.length === 0 && todayItems.length === 0 ? (
                    <EmptyState
                      variant="inbox-clear"
                      title="All clear for today"
                      description="Nothing scheduled for today. Add a task above or check Upcoming."
                    />
                  ) : todayItems.length > 0 ? (
                    effectiveGroupBy === "section" ? (
                      renderTreeNodes(todayTreeRoots, {
                        showProjectName: true,
                        defaultExpandAll: true,
                      })
                    ) : (
                      renderGroupedList(todayGroupedRoots, true)
                    )
                  ) : null}
                </>
              )}
            </>
          )}

          {/* Upcoming view */}
          {selectedView.kind === "upcoming" && (
            <>
              {effectiveLayout === "calendar" ? (
                renderCalendarView()
              ) : effectiveLayout === "board" ? (
                renderBoardView(
                  !anyActiveLoaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Schedule unavailable"
                      description="Reconnect to load your upcoming tasks."
                    />
                  ) : (
                    <EmptyState
                      variant="project-empty"
                      title="Nothing scheduled yet"
                      description="Schedule a task or add a duration estimate to plan upcoming work."
                    />
                  ),
                )
              ) : effectiveLayout === "table" ? (
                renderTableView(
                  !anyActiveLoaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Schedule unavailable"
                      description="Reconnect to load your upcoming tasks."
                    />
                  ) : (
                    <EmptyState
                      variant="project-empty"
                      title="Nothing scheduled yet"
                      description="Schedule a task or add a duration estimate to plan upcoming work."
                    />
                  ),
                )
              ) : effectiveGroupBy !== "section" ? (
                !anyActiveLoaded && failed && upcomingViewItems.length === 0 ? (
                  <EmptyState
                    variant="sync-error"
                    title="Schedule unavailable"
                    description="Reconnect to load your upcoming tasks."
                  />
                ) : upcomingGroupedRoots.length === 0 ? (
                  <EmptyState
                    variant="project-empty"
                    title="Nothing scheduled yet"
                    description="Schedule a task or add a duration estimate to plan upcoming work."
                  />
                ) : (
                  renderGroupedList(upcomingGroupedRoots, true)
                )
              ) : (
                <>
                  {renderOverdueSection()}

                  {!anyActiveLoaded &&
                  failed &&
                  openOverdueItems.length === 0 &&
                  upcomingDayGroups.every(g => g.items.length === 0) &&
                  laterItems.length === 0 &&
                  unscheduledEstimateItems.length === 0 ? (
                    <EmptyState
                      variant="sync-error"
                      title="Schedule unavailable"
                      description="Reconnect to load your upcoming tasks."
                    />
                  ) : allActiveLoaded &&
                    openOverdueItems.length === 0 &&
                    upcomingDayGroups.every(g => g.items.length === 0) &&
                    laterItems.length === 0 &&
                    unscheduledEstimateItems.length === 0 ? (
                    <EmptyState
                      variant="project-empty"
                      title="Nothing scheduled yet"
                      description="Schedule a task or add a duration estimate to plan upcoming work."
                    />
                  ) : (
                    <div className="space-y-6">
                      {upcomingDayGroups.map(group => {
                        if (group.offset > 1 && group.items.length === 0) return null;
                        return (
                          <section key={group.date} className="space-y-2">
                            <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
                              <h2 className="text-sm font-semibold text-foreground">{group.heading}</h2>
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {group.items.length}
                              </span>
                            </div>
                            {group.items.length > 0 ? (
                              renderItemList(group.items)
                            ) : (
                              <p className="px-1 text-xs text-muted-foreground">No tasks planned.</p>
                            )}
                          </section>
                        );
                      })}

                      {laterItems.length > 0 && (
                        <section className="space-y-2">
                          <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
                            <h2 className="text-sm font-semibold text-foreground">Later</h2>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {laterItems.length}
                            </span>
                          </div>
                          {renderItemList(laterItems)}
                        </section>
                      )}

                      {unscheduledEstimateItems.length > 0 && (
                        <section className="space-y-2" aria-label="Unscheduled estimates">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5">
                            <button
                              type="button"
                              aria-expanded={!unscheduledCollapsed}
                              onClick={() => setUnscheduledCollapsed(value => !value)}
                              className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
                            >
                              {unscheduledCollapsed ? (
                                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                              )}
                              <span>Unscheduled estimates</span>
                              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                                {unscheduledEstimateItems.length}
                              </span>
                            </button>
                            <Badge variant="outline" radius="full" className="tabular-nums">
                              {formatDurationMinutes(unscheduledTotalMinutes)}
                            </Badge>
                          </div>
                          {!unscheduledCollapsed && renderItemList(unscheduledEstimateItems)}
                        </section>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* Label filter view */}
          {selectedView.kind === "label" && (
            <>
              {effectiveLayout === "calendar" ? (
                renderCalendarView()
              ) : effectiveLayout === "board" ? (
                renderBoardView(
                  <EmptyState
                    variant="no-search-results"
                    title="No matching tasks"
                    description="No open tasks have this label yet."
                  />,
                )
              ) : effectiveLayout === "table" ? (
                renderTableView(
                  <EmptyState
                    variant="no-search-results"
                    title="No matching tasks"
                    description="No open tasks have this label yet."
                  />,
                )
              ) : labelViewItems.length === 0 ? (
                <EmptyState
                  variant="no-search-results"
                  title="No matching tasks"
                  description="No open tasks have this label yet."
                />
              ) : effectiveGroupBy === "section" &&
                labelTreeRoots.every(node => !node.task.sectionId) ? (
                renderTreeNodes(labelTreeRoots, {
                  showProjectName: true,
                  defaultExpandAll: true,
                })
              ) : (
                renderGroupedList(labelGroupedRoots, true)
              )}
            </>
          )}

          {/* Inbox or Project view */}
          {(selectedView.kind === "inbox" || selectedView.kind === "project") && selectedProject && (
            <>
              {effectiveLayout !== "calendar" &&
                (selectedProject.kind === "inbox" ? (
                  inboxDraftLoaded ? (
                    <QuickAddBar
                      inbox={{ initialDraft: inboxDraft, saveDraft: saveInboxDraft }}
                      onAdd={async ({ titles, privateUrls }) => {
                        try {
                          await captureInbox(titles, privateUrls);
                        } catch (error) {
                          if (error instanceof Error && !(error instanceof DOMException)) throw error;
                          throw new Error("Could not save on this device. Your draft is still here.");
                        }
                      }}
                    />
                  ) : (
                    <p role="status" className="text-sm text-muted-foreground">
                      Opening draft…
                    </p>
                  )
                ) : selectedProject.kind === "personal" ? (
                  <QuickAddBar
                    key={selectedProject.grantId}
                    inbox={{ initialDraft: "", saveDraft: async () => {}, audienceLabel: "Private project" }}
                    onAdd={async ({ titles, privateUrls }) => {
                      for (const title of titles) {
                        await createTask(selectedProject.grantId, {
                          title,
                          ...(titles.length === 1 && privateUrls.length ? { privateUrls } : {}),
                        });
                      }
                    }}
                  />
                ) : isViewerProject(selectedProject) ? (
                  <p role="note" className="text-xs text-muted-foreground">
                    Read-only access.
                  </p>
                ) : (
                  <SharedComposer
                    key={selectedProject.grantId}
                    project={selectedProject}
                    onCreate={async title => {
                      await createTask(selectedProject.grantId, { title });
                    }}
                    onSaveDraft={draft => saveSharedDraft(selectedProject.grantId, "new", draft)}
                    onClearDraft={() => clearSharedDraft(selectedProject.grantId, "new")}
                  />
                ))}

              {effectiveLayout === "calendar" ? (
                renderCalendarView()
              ) : effectiveLayout === "board" ? (
                renderBoardView(
                  !selectedProject.loaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Tasks are unavailable"
                      description="Reconnect to load this project. You can still add a task on this device."
                    />
                  ) : selectedProject.kind === "inbox" ? (
                    <EmptyState
                      variant="inbox-clear"
                      title="All clear for today"
                      description="Nothing left in your inbox. Add a task when something new comes up."
                    />
                  ) : (
                    <EmptyState
                      variant="project-empty"
                      title="No open tasks"
                      description={
                        isViewerProject(selectedProject)
                          ? "There are no open tasks in this project yet."
                          : isSharedProject(selectedProject)
                            ? "Add a task above to share it with project members."
                            : "Add a task above to plan your work."
                      }
                    />
                  ),
                )
              ) : effectiveLayout === "table" ? (
                renderTableView(
                  !selectedProject.loaded && failed ? (
                    <EmptyState
                      variant="sync-error"
                      title="Tasks are unavailable"
                      description="Reconnect to load this project. You can still add a task on this device."
                    />
                  ) : selectedProject.kind === "inbox" ? (
                    <EmptyState
                      variant="inbox-clear"
                      title="All clear for today"
                      description="Nothing left in your inbox. Add a task when something new comes up."
                    />
                  ) : (
                    <EmptyState
                      variant="project-empty"
                      title="No open tasks"
                      description={
                        isViewerProject(selectedProject)
                          ? "There are no open tasks in this project yet."
                          : isSharedProject(selectedProject)
                            ? "Add a task above to share it with project members."
                            : "Add a task above to plan your work."
                      }
                    />
                  ),
                )
              ) : !selectedProject.loaded && failed && projectVisibleTasks.length === 0 ? (
                <EmptyState
                  variant="sync-error"
                  title="Tasks are unavailable"
                  description="Reconnect to load this project. You can still add a task on this device."
                />
              ) : projectVisibleTasks.length === 0 &&
                activeSections.length === 0 &&
                selectedProject.loaded ? (
                selectedProject.kind === "inbox" ? (
                  <EmptyState
                    variant="inbox-clear"
                    title="All clear for today"
                    description="Nothing left in your inbox. Add a task when something new comes up."
                  />
                ) : (
                  <EmptyState
                    variant="project-empty"
                    title="No open tasks"
                    description={
                      isViewerProject(selectedProject)
                        ? "There are no open tasks in this project yet."
                        : isSharedProject(selectedProject)
                          ? "Add a task above to share it with project members."
                          : "Add a task above to plan your work."
                    }
                  />
                )
              ) : effectiveGroupBy !== "section" ? (
                renderGroupedList(projectGroupedRoots, false)
              ) : (
                <div className="space-y-6">
                  {(unsectionedRoots.length > 0 || !selectedProject.loaded) &&
                    renderTreeNodes(unsectionedRoots, {
                      showProjectName: false,
                      defaultExpandAll: true,
                      dataState:
                        !selectedProject.loaded && unsectionedRoots.length === 0
                          ? "loading"
                          : "loaded",
                      onRetry: retry,
                      sectionNameForTask: () => "",
                    })}

                  {activeSections.map(section => {
                    const viewerMode = isViewerProject(selectedProject);
                    const isCollapsed = viewerMode
                      ? Boolean(viewerCollapsedSections[section.id])
                      : section.collapsed;
                    const sectionRoots = projectTreeRoots.filter(
                      node => node.task.sectionId === section.id,
                    );
                    const sectionTaskCount = collectTreeTasks(sectionRoots).length;
                    return (
                      <section key={section.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            onClick={() => {
                              if (viewerMode) {
                                setViewerCollapsedSections(prev => ({
                                  ...prev,
                                  [section.id]: !isCollapsed,
                                }));
                                return;
                              }
                              void updateSection(selectedProject.grantId, {
                                sectionId: section.id,
                                baseVersion: section.version,
                                collapsed: !section.collapsed,
                              });
                            }}
                            className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                            <span className="truncate [overflow-wrap:anywhere]">{section.name}</span>
                            <span className="text-xs font-normal tabular-nums text-muted-foreground">
                              {sectionTaskCount}
                            </span>
                          </button>
                          {!viewerMode && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditSectionDialog(selectedProject, section)}
                              className="min-h-11 px-2.5 text-xs sm:min-h-8"
                            >
                              Edit section
                            </Button>
                          )}
                        </div>

                        {!isCollapsed &&
                          sectionRoots.length > 0 &&
                          renderTreeNodes(sectionRoots, {
                            showProjectName: false,
                            defaultExpandAll: true,
                            sectionNameForTask: () => section.name,
                          })}
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {(selectedView.kind === "inbox" || selectedView.kind === "project") && !selectedProject && (
            <EmptyState
              variant={failed ? "sync-error" : "inbox-clear"}
              title={failed ? "Workspace unavailable" : "Opening workspace"}
              description={
                failed
                  ? "Reconnect to load your projects and tasks."
                  : "Loading your Inbox and projects."
              }
              {...(failed ? { actionLabel: "Try again", isRetry: true, onAction: retry } : {})}
            />
          )}
        </main>
      </div>

      {/* Mobile navigation bottom sheet */}
      <ResponsiveDialog
        open={navOpen}
        onOpenChange={setNavOpen}
        mode="sheet"
        title="Navigation"
        detent="auto"
      >
        {renderNavContent()}
      </ResponsiveDialog>

      {selectedProject && imageGrant === selectedProject.grantId && (
        <ResponsiveDialog
          open
          onOpenChange={open => { if (!open) setImageGrant(null); }}
          title="Project images"
          description={selectedProject.name}
          detent="content"
        >
          <Images scope={scope} project={selectedProject} taskId={null} />
        </ResponsiveDialog>
      )}

      {sharingProject && (
        <ProjectSharingDialog
          open
          onOpenChange={open => {
            if (!open) {
              setSharingGrantId(null);
              setShareReview(null);
              setShareError(null);
            }
          }}
          project={sharingProject}
          collaborators={collaborators}
          isOwner={sharingIsOwner}
          online={online}
          hasUnsyncedChanges={sharingHasUnsynced}
          review={shareReview}
          loading={shareLoading}
          error={shareError}
          onRetry={() => {
            if (sharingProject) void loadShareReview(sharingProject);
          }}
          onCreateLink={async (role, confirmation) => {
            const target = { ...scope, projectId: sharingProject.projectId, grantId: sharingProject.grantId };
            try {
              const link = await createInviteLink(target, role, confirmation);
              retry();
              return link;
            } finally {
              await loadShareReview(sharingProject);
            }
          }}
          onRevokeLink={async id => {
            const target = { ...scope, projectId: sharingProject.projectId, grantId: sharingProject.grantId };
            try {
              await updateInvitation({ scope: target, action: "revokeLink", id });
            } finally {
              await loadShareReview(sharingProject);
            }
          }}
          onInvite={handleInviteMember}
          onRemove={handleRemoveMember}
          onLeave={handleLeaveSharedProject}
        />
      )}

      {teamToken !== null && (
        <TeamWorkspace key={teamToken} scope={scope} token={teamToken} onClose={() => setTeamToken(null)}
          onSignedOut={onSignedOut} onChanged={() => { retry(); void loadInvitations(); }} />
      )}
      {linkToken && (
        <ProjectLink key={linkToken} token={linkToken} scope={scope} onSignedOut={onSignedOut}
          onClose={() => setLinkToken("")}
          onJoined={() => {
            setLinkToken("");
            retry();
            void loadInvitations();
          }} />
      )}
      <InvitationsDialog
        autoAccept={autoAccept}
        onAutoAccept={async enabled => {
          await updateInvitation({ scope, action: "setAutoAccept", enabled });
          setAutoAccept(enabled);
        }}
        open={invitationsOpen}
        onOpenChange={setInvitationsOpen}
        online={online}
        invitations={invitations}
        loading={invitationsLoading}
        error={invitationsError}
        onRetry={() => void loadInvitations()}
        onRespond={handleRespondInvitation}
      />

      {/* Task detail modal / phone bottom sheet */}
      {detailProject && detailTask && (
        <TaskDetailPanel
          open={Boolean(detailTarget)}
          onOpenChange={open => {
            if (!open) setDetailTarget(null);
          }}
          task={detailTask}
          project={detailProject}
          attachments={<Images scope={scope} project={detailProject} taskId={detailTask.id} />}
          projects={activeProjects}
          tasksInProject={visibleWorkspaceTasks(detailProject, true)}
          sections={detailProject.sections.filter(section => !section.archived)}
          personalLabels={activePersonalLabels}
          sharedLabels={
            isSharedProject(detailProject)
              ? detailProject.labels.filter(label => !label.archived)
              : []
          }
          conflict={detailProject.conflicts[detailTask.id]}
          onCreateSubtask={async ({ parentId, title }) => {
            if (isViewerProject(detailProject)) return;
            await createTask(detailProject.grantId, { title, parentId });
          }}
          onOpenSubtask={taskId =>
            setDetailTarget({ grantId: detailProject.grantId, taskId })
          }
          onSaveDetails={async patch => {
            if (isViewerProject(detailProject)) return;
            const payload: Parameters<typeof updateTask>[1] = {
              taskId: detailTask.id,
              ...(patch.title !== undefined
                ? { title: { value: patch.title, baseVersion: detailTask.titleVersion } }
                : {}),
              ...(patch.description !== undefined
                ? {
                    description: {
                      value: patch.description,
                      baseVersion: detailTask.descriptionVersion,
                    },
                  }
                : {}),
              ...(patch.priority !== undefined
                ? { priority: { value: patch.priority, baseVersion: detailTask.priorityVersion } }
                : {}),
              ...(patch.sectionId !== undefined
                ? { sectionId: { value: patch.sectionId, baseVersion: detailTask.sectionVersion } }
                : {}),
              ...(patch.parentId !== undefined
                ? { parentId: { value: patch.parentId, baseVersion: detailTask.parentVersion } }
                : {}),
              ...(patch.schedule !== undefined
                ? {
                    schedule: { value: patch.schedule, baseVersion: detailTask.scheduleVersion },
                    expectedCompletedVersion: detailTask.completedVersion,
                  }
                : {}),
              ...(patch.durationMinutes !== undefined
                ? {
                    durationMinutes: {
                      value: patch.durationMinutes,
                      baseVersion: detailTask.durationVersion,
                    },
                  }
                : {}),
              ...(patch.deadlineDate !== undefined
                ? {
                    deadlineDate: {
                      value: patch.deadlineDate,
                      baseVersion: detailTask.deadlineVersion,
                    },
                  }
                : {}),
              ...(patch.reminders !== undefined
                ? {
                    reminders: {
                      value: patch.reminders,
                      baseVersion: detailTask.reminderVersion,
                    },
                  }
                : {}),
            };
            await updateTask(detailProject.grantId, payload);
            setDetailTarget(null);
          }}
          onToggleComplete={completed => {
            if (isViewerProject(detailProject)) return;
            if (completed && detailTask.recurrence !== null && detailTask.dueDate !== null) {
              return completeOccurrence(detailTask);
            }
            return updateTask(detailProject.grantId, {
              taskId: detailTask.id,
              completed: { value: completed, baseVersion: detailTask.completedVersion },
              expectedScheduleVersion: detailTask.scheduleVersion,
            });
          }}
          onCompleteOccurrence={async opts => {
            if (isViewerProject(detailProject)) return;
            await completeOccurrence(detailTask, opts);
            setDetailTarget(null);
          }}
          onStartFocus={() => {
            void handleStartFocus(detailProject, detailTask);
            setDetailTarget(null);
          }}
          focusSessionCount={focusSessionCountByTaskId[detailTask.id] ?? 0}
          onSetLabels={(addIds, removeIds) =>
            isViewerProject(detailProject)
              ? undefined
              : setTaskLabels(detailProject.grantId, detailTask.id, addIds, removeIds)
          }
          onMoveProject={async (toGrantId, toSectionId, confirmation) => {
            if (isViewerProject(detailProject)) return;
            const preview = await moveTask(detailProject.grantId, toGrantId, detailTask.id, toSectionId, confirmation);
            if (preview) return preview;
            setDetailTarget(null);
          }}
          onDelete={async () => {
            if (isViewerProject(detailProject)) return;
            await deleteTask(detailProject.grantId, detailTask.id);
            setDetailTarget(null);
          }}
          onQuickCreateLabel={async ({ name, color, shared }) => {
            if (isViewerProject(detailProject)) return;
            const useShared = isSharedProject(detailProject) && shared;
            const created = await createLabel({
              projectId: useShared ? detailProject.projectId : null,
              ...(useShared ? { grantId: detailProject.grantId } : {}),
              name,
              color,
            });
            await setTaskLabels(detailProject.grantId, detailTask.id, [created.id], []);
          }}
          onResolveConflict={async (resolution, overrides) => {
            await resolveConflict(detailProject.grantId, detailTask.id, resolution, {
              ...(overrides?.title !== undefined ? { localTitle: overrides.title } : {}),
              ...(overrides?.description !== undefined
                ? { localDescription: overrides.description }
                : {}),
            });
            setDetailTarget(null);
          }}
        />
      )}

      {/* Project, section, and label creation/editing dialog */}
      {dialogMode && (
        <ProjectDialog
          open={Boolean(dialogMode)}
          onOpenChange={open => {
            if (!open) setDialogMode(null);
          }}
          mode={dialogMode}
        />
      )}

      {/* Owner-private focus session history modal / phone bottom sheet */}
      <ResponsiveDialog
        open={focusHistoryOpen}
        onOpenChange={setFocusHistoryOpen}
        title="Private focus history"
        description="Completed countdown and stopwatch sessions stay strictly private to your account."
        footer={
          <Button
            type="button"
            onClick={() => setFocusHistoryOpen(false)}
            className="min-h-11 w-full sm:min-h-10 sm:w-auto"
          >
            Close
          </Button>
        }
      >
        {focusSessions.length === 0 ? (
          <EmptyState
            variant="inbox-clear"
            title="No focus sessions yet"
            description="Start a countdown timer or stopwatch from any task to record private sessions."
          />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-background">
            {focusSessions.map(session => {
              const linked = session.taskId ? itemLookupById.get(session.taskId) : undefined;
              return (
                <li
                  key={session.id}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                      {linked ? linked.task.title : "Unlinked task"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="capitalize">{session.mode}</span>
                      {" · "}
                      <span>{formatFocusCompletedLabel(session.completedAt, todayStr)}</span>
                      {linked ? ` · ${linked.project.name}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="secondary" size="default" radius="full" className="gap-1">
                      <Lock className="size-3" aria-hidden="true" />
                      <span>Private</span>
                    </Badge>
                    <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      {formatClockSeconds(session.durationSeconds)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ResponsiveDialog>
    </div>
  );
}
