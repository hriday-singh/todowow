"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { AttachmentAudienceResult } from "@/lib/attachments";
import {
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Folder,
  Globe,
  Inbox,
  Loader2,
  Lock,
  Plus,
  Repeat,
  RotateCcw,
  Timer,
  Trash2,
  Users,
  AlertCircle,
  AlertTriangle,
} from "lucide-react";
import {
  LABEL_COLORS,
  MAX_DESCRIPTION_LENGTH,
  MAX_LABEL_NAME_LENGTH,
  MAX_SHARED_TITLE_LENGTH,
  MAX_TASK_DEPTH,
  SHARED_LINK_PATTERN,
  formatRecurrenceSummary,
  formatTimeInViewerZone,
  getTaskDepth,
  getValidParentCandidates,
  localTodayDate,
  resolveZonedDateTime,
  validCivilDate,
  validDescription,
  validInboxText,
  validPlainName,
  validSharedTitle,
  validTimeZone,
  validWallTime,
  type LabelColor,
  type Priority,
  type RecurrenceSpec,
  type TaskReminder,
  type TaskScheduleInput,
  type WorkspaceConflictDraft,
  type WorkspaceLabel,
  type WorkspaceProjectGrant,
  type WorkspaceProjectKind,
  type WorkspaceSection,
  type WorkspaceTask,
} from "@todowow/shared";
import { ReactiveIcon } from "@/components/icons";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";
import {
  ClearChipButton,
  DeadlinePicker,
  DurationPicker,
  ReminderPicker,
  ScheduleDateTimePicker,
  type RecurrenceRule,
  type ReminderMode,
  type ReminderValue,
  type ScheduleValue,
} from "./SchedulePickers";

export interface TaskDetailPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: WorkspaceTask | null;
  project: WorkspaceProjectGrant;
  projects: WorkspaceProjectGrant[];
  sections: WorkspaceSection[];
  tasksInProject?: WorkspaceTask[];
  personalLabels: WorkspaceLabel[];
  sharedLabels: WorkspaceLabel[];
  conflict?: WorkspaceConflictDraft;
  busy?: boolean;
  error?: string;
  onSaveDetails: (patch: {
    title?: string;
    description?: string;
    priority?: Priority;
    sectionId?: string | null;
    parentId?: string | null;
    schedule?: TaskScheduleInput;
    durationMinutes?: number | null;
    deadlineDate?: string | null;
    reminders?: TaskReminder[];
  }) => void | Promise<void>;
  onToggleComplete: (completed: boolean) => void | Promise<void>;
  onCompleteOccurrence?: (opts: { forever?: boolean }) => void | Promise<void>;
  onStartFocus?: () => void;
  focusSessionCount?: number;
  onSetLabels: (addLabelIds: string[], removeLabelIds: string[]) => void | Promise<void>;
  attachments?: ReactNode;
  onMoveProject: (toGrantId: string, toSectionId: string | null, confirmation?: string) => void | Promise<void | AttachmentAudienceResult>;
  onDelete: () => void | Promise<void>;
  onCreateSubtask?: (input: { parentId: string; title: string }) => void | Promise<void>;
  onOpenSubtask?: (taskId: string) => void;
  onQuickCreateLabel?: (input: {
    name: string;
    color: LabelColor;
    shared: boolean;
  }) => void | Promise<void>;
  onResolveConflict?: (
    resolution: "keep-server" | "use-local" | "save-as-new" | "discard",
    localOverrides?: { title?: string; description?: string },
  ) => void | Promise<void>;
}

const NO_SECTION_VALUE = "__none__";
const NO_PARENT_VALUE = "__no_parent__";
const FLOATING_TZ_VALUE = "__floating__";
const DEFAULT_FIXED_TIME_ZONES = [
  "Asia/Kolkata",
  "America/New_York",
  "Europe/London",
  "UTC",
] as const;
const PRIORITIES: readonly Priority[] = [1, 2, 3, 4];

const RELATIVE_OFFSET_TO_MODE: Record<number, ReminderMode> = {
  0: "at-time",
  10: "10m-before",
  30: "30m-before",
  60: "1h-before",
};

const MODE_TO_RELATIVE_OFFSET: Partial<Record<ReminderMode, number>> = {
  "at-time": 0,
  "10m-before": 10,
  "30m-before": 30,
  "1h-before": 60,
};

function civilDateToLocalNoon(dateStr: string | null | undefined): Date | null {
  if (!dateStr || !validCivilDate(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function dateToCivilDate(date: Date | null): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getBrowserTimeZone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return validTimeZone(detected) ? detected : "UTC";
  } catch {
    return "UTC";
  }
}

function recurrenceSpecToRule(spec: RecurrenceSpec | null): RecurrenceRule {
  if (!spec) return "none";
  if (spec.mode === "after-completion") return "after-completion";
  switch (spec.frequency) {
    case "daily":
      return "daily";
    case "weekdays":
      return "weekdays";
    case "weekly":
      return "weekly";
    case "monthly":
      return "monthly";
    case "yearly":
      return "none";
  }
}

function ruleToRecurrenceSpec(
  rule: RecurrenceRule,
  anchorDate: string | null,
): RecurrenceSpec | null {
  if (rule === "none") return null;
  if (rule === "after-completion") {
    return {
      frequency: "weekly",
      mode: "after-completion",
      interval: 1,
    };
  }
  const hasValidAnchor = anchorDate !== null && validCivilDate(anchorDate);
  const anchorDay = hasValidAnchor ? Number(anchorDate.split("-")[2]) : undefined;
  if (rule === "monthly") {
    return {
      frequency: "monthly",
      mode: "schedule",
      interval: 1,
      ...(anchorDay !== undefined ? { anchorDay } : {}),
      ...(hasValidAnchor ? { anchorDate } : {}),
    };
  }
  return {
    frequency: rule,
    mode: "schedule",
    interval: 1,
    ...(hasValidAnchor ? { anchorDate } : {}),
  };
}

function areRecurrencesEqual(a: RecurrenceSpec | null, b: RecurrenceSpec | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  if (
    a.frequency !== b.frequency ||
    a.mode !== b.mode ||
    a.interval !== b.interval ||
    (a.anchorDay ?? null) !== (b.anchorDay ?? null) ||
    (a.anchorDate ?? null) !== (b.anchorDate ?? null) ||
    (a.untilDate ?? null) !== (b.untilDate ?? null)
  ) {
    return false;
  }
  const aDays = a.daysOfWeek ? [...a.daysOfWeek].sort((x, y) => x - y) : [];
  const bDays = b.daysOfWeek ? [...b.daysOfWeek].sort((x, y) => x - y) : [];
  if (aDays.length !== bDays.length) return false;
  return aDays.every((day, idx) => day === bDays[idx]);
}

function serializeReminder(rem: TaskReminder): string {
  if (rem.kind === "relative") {
    return JSON.stringify({ id: rem.id, kind: "relative", offsetMinutes: rem.offsetMinutes });
  }
  return JSON.stringify({
    id: rem.id,
    kind: "fixed",
    date: rem.date,
    time: rem.time,
    timeZone: rem.timeZone ?? null,
  });
}

function areRemindersEqual(a: TaskReminder[], b: TaskReminder[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => serializeReminder(item) === serializeReminder(b[idx]));
}

function splitInitialReminders(list: TaskReminder[]): {
  primaryId: string | null;
  primaryValue: ReminderValue;
  primaryFixedTz: string | null | undefined;
  extraReminders: TaskReminder[];
} {
  if (list.length === 0) {
    return {
      primaryId: null,
      primaryValue: { mode: "none", customDate: null, customTime: null },
      primaryFixedTz: undefined,
      extraReminders: [],
    };
  }

  const relativeIndex = list.findIndex(
    (item) => item.kind === "relative" && RELATIVE_OFFSET_TO_MODE[item.offsetMinutes] !== undefined,
  );
  if (relativeIndex !== -1) {
    const primary = list[relativeIndex] as Extract<TaskReminder, { kind: "relative" }>;
    return {
      primaryId: primary.id,
      primaryValue: {
        mode: RELATIVE_OFFSET_TO_MODE[primary.offsetMinutes],
        customDate: null,
        customTime: null,
      },
      primaryFixedTz: undefined,
      extraReminders: list.filter((_, idx) => idx !== relativeIndex),
    };
  }

  const fixedIndex = list.findIndex((item) => item.kind === "fixed");
  if (fixedIndex !== -1) {
    const primary = list[fixedIndex] as Extract<TaskReminder, { kind: "fixed" }>;
    return {
      primaryId: primary.id,
      primaryValue: {
        mode: "custom",
        customDate: civilDateToLocalNoon(primary.date),
        customTime: primary.time,
      },
      primaryFixedTz: primary.timeZone,
      extraReminders: list.filter((_, idx) => idx !== fixedIndex),
    };
  }

  return {
    primaryId: null,
    primaryValue: { mode: "none", customDate: null, customTime: null },
    primaryFixedTz: undefined,
    extraReminders: list,
  };
}

function makePrimaryReminderId(extraReminders: TaskReminder[]): string {
  const used = new Set(extraReminders.map((item) => item.id));
  if (!used.has("rem-primary")) return "rem-primary";
  let index = 1;
  while (used.has(`rem-primary-${index}`)) {
    index += 1;
  }
  return `rem-primary-${index}`;
}

function formatScheduleSummary(
  dueDate: string | null | undefined,
  dueTime: string | null | undefined,
  dueTz: string | null | undefined,
  recurrence: RecurrenceSpec | null | undefined,
): string {
  if (!dueDate) return "No date";
  const parts = [dueDate];
  if (dueTime) parts.push(dueTime);
  if (dueTz) parts.push(`(${dueTz})`);
  const repeat = formatRecurrenceSummary(recurrence ?? null);
  if (repeat) parts.push(repeat);
  return parts.join(" ");
}

function formatRelativeOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "At task time";
  if (offsetMinutes % 60 === 0) {
    const hours = offsetMinutes / 60;
    return hours === 1 ? "1 hour before" : `${hours} hours before`;
  }
  return `${offsetMinutes} min before`;
}

