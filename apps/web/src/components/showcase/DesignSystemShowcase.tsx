"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { startOfDay } from "date-fns";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  Bell,
  Lock,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import {
  type FocusSessionRecord,
  type ProjectTreeNode,
  type ShowcaseDataState,
  type ShowcaseTask,
  type WorkspaceConflictDraft,
  type WorkspaceLabel,
  type WorkspaceProjectGrant,
  type WorkspaceSection,
  type WorkspaceTask,
} from "@todowow/shared";
import {
  AdaptiveSelect,
  AnimatedClock,
  AnimatedDuration,
  AnimatedNumber,
  AnimatedNumberGroup,
  BrandMark,
  DeadlinePicker,
  DurationPicker,
  EmptyState,
  FocusTimerStrip,
  TeamsDialog,
  InvitationsDialog,
  JoinProjectDialog,
  ProjectDialog,
  ProjectSharingDialog,
  ProjectTree,
  QuickAddBar,
  ReminderPicker,
  ResponsiveDialog,
  ScheduleDateTimePicker,
  SignInForm,
  TaskDetailPanel,
  TaskTree,
  ViewControls,
  type CreatedTaskDraft,
  type ReminderValue,
  type ScheduleValue,
} from "@/components/ds";
import {
  IconTrigger,
  ReactiveIcon,
  ReducedMotionPreferenceProvider,
} from "@/components/icons";
import { SharedTaskEditor } from "@/components/ds/SharedTaskEditor";
import { AttachmentPanel } from "@/components/ds/AttachmentPanel";
import {
  DEFAULT_ATTACHMENT_LIMIT,
  type AttachmentControls,
  type AttachmentItem,
} from "@/lib/attachment-types";
import { Button } from "@/components/ui/button";
import type { ProjectInvitation, ShareReviewResult } from "@/lib/sharing";
import { Badge } from "@/components/reui/badge";
import { cn } from "@/lib/utils";
import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_SHOWCASE_TASKS,
  OVERFLOW_SHOWCASE_TASKS,
  SAMPLE_PROJECTS,
} from "@/components/ds/showcase-data";

const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };

const DATA_STATES: Array<{ value: ShowcaseDataState; label: string }> = [
  { value: "loaded", label: "Loaded" },
  { value: "loading", label: "Loading" },
  { value: "empty", label: "Empty" },
  { value: "error", label: "Error" },
  { value: "overflow", label: "Worst case" },
];

const COLOR_SWATCHES = [
  { name: "Brand accent", token: "--brand-accent", className: "bg-brand-accent", hex: "#DC4C3E / #FF6B5B" },
  { name: "Primary fill", token: "--primary", className: "bg-primary", hex: "#C4382A / #C83D2F" },
  { name: "Sidebar", token: "--sidebar", className: "bg-sidebar border border-border", hex: "#FAF8F7 / #262626" },
  { name: "Canvas", token: "--background", className: "bg-background border border-border", hex: "#FFFFFF / #1E1E1E" },
  { name: "Muted", token: "--muted", className: "bg-muted border border-border", hex: "#F4F1EF / #2F2D2C" },
  { name: "Soft accent", token: "--accent", className: "bg-accent border border-border", hex: "#F7ECEA / #3B2826" },
];

const PRIORITY_SWATCHES = [
  { label: "Priority 1", className: "border-priority-1 text-priority-1" },
  { label: "Priority 2", className: "border-priority-2 text-priority-2" },
  { label: "Priority 3", className: "border-priority-3 text-priority-3" },
  { label: "Priority 4", className: "border-priority-4 text-priority-4" },
];

const SHOWCASE_WORKSPACE_PROJECTS: WorkspaceProjectGrant[] = [
  {
    projectId: "ws-inbox",
    grantId: "grant-inbox",
    name: "Inbox",
    kind: "inbox",
    ownerId: "synthetic-owner",
    parentId: null,
    description: "",
    sortOrder: 0,
    archived: false,
    version: 1,
    openTaskCount: 3,
  },
  {
    projectId: "ws-personal",
    grantId: "grant-personal",
    name: "Synthetic Errands",
    kind: "personal",
    ownerId: "synthetic-owner",
    parentId: null,
    description: "Personal planning notes",
    sortOrder: 1,
    archived: false,
    version: 1,
    openTaskCount: 2,
  },
  {
    projectId: "ws-shared",
    grantId: "grant-shared",
    name: "Synthetic Launch",
    kind: "restricted",
    ownerId: "synthetic-owner",
    parentId: null,
    description: "Restricted sample project",
    sortOrder: 2,
    archived: false,
    version: 2,
    openTaskCount: 4,
  },
];

const SHOWCASE_WORKSPACE_SECTIONS: WorkspaceSection[] = [
  {
    id: "ws-sec-1",
    projectId: "ws-inbox",
    name: "Today focus",
    description: "",
    sortOrder: 0,
    collapsed: false,
    archived: false,
    version: 1,
  },
  {
    id: "ws-sec-2",
    projectId: "ws-inbox",
    name: "Later this week",
    description: "",
    sortOrder: 1,
    collapsed: false,
    archived: false,
    version: 1,
  },
];

const SHOWCASE_PERSONAL_LABELS: WorkspaceLabel[] = [
  { id: "ws-lbl-1", name: "Reading", color: "cobalt", projectId: null, archived: false },
  { id: "ws-lbl-2", name: "Private follow-up", color: "amber", projectId: null, archived: false },
];

const SHOWCASE_SHARED_LABELS: WorkspaceLabel[] = [
  { id: "ws-lbl-s1", name: "Release check", color: "emerald", projectId: "ws-shared", archived: false },
];

const SHOWCASE_NORMAL_TASK: WorkspaceTask = {
  id: "ws-task-normal",
  projectId: "ws-inbox",
  sectionId: "ws-sec-1",
  parentId: null,
  parentVersion: 1,
  sortOrder: 0,
  title: "Review synthetic architecture notes",
  titleVersion: 1,
  description: "Check offline queue edge cases before Friday.",
  descriptionVersion: 1,
  priority: 2,
  priorityVersion: 1,
  sectionVersion: 1,
  completed: false,
  completedVersion: 1,
  completedAt: null,
  dueDate: "2026-12-30",
  dueTime: "14:00",
  dueTz: "America/New_York",
  durationMinutes: 45,
  deadlineDate: "2027-01-05",
  recurrence: {
    frequency: "weekly",
    mode: "schedule",
    interval: 1,
    anchorDate: "2026-12-30",
  },
  occurrenceId: "occ-2026-12-30",
  scheduleVersion: 1,
  durationVersion: 1,
  deadlineVersion: 1,
  reminders: [
    { id: "rem-rel-1", kind: "relative", offsetMinutes: 30 },
    {
      id: "rem-fix-1",
      kind: "fixed",
      date: "2026-12-30",
      time: "12:00",
      timeZone: "America/New_York",
    },
  ],
  reminderVersion: 1,
  remindersPaused: false,
  deleted: false,
  labelIds: ["ws-lbl-1"],
  privateUrls: ["https://example.test/synthetic-brief"],
};

