"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderPlus,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
} from "lucide-react";
import {
  addCivilDays,
  formatDurationMinutes,
  formatRecurrenceSummary,
  formatTimeInViewerZone,
  localTodayDate,
  MAX_PROJECT_DEPTH,
  type InboxScope,
  type LabelColor,
  type ProjectTreeNode,
  type ShowcaseTask,
  type WorkspaceConflictDraft,
  type WorkspaceLabel,
  type WorkspaceProjectGrant,
  type WorkspaceSection,
  type WorkspaceTask,
} from "@todowow/shared";
import { useWorkspace } from "@/hooks/use-workspace";
import { visibleWorkspaceTasks, type LocalWorkspaceProject } from "@/lib/workspace";
import { ReactiveIcon } from "./icons";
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
import { cn } from "@/lib/utils";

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

function civilDateToLocalNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function formatCivilDateLabel(dateStr: string, todayStr: string, tomorrowStr: string): string {
  if (dateStr === todayStr) return "Today";
  if (dateStr === tomorrowStr) return "Tomorrow";
  const date = civilDateToLocalNoon(dateStr);
  const sameYear = dateStr.slice(0, 4) === todayStr.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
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
    subtasks: [],
  };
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

export function Workspace({ scope, onSignedOut, signOut }: WorkspaceProps) {
  const {
    projects,
    inboxProject,
    personalLabels,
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
  const [detailTarget, setDetailTarget] = useState<{ grantId: string; taskId: string } | null>(null);
  const [dialogMode, setDialogMode] = useState<ProjectDialogProps["mode"] | null>(null);

  const todayStr = localTodayDate();
  const tomorrowStr = addCivilDays(todayStr, 1);
  const viewerTz = useMemo(() => getViewerTimeZone(), []);

  const activeProjects = useMemo(
    () => projects.filter(project => !project.archived),
    [projects],
  );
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

  const isGlobalView =
    selectedView.kind === "today" ||
    selectedView.kind === "upcoming" ||
    selectedView.kind === "label";

  const hasPending =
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
      onSubmit: async ({ name, description }) => {
        await createSection(project.grantId, { name, description });
      },
    });
  };

  const openEditSectionDialog = (project: LocalWorkspaceProject, section: WorkspaceSection) => {
    setDialogMode({
      kind: "section-edit",
      section,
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
      selectedProject && isSharedProject(selectedProject) ? selectedProject : undefined;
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

  const activeSections = useMemo(() => {
    if (!selectedProject) return [];
    return [...selectedProject.sections]
      .filter(section => !section.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  }, [selectedProject]);

  const unsectionedTasks = useMemo(() => {
    const activeSectionIds = new Set(activeSections.map(section => section.id));
    return projectVisibleTasks.filter(
      task => task.sectionId === null || !activeSectionIds.has(task.sectionId),
    );
  }, [activeSections, projectVisibleTasks]);

  const allActiveItems = useMemo(() => {
    const items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }> = [];
    for (const project of activeProjects) {
      for (const task of visibleWorkspaceTasks(project, showCompleted)) {
        items.push({ project, task });
      }
    }
    return items;
  }, [activeProjects, showCompleted]);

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

  const rescheduleOverdue = async (
    items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>,
  ) => {
    setActionError("");
    try {
      for (const { project, task } of items) {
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

  const renderItemList = (
    items: Array<{ project: LocalWorkspaceProject; task: WorkspaceTask }>,
    showProjectName = true,
  ) => (
    <TaskTree
      tasks={items.map(({ project, task }) =>
        toShowcaseTask(
          task,
          project,
          labelNameById,
          project.name,
          todayStr,
          tomorrowStr,
          viewerTz,
        ),
      )}
      privateLinks={renderPrivateLinks(items.map(item => item.task))}
      dataState="loaded"
      showProjectName={showProjectName}
      onEdit={row => {
        const hit = items.find(item => item.task.id === row.id);
        if (hit) setDetailTarget({ grantId: hit.project.grantId, taskId: hit.task.id });
      }}
      onToggleComplete={id => {
        const hit = items.find(item => item.task.id === id);
        if (hit) void toggleComplete(hit.project, hit.task);
      }}
    />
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void rescheduleOverdue(openOverdueItems)}
            className="min-h-11 px-3 text-xs sm:min-h-8"
          >
            Reschedule to today
          </Button>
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

        <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-8 sm:py-10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
                  {currentHeading}
                </h1>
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
              {selectedProject && selectedProject.kind !== "inbox" && (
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
              {selectedProject && selectedProject.kind === "personal" && (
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
                variant="ghost"
                aria-pressed={showCompleted}
                onClick={() => setShowCompleted(value => !value)}
                className="min-h-11 px-3 text-xs sm:min-h-9"
              >
                {showCompleted ? "Hide completed" : "Show completed"}
              </Button>
            </div>
          </div>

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

              {inboxProject && (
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
                renderItemList(todayItems)
              ) : null}
            </>
          )}

          {/* Upcoming view */}
          {selectedView.kind === "upcoming" && (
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

          {/* Label filter view */}
          {selectedView.kind === "label" && (
            <>
              {labelViewItems.length === 0 ? (
                <EmptyState
                  variant="no-search-results"
                  title="No matching tasks"
                  description="No open tasks have this label yet."
                />
              ) : (
                renderItemList(labelViewItems)
              )}
            </>
          )}

          {/* Inbox or Project view */}
          {(selectedView.kind === "inbox" || selectedView.kind === "project") && selectedProject && (
            <>
              {selectedProject.kind === "inbox" ? (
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
              )}

              {!selectedProject.loaded && failed && projectVisibleTasks.length === 0 ? (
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
                      isSharedProject(selectedProject)
                        ? "Add a task above to share it with project members."
                        : "Add a task above to plan your work."
                    }
                  />
                )
              ) : (
                <div className="space-y-6">
                  {(unsectionedTasks.length > 0 || !selectedProject.loaded) && (
                    <TaskTree
                      tasks={unsectionedTasks.map(task =>
                        toShowcaseTask(
                          task,
                          selectedProject,
                          labelNameById,
                          "",
                          todayStr,
                          tomorrowStr,
                          viewerTz,
                        ),
                      )}
                      privateLinks={renderPrivateLinks(unsectionedTasks)}
                      dataState={
                        !selectedProject.loaded && unsectionedTasks.length === 0
                          ? "loading"
                          : "loaded"
                      }
                      onRetry={retry}
                      onEdit={row =>
                        setDetailTarget({ grantId: selectedProject.grantId, taskId: row.id })
                      }
                      onToggleComplete={id => {
                        const task = unsectionedTasks.find(item => item.id === id);
                        if (task) void toggleComplete(selectedProject, task);
                      }}
                    />
                  )}

                  {activeSections.map(section => {
                    const sectionTasks = projectVisibleTasks.filter(
                      task => task.sectionId === section.id,
                    );
                    return (
                      <section key={section.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
                          <button
                            type="button"
                            aria-expanded={!section.collapsed}
                            onClick={() =>
                              void updateSection(selectedProject.grantId, {
                                sectionId: section.id,
                                baseVersion: section.version,
                                collapsed: !section.collapsed,
                              })
                            }
                            className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
                          >
                            {section.collapsed ? (
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                            <span className="truncate [overflow-wrap:anywhere]">{section.name}</span>
                            <span className="text-xs font-normal tabular-nums text-muted-foreground">
                              {sectionTasks.length}
                            </span>
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditSectionDialog(selectedProject, section)}
                            className="min-h-11 px-2.5 text-xs sm:min-h-8"
                          >
                            Edit section
                          </Button>
                        </div>

                        {!section.collapsed && sectionTasks.length > 0 && (
                          <TaskTree
                            tasks={sectionTasks.map(task =>
                              toShowcaseTask(
                                task,
                                selectedProject,
                                labelNameById,
                                section.name,
                                todayStr,
                                tomorrowStr,
                                viewerTz,
                              ),
                            )}
                            privateLinks={renderPrivateLinks(sectionTasks)}
                            dataState="loaded"
                            onEdit={row =>
                              setDetailTarget({ grantId: selectedProject.grantId, taskId: row.id })
                            }
                            onToggleComplete={id => {
                              const task = sectionTasks.find(item => item.id === id);
                              if (task) void toggleComplete(selectedProject, task);
                            }}
                          />
                        )}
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

      {/* Task detail modal / phone bottom sheet */}
      {detailProject && detailTask && (
        <TaskDetailPanel
          open={Boolean(detailTarget)}
          onOpenChange={open => {
            if (!open) setDetailTarget(null);
          }}
          task={detailTask}
          project={detailProject}
          projects={activeProjects}
          sections={detailProject.sections.filter(section => !section.archived)}
          personalLabels={activePersonalLabels}
          sharedLabels={
            isSharedProject(detailProject)
              ? detailProject.labels.filter(label => !label.archived)
              : []
          }
          conflict={detailProject.conflicts[detailTask.id]}
          onSaveDetails={async patch => {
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
            await completeOccurrence(detailTask, opts);
            setDetailTarget(null);
          }}
          onSetLabels={(addIds, removeIds) =>
            setTaskLabels(detailProject.grantId, detailTask.id, addIds, removeIds)
          }
          onMoveProject={async (toGrantId, toSectionId) => {
            await moveTask(detailProject.grantId, toGrantId, detailTask.id, toSectionId);
            setDetailTarget(null);
          }}
          onDelete={async () => {
            await deleteTask(detailProject.grantId, detailTask.id);
            setDetailTarget(null);
          }}
          onQuickCreateLabel={async ({ name, color, shared }) => {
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
    </div>
  );
}