const PRIORITY_META: Record<
  Priority,
  { label: string; accessibleLabel: string; iconClass: string; activeClass: string }
> = {
  1: {
    label: "P1",
    accessibleLabel: "Priority 1 (highest)",
    iconClass: "text-priority-1",
    activeClass: "border-priority-1 bg-priority-1/10 text-foreground",
  },
  2: {
    label: "P2",
    accessibleLabel: "Priority 2 (high)",
    iconClass: "text-priority-2",
    activeClass: "border-priority-2 bg-priority-2/10 text-foreground",
  },
  3: {
    label: "P3",
    accessibleLabel: "Priority 3 (medium)",
    iconClass: "text-priority-3",
    activeClass: "border-priority-3 bg-priority-3/10 text-foreground",
  },
  4: {
    label: "P4",
    accessibleLabel: "Priority 4 (low)",
    iconClass: "text-priority-4",
    activeClass: "border-priority-4 bg-muted text-foreground",
  },
};

const LABEL_COLOR_META: Record<
  LabelColor,
  { label: string; swatchClass: string; activeClass: string }
> = {
  vermilion: {
    label: "Vermilion",
    swatchClass: "bg-brand-accent",
    activeClass: "border-brand-accent bg-accent text-accent-foreground",
  },
  amber: {
    label: "Amber",
    swatchClass: "bg-warning",
    activeClass: "border-warning bg-warning/15 text-foreground",
  },
  cobalt: {
    label: "Cobalt",
    swatchClass: "bg-priority-3",
    activeClass: "border-priority-3 bg-priority-3/15 text-foreground",
  },
  emerald: {
    label: "Emerald",
    swatchClass: "bg-success",
    activeClass: "border-success bg-success/15 text-foreground",
  },
  violet: {
    label: "Violet",
    swatchClass: "bg-info",
    activeClass: "border-info bg-info/15 text-foreground",
  },
  slate: {
    label: "Slate",
    swatchClass: "bg-priority-4",
    activeClass: "border-priority-4 bg-muted text-foreground",
  },
};

function isSharedProjectKind(kind: WorkspaceProjectKind): boolean {
  return kind === "restricted" || kind === "team";
}

function getProjectKindHint(kind: WorkspaceProjectKind): string {
  switch (kind) {
    case "inbox":
      return "Private";
    case "personal":
      return "Personal";
    case "restricted":
      return "Restricted";
    case "team":
      return "Team";
  }
}

function isSafeExternalUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw) && URL.canParse(raw);
}