const SHOWCASE_LINK_MOVE_TASK: WorkspaceTask = {
  id: "ws-task-link-move",
  projectId: "ws-inbox",
  sectionId: null,
  parentId: null,
  parentVersion: 1,
  sortOrder: 1,
  title: "Check https://example.test/notes before sharing",
  titleVersion: 1,
  description: "Remove the link text before moving to a restricted project.",
  descriptionVersion: 1,
  priority: 3,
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
  labelIds: ["ws-lbl-2"],
  privateUrls: ["https://example.test/private-reference"],
};

const SHOWCASE_SCHEDULE_CONFLICT: WorkspaceConflictDraft = {
  fields: ["completed-vs-reschedule"],
  deleted: false,
  completedVsReschedule: true,
  localDueDate: "2026-12-31",
  localDueTime: "10:00",
  localDueTz: "America/New_York",
};

const SHOWCASE_DELETED_CONFLICT: WorkspaceConflictDraft = {
  fields: ["deleted"],
  deleted: true,
  localTitle: "Recovered synthetic draft title",
  localDescription: "Draft edits preserved after remote delete.",
};

function toggleTaskCompleted(list: ShowcaseTask[], targetId: string): ShowcaseTask[] {
  return list.map((task) => {
    if (task.id === targetId) {
      return { ...task, completed: !task.completed };
    }
    if (task.subtasks.length > 0) {
      return { ...task, subtasks: toggleTaskCompleted(task.subtasks, targetId) };
    }
    return task;
  });
}

function moveTaskInList(
  list: ShowcaseTask[],
  targetId: string,
  direction: "up" | "down",
): ShowcaseTask[] {
  const index = list.findIndex((item) => item.id === targetId);
  if (index !== -1) {
    const nextIndex = direction === "up" ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    return copy;
  }
  return list.map((task) =>
    task.subtasks.length > 0
      ? { ...task, subtasks: moveTaskInList(task.subtasks, targetId, direction) }
      : task,
  );
}

function countOpenByProject(list: ShowcaseTask[], counts: Map<string, number>) {
  for (const task of list) {
    if (!task.completed) {
      counts.set(task.projectId, (counts.get(task.projectId) ?? 0) + 1);
    }
    if (task.subtasks.length > 0) {
      countOpenByProject(task.subtasks, counts);
    }
  }
}

function applyLiveCounts(nodes: ProjectTreeNode[], counts: Map<string, number>): ProjectTreeNode[] {
  return nodes.map((node) => {
    const children = node.children ? applyLiveCounts(node.children, counts) : undefined;
    const childTotal = children ? children.reduce((sum, item) => sum + item.taskCount, 0) : 0;
    const ownCount = counts.get(node.id) ?? 0;
    return {
      ...node,
      taskCount: children ? ownCount + childTotal : ownCount,
      children,
    };
  });
}

const EMPTY_SUBSCRIBE = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );
}