function LabelChipGroup({
  heading,
  hint,
  labels,
  selectedIds,
  busy,
  onToggle,
  onOpenQuickAdd,
  quickAddLabel,
  emptyMessage,
}: {
  heading: string;
  hint: string;
  labels: WorkspaceLabel[];
  selectedIds: Set<string>;
  busy: boolean;
  onToggle: (labelId: string, currentlySelected: boolean) => void;
  onOpenQuickAdd?: () => void;
  quickAddLabel?: string;
  emptyMessage: string;
}) {
  const headingId = useId();

  return (
    <div role="group" aria-labelledby={headingId} className="space-y-2 rounded-lg border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p id={headingId} className="text-sm font-medium text-foreground">
            {heading}
          </p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        {onOpenQuickAdd && quickAddLabel && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onOpenQuickAdd}
            className="min-h-11 px-3 sm:min-h-9"
          >
            <ReactiveIcon icon={Plus} static className="size-3.5" />
            <span>{quickAddLabel}</span>
          </Button>
        )}
      </div>

      {labels.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {labels.map((label) => {
            const selected = selectedIds.has(label.id);
            const meta = LABEL_COLOR_META[label.color] ?? LABEL_COLOR_META.slate;
            return (
              <button
                key={label.id}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => onToggle(label.id, selected)}
                className={cn(
                  "inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 sm:min-h-9",
                  selected
                    ? meta.activeClass
                    : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("size-2.5 shrink-0 rounded-full", meta.swatchClass)}
                />
                <span className="truncate [overflow-wrap:anywhere]">{label.name}</span>
                {selected && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface TaskDetailPanelBodyProps {
  task: WorkspaceTask;
  project: WorkspaceProjectGrant;
  projects: WorkspaceProjectGrant[];
  sections: WorkspaceSection[];
  tasksInProject?: WorkspaceTask[];
  personalLabels: WorkspaceLabel[];
  sharedLabels: WorkspaceLabel[];
  conflict?: WorkspaceConflictDraft;
  busy: boolean;
  error?: string;
  onSaveDetails: TaskDetailPanelProps["onSaveDetails"];
  onToggleComplete: TaskDetailPanelProps["onToggleComplete"];
  onCompleteOccurrence?: TaskDetailPanelProps["onCompleteOccurrence"];
  onStartFocus?: TaskDetailPanelProps["onStartFocus"];
  focusSessionCount?: number;
  onSetLabels: TaskDetailPanelProps["onSetLabels"];
  onMoveProject: TaskDetailPanelProps["onMoveProject"];
  attachments?: ReactNode;
  onDelete: TaskDetailPanelProps["onDelete"];
  onCreateSubtask?: TaskDetailPanelProps["onCreateSubtask"];
  onOpenSubtask?: TaskDetailPanelProps["onOpenSubtask"];
  onQuickCreateLabel?: TaskDetailPanelProps["onQuickCreateLabel"];
  onResolveConflict?: TaskDetailPanelProps["onResolveConflict"];
}

function TaskDetailPanelBody({
  task,
  project,
  projects,
  sections,
  tasksInProject,
  personalLabels,
  sharedLabels,
  conflict,
  busy,
  error,
  onSaveDetails,
  onToggleComplete,
  onCompleteOccurrence,
  onStartFocus,
  focusSessionCount,
  onSetLabels,
  onMoveProject,
  attachments,
  onDelete,
  onCreateSubtask,
  onOpenSubtask,
  onQuickCreateLabel,
  onResolveConflict,
}: TaskDetailPanelBodyProps) {
  const formId = useId();
  const titleId = useId();
  const titleErrorId = useId();
  const titleAudienceId = useId();
  const titleCounterId = useId();
  const descId = useId();
  const descErrorId = useId();
  const descCounterId = useId();
  const moveSelectId = useId();
  const sectionSelectId = useId();
  const parentSelectId = useId();
  const schedulePickerId = useId();
  const tzSelectId = useId();
  const deadlinePickerId = useId();
  const durationPickerId = useId();
  const reminderPickerId = useId();
  const subtaskInputId = useId();
  const subtaskErrorId = useId();
  const quickLabelInputId = useId();
  const quickLabelErrorId = useId();

  const initialTitle = conflict?.localTitle ?? task.title;
  const initialDescription = conflict?.localDescription ?? task.description;
  const initialPriority = conflict?.localPriority ?? task.priority;
  const initialSectionValue =
    (conflict?.localSectionId !== undefined ? conflict.localSectionId : task.sectionId) ??
    NO_SECTION_VALUE;
  const initialParentValue =
    (conflict?.localParentId !== undefined ? conflict.localParentId : task.parentId) ??
    NO_PARENT_VALUE;
  const initialDueDate =
    conflict?.localDueDate !== undefined ? conflict.localDueDate : task.dueDate;
  const initialDueTime =
    conflict?.localDueTime !== undefined ? conflict.localDueTime : task.dueTime;
  const initialDueTz =
    conflict?.localDueTz !== undefined ? conflict.localDueTz : task.dueTz;
  const initialRecurrence =
    conflict?.localRecurrence !== undefined ? conflict.localRecurrence : task.recurrence;
  const initialDurationMinutes =
    conflict?.localDurationMinutes !== undefined
      ? conflict.localDurationMinutes
      : task.durationMinutes;
  const initialDeadlineDate =
    conflict?.localDeadlineDate !== undefined ? conflict.localDeadlineDate : task.deadlineDate;
  const initialReminders =
    conflict?.localReminders !== undefined ? conflict.localReminders : task.reminders;
  const initialSplitReminders = splitInitialReminders(initialReminders);

  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [priority, setPriority] = useState<Priority>(initialPriority);
  const [sectionValue, setSectionValue] = useState(initialSectionValue);
  const [parentValue, setParentValue] = useState(initialParentValue);
  const [dueDate, setDueDate] = useState<string | null>(initialDueDate);
  const [dueTime, setDueTime] = useState<string | null>(initialDueTime);
  const [dueTz, setDueTz] = useState<string | null>(initialDueTz);
  const [hourCycle, setHourCycle] = useState<12 | 24>(24);
  const [recurrence, setRecurrence] = useState<RecurrenceSpec | null>(initialRecurrence);
  const [moveMode, setMoveMode] = useState<"occurrence" | "rule">("occurrence");
  const [durationMinutes, setDurationMinutes] = useState<number | null>(
    initialDurationMinutes !== null && initialDurationMinutes > 0
      ? initialDurationMinutes
      : null,
  );
  const [deadlineDate, setDeadlineDate] = useState<string | null>(initialDeadlineDate);
  const [primaryReminderId, setPrimaryReminderId] = useState<string | null>(
    initialSplitReminders.primaryId,
  );
  const [primaryReminder, setPrimaryReminder] = useState<ReminderValue>(
    initialSplitReminders.primaryValue,
  );
  const [primaryFixedTz, setPrimaryFixedTz] = useState<string | null | undefined>(
    initialSplitReminders.primaryFixedTz,
  );
  const [extraReminders, setExtraReminders] = useState<TaskReminder[]>(
    initialSplitReminders.extraReminders,
  );
  const [targetGrantId, setTargetGrantId] = useState(project.grantId);
  const [movePreview, setMovePreview] = useState<AttachmentAudienceResult | null>(null);
  const [moving, setMoving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [subtaskError, setSubtaskError] = useState<string | null>(null);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickLabelName, setQuickLabelName] = useState("");
  const [quickLabelColor, setQuickLabelColor] = useState<LabelColor>("cobalt");
  const [quickLabelShared, setQuickLabelShared] = useState(false);
  const [quickLabelError, setQuickLabelError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const isReadOnly = Boolean(task.readOnly || project.role === "viewer");
  const isShared = isSharedProjectKind(project.kind);
  const isDeletedConflict = Boolean(conflict?.deleted);
  const hasSchedulePauseConflict = Boolean(
    conflict?.completedVsReschedule || task.remindersPaused,
  );
  const hasFieldConflict = Boolean(
    conflict &&
      !conflict.deleted &&
      conflict.fields.some((field) => field !== "completed-vs-reschedule"),
  );

  const projectTasks = tasksInProject ?? [];
  const currentDepth = tasksInProject ? getTaskDepth(projectTasks, task.id) : 1;
  const parentCandidates = tasksInProject ? getValidParentCandidates(projectTasks, task.id) : [];
  const directSubtasks = tasksInProject
    ? projectTasks.filter((item) => !item.deleted && item.parentId === task.id)
    : [];
  const currentParentTask =
    task.parentId && tasksInProject
      ? projectTasks.find((item) => item.id === task.parentId && !item.deleted)
      : undefined;

  const activeSections = sections.filter((section) => !section.archived);
  const activeProjects = projects.filter((item) => !item.archived);
  const activePersonalLabels = personalLabels.filter((label) => !label.archived);
  const activeSharedLabels = sharedLabels.filter((label) => !label.archived);
  const selectedLabelIds = new Set(task.labelIds);

  const titleHasLink = isShared && SHARED_LINK_PATTERN.test(title);
  const titleTooLong = isShared && title.length > MAX_SHARED_TITLE_LENGTH;
  const titleEmpty = title.trim().length === 0;
  const titleValid = isShared ? validSharedTitle(title) : validInboxText(title);
  const titleUnsupportedChars = !titleEmpty && !titleHasLink && !titleTooLong && !titleValid;

  const descHasLink = isShared && description.length > 0 && SHARED_LINK_PATTERN.test(description);
  const descTooLong = description.length > MAX_DESCRIPTION_LENGTH;
  const descValid = validDescription(description, !isShared);
  const descUnsupportedChars = !descHasLink && !descTooLong && !descValid;

  const hasValidContent = titleValid && descValid;

  const currentSectionId = sectionValue === NO_SECTION_VALUE ? null : sectionValue;
  const currentParentId = parentValue === NO_PARENT_VALUE ? null : parentValue;
  const effectiveDueDate = dueDate;
  const effectiveDueTime = dueDate ? dueTime : null;
  const effectiveDueTz = dueDate ? dueTz : null;
  const effectiveRecurrence = dueDate ? recurrence : null;

  const buildRemindersList = (): TaskReminder[] => {
    const items: TaskReminder[] = [];
    if (primaryReminder.mode !== "none") {
      const id = primaryReminderId ?? makePrimaryReminderId(extraReminders);
      if (primaryReminder.mode === "custom") {
        const fixedDate =
          dateToCivilDate(primaryReminder.customDate) ??
          effectiveDueDate ??
          localTodayDate(effectiveDueTz ?? undefined);
        const fixedTime = primaryReminder.customTime ?? "09:00";
        items.push({
          id,
          kind: "fixed",
          date: fixedDate,
          time: fixedTime,
          ...(primaryFixedTz !== undefined ? { timeZone: primaryFixedTz } : {}),
        });
      } else {
        const offsetMinutes = MODE_TO_RELATIVE_OFFSET[primaryReminder.mode];
        if (offsetMinutes !== undefined) {
          items.push({
            id,
            kind: "relative",
            offsetMinutes,
          });
        }
      }
    }
    return [...items, ...extraReminders];
  };

  const currentReminders = buildRemindersList();
  const normalizedDuration =
    durationMinutes !== null && durationMinutes > 0 ? durationMinutes : null;

  const titleChanged = title !== task.title;
  const descriptionChanged = description !== task.description;
  const priorityChanged = priority !== task.priority;
  const sectionChanged = currentSectionId !== task.sectionId;
  const parentChanged = Boolean(tasksInProject) && currentParentId !== task.parentId;
  const dueDateChanged = effectiveDueDate !== task.dueDate;
  const dueTimeChanged = effectiveDueTime !== task.dueTime;
  const dueTzChanged = effectiveDueTz !== task.dueTz;
  const recurrenceChanged = !areRecurrencesEqual(effectiveRecurrence, task.recurrence);
  const scheduleChanged = dueDateChanged || dueTimeChanged || dueTzChanged || recurrenceChanged;
  const durationChanged = normalizedDuration !== task.durationMinutes;
  const deadlineChanged = deadlineDate !== task.deadlineDate;
  const remindersChanged = !areRemindersEqual(currentReminders, task.reminders);

  const hasChanges =
    titleChanged ||
    descriptionChanged ||
    priorityChanged ||
    sectionChanged ||
    parentChanged ||
    scheduleChanged ||
    durationChanged ||
    deadlineChanged ||
    remindersChanged;

  const viewerTz = getBrowserTimeZone();
  const timeZoneOptions = (() => {
    const seen = new Set<string>();
    const zones: string[] = [];
    const addZone = (zone: string | null | undefined) => {
      if (!zone || !validTimeZone(zone) || seen.has(zone)) return;
      seen.add(zone);
      zones.push(zone);
    };
    addZone(viewerTz);
    for (const zone of DEFAULT_FIXED_TIME_ZONES) addZone(zone);
    addZone(effectiveDueTz);
    return [
      { value: FLOATING_TZ_VALUE, label: "Floating (local time)" },
      ...zones.map((zone) => ({ value: zone, label: zone })),
    ];
  })();

  const zonedResolution =
    effectiveDueDate &&
    effectiveDueTime &&
    effectiveDueTz &&
    validCivilDate(effectiveDueDate) &&
    validWallTime(effectiveDueTime) &&
    validTimeZone(effectiveDueTz)
      ? resolveZonedDateTime(effectiveDueDate, effectiveDueTime, effectiveDueTz)
      : null;

  const viewerTimeDisplay =
    effectiveDueDate &&
    effectiveDueTime &&
    effectiveDueTz &&
    effectiveDueTz !== viewerTz &&
    validCivilDate(effectiveDueDate) &&
    validWallTime(effectiveDueTime) &&
    validTimeZone(effectiveDueTz)
      ? formatTimeInViewerZone(effectiveDueDate, effectiveDueTime, effectiveDueTz, viewerTz)
      : null;

  const scheduleValue: ScheduleValue = {
    date: civilDateToLocalNoon(effectiveDueDate),
    time: effectiveDueTime,
    hourCycle,
    recurrence: recurrenceSpecToRule(effectiveRecurrence),
  };

  const recurrenceSummary = formatRecurrenceSummary(effectiveRecurrence);
  const canCompleteForever =
    task.recurrence !== null && !task.completed && Boolean(onCompleteOccurrence);

  const handleScheduleChange = (next: ScheduleValue) => {
    setHourCycle(next.hourCycle);
    const nextDate = dateToCivilDate(next.date);
    const currentRule = recurrenceSpecToRule(effectiveRecurrence);

    if (nextDate === null) {
      if (next.recurrence !== currentRule && next.recurrence !== "none") {
        const fallbackDate = localTodayDate(dueTz ?? undefined);
        setDueDate(fallbackDate);
        setDueTime(next.time);
        setRecurrence(ruleToRecurrenceSpec(next.recurrence, fallbackDate));
      } else {
        setDueDate(null);
        setDueTime(null);
        setDueTz(null);
        setRecurrence(null);
      }
      return;
    }

    setDueDate(nextDate);
    setDueTime(next.time);
    if (next.recurrence !== currentRule) {
      setRecurrence(ruleToRecurrenceSpec(next.recurrence, nextDate));
    }
  };

  const handleClearSchedule = () => {
    setDueDate(null);
    setDueTime(null);
    setDueTz(null);
    setRecurrence(null);
  };

  const handleTimeZoneChange = (value: string) => {
    setDueTz(value === FLOATING_TZ_VALUE ? null : value);
  };

  const handlePrimaryReminderChange = (next: ReminderValue) => {
    if (next.mode === "none") {
      setPrimaryReminderId(null);
      setPrimaryFixedTz(undefined);
      setPrimaryReminder({ mode: "none", customDate: null, customTime: null });
      return;
    }
    if (!primaryReminderId) {
      setPrimaryReminderId(makePrimaryReminderId(extraReminders));
    }
    if (next.mode !== "custom") {
      setPrimaryFixedTz(undefined);
    }
    setPrimaryReminder(next);
  };

  const targetGrant = activeProjects.find((item) => item.grantId === targetGrantId);
  const isMovingAcrossProjects = targetGrant !== undefined && targetGrant.grantId !== project.grantId;
  const isMovingPrivateToShared =
    isMovingAcrossProjects && !isShared && isSharedProjectKind(targetGrant.kind);

  const draftHasLink =
    SHARED_LINK_PATTERN.test(title) || SHARED_LINK_PATTERN.test(description);
  const serverHasLink =
    SHARED_LINK_PATTERN.test(task.title) || SHARED_LINK_PATTERN.test(task.description);
  const moveBlockedByLink = isMovingPrivateToShared && (draftHasLink || serverHasLink);

  const projectOptions = activeProjects
    .filter((item) => item.role !== "viewer" || item.grantId === project.grantId)
    .map((item) => ({
    value: item.grantId,
    label: item.name,
    hint: getProjectKindHint(item.kind),
    icon:
      item.kind === "inbox" ? (
        <Inbox className="size-4 text-muted-foreground" aria-hidden="true" />
      ) : isSharedProjectKind(item.kind) ? (
        <Users className="size-4 text-muted-foreground" aria-hidden="true" />
      ) : (
        <Folder className="size-4 text-muted-foreground" aria-hidden="true" />
      ),
  }));

  const sectionOptions = [
    { value: NO_SECTION_VALUE, label: "No section" },
    ...activeSections.map((section) => ({
      value: section.id,
      label: section.name,
    })),
  ];

  const parentOptions = (() => {
    const list: Array<{ value: string; label: string }> = [
      { value: NO_PARENT_VALUE, label: "None (top-level)" },
    ];
    const seen = new Set<string>();
    for (const candidate of parentCandidates) {
      if (seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      list.push({ value: candidate.id, label: candidate.title });
    }
    if (currentParentTask && !seen.has(currentParentTask.id)) {
      list.push({ value: currentParentTask.id, label: currentParentTask.title });
    }
    return list;
  })();

  const getSectionLabel = (id: string | null | undefined) => {
    if (!id) return "No section";
    return activeSections.find((item) => item.id === id)?.name ?? "Unknown section";
  };

  const getParentLabel = (id: string | null | undefined) => {
    if (!id) return "None (top-level)";
    return projectTasks.find((item) => item.id === id)?.title ?? "Unknown task";
  };

  const runAction = async (fn: () => void | Promise<void>) => {
    setLocalError(null);
    try {
      await fn();
    } catch (caught) {
      setLocalError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not complete that action. Your changes are still here.",
      );
    }
  };

  const handleSave = (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (isReadOnly || busy || isDeletedConflict || !hasChanges || !hasValidContent) return;

    const patch: {
      title?: string;
      description?: string;
      priority?: Priority;
      sectionId?: string | null;
      parentId?: string | null;
      schedule?: TaskScheduleInput;
      durationMinutes?: number | null;
      deadlineDate?: string | null;
      reminders?: TaskReminder[];
    } = {};

    if (titleChanged) patch.title = title.trim();
    if (descriptionChanged) patch.description = description;
    if (priorityChanged) patch.priority = priority;
    if (sectionChanged) patch.sectionId = currentSectionId;
    if (parentChanged) patch.parentId = currentParentId;
    if (scheduleChanged) {
      patch.schedule = {
        dueDate: effectiveDueDate,
        dueTime: effectiveDueTime,
        dueTz: effectiveDueTz,
        recurrence: effectiveRecurrence,
        ...(task.occurrenceId ? { occurrenceId: task.occurrenceId } : {}),
        ...(task.recurrence !== null ? { moveMode } : {}),
      };
    }
    if (durationChanged) patch.durationMinutes = normalizedDuration;
    if (deadlineChanged) patch.deadlineDate = deadlineDate;
    if (remindersChanged) patch.reminders = currentReminders;

    void runAction(() => onSaveDetails(patch));
  };

  const handleMove = () => {
    if (busy || moving || !isMovingAcrossProjects || moveBlockedByLink) return;
    setMoving(true);
    setMovePreview(null);
    void runAction(async () => {
      const preview = movePreview
        ? await onMoveProject(targetGrantId, null, movePreview.confirmation)
        : await onMoveProject(targetGrantId, null);
      if (preview) setMovePreview(preview);
    }).finally(() => setMoving(false));
  };

  const handleCreateSubtask = async (event: FormEvent) => {
    event.preventDefault();
    if (!onCreateSubtask || busy || isDeletedConflict || currentDepth >= MAX_TASK_DEPTH) return;

    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) {
      setSubtaskError("Enter a subtask title.");
      return;
    }
    if (isShared) {
      if (SHARED_LINK_PATTERN.test(trimmed)) {
        setSubtaskError("Links stay private. Remove any link text before saving.");
        return;
      }
      if (trimmed.length > MAX_SHARED_TITLE_LENGTH) {
        setSubtaskError(`Shorten the title to ${MAX_SHARED_TITLE_LENGTH} characters or fewer.`);
        return;
      }
      if (!validSharedTitle(trimmed)) {
        setSubtaskError("Remove unsupported characters before saving.");
        return;
      }
    } else if (!validInboxText(trimmed)) {
      setSubtaskError("Remove unsupported characters before saving.");
      return;
    }

    setSubtaskError(null);
    try {
      await onCreateSubtask({ parentId: task.id, title: trimmed });
      setNewSubtaskTitle("");
    } catch (caught) {
      setSubtaskError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not add subtask. Your text is still here.",
      );
    }
  };

  const handleQuickCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!onQuickCreateLabel || busy) return;

    const trimmed = quickLabelName.trim();
    if (!trimmed) {
      setQuickLabelError("Enter a label name.");
      return;
    }
    if (SHARED_LINK_PATTERN.test(trimmed)) {
      setQuickLabelError("Links are not allowed in label names.");
      return;
    }
    if (trimmed.length > MAX_LABEL_NAME_LENGTH) {
      setQuickLabelError(`Shorten the label name to ${MAX_LABEL_NAME_LENGTH} characters or fewer.`);
      return;
    }
    if (!validPlainName(trimmed, MAX_LABEL_NAME_LENGTH)) {
      setQuickLabelError("Remove unsupported characters from the label name.");
      return;
    }

    setQuickLabelError(null);
    try {
      await onQuickCreateLabel({
        name: trimmed,
        color: quickLabelColor,
        shared: isShared && quickLabelShared,
      });
      setQuickLabelName("");
      setQuickAddOpen(false);
    } catch (caught) {
      setQuickLabelError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not create label. Your text is still here.",
      );
    }
  };

  const displayedError = error ?? localError;
  const privateUrls = (task.privateUrls ?? []).filter((url) => isSafeExternalUrl(url));

  const titleDescribedBy = [
    isShared ? titleAudienceId : null,
    isShared ? titleCounterId : null,
    !titleValid ? titleErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const descDescribedBy = [descCounterId, !descValid ? descErrorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="space-y-5">
      {isDeletedConflict && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5"
        >
          <div className="flex items-start gap-2.5">
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              wrapperClassName="mt-0.5 shrink-0"
              className="size-4 text-warning"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-foreground">Task was deleted</p>
                <Badge variant="warning-light" size="default" radius="full">
                  Recovery needed
                </Badge>
              </div>
              <p className="text-sm leading-relaxed text-foreground">
                This task was deleted on another device. Your edits are still saved here.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              disabled={busy || !hasValidContent || !onResolveConflict}
              onClick={() =>
                void runAction(() =>
                  onResolveConflict?.("save-as-new", {
                    title: title.trim(),
                    description,
                  }),
                )
              }
              className="min-h-11 w-full sm:w-auto"
            >
              Save as new task
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !onResolveConflict}
              onClick={() => void runAction(() => onResolveConflict?.("discard"))}
              className="min-h-11 w-full sm:w-auto"
            >
              Discard draft
            </Button>
          </div>
        </div>
      )}

      {hasSchedulePauseConflict && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5"
        >
          <div className="flex items-start gap-2.5">
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              wrapperClassName="mt-0.5 shrink-0"
              className="size-4 text-warning"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-foreground">Schedule conflict</p>
                <Badge variant="warning-light" size="default" radius="full">
                  Reminders paused
                </Badge>
              </div>
              <p className="text-sm leading-relaxed text-foreground">
                This task was completed and rescheduled on different devices. Reminders are paused
                until you resolve this conflict.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              disabled={busy || !hasValidContent || !onResolveConflict}
              onClick={() =>
                void runAction(() =>
                  onResolveConflict?.("use-local", {
                    title: title.trim(),
                    description,
                  }),
                )
              }
              className="min-h-11 w-full sm:w-auto"
            >
              Use my version
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !onResolveConflict}
              onClick={() => void runAction(() => onResolveConflict?.("keep-server"))}
              className="min-h-11 w-full sm:w-auto"
            >
              Keep server schedule
            </Button>
          </div>
        </div>
      )}

      {hasFieldConflict && conflict && (
        <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              className="size-4 text-warning"
            />
            <Badge variant="warning-light" size="default" radius="full">
              Version conflict
            </Badge>
            <span className="text-xs text-foreground">
              Changes arrived from another device. Choose which version to keep.
            </span>
          </div>

          <div className="space-y-2">
            {conflict.fields.includes("title") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Current server title</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">
                    {task.title}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">
                    {title}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("description") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current server description
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">
                    {task.description || "Empty"}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">
                    {description || "Empty"}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("priority") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Current server priority</p>
                  <p className="mt-1 text-sm text-foreground">P{task.priority}</p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm text-foreground">
                    P{conflict.localPriority ?? priority}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("sectionId") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Current server section</p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {getSectionLabel(task.sectionId)}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {getSectionLabel(
                      conflict.localSectionId !== undefined
                        ? conflict.localSectionId
                        : currentSectionId,
                    )}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("parentId") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Current server parent</p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {getParentLabel(task.parentId)}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {getParentLabel(
                      conflict.localParentId !== undefined
                        ? conflict.localParentId
                        : currentParentId,
                    )}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("completed") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Current server status</p>
                  <p className="mt-1 text-sm text-foreground">
                    {task.completed ? "Completed" : "Open"}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm text-foreground">
                    {conflict.localCompleted ? "Completed" : "Open"}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("schedule") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current server schedule
                  </p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {formatScheduleSummary(
                      task.dueDate,
                      task.dueTime,
                      task.dueTz,
                      task.recurrence,
                    )}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm text-foreground [overflow-wrap:anywhere]">
                    {formatScheduleSummary(
                      effectiveDueDate,
                      effectiveDueTime,
                      effectiveDueTz,
                      effectiveRecurrence,
                    )}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("durationMinutes") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current server duration
                  </p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {task.durationMinutes ? `${task.durationMinutes} min` : "None"}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {normalizedDuration ? `${normalizedDuration} min` : "None"}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("deadlineDate") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current server deadline
                  </p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {task.deadlineDate ?? "None"}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {deadlineDate ?? "None"}
                  </p>
                </div>
              </div>
            )}

            {conflict.fields.includes("reminders") && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current server reminders
                  </p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {task.reminders.length}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-xs font-medium text-muted-foreground">Your local draft</p>
                  <p className="mt-1 text-sm tabular-nums text-foreground">
                    {currentReminders.length}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              disabled={busy || !hasValidContent || !onResolveConflict}
              onClick={() =>
                void runAction(() =>
                  onResolveConflict?.("use-local", {
                    title: title.trim(),
                    description,
                  }),
                )
              }
              className="min-h-11 w-full sm:w-auto"
            >
              Use my version
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !onResolveConflict}
              onClick={() => void runAction(() => onResolveConflict?.("keep-server"))}
              className="min-h-11 w-full sm:w-auto"
            >
              Keep server version
            </Button>
          </div>
        </div>
      )}

      {isReadOnly && (
        <p role="note" className="inline-flex items-start gap-1.5 text-xs leading-4 text-muted-foreground">
          <ReactiveIcon
            icon={Lock}
            iconName="Lock"
            serious
            static
            wrapperClassName="my-px shrink-0"
            className="size-3.5 text-muted-foreground"
          />
          <span>Read-only access.</span>
        </p>
      )}

      {displayedError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive dark:border-destructive/40 dark:bg-destructive/15"
        >
          <ReactiveIcon
            icon={AlertCircle}
            iconName="AlertCircle"
            serious
            static
            wrapperClassName="mt-0.5 shrink-0"
            className="size-4"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">{displayedError}</span>
        </div>
      )}

      {onStartFocus && !task.deleted && !isDeletedConflict && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/25 px-3 py-2">
          <div className="flex min-w-0 items-start gap-2 text-xs leading-4 text-muted-foreground">
            <Timer className="my-px size-3.5 shrink-0 text-brand-accent" aria-hidden="true" />
            <span>Private focus timer</span>
            {(focusSessionCount ?? 0) > 0 && (
              <Badge variant="secondary" size="default" radius="full" className="tabular-nums">
                {focusSessionCount} {focusSessionCount === 1 ? "session" : "sessions"}
              </Badge>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onStartFocus}
            className="min-h-11 gap-1.5 px-3 sm:min-h-9"
          >
            <Timer className="size-4 shrink-0" aria-hidden="true" />
            <span>Start focus</span>
          </Button>
        </div>
      )}

      <form id={formId} onSubmit={handleSave} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={titleId} className="text-sm font-medium text-foreground">
              Title
            </label>
            {task.completed && (
              <Badge variant="success-light" size="default" radius="full">
                Completed
              </Badge>
            )}
          </div>

          <Textarea
            id={titleId}
            value={title}
            rows={2}
            readOnly={busy || isReadOnly}
            aria-readonly={busy || isReadOnly || undefined}
            aria-invalid={!titleValid || undefined}
            aria-describedby={titleDescribedBy || undefined}
            onChange={(event) => {
              if (!isReadOnly) setTitle(event.target.value);
            }}
            placeholder="Task title"
            className="min-h-11 max-h-48 resize-y overflow-y-auto bg-background px-3 py-2.5 leading-relaxed [overflow-wrap:anywhere] dark:bg-background"
          />

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
            {isShared ? (
              <p id={titleAudienceId} className="inline-flex items-start gap-1.5 leading-4 text-muted-foreground">
                <ReactiveIcon icon={Users} static wrapperClassName="my-px shrink-0" className="size-3.5" />
                <span>Visible to project members</span>
              </p>
            ) : (
              <span />
            )}
            {isShared && (
              <span
                id={titleCounterId}
                className={cn(
                  "tabular-nums",
                  titleTooLong ? "font-medium text-destructive" : "text-muted-foreground",
                )}
              >
                {title.length} / {MAX_SHARED_TITLE_LENGTH}
              </span>
            )}
          </div>

          {!titleValid && (
            <div
              id={titleErrorId}
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
                titleHasLink
                  ? "border-brand-accent/30 bg-accent text-accent-foreground"
                  : "border-destructive/30 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15",
              )}
            >
              <ReactiveIcon
                icon={titleHasLink ? Lock : AlertCircle}
                iconName={titleHasLink ? "Lock" : "AlertCircle"}
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-3.5"
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {titleHasLink
                  ? "Links stay private. Remove any link text before saving."
                  : titleEmpty
                    ? "Enter a task title."
                    : titleTooLong
                      ? `Shorten the title to ${MAX_SHARED_TITLE_LENGTH} characters or fewer. Nothing was removed.`
                      : titleUnsupportedChars
                        ? "Remove unsupported characters before saving."
                        : "Enter a valid task title."}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor={descId} className="block text-sm font-medium text-foreground">
            Description
          </label>
          <Textarea
            id={descId}
            value={description}
            rows={4}
            readOnly={busy || isReadOnly}
            aria-readonly={busy || isReadOnly || undefined}
            aria-invalid={!descValid || undefined}
            aria-describedby={descDescribedBy}
            onChange={(event) => {
              if (!isReadOnly) setDescription(event.target.value);
            }}
            placeholder="Add notes or details"
            className="min-h-24 max-h-64 resize-y overflow-y-auto bg-background px-3 py-2.5 leading-relaxed [overflow-wrap:anywhere] dark:bg-background"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              {isShared ? "Shared notes cannot contain links." : "Stored with your task."}
            </span>
            <span
              id={descCounterId}
              className={cn(
                "tabular-nums",
                descTooLong ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              {description.length} / {MAX_DESCRIPTION_LENGTH}
            </span>
          </div>

          {!descValid && (
            <div
              id={descErrorId}
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
                descHasLink
                  ? "border-brand-accent/30 bg-accent text-accent-foreground"
                  : "border-destructive/30 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15",
              )}
            >
              <ReactiveIcon
                icon={descHasLink ? Lock : AlertCircle}
                iconName={descHasLink ? "Lock" : "AlertCircle"}
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-3.5"
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {descHasLink
                  ? "Links stay private. Remove any link text before saving."
                  : descTooLong
                    ? `Shorten the description to ${MAX_DESCRIPTION_LENGTH} characters or fewer. Nothing was removed.`
                    : descUnsupportedChars
                      ? "Remove unsupported characters before saving."
                      : "Enter a valid description."}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-foreground">Priority</span>
          <div role="group" aria-label="Priority" className="grid grid-cols-4 gap-2">
            {PRIORITIES.map((item) => {
              const meta = PRIORITY_META[item];
              const active = priority === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  aria-label={meta.accessibleLabel}
                  disabled={busy || isReadOnly}
                  onClick={() => setPriority(item)}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
                    active
                      ? meta.activeClass
                      : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                  )}
                >
                  <Flag className={cn("size-4 shrink-0", meta.iconClass)} aria-hidden="true" />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <fieldset
          disabled={isReadOnly || busy || isDeletedConflict}
          aria-label="Schedule"
          className="space-y-3 rounded-lg border border-border bg-muted/25 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-start gap-1.5 text-sm leading-5 font-medium text-foreground">
              <CalendarClock className="my-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Schedule</span>
            </h3>
            {recurrenceSummary && (
              <span className="inline-flex items-start gap-1 text-xs leading-4 text-muted-foreground">
                <Repeat className="my-[1px] size-3.5 shrink-0" aria-hidden="true" />
                <span>{recurrenceSummary}</span>
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={schedulePickerId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Date, time and repeat
              </label>
              <div className="flex items-center gap-1.5">
                <ScheduleDateTimePicker
                  id={schedulePickerId}
                  value={scheduleValue}
                  onChange={handleScheduleChange}
                  className="min-w-0 flex-1"
                />
                {effectiveDueDate && (
                  <ClearChipButton
                    label="Clear schedule date"
                    onClick={handleClearSchedule}
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={tzSelectId}
                className="flex items-start gap-1.5 text-xs leading-4 font-medium text-muted-foreground"
              >
                <Globe className="my-[1px] size-3.5 shrink-0" aria-hidden="true" />
                <span>Time zone</span>
              </label>
              <AdaptiveSelect
                id={tzSelectId}
                title="Time zone"
                value={effectiveDueTz ?? FLOATING_TZ_VALUE}
                onChange={handleTimeZoneChange}
                options={timeZoneOptions}
                disabled={busy || isDeletedConflict || !effectiveDueDate}
              />
            </div>
          </div>

          {zonedResolution && zonedResolution.status === "gap" && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-foreground"
            >
              <div className="flex items-start gap-2">
                <ReactiveIcon
                  icon={AlertTriangle}
                  iconName="AlertTriangle"
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-4 text-warning"
                />
                <p className="min-w-0 [overflow-wrap:anywhere]">
                  The clock time {effectiveDueTime} is skipped in {effectiveDueTz} because of
                  daylight saving time.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || isDeletedConflict}
                onClick={() => {
                  setDueDate(zonedResolution.adjustedDate);
                  setDueTime(zonedResolution.adjustedTime);
                }}
                className="min-h-11 w-full sm:min-h-9 sm:w-auto"
              >
                {`Use ${zonedResolution.adjustedTime} (${zonedResolution.offsetLabel})`}
              </Button>
            </div>
          )}

          {zonedResolution && zonedResolution.status === "fold" && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-foreground"
            >
              <ReactiveIcon
                icon={AlertTriangle}
                iconName="AlertTriangle"
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-4 text-warning"
              />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                The clock time {effectiveDueTime} occurs twice in {effectiveDueTz}. The first
                occurrence ({zonedResolution.offsetLabel}) is used once instead of the second
                occurrence ({zonedResolution.secondOffsetLabel}).
              </p>
            </div>
          )}

          {viewerTimeDisplay && (
            <p className="inline-flex items-start gap-1.5 text-xs leading-4 tabular-nums text-muted-foreground">
              <Clock className="my-[1px] size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {viewerTimeDisplay.date === effectiveDueDate
                  ? `Your time zone (${viewerTz}): ${viewerTimeDisplay.time} (${viewerTimeDisplay.offsetLabel})`
                  : `Your time zone (${viewerTz}): ${viewerTimeDisplay.date} ${viewerTimeDisplay.time} (${viewerTimeDisplay.offsetLabel})`}
              </span>
            </p>
          )}

          {task.recurrence !== null && scheduleChanged && (
            <div className="space-y-1.5 rounded-lg border border-border bg-background p-2.5">
              <p className="text-xs font-medium text-foreground">Apply schedule change to</p>
              <div
                role="group"
                aria-label="Recurring update mode"
                className="grid gap-2 sm:grid-cols-2"
              >
                <button
                  type="button"
                  aria-pressed={moveMode === "occurrence"}
                  disabled={busy || isDeletedConflict}
                  onClick={() => setMoveMode("occurrence")}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
                    moveMode === "occurrence"
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                  )}
                >
                  Move this occurrence only
                </button>
                <button
                  type="button"
                  aria-pressed={moveMode === "rule"}
                  disabled={busy || isDeletedConflict}
                  onClick={() => setMoveMode("rule")}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
                    moveMode === "rule"
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                  )}
                >
                  Change entire repeat rule
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={deadlinePickerId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Deadline
              </label>
              <div className="flex items-center gap-1.5">
                <DeadlinePicker
                  id={deadlinePickerId}
                  value={civilDateToLocalNoon(deadlineDate)}
                  onChange={(nextDate) => setDeadlineDate(dateToCivilDate(nextDate))}
                  className="min-w-0 flex-1"
                />
                {deadlineDate && (
                  <ClearChipButton
                    label="Clear deadline"
                    onClick={() => setDeadlineDate(null)}
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={durationPickerId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Duration
              </label>
              <div className="flex items-center gap-1.5">
                <DurationPicker
                  id={durationPickerId}
                  valueMinutes={durationMinutes ?? 0}
                  onChange={(mins) => setDurationMinutes(mins > 0 ? mins : null)}
                  className="min-w-0 flex-1"
                />
                {durationMinutes !== null && durationMinutes > 0 && (
                  <ClearChipButton
                    label="Clear duration"
                    onClick={() => setDurationMinutes(null)}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="space-y-1.5">
              <label
                htmlFor={reminderPickerId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Reminder
              </label>
              <div className="flex items-center gap-1.5">
                <ReminderPicker
                  id={reminderPickerId}
                  value={primaryReminder}
                  onChange={handlePrimaryReminderChange}
                  className="min-w-0 flex-1"
                />
                {primaryReminder.mode !== "none" && (
                  <ClearChipButton
                    label="Clear reminder"
                    onClick={() => handlePrimaryReminderChange({ mode: "none", customDate: null, customTime: null })}
                  />
                )}
              </div>
            </div>

            {extraReminders.length > 0 && (
              <ul aria-label="Additional reminders" className="space-y-1.5">
                {extraReminders.map((rem) => {
                  const label =
                    rem.kind === "fixed"
                      ? `Fixed alert: ${rem.date} ${rem.time}${rem.timeZone ? ` (${rem.timeZone})` : ""}`
                      : `Relative alert: ${formatRelativeOffsetLabel(rem.offsetMinutes)}`;
                  return (
                    <li
                      key={rem.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    >
                      <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{label}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy || isDeletedConflict}
                        aria-label={`Remove ${label}`}
                        onClick={() =>
                          setExtraReminders((prev) => prev.filter((item) => item.id !== rem.id))
                        }
                        className="min-h-11 shrink-0 px-2.5 sm:min-h-8"
                      >
                        Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </fieldset>

        <div className={cn("grid gap-4", !isReadOnly && "sm:grid-cols-2")}>
          <div className="space-y-1.5">
            <label htmlFor={sectionSelectId} className="block text-sm font-medium text-foreground">
              Section
            </label>
            <AdaptiveSelect
              id={sectionSelectId}
              title="Section"
              value={sectionValue}
              onChange={setSectionValue}
              options={sectionOptions}
              disabled={busy || isDeletedConflict || isReadOnly}
            />
          </div>

          {!isReadOnly && (
            <div className="space-y-1.5">
              <label htmlFor={moveSelectId} className="block text-sm font-medium text-foreground">
                Move to project
              </label>
              <AdaptiveSelect
                id={moveSelectId}
                title="Move to project"
                value={targetGrantId}
                onChange={value => { setMovePreview(null); setTargetGrantId(value); }}
                options={projectOptions}
                disabled={busy || moving || isDeletedConflict}
              />
            </div>
          )}
        </div>

        {tasksInProject !== undefined && (
          <div className="space-y-1.5">
            <label htmlFor={parentSelectId} className="block text-sm font-medium text-foreground">
              Parent task
            </label>
            <AdaptiveSelect
              id={parentSelectId}
              title="Parent task"
              value={parentValue}
              onChange={setParentValue}
              options={parentOptions}
              disabled={busy || isDeletedConflict || isReadOnly}
            />
          </div>
        )}

        {!isReadOnly && isMovingAcrossProjects && targetGrant && (
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/40 p-3">
            {isMovingPrivateToShared && (
              <div className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                <ReactiveIcon
                  icon={Users}
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-3.5 text-foreground"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  Visible to project members after moving. Private links stay visible only to you.
                </span>
              </div>
            )}

            {hasChanges && !moveBlockedByLink && (
              <p className="text-sm text-muted-foreground">Save your changes before moving this task.</p>
            )}

            {moveBlockedByLink && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-brand-accent/30 bg-accent px-3 py-2 text-xs leading-relaxed text-accent-foreground"
              >
                <ReactiveIcon
                  icon={Lock}
                  iconName="Lock"
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-3.5"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {draftHasLink
                    ? "Remove link text from the title or description before moving this task to a shared project."
                    : "Save your updated title and description without link text before moving this task to a shared project."}
                </span>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              aria-busy={moving}
              disabled={busy || moving || hasChanges || moveBlockedByLink}
              onClick={handleMove}
              className="min-h-11 w-full sm:w-auto"
            >
              {moving && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />}
              Move task
            </Button>
          </div>
        )}
      </form>

      {movePreview && targetGrant && (
        <ResponsiveDialog
          open
          onOpenChange={open => { if (!open) setMovePreview(null); }}
          title="Move task and images?"
          description={`Move to ${targetGrant.name} with ${movePreview.count} ${movePreview.count === 1 ? "image" : "images"}, including any on subtasks.`}
          footer={
            <>
              <Button variant="outline" onClick={() => setMovePreview(null)}>Cancel</Button>
              <Button onClick={handleMove}>Move task and images</Button>
            </>
          }
        >
          <p className="text-sm font-medium">Who can download the originals</p>
          <ul className="mt-2 space-y-1 text-sm [overflow-wrap:anywhere]">
            {movePreview.audience.map(person => <li key={person}>{person}</li>)}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            Original photos may include location and camera details. Future project members will also have access.
          </p>
        </ResponsiveDialog>
      )}

      {!task.deleted && !isDeletedConflict && attachments}

      {(tasksInProject !== undefined || onCreateSubtask !== undefined) && (
        <section
          aria-label="Subtasks"
          className="space-y-3 rounded-lg border border-border bg-muted/25 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-foreground">Subtasks</h3>
            <Badge variant="secondary" size="default" radius="full" className="tabular-nums">
              {`Level ${currentDepth} of ${MAX_TASK_DEPTH}`}
            </Badge>
          </div>

          {currentParentTask && onOpenSubtask && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onOpenSubtask(currentParentTask.id)}
              className="min-h-11 max-w-full justify-start text-left sm:min-h-9"
            >
              <span className="truncate [overflow-wrap:anywhere]">
                {`Parent: ${currentParentTask.title}`}
              </span>
            </Button>
          )}

          {directSubtasks.length === 0 ? (
            <p className="text-xs text-muted-foreground">No subtasks yet.</p>
          ) : (
            <ul className="space-y-2">
              {directSubtasks.map((child) => {
                const childCount = projectTasks.filter(
                  (item) => !item.deleted && item.parentId === child.id,
                ).length;
                return (
                  <li
                    key={child.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                        {child.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{child.completed ? "Completed" : "Open"}</span>
                        {childCount > 0 && (
                          <span className="tabular-nums">
                            {`${childCount} ${childCount === 1 ? "subtask" : "subtasks"}`}
                          </span>
                        )}
                      </div>
                    </div>
                    {onOpenSubtask && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        aria-label={`Open subtask ${child.title}`}
                        onClick={() => onOpenSubtask(child.id)}
                        className="min-h-11 shrink-0 px-3 sm:min-h-9"
                      >
                        Open
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {onCreateSubtask && !isDeletedConflict && !isReadOnly && (
            currentDepth < MAX_TASK_DEPTH ? (
              <form onSubmit={handleCreateSubtask} noValidate className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    id={subtaskInputId}
                    aria-label="New subtask title"
                    placeholder="Add a subtask"
                    value={newSubtaskTitle}
                    readOnly={busy}
                    aria-invalid={Boolean(subtaskError) || undefined}
                    aria-describedby={subtaskError ? subtaskErrorId : undefined}
                    onChange={(event) => {
                      setNewSubtaskTitle(event.target.value);
                      if (subtaskError) setSubtaskError(null);
                    }}
                    className="h-11 min-w-0 flex-1 bg-background"
                  />
                  <Button
                    type="submit"
                    disabled={busy}
                    className="min-h-11 min-w-11 shrink-0 sm:w-auto"
                  >
                    <ReactiveIcon icon={Plus} static className="size-4" />
                    <span className="max-[400px]:sr-only">Add subtask</span>
                  </Button>
                </div>
                {subtaskError && (
                  <p
                    id={subtaskErrorId}
                    role="alert"
                    className="text-xs text-destructive [overflow-wrap:anywhere]"
                  >
                    {subtaskError}
                  </p>
                )}
              </form>
            ) : (
              <p className="text-xs text-muted-foreground">
                Maximum subtask depth reached (4 levels).
              </p>
            )
          )}
        </section>
      )}

      <div className="space-y-3">
        <LabelChipGroup
          heading="Personal labels"
          hint="Only visible to you"
          labels={activePersonalLabels}
          selectedIds={selectedLabelIds}
          busy={busy || isDeletedConflict || isReadOnly}
          onToggle={(labelId, currentlySelected) =>
            void runAction(() =>
              onSetLabels(
                currentlySelected ? [] : [labelId],
                currentlySelected ? [labelId] : [],
              ),
            )
          }
          onOpenQuickAdd={
            onQuickCreateLabel && !isReadOnly
              ? () => {
                  setQuickLabelShared(false);
                  setQuickLabelError(null);
                  setQuickAddOpen(true);
                }
              : undefined
          }
          quickAddLabel="Add label"
          emptyMessage="No personal labels yet."
        />

        {isShared && (
          <LabelChipGroup
            heading="Shared project labels"
            hint="Visible to project members"
            labels={activeSharedLabels}
            selectedIds={selectedLabelIds}
            busy={busy || isDeletedConflict || isReadOnly}
            onToggle={(labelId, currentlySelected) =>
              void runAction(() =>
                onSetLabels(
                  currentlySelected ? [] : [labelId],
                  currentlySelected ? [labelId] : [],
                ),
              )
            }
            onOpenQuickAdd={
              onQuickCreateLabel && !isReadOnly
                ? () => {
                    setQuickLabelShared(true);
                    setQuickLabelError(null);
                    setQuickAddOpen(true);
                  }
                : undefined
            }
            quickAddLabel="Add shared label"
            emptyMessage="No shared project labels yet."
          />
        )}

        {onQuickCreateLabel && quickAddOpen && (
          <form
            onSubmit={handleQuickCreate}
            noValidate
            className="space-y-3 rounded-lg border border-border bg-card p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={quickLabelInputId} className="text-sm font-medium text-foreground">
                New label name
              </label>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <ReactiveIcon
                  icon={isShared && quickLabelShared ? Users : Lock}
                  iconName={isShared && quickLabelShared ? "Users" : "Lock"}
                  serious={!(isShared && quickLabelShared)}
                  static
                  className="size-3.5"
                />
                <span>
                  {isShared && quickLabelShared
                    ? "Visible to project members"
                    : "Only visible to you"}
                </span>
              </span>
            </div>

            <Input
              id={quickLabelInputId}
              value={quickLabelName}
              readOnly={busy}
              aria-invalid={Boolean(quickLabelError) || undefined}
              aria-describedby={quickLabelError ? quickLabelErrorId : undefined}
              onChange={(event) => {
                setQuickLabelName(event.target.value);
                if (quickLabelError) setQuickLabelError(null);
              }}
              placeholder="Label name"
              className="min-h-11 bg-background"
            />

            {quickLabelError && (
              <p id={quickLabelErrorId} role="alert" className="text-xs text-destructive">
                {quickLabelError}
              </p>
            )}

            <div role="group" aria-label="New label color" className="flex flex-wrap gap-1.5">
              {LABEL_COLORS.map((item) => {
                const meta = LABEL_COLOR_META[item];
                const active = quickLabelColor === item;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => setQuickLabelColor(item)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-9",
                      active
                        ? meta.activeClass
                        : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-2.5 shrink-0 rounded-full", meta.swatchClass)}
                    />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            {isShared && (
              <button
                type="button"
                role="switch"
                aria-checked={quickLabelShared}
                disabled={busy}
                onClick={() => setQuickLabelShared((value) => !value)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  quickLabelShared
                    ? "border-primary/40 bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground",
                )}
              >
                <span className="font-medium">Shared with project</span>
                <span className="text-xs">{quickLabelShared ? "On" : "Off"}</span>
              </button>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
                Create label
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setQuickAddOpen(false);
                  setQuickLabelError(null);
                }}
                className="min-h-11 w-full sm:w-auto"
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>

      {privateUrls.length > 0 && (
        <section className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-start gap-1.5 text-sm leading-5 font-medium text-foreground">
              <ReactiveIcon
                icon={Lock}
                iconName="Lock"
                serious
                static
                wrapperClassName="my-0.5 shrink-0"
                className="size-4 text-muted-foreground"
              />
              <span>Private links</span>
            </h3>
            <span className="text-xs text-muted-foreground">Private to you</span>
          </div>
          <ul className="space-y-1.5">
            {privateUrls.map((url) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 w-full items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm leading-5 text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <ExternalLink className="my-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 underline underline-offset-2 [overflow-wrap:anywhere]">
                    {url}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!isDeletedConflict && !isReadOnly && (
        <div className="space-y-3 border-t border-border pt-4">
          {confirmingDelete ? (
            <div
              role="alert"
              className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 dark:border-destructive/40 dark:bg-destructive/15"
            >
              <div className="flex items-start gap-2 text-sm text-destructive">
                <ReactiveIcon
                  icon={AlertTriangle}
                  iconName="AlertTriangle"
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-4"
                />
                <span>Delete this task permanently? This action cannot be undone.</span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void runAction(() => onDelete())}
                  className="min-h-11 w-full sm:w-auto"
                >
                  Confirm delete
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-11 w-full sm:w-auto"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(true)}
                  className="min-h-11 w-full sm:w-auto"
                >
                  <ReactiveIcon icon={Trash2} iconName="Trash2" serious static className="size-4" />
                  <span>Delete task</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void runAction(() => onToggleComplete(!task.completed))}
                  className="min-h-11 w-full sm:w-auto"
                >
                  {task.completed ? (
                    <>
                      <ReactiveIcon icon={RotateCcw} static className="size-4" />
                      <span>Reopen task</span>
                    </>
                  ) : (
                    <>
                      <Check className="size-4" aria-hidden="true" />
                      <span>Mark complete</span>
                    </>
                  )}
                </Button>
                {canCompleteForever && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void runAction(() => onCompleteOccurrence?.({ forever: true }))
                    }
                    className="min-h-11 w-full sm:w-auto"
                  >
                    <span>Complete forever</span>
                  </Button>
                )}
              </div>

              <Button
                type="submit"
                form={formId}
                disabled={busy || !hasChanges || !hasValidContent}
                aria-busy={busy || undefined}
                className="min-h-11 w-full sm:w-auto"
              >
                {busy && (
                  <ReactiveIcon icon={Loader2} preset="spin-sync" syncing className="size-4" />
                )}
                <span>{busy ? "Saving" : "Save changes"}</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Controlled task detail editor inside `ResponsiveDialog`.
 * Desktop shows a centered modal; phones (< 768 px) open an expandable bottom sheet.
 */
export function TaskDetailPanel({
  open,
  onOpenChange,
  task,
  project,
  projects,
  sections,
  tasksInProject,
  personalLabels,
  sharedLabels,
  conflict,
  busy = false,
  error,
  onSaveDetails,
  onToggleComplete,
  onCompleteOccurrence,
  onStartFocus,
  focusSessionCount,
  onSetLabels,
  onMoveProject,
  attachments,
  onDelete,
  onCreateSubtask,
  onOpenSubtask,
  onQuickCreateLabel,
  onResolveConflict,
}: TaskDetailPanelProps) {
  const conflictKey = conflict
    ? `${conflict.deleted ? "deleted" : "fields"}:${conflict.completedVsReschedule ? "paused" : "open"}:${conflict.fields.join(",")}:${conflict.localTitle ?? ""}:${conflict.localDescription ?? ""}:${conflict.localPriority ?? ""}:${conflict.localSectionId ?? ""}:${conflict.localParentId ?? ""}:${conflict.localDueDate ?? ""}:${conflict.localDueTime ?? ""}:${conflict.localDueTz ?? ""}:${conflict.localDurationMinutes ?? ""}:${conflict.localDeadlineDate ?? ""}:${conflict.localReminders?.length ?? 0}`
    : "none";

  const panelKey = task
    ? `${open ? "open" : "closed"}:${task.id}:${project.grantId}:${task.titleVersion}:${task.descriptionVersion}:${task.priorityVersion}:${task.sectionVersion}:${task.parentVersion}:${task.parentId ?? ""}:${task.scheduleVersion}:${task.durationVersion}:${task.deadlineVersion}:${task.reminderVersion}:${task.remindersPaused ? "paused" : "active"}:${conflictKey}`
    : "empty";

  return (
    <ResponsiveDialog
      open={open && Boolean(task)}
      onOpenChange={onOpenChange}
      title={task && (task.readOnly || project.role === "viewer") ? "Task details (read only)" : "Task details"}
      description={project.name}
      detent="auto"
      className="max-w-xl"
    >
      {task && (
        <TaskDetailPanelBody
          key={panelKey}
          task={task}
          project={project}
          projects={projects}
          sections={sections}
          tasksInProject={tasksInProject}
          personalLabels={personalLabels}
          sharedLabels={sharedLabels}
          conflict={conflict}
          busy={busy}
          error={error}
          onSaveDetails={onSaveDetails}
          onToggleComplete={onToggleComplete}
          onCompleteOccurrence={onCompleteOccurrence}
          onStartFocus={onStartFocus}
          focusSessionCount={focusSessionCount}
          onSetLabels={onSetLabels}
          onMoveProject={onMoveProject}
          attachments={attachments}
          onDelete={onDelete}
          onCreateSubtask={onCreateSubtask}
          onOpenSubtask={onOpenSubtask}
          onQuickCreateLabel={onQuickCreateLabel}
          onResolveConflict={onResolveConflict}
        />
      )}
    </ResponsiveDialog>
  );
}