export function DesignSystemShowcase() {
  const { resolvedTheme, setTheme } = useTheme();
  const isClient = useIsClient();
  const [dataState, setDataState] = useState<ShowcaseDataState>("loaded");
  const [reducedPreview, setReducedPreview] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState("q1-plan");
  const [tasks, setTasks] = useState<ShowcaseTask[]>(INITIAL_SHOWCASE_TASKS);
  const [focusTaskId, setFocusTaskId] = useState("t-1");
  const [sessions, setSessions] = useState<FocusSessionRecord[]>(INITIAL_FOCUS_SESSIONS);
  const [retrying, setRetrying] = useState(false);
  const [simulateCaptureError, setSimulateCaptureError] = useState(false);
  const [invitePreview, setInvitePreview] = useState(false);
  const [simulateSignInError, setSimulateSignInError] = useState(false);
  const [signInPreviewStatus, setSignInPreviewStatus] = useState<string | null>(null);
  const signInTimerRef = useRef<number | null>(null);
  const [sharedTitle, setSharedTitle] = useState("");
  const [sharedEditMode, setSharedEditMode] = useState(false);
  const [sharedSimulateError, setSharedSimulateError] = useState(false);
  const [sharedPreviewStatus, setSharedPreviewStatus] = useState<string | null>(null);
  const [conflictServerTitle, setConflictServerTitle] = useState<string | undefined>(
    "Finalize synthetic release checklist for Friday",
  );
  const [conflictDraft, setConflictDraft] = useState(
    "Finalize synthetic release checklist before noon",
  );
  const [conflictStatus, setConflictStatus] = useState<string | null>(null);
  const [shortDialogOpen, setShortDialogOpen] = useState(false);
  const [tallDialogOpen, setTallDialogOpen] = useState(false);
  const [demoSelectValue, setDemoSelectValue] = useState("label");
  const [syncingDemo, setSyncingDemo] = useState(false);

  // Section 9: TaskDetailPanel and ProjectDialog preview state
  const [detailPreview, setDetailPreview] = useState<
    "normal" | "move-warning" | "schedule-conflict" | "deleted" | null
  >(null);
  const [detailTaskState, setDetailTaskState] = useState<WorkspaceTask>(SHOWCASE_NORMAL_TASK);
  const [detailLabels, setDetailLabels] = useState<WorkspaceLabel[]>(SHOWCASE_PERSONAL_LABELS);
  const [projectDialogPreview, setProjectDialogPreview] = useState<
    "project-create" | "section-create" | "label-create" | null
  >(null);
  const [section9Status, setSection9Status] = useState<string | null>(null);

  // Section 10: AttachmentPanel synthetic preview state
  const [attachmentShared, setAttachmentShared] = useState(true);
  const [attachmentReadOnly, setAttachmentReadOnly] = useState(false);
  const [attachmentExtraLoaded, setAttachmentExtraLoaded] = useState(false);
  // Section 11: ProjectSharingDialog and InvitationsDialog synthetic preview state
  const [sharingPreview, setSharingPreview] = useState<
    "owner" | "owner-blocked" | "collaborator" | "invitations" | "invitations-empty" | "join" | "teams" | null
  >(null);
  const [sampleLink, setSampleLink] = useState<ShareReviewResult["inviteLink"]>(null);
  const [sampleAutoAccept, setSampleAutoAccept] = useState(false);
  const [section11Status, setSection11Status] = useState<string | null>(null);
  const [attachmentFilesById] = useState<Map<string, Blob>>(() => new Map());
  const [attachmentItems, setAttachmentItems] = useState<AttachmentItem[]>(() => [
    {
      id: "att-brief",
      name: "brief.png",
      size: 248_400,
      type: "image/png",
      canRemove: true,
      status: "saved",
    },
    {
      id: "att-queued",
      name: "board-photo.heic",
      size: 1_840_000,
      type: "image/heic",
      canRemove: true,
      status: "pending",
    },
    {
      id: "att-failed",
      name: "layout-check.webp",
      size: 612_000,
      type: "image/webp",
      canRemove: true,
      status: "failed",
      error: "Connection dropped while uploading. Retry when online.",
    },
    {
      id: "att-teammate",
      name: "team-diagram.jpg",
      size: 420_000,
      type: "image/jpeg",
      canRemove: false,
      status: "saved",
    },
  ]);

  const makeSyntheticPreviewBlob = (label: string): Blob => {
    const safeLabel = label.replace(/[<>&"']/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#faf8f7"/><rect x="32" y="32" width="576" height="336" rx="16" fill="#ffffff" stroke="#e8e4e1" stroke-width="2"/><rect x="64" y="68" width="180" height="18" rx="9" fill="#dc4c3e" opacity="0.88"/><rect x="64" y="108" width="380" height="12" rx="6" fill="#e8e4e1"/><rect x="64" y="136" width="320" height="12" rx="6" fill="#e8e4e1"/><rect x="64" y="180" width="512" height="132" rx="12" fill="#f4f1ef" stroke="#e8e4e1" stroke-width="1.5"/><text x="84" y="238" fill="#5e5a56" font-family="system-ui, sans-serif" font-size="22" font-weight="600">Review brief</text><text x="84" y="268" fill="#5e5a56" font-family="system-ui, sans-serif" font-size="16">${safeLabel}</text></svg>`;
    return new Blob([svg], { type: "image/svg+xml" });
  };

  const makeSyntheticOriginalPng = (): Blob => {
    const base64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR42mP8z4AdMEI4Y6IABAAAbv8B/f16l20AAAAASUVORK5CYII=";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: "image/png" });
  };

  const overflowAttachmentItems: AttachmentItem[] = [
    {
      id: "att-overflow-1",
      name: "very-long-unbreakable-synthetic-screenshot-filename-2026-12-30-review-brief-check.heic",
      size: 24_900_000,
      type: "image/heic",
      canRemove: true,
      status: "saved",
    },
    {
      id: "att-overflow-2",
      name: "brief.png",
      size: 25_000_000,
      type: "image/png",
      canRemove: false,
      status: "saved",
    },
    {
      id: "att-overflow-3",
      name: "offline-queue-capture-with-extra-long-descriptive-name-for-mobile-wrap-check.webp",
      size: 4_350_000,
      type: "image/webp",
      canRemove: true,
      status: "failed",
      error: "Server returned 503 while saving this synthetic attachment. Retry when available.",
    },
  ];

  const attachmentControls: AttachmentControls = {
    items:
      dataState === "empty" || dataState === "loading"
        ? []
        : dataState === "overflow"
          ? overflowAttachmentItems
          : attachmentItems,
    loading: dataState === "loading",
    limit: DEFAULT_ATTACHMENT_LIMIT,
    error:
      dataState === "error"
        ? "Could not load attachments right now. Check your connection and try again."
        : null,
    add: async (file) => {
      const id = `att-local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      attachmentFilesById.set(id, file);
      setAttachmentItems((prev) => [
        {
          id,
          name: file.name,
          size: file.size,
          type: file.type || "image/png",
          canRemove: true,
          status: "saved",
        },
        ...prev,
      ]);
    },
    retry: async (id) => {
      setAttachmentItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: "saved", error: undefined } : item,
        ),
      );
    },
    remove: async (id) => {
      attachmentFilesById.delete(id);
      setAttachmentItems((prev) => prev.filter((item) => item.id !== id));
    },
    read: async (id, preview) => {
      const uploaded = attachmentFilesById.get(id);
      if (uploaded) return uploaded;
      const found =
        attachmentItems.find((item) => item.id === id) ??
        overflowAttachmentItems.find((item) => item.id === id);
      if (preview) {
        return makeSyntheticPreviewBlob(found?.name ?? "brief.png");
      }
      return makeSyntheticOriginalPng();
    },
    loadMore:
      dataState === "loaded" && !attachmentExtraLoaded
        ? async () => {
            setAttachmentExtraLoaded(true);
            setAttachmentItems((prev) => [
              ...prev,
              {
                id: "att-more-1",
                name: "review-brief-page-2.png",
                size: 184_200,
                type: "image/png",
                canRemove: true,
                status: "saved",
              },
            ]);
          }
        : undefined,
  };

  // Rolling number demo state
  const [demoCount, setDemoCount] = useState(12);
  const [demoMinutes, setDemoMinutes] = useState(165);

  // Standalone schedule picker preview state
  const [pickerSchedule, setPickerSchedule] = useState<ScheduleValue>(() => ({
    date: startOfDay(new Date()),
    time: "14:00",
    hourCycle: 24,
    recurrence: "weekly",
  }));
  const [pickerDeadline, setPickerDeadline] = useState<Date | null>(null);
  const [pickerDuration, setPickerDuration] = useState(45);
  const [pickerReminder, setPickerReminder] = useState<ReminderValue>({
    mode: "30m-before",
    customDate: null,
    customTime: null,
  });

  const visibleTasks = dataState === "overflow" ? OVERFLOW_SHOWCASE_TASKS : tasks;
  const focusTask = useMemo(
    () => tasks.find((item) => item.id === focusTaskId) ?? tasks[0],
    [tasks, focusTaskId],
  );

  const liveProjects = useMemo(() => {
    const counts = new Map<string, number>();
    countOpenByProject(visibleTasks, counts);
    return applyLiveCounts(SAMPLE_PROJECTS, counts);
  }, [visibleTasks]);

  const plannedStats = useMemo(() => {
    let minutes = 0;
    let unestimated = 0;
    for (const task of visibleTasks) {
      if (task.completed) continue;
      if (task.durationMinutes && task.durationMinutes > 0) minutes += task.durationMinutes;
      else unestimated += 1;
    }
    return { minutes, unestimated };
  }, [visibleTasks]);

  const handleAddTask = (draft: CreatedTaskDraft) => {
    const projectName =
      draft.projectId === "inbox"
        ? "Inbox"
        : draft.projectId === "backups"
          ? "Backups"
          : draft.projectId === "alerts"
            ? "Phone Alerts"
            : draft.projectId === "release-notes"
              ? "Release Notes"
              : "Q1 Planning";
    const created: ShowcaseTask[] = draft.titles.map((title, idx) => ({
      id: `new-${Date.now()}-${idx}`,
      title,
      projectId: draft.projectId,
      projectName,
      section: "Deep work",
      priority: draft.priority,
      completed: false,
      dueLabel: draft.dueLabel ?? (draft.schedule === "none" ? undefined : "Today"),
      dueTime: draft.dueTime,
      deadlineLabel: draft.deadlineLabel,
      durationMinutes: draft.durationMinutes || undefined,
      labels: draft.labels,
      shared: draft.projectId === "q1-plan" || draft.projectId === "release-notes",
      hasPrivateLink: draft.privateUrls.length > 0,
      subtasks: [],
    }));
    setTasks((prev) => [...created, ...prev]);
    if (dataState === "empty" || dataState === "error") setDataState("loaded");
  };

  const handleRetry = () => {
    setRetrying(true);
    window.setTimeout(() => {
      setRetrying(false);
      setDataState("loaded");
    }, 600);
  };

  useEffect(() => {
    return () => {
      if (signInTimerRef.current !== null) {
        window.clearTimeout(signInTimerRef.current);
      }
    };
  }, []);

  const handlePreviewSignIn = async (email: string) => {
    setSignInPreviewStatus(null);
    await new Promise<void>((resolve) => {
      signInTimerRef.current = window.setTimeout(() => {
        signInTimerRef.current = null;
        resolve();
      }, 450);
    });
    if (simulateSignInError) {
      throw new Error("Invalid email or password. No request was sent.");
    }
    setSignInPreviewStatus(`Preview accepted for ${email}. No request was sent.`);
  };

  const isDark = isClient && resolvedTheme === "dark";

  return (
    <ReducedMotionPreferenceProvider reduced={reducedPreview ? true : undefined}>
      <div className="min-h-dvh bg-background text-foreground">
        {/* Sticky top header */}
        <header className="sticky top-0 z-30 border-b border-border bg-sidebar/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <BrandMark />
              <Badge variant="secondary" size="default" radius="full">
                D05 · Synthetic
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-32 sm:hidden">
                <AdaptiveSelect
                  id="data-state-mobile"
                  title="Preview data state"
                  value={dataState}
                  onChange={(value) => setDataState(value as ShowcaseDataState)}
                  options={DATA_STATES}
                />
              </div>

              <div
                role="group"
                aria-label="Data state"
                className="hidden gap-1 rounded-lg bg-muted p-1 sm:flex"
              >
                {DATA_STATES.map((item) => {
                  const active = dataState === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDataState(item.value)}
                      className={cn(
                        "relative min-h-8 rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                        active
                          ? "text-foreground"
                          : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="data-state-pill"
                          transition={reducedPreview ? { duration: 0 } : INDICATOR_SPRING}
                          className="absolute inset-0 rounded-sm border border-border bg-background"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-pressed={reducedPreview}
                onClick={() => setReducedPreview((v) => !v)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  reducedPreview
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span>{reducedPreview ? "Motion: reduced" : "Motion: full"}</span>
              </button>

              <button
                type="button"
                aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
                onClick={() => setTheme(isDark ? "light" : "dark")}
                className="inline-flex size-11 sm:size-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                {isDark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1180px] space-y-8 px-4 py-8 pb-16 sm:px-6">
          {/* Page heading */}
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            TodoWow design system
          </h1>

          {/* 01 · Brand colors, type & rolling numbers */}
          <section aria-labelledby="sec-tokens" className="space-y-4">
            <h2 id="sec-tokens" className="text-lg font-semibold tracking-tight text-foreground">
              Brand colors, type and animated numbers
            </h2>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {COLOR_SWATCHES.map((swatch) => (
                <div key={swatch.token} className="overflow-hidden rounded-xl border border-border bg-card">
                  <div className={cn("h-12 w-full", swatch.className)} />
                  <div className="p-4">
                    <p className="text-xs font-semibold text-foreground">{swatch.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{swatch.hex}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Inter · UI and tabular numbers</p>
                <p className="text-base font-medium text-foreground">
                  Complete backup restore rehearsal before Friday
                </p>
                <p className="text-sm tabular-nums text-muted-foreground">
                  29 Dec 2026 · 01:25:40 · 4h 30m planned · 12/15 tasks
                </p>
              </div>
              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  JetBrains Mono and priorities
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <kbd className="rounded border border-border bg-muted px-2 py-1 font-mono text-foreground">Q</kbd>
                  <kbd className="rounded border border-border bg-muted px-2 py-1 font-mono text-foreground">Ctrl+Enter</kbd>
                  <kbd className="rounded border border-border bg-muted px-2 py-1 font-mono text-foreground">Esc</kbd>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {PRIORITY_SWATCHES.map((p) => (
                    <span key={p.label} className="inline-flex items-center gap-2 text-xs text-foreground">
                      <span className={cn("inline-block size-4 rounded-full border-2", p.className)} aria-hidden="true" />
                      {p.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive rolling numbers demo strip */}
            <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <AnimatedNumberGroup>
                <div className="flex flex-wrap items-baseline gap-6">
                  <div>
                    <p className="text-xs text-muted-foreground">Tasks done</p>
                    <p className="font-mono text-2xl font-semibold text-foreground" data-testid="demo-task-count">
                      <AnimatedNumber value={demoCount} />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Planned time</p>
                    <p className="font-mono text-2xl font-semibold text-foreground">
                      <AnimatedDuration minutes={demoMinutes} />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Elapsed</p>
                    <p className="font-mono text-2xl font-semibold text-foreground">
                      <AnimatedClock totalSeconds={demoMinutes * 60} />
                    </p>
                  </div>
                </div>
              </AnimatedNumberGroup>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label="Subtract task count"
                  onClick={() => {
                    setDemoCount((n) => Math.max(0, n - 1));
                    setDemoMinutes((m) => Math.max(0, m - 15));
                  }}
                  className="inline-flex size-11 sm:size-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Add task count"
                  onClick={() => {
                    setDemoCount((n) => n + 1);
                    setDemoMinutes((m) => m + 15);
                  }}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-[opacity,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>+1 and +15m</span>
                </button>
                <button
                  type="button"
                  aria-label="Reset number demo"
                  onClick={() => {
                    setDemoCount(12);
                    setDemoMinutes(165);
                  }}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </section>

          {/* 02 · Component 1: Task Tree & Project Tree with curved branch guides */}
          <section aria-labelledby="sec-trees" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="sec-trees" className="text-lg font-semibold tracking-tight text-foreground">
                1. Task row, four-level subtasks and project tree
              </h2>
              <AnimatedNumberGroup>
                <span className="inline-flex items-baseline gap-1 text-xs tabular-nums text-muted-foreground">
                  <AnimatedDuration minutes={plannedStats.minutes} />
                  <span>planned ·</span>
                  <AnimatedNumber value={plannedStats.unestimated} />
                  <span>unestimated</span>
                </span>
              </AnimatedNumberGroup>
            </div>

            <div className="grid gap-4 lg:grid-cols-[264px_minmax(0,1fr)]">
              <ProjectTree
                nodes={liveProjects}
                selectedId={selectedProjectId}
                onSelect={setSelectedProjectId}
              />
              <TaskTree
                tasks={visibleTasks}
                privateLinks={Object.fromEntries(visibleTasks.filter(task => task.hasPrivateLink)
                  .map(task => [task.id, ["https://example.test/notes"]]))}
                dataState={dataState}
                retrying={retrying}
                onRetry={handleRetry}
                onEdit={(task) => {
                  setSharedEditMode(true);
                  setSharedTitle(task.title);
                  document.getElementById("shared-editor-preview")?.scrollIntoView({ block: "center" });
                }}
                onToggleComplete={(id) => setTasks((prev) => toggleTaskCompleted(prev, id))}
                onMoveTask={(id, dir) => setTasks((prev) => moveTaskInList(prev, id, dir))}
                onStartFocus={(task) => setFocusTaskId(task.id)}
                onCreateFirstTask={() => document.getElementById("quick-add-input")?.focus()}
              />
            </div>
          </section>

          {/* 03 · Component 2: Quick Add Bar + Standalone Date/Time/Deadline/Duration/Reminder Pickers */}
          <section aria-labelledby="sec-capture" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sec-capture" className="text-lg font-semibold tracking-tight text-foreground">
                2. Quick add, URL extraction and date-time pickers
              </h2>
              <button
                type="button"
                aria-pressed={simulateCaptureError}
                onClick={() => setSimulateCaptureError((v) => !v)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  simulateCaptureError
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {simulateCaptureError ? "Error simulation: ON" : "Simulate save error"}
              </button>
            </div>

            <QuickAddBar onAdd={handleAddTask} simulateError={simulateCaptureError} />

            {/* Standalone interactive Date, Time, Deadline, Duration & Reminder strip */}
            <div className="space-y-3 rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">
                Date, time, deadline, duration and reminder controls
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <ScheduleDateTimePicker
                  id="standalone-schedule-picker"
                  value={pickerSchedule}
                  onChange={setPickerSchedule}
                />
                <DeadlinePicker
                  id="standalone-deadline-picker"
                  value={pickerDeadline}
                  onChange={setPickerDeadline}
                />
                <DurationPicker
                  id="standalone-duration-picker"
                  valueMinutes={pickerDuration}
                  onChange={setPickerDuration}
                />
                <ReminderPicker
                  id="standalone-reminder-picker"
                  value={pickerReminder}
                  onChange={setPickerReminder}
                />
              </div>
            </div>
          </section>

          {/* 04 · Component 3: Shared Responsive Dialog & Phone Bottom Sheet */}
          <section aria-labelledby="sec-dialog" className="space-y-4">
            <h2 id="sec-dialog" className="text-lg font-semibold tracking-tight text-foreground">
              3. Shared responsive dialog and phone bottom sheet
            </h2>
            <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="space-y-2">
                <label htmlFor="demo-adaptive-select" className="block text-xs font-medium text-muted-foreground">
                  Adaptive select (Popover desktop, sheet on phone)
                </label>
                <AdaptiveSelect
                  id="demo-adaptive-select"
                  title="Default grouping"
                  value={demoSelectValue}
                  onChange={setDemoSelectValue}
                  options={[
                    { value: "label", label: "Group by domain label", hint: "Keep project unchanged" },
                    { value: "section", label: "Group by section", hint: "Standard board order" },
                    { value: "priority", label: "Group by priority", hint: "P1 to P4" },
                  ]}
                />
              </div>

              <button
                type="button"
                onClick={() => setShortDialogOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Open dialog / sheet
              </button>

              <button
                type="button"
                onClick={() => setTallDialogOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Open tall list sheet
              </button>
            </div>

            <ResponsiveDialog
              open={shortDialogOpen}
              onOpenChange={setShortDialogOpen}
              title="Reschedule recurring task"
              description="Move only this occurrence by default. The weekly rule stays intact."
              footer={
                <>
                  <button
                    type="button"
                    onClick={() => setShortDialogOpen(false)}
                    className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortDialogOpen(false)}
                    className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
                  >
                    Move this occurrence
                  </button>
                </>
              }
            >
              <p className="text-sm leading-relaxed text-muted-foreground">
                On desktop this opens as a centered modal. On phones under 768 px it slides up as a
                bottom sheet with a grab handle, swipe-down dismissal, Back button support, and a
                full-width stacked footer with the primary action on top.
              </p>
            </ResponsiveDialog>

            <ResponsiveDialog
              open={tallDialogOpen}
              onOpenChange={setTallDialogOpen}
              title="Choose target project"
              description="Starts at half height on phones and expands to nearly full height when dragged up."
              footer={
                <>
                  <button
                    type="button"
                    onClick={() => setTallDialogOpen(false)}
                    className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setTallDialogOpen(false)}
                    className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
                  >
                    Select project
                  </button>
                </>
              }
            >
              <ul className="divide-y divide-border">
                {Array.from({ length: 14 }, (_, idx) => (
                  <li key={idx} className="flex min-h-12 items-center justify-between text-sm">
                    <span className="font-medium text-foreground">Workspace project {idx + 1}</span>
                    <span className="text-xs text-muted-foreground">
                      {idx % 3 === 0 ? "Restricted" : "Personal"}
                    </span>
                  </li>
                ))}
              </ul>
            </ResponsiveDialog>
          </section>

          {/* 05 · Component 4: View Switcher & Phone Controls */}
          <section aria-labelledby="sec-views" className="space-y-4">
            <h2 id="sec-views" className="text-lg font-semibold tracking-tight text-foreground">
              4. View switcher, phone calendar header and board jump bar
            </h2>
            <ViewControls tasks={visibleTasks} />
          </section>

          {/* 06 · Component 5: Focus Timer & Stopwatch Strip */}
          <section aria-labelledby="sec-focus" className="space-y-4">
            <h2 id="sec-focus" className="text-lg font-semibold tracking-tight text-foreground">
              5. Focus timer and stopwatch strip
            </h2>
            {focusTask && (
              <FocusTimerStrip
                task={focusTask}
                sessions={sessions}
                onRecordSession={(record) => setSessions((prev) => [record, ...prev])}
              />
            )}
          </section>

          {/* 07 · Component 6: Empty State SVGs & Reactive Icon Wrapper */}
          <section aria-labelledby="sec-icons" className="space-y-4">
            <h2 id="sec-icons" className="text-lg font-semibold tracking-tight text-foreground">
              6. Empty state illustrations and reactive icon wrapper
            </h2>

            <div className="space-y-4 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-foreground">
                  Reactive icon controls
                </h3>
                <button
                  type="button"
                  aria-pressed={syncingDemo}
                  onClick={() => setSyncingDemo((v) => !v)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97]"
                >
                  <ReactiveIcon
                    icon={RefreshCw}
                    preset="spin-sync"
                    syncing={syncingDemo}
                    className="size-3.5"
                  />
                  <span>{syncingDemo ? "Stop syncing loop" : "Test syncing loop"}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Bell} preset="bell-ring" />
                    Reminders
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Settings} preset="rotate-gear" />
                    Settings
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Sparkles} preset="wiggle" />
                    Highlights
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 text-sm font-medium text-destructive transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Trash2} iconName="Trash2" serious />
                    Delete (calm)
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={AlertTriangle} iconName="AlertTriangle" serious />
                    Warning (calm)
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={ShieldCheck} iconName="ShieldCheck" serious />
                    Access (calm)
                  </button>
                </IconTrigger>

                <span className="inline-flex min-h-11 items-center gap-2 px-2 text-xs text-muted-foreground">
                  <ReactiveIcon icon={Lock} iconName="Lock" static />
                  Static in dense text
                </span>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <EmptyState
                variant="inbox-clear"
                title="All clear for today"
                description="Nothing left in your inbox. Add a task when something new comes up."
                actionLabel="Add task"
                onAction={() => document.getElementById("quick-add-input")?.focus()}
              />
              <EmptyState
                variant="no-search-results"
                title="No matching tasks"
                description="No tasks matched quarterly-sync. Clear search to see everything."
                actionLabel="Clear search"
                onAction={() => {}}
              />
              <EmptyState
                variant="stash-clear"
                title="Private inbox clear"
                description="Every saved link has a confirmed outcome. Notes remain preserved."
                actionLabel="Paste links"
                onAction={() => document.getElementById("quick-add-input")?.focus()}
              />
              <EmptyState
                variant="project-empty"
                title="No tasks yet"
                description="This project starts restricted. Add the first task to plan work."
                actionLabel="Create task"
                onAction={() => document.getElementById("quick-add-input")?.focus()}
              />
              <EmptyState
                variant="sync-error"
                title="Could not sync changes"
                description="Local edits stay safe on this device. Retry when the server responds."
                actionLabel="Try again"
                isRetry
                retrying={retrying}
                errorId="TW-NET-208"
                onAction={handleRetry}
              />
            </div>
          </section>

          {/* 08 · Sign-in form (preview only, no real requests) */}
          <section aria-labelledby="sec-sign-in" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sec-sign-in" className="text-lg font-semibold tracking-tight text-foreground">
                7. Sign-in form
              </h2>
              <button
                type="button"
                aria-pressed={simulateSignInError}
                onClick={() => setSimulateSignInError((v) => !v)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  simulateSignInError
                    ? "border-destructive/40 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15 dark:text-[#ff9b93]"
                    : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {simulateSignInError ? "Error simulation: ON" : "Simulate sign-in error"}
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
              <div className="flex justify-center md:justify-start">
                <SignInForm acceptingInvite={invitePreview} onSignIn={handlePreviewSignIn} />
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-card p-4">
                <h3 className="text-sm font-semibold text-foreground">
                  Local showcase preview
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Submitting this form runs a local mock callback with synthetic data. No network
                  request is sent from the showcase. Try any synthetic address such as{" "}
                  <span className="font-mono text-xs text-foreground">owner@example.test</span>.
                </p>
                <button type="button" className="min-h-11 text-sm underline" onClick={() => setInvitePreview(v => !v)}>
                  {invitePreview ? "Preview sign-in" : "Preview invitation"}
                </button>
                {signInPreviewStatus && (
                  <p role="status" className="text-sm font-medium text-success">
                    {signInPreviewStatus}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 09 · Shared task editor and conflict resolution */}
          <section aria-labelledby="sec-shared-editor" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="sec-shared-editor"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                8. Shared task editor and conflict resolution
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={sharedEditMode}
                  onClick={() => {
                    const next = !sharedEditMode;
                    setSharedEditMode(next);
                    setSharedTitle(next ? "Verify synthetic guest permissions" : "");
                    setSharedPreviewStatus(null);
                  }}
                  className={cn(
                    "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    sharedEditMode
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {sharedEditMode ? "Mode: edit title" : "Mode: add task"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSharedTitle((prev) =>
                      prev
                        ? `${prev} https://example.test/notes`
                        : "Review https://example.test/notes before Friday",
                    )
                  }
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  Insert link sample
                </button>
                <button
                  type="button"
                  aria-pressed={sharedSimulateError}
                  onClick={() => setSharedSimulateError((v) => !v)}
                  className={cn(
                    "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    sharedSimulateError
                      ? "border-destructive/40 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15"
                      : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {sharedSimulateError ? "Error simulation: ON" : "Simulate save error"}
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
              <div id="shared-editor-preview" className="min-w-0 space-y-2">
                <SharedTaskEditor
                  value={sharedTitle}
                  onChange={(next) => {
                    setSharedTitle(next);
                    if (sharedPreviewStatus) setSharedPreviewStatus(null);
                  }}
                  onSave={() => {
                    const trimmed = sharedTitle.trim();
                    setSharedPreviewStatus(
                      sharedEditMode
                        ? `Updated synthetic title to "${trimmed}".`
                        : `Added synthetic shared task "${trimmed}".`,
                    );
                    if (!sharedEditMode) setSharedTitle("");
                  }}
                  onCancel={
                    sharedEditMode
                      ? () => {
                          setSharedEditMode(false);
                          setSharedTitle("");
                          setSharedPreviewStatus("Cancelled edit.");
                        }
                      : undefined
                  }
                  busy={false}
                  error={
                    sharedSimulateError
                      ? "Could not save this shared title. Your draft is still here."
                      : undefined
                  }
                />
                {sharedPreviewStatus && (
                  <p role="status" className="text-xs font-medium text-success [overflow-wrap:anywhere]">
                    {sharedPreviewStatus}
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <SharedTaskEditor
                  value={conflictDraft}
                  onChange={(next) => {
                    setConflictDraft(next);
                    if (conflictStatus) setConflictStatus(null);
                  }}
                  currentTitle={conflictServerTitle}
                  onSave={() => {
                    const chosen = conflictDraft.trim();
                    setConflictServerTitle(undefined);
                    setConflictStatus(`Kept local version: "${chosen}".`);
                  }}
                  onCancel={() => {
                    const kept = conflictServerTitle ?? conflictDraft;
                    setConflictDraft(kept);
                    setConflictServerTitle(undefined);
                    setConflictStatus(`Kept server version: "${kept}".`);
                  }}
                  busy={false}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {conflictStatus ? (
                    <p role="status" className="text-xs font-medium text-success [overflow-wrap:anywhere]">
                      {conflictStatus}
                    </p>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Synthetic conflict preview.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setConflictServerTitle("Finalize synthetic release checklist for Friday");
                      setConflictDraft("Finalize synthetic release checklist before noon");
                      setConflictStatus(null);
                    }}
                    className="inline-flex min-h-11 sm:min-h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    Reset conflict
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 10 · Task detail panel and project dialog */}
          <section aria-labelledby="sec-detail-dialog" className="space-y-4">
            <h2
              id="sec-detail-dialog"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              9. Task detail panel and project dialog
            </h2>

            <div className="grid gap-4 rounded-xl border border-border bg-card p-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Task detail panel</h3>
                  <p className="text-xs text-muted-foreground">
                    Opens as a modal on desktop and an expandable bottom sheet on phones.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTaskState(SHOWCASE_NORMAL_TASK);
                      setDetailPreview("normal");
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Open scheduled task
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTaskState({ ...SHOWCASE_NORMAL_TASK, remindersPaused: true });
                      setDetailPreview("schedule-conflict");
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Open schedule conflict
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTaskState(SHOWCASE_LINK_MOVE_TASK);
                      setDetailPreview("move-warning");
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Open shared move warning
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTaskState(SHOWCASE_NORMAL_TASK);
                      setDetailPreview("deleted");
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Open deleted conflict
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Project dialog</h3>
                  <p className="text-xs text-muted-foreground">
                    Create personal projects, sections, and personal or shared labels.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setProjectDialogPreview("project-create")}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Create personal project
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectDialogPreview("section-create")}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Create section
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectDialogPreview("label-create")}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Create label
                  </button>
                </div>
              </div>

              {section9Status && (
                <p
                  role="status"
                  className="text-xs font-medium text-success [overflow-wrap:anywhere] lg:col-span-2"
                >
                  {section9Status}
                </p>
              )}
            </div>

            <TaskDetailPanel
              open={detailPreview !== null}
              onOpenChange={(next) => {
                if (!next) setDetailPreview(null);
              }}
              task={detailPreview !== null ? detailTaskState : null}
              project={SHOWCASE_WORKSPACE_PROJECTS[0]}
              projects={SHOWCASE_WORKSPACE_PROJECTS}
              sections={SHOWCASE_WORKSPACE_SECTIONS}
              tasksInProject={[detailTaskState]}
              personalLabels={detailLabels}
              sharedLabels={SHOWCASE_SHARED_LABELS}
              conflict={
                detailPreview === "deleted"
                  ? SHOWCASE_DELETED_CONFLICT
                  : detailPreview === "schedule-conflict"
                    ? SHOWCASE_SCHEDULE_CONFLICT
                    : undefined
              }
              onSaveDetails={(patch) => {
                setDetailTaskState((prev) => ({
                  ...prev,
                  ...(patch.title !== undefined
                    ? { title: patch.title, titleVersion: prev.titleVersion + 1 }
                    : {}),
                  ...(patch.description !== undefined
                    ? { description: patch.description, descriptionVersion: prev.descriptionVersion + 1 }
                    : {}),
                  ...(patch.priority !== undefined
                    ? { priority: patch.priority, priorityVersion: prev.priorityVersion + 1 }
                    : {}),
                  ...(patch.sectionId !== undefined
                    ? { sectionId: patch.sectionId, sectionVersion: prev.sectionVersion + 1 }
                    : {}),
                  ...(patch.schedule !== undefined
                    ? {
                        dueDate: patch.schedule.dueDate,
                        dueTime: patch.schedule.dueTime,
                        dueTz: patch.schedule.dueTz,
                        recurrence: patch.schedule.recurrence,
                        scheduleVersion: prev.scheduleVersion + 1,
                      }
                    : {}),
                  ...(patch.durationMinutes !== undefined
                    ? {
                        durationMinutes: patch.durationMinutes,
                        durationVersion: prev.durationVersion + 1,
                      }
                    : {}),
                  ...(patch.deadlineDate !== undefined
                    ? {
                        deadlineDate: patch.deadlineDate,
                        deadlineVersion: prev.deadlineVersion + 1,
                      }
                    : {}),
                  ...(patch.reminders !== undefined
                    ? {
                        reminders: patch.reminders,
                        reminderVersion: prev.reminderVersion + 1,
                      }
                    : {}),
                }));
                setSection9Status("Saved synthetic task details.");
              }}
              onToggleComplete={(completed) => {
                setDetailTaskState((prev) => ({
                  ...prev,
                  completed,
                  completedVersion: prev.completedVersion + 1,
                }));
                setSection9Status(
                  completed ? "Marked synthetic task complete." : "Reopened synthetic task.",
                );
              }}
              onCompleteOccurrence={({ forever }) => {
                setDetailTaskState((prev) => ({
                  ...prev,
                  completed: Boolean(forever),
                  completedVersion: prev.completedVersion + 1,
                  recurrence: forever ? null : prev.recurrence,
                  scheduleVersion: prev.scheduleVersion + 1,
                }));
                setSection9Status(
                  forever
                    ? "Completed synthetic recurring task forever."
                    : "Completed synthetic occurrence.",
                );
              }}
              onSetLabels={(addIds, removeIds) => {
                setDetailTaskState((prev) => {
                  const next = new Set(prev.labelIds);
                  for (const id of removeIds) next.delete(id);
                  for (const id of addIds) next.add(id);
                  return { ...prev, labelIds: Array.from(next) };
                });
                setSection9Status("Updated synthetic task labels.");
              }}
              onMoveProject={(toGrantId) => {
                const target = SHOWCASE_WORKSPACE_PROJECTS.find((item) => item.grantId === toGrantId);
                setSection9Status(`Moved synthetic task to ${target?.name ?? "target project"}.`);
                setDetailPreview(null);
              }}
              onDelete={() => {
                setSection9Status("Deleted synthetic task.");
                setDetailPreview(null);
              }}
              onQuickCreateLabel={(input) => {
                const newLabel: WorkspaceLabel = {
                  id: `ws-lbl-custom-${Date.now()}`,
                  name: input.name,
                  color: input.color,
                  projectId: input.shared ? "ws-shared" : null,
                  archived: false,
                };
                setDetailLabels((prev) => [...prev, newLabel]);
                setDetailTaskState((prev) => ({
                  ...prev,
                  labelIds: [...prev.labelIds, newLabel.id],
                }));
                setSection9Status(`Created synthetic label "${input.name}".`);
              }}
              onResolveConflict={(resolution) => {
                setSection9Status(`Resolved synthetic conflict: ${resolution}.`);
                setDetailPreview(null);
              }}
            />

            {projectDialogPreview === "project-create" && (
              <ProjectDialog
                open
                onOpenChange={(next) => {
                  if (!next) setProjectDialogPreview(null);
                }}
                mode={{
                  kind: "project-create",
                  parentOptions: [
                    { value: "ws-personal", label: "Synthetic Errands" },
                  ],
                  onSubmit: (input) => {
                    setSection9Status(`Created synthetic project "${input.name}".`);
                  },
                }}
              />
            )}

            {projectDialogPreview === "section-create" && (
              <ProjectDialog
                open
                onOpenChange={(next) => {
                  if (!next) setProjectDialogPreview(null);
                }}
                mode={{
                  kind: "section-create",
                  projectName: "Synthetic Errands",
                  onSubmit: (input) => {
                    setSection9Status(`Created synthetic section "${input.name}".`);
                  },
                }}
              />
            )}

            {projectDialogPreview === "label-create" && (
              <ProjectDialog
                open
                onOpenChange={(next) => {
                  if (!next) setProjectDialogPreview(null);
                }}
                mode={{
                  kind: "label-create",
                  sharedProjectName: "Synthetic Launch",
                  onSubmit: (input) => {
                    setSection9Status(
                      `Created synthetic ${input.shared ? "shared" : "personal"} label "${input.name}".`,
                    );
                  },
                }}
              />
            )}
          </section>

          {/* 10 · Screenshot attachments */}
          <section aria-labelledby="sec-attachments" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="sec-attachments"
                  className="text-lg font-semibold tracking-tight text-foreground"
                >
                  10. Screenshot attachments
                </h2>
                <p className="text-xs text-muted-foreground">
                  Synthetic preview for task Review brief with file brief.png. Supports paste,
                  format and limit checks, metadata warning, share confirmation, retries, and
                  object URL cleanup.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Attachment target visibility"
                className="inline-flex items-center rounded-lg border border-border bg-muted p-1"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!attachmentShared}
                  onClick={() => setAttachmentShared(false)}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    !attachmentShared
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  Personal task
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={attachmentShared && !attachmentReadOnly}
                  onClick={() => {
                    setAttachmentShared(true);
                    setAttachmentReadOnly(false);
                  }}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    attachmentShared && !attachmentReadOnly
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  Shared project
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={attachmentReadOnly}
                  onClick={() => {
                    setAttachmentShared(true);
                    setAttachmentReadOnly(true);
                  }}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    attachmentReadOnly
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  Viewer (read only)
                </button>
              </div>
            </div>

            <AttachmentPanel
              controls={attachmentControls}
              shared={attachmentShared}
              readOnly={attachmentReadOnly}
            />
          </section>

          {/* 11 · Project sharing and invitations */}
          <section aria-labelledby="sec-sharing" className="space-y-4">
            <div>
              <h2
                id="sec-sharing"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                11. Project sharing and invitations
              </h2>
              <p className="text-xs text-muted-foreground">
                Synthetic preview for sharing a personal project with Viewer or Editor access,
                private link review, image metadata warnings, and manual invitation responses.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSharingPreview("owner")}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
              >
                Owner review
              </button>
              <button
                type="button"
                onClick={() => setSharingPreview("owner-blocked")}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
              >
                Blocked link review
              </button>
              <button
                type="button"
                onClick={() => setSharingPreview("collaborator")}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
              >
                Collaborator (Viewer)
              </button>
              <button
                type="button"
                onClick={() => setSharingPreview("invitations")}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
              >
                Pending invitations
              </button>
              <button
                type="button"
                onClick={() => setSharingPreview("invitations-empty")}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9"
              >
                Empty invitations
              </button>
              <Button variant="outline" className="min-h-11" onClick={() => setSharingPreview("join")}>
                Open invitation link
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => setSharingPreview("teams")}>
                Team workspace
              </Button>
            </div>

            {sharingPreview === "teams" && (
              <TeamsDialog actor="demo" busy={false} error="" message="Synthetic preview" url=""
                view={{ teamId: "studio", name: "Design studio", role: "admin", owner: true,
                  visibility: "restricted", confirmation: "sample", invitations: [], link: null,
                  guestsBanned: false, guestConfirmation: "sample-guests",
                  guests: [
                    { id: "req", email: "reviewer@example.test", project: "Artwork", role: "viewer", status: "requested", owner: "admin@example.test" },
                    { id: "granted", email: "writer@example.test", project: "Artwork", role: "editor", status: "active", owner: "admin@example.test" },
                  ],
                  members: [
                    { id: "demo", email: "admin@example.test", role: "admin", defaultRole: null },
                    { id: "alex", email: "alex@example.test", role: "member", defaultRole: "viewer" },
                  ],
                  projects: [
                    { id: "brief", name: "Launch brief", description: "Review the first draft.", owner: "alex@example.test",
                      version: 1, role: null, ownerGrant: null, visibility: "team" },
                    { id: "art", name: "Artwork", description: "", owner: "admin@example.test",
                      version: 1, role: "editor", ownerGrant: "demo-grant", visibility: "restricted" },
                  ] }}
                onClose={() => setSharingPreview(null)} onOpen={() => setSharingPreview(null)}
                onRetry={() => setSharingPreview(null)}
                onAction={async action => {
                  setSection11Status("Team preview action · " + action);
                  setSharingPreview(null);
                  return true;
                }} />
            )}
            {sharingPreview === "join" && (
              <JoinProjectDialog preview={{ name: "Synthetic Launch Plan", role: "viewer" }}
                busy={false} error={null} onClose={() => setSharingPreview(null)}
                onJoin={() => {
                  setSection11Status("Joined Synthetic Launch Plan as Viewer.");
                  setSharingPreview(null);
                }} />
            )}
            {section11Status && (
              <p className="text-xs text-muted-foreground" role="status">
                {section11Status}
              </p>
            )}

            {(sharingPreview === "owner" ||
              sharingPreview === "owner-blocked" ||
              sharingPreview === "collaborator") && (
              <ProjectSharingDialog
                open
                onOpenChange={(next) => {
                  if (!next) setSharingPreview(null);
                }}
                project={{
                  projectId: "proj-synth-share",
                  grantId: "grant-synth-share",
                  role: sharingPreview === "collaborator" ? "viewer" : "editor",
                  name: "Synthetic Launch Plan",
                  kind: sharingPreview === "owner-blocked" ? "personal" : "restricted",
                  ownerId: "owner-synth",
                  parentId: null,
                  description: "",
                  sortOrder: 1,
                  archived: false,
                  version: 1,
                  openTaskCount: 3,
                }}
                collaborators={[{ email: "owner@example.test", role: "owner" }]}
                isOwner={sharingPreview !== "collaborator"}
                online
                review={
                  sharingPreview === "collaborator"
                    ? null
                    : ({
                        teamProject: sharingPreview === "owner",
                        inviteLink: sampleLink,
                        confirmation: "0".repeat(64),
                        images: 2,
                        blocked: sharingPreview === "owner-blocked" ? "Draft vendor note" : "",
                        blockedItems:
                          sharingPreview === "owner-blocked"
                            ? [
                                {
                                  target: "task",
                                  id: "task-blocked-1",
                                  field: "description",
                                  label: "Draft vendor note",
                                  reason: "Contains a link that cannot be separated automatically.",
                                },
                              ]
                            : [],
                        detachedSubprojects: sharingPreview === "owner" ? 0 : 1,
                        people: [
                          {
                            id: "grant-member-1",
                            email: "viewer@example.test",
                            role: "viewer",
                            pending: false,
                          },
                          {
                            id: "invite-member-2",
                            email: "editor@example.test",
                            role: "editor",
                            pending: true,
                          },
                        ],
                        edits: [
                          {
                            target: "task",
                            id: "task-edit-1",
                            field: "title",
                            label: "Review spechttps://example.test/spec?v=2",
                            original: "Review spechttps://example.test/spec?v=2",
                            text: "Review spec",
                            urls: ["https://example.test/spec?v=2"],
                            ambiguous: true,
                          },
                        ],
                        links: ["https://example.test/project-doc"],
                      } satisfies ShareReviewResult)
                }
                onCreateLink={async role => {
                  const id = crypto.randomUUID();
                  setSampleLink({ id, role, expiresAt: new Date(Date.now() + 604800000).toISOString() });
                  return { id, url: "https://example.test/#projectInvite=" + id };
                }}
                onRevokeLink={async () => setSampleLink(null)}
                onInvite={async ({ email, role }) => {
                  setSection11Status(`Invited ${email} as ${role} (synthetic preview).`);
                }}
                onRemove={async (id) => {
                  setSection11Status(`Removed access record ${id} (synthetic preview).`);
                }}
                onLeave={async () => {
                  setSection11Status("Left synthetic shared project.");
                  setSharingPreview(null);
                }}
              />
            )}

            {(sharingPreview === "invitations" || sharingPreview === "invitations-empty") && (
              <InvitationsDialog
                open
                onOpenChange={(next) => {
                  if (!next) setSharingPreview(null);
                }}
                online
                invitations={
                  sharingPreview === "invitations-empty"
                    ? []
                    : ([
                        {
                          id: "inv-synth-1",
                          role: "viewer",
                          name: "Synthetic Launch Plan",
                          email: "owner@example.test",
                        },
                        {
                          id: "inv-synth-2",
                          role: "editor",
                          name: "Synthetic Field Notes",
                          email: "teammate@example.test",
                        },
                      ] satisfies ProjectInvitation[])
                }
                autoAccept={sampleAutoAccept}
                onAutoAccept={async enabled => setSampleAutoAccept(enabled)}
                onRespond={async (id, action) => {
                  setSection11Status(`Marked invitation ${id} as ${action} (synthetic preview).`);
                }}
              />
            )}
          </section>
        </main>
      </div>
    </ReducedMotionPreferenceProvider>
  );
}
