import { SHARED_LINK_PATTERN } from "./projects";
import type { RecurrenceSpec, TaskReminder, TaskScheduleInput } from "./schedule";
import type { FocusMode, GroupByOption, LayoutView, Priority } from "./types";

export type WorkspaceProjectKind = "inbox" | "personal" | "restricted" | "team";

export const LABEL_COLORS = [
  "vermilion",
  "amber",
  "cobalt",
  "emerald",
  "violet",
  "slate",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export const MAX_PROJECT_NAME_LENGTH = 120;
export const MAX_SECTION_NAME_LENGTH = 120;
export const MAX_LABEL_NAME_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 16_384;
export const MAX_PROJECT_DEPTH = 4;
export const MAX_TASK_DEPTH = 4;
export const MAX_BOARD_GROUP_KEY_LENGTH = 160;

export const TABLE_COLUMN_KEYS = [
  "project",
  "section",
  "due",
  "deadline",
  "duration",
  "priority",
  "labels",
] as const;

export type TableColumnKey = (typeof TABLE_COLUMN_KEYS)[number];

export const DEFAULT_MULTI_PROJECT_TABLE_COLUMNS: readonly TableColumnKey[] = [
  "project",
  "due",
  "duration",
  "priority",
];

export const DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS: readonly TableColumnKey[] = [
  "due",
  "duration",
  "priority",
  "labels",
];

export type CalendarSpan = "day" | "week" | "month";
export type LiveLayoutView = LayoutView;

export interface WorkspaceViewPreference {
  viewKey: string;
  layout: LayoutView;
  groupBy: GroupByOption;
  calendarSpan: CalendarSpan | null;
  boardGroupKey: string | null;
  tableColumns?: TableColumnKey[] | null;
}

export interface WorkspaceProjectGrant {
  role?: "viewer" | "editor";
  projectId: string;
  grantId: string;
  name: string;
  kind: WorkspaceProjectKind;
  ownerId: string;
  parentId: string | null;
  description: string;
  sortOrder: number;
  archived: boolean;
  version: number;
  openTaskCount: number;
}

export interface WorkspaceSection {
  id: string;
  projectId: string;
  name: string;
  description: string;
  sortOrder: number;
  collapsed: boolean;
  archived: boolean;
  version: number;
}

export interface WorkspaceLabel {
  id: string;
  name: string;
  color: LabelColor;
  projectId: string | null;
  archived: boolean;
}

export interface WorkspaceTask {
  readOnly?: boolean;
  id: string;
  projectId: string;
  sectionId: string | null;
  parentId: string | null;
  parentVersion: number;
  sortOrder: number;
  title: string;
  titleVersion: number;
  description: string;
  descriptionVersion: number;
  priority: Priority;
  priorityVersion: number;
  sectionVersion: number;
  completed: boolean;
  completedVersion: number;
  completedAt: string | null;
  dueDate: string | null;
  dueTime: string | null;
  dueTz: string | null;
  durationMinutes: number | null;
  deadlineDate: string | null;
  recurrence: RecurrenceSpec | null;
  occurrenceId: string | null;
  scheduleVersion: number;
  durationVersion: number;
  deadlineVersion: number;
  reminders: TaskReminder[];
  reminderVersion: number;
  remindersPaused: boolean;
  deleted: boolean;
  labelIds: string[];
  privateUrls?: string[];
}

export type WorkspaceConflictField =
  | "title"
  | "description"
  | "priority"
  | "sectionId"
  | "parentId"
  | "completed"
  | "schedule"
  | "durationMinutes"
  | "deadlineDate"
  | "reminders"
  | "completed-vs-reschedule"
  | "deleted";

export interface VersionedField<T> {
  value: T;
  baseVersion: number;
}

export type WorkspaceOperation = { id: string } & (
  | {
      kind: "project.create";
      projectId: string;
      grantId: string;
      name: string;
      parentId: string | null;
      description?: string;
    }
  | {
      kind: "project.update";
      projectId: string;
      baseVersion: number;
      name?: string;
      description?: string;
      parentId?: string | null;
      archived?: boolean;
    }
  | {
      kind: "section.create";
      sectionId: string;
      projectId: string;
      name: string;
      description?: string;
    }
  | {
      kind: "section.update";
      sectionId: string;
      projectId: string;
      baseVersion: number;
      name?: string;
      description?: string;
      collapsed?: boolean;
      archived?: boolean;
      sortOrder?: number;
    }
  | {
      kind: "label.create";
      labelId: string;
      projectId: string | null;
      name: string;
      color?: LabelColor;
    }
  | {
      kind: "label.update";
      labelId: string;
      name?: string;
      color?: LabelColor;
      archived?: boolean;
    }
  | {
      kind: "task.create";
      taskId: string;
      projectId: string;
      sectionId?: string | null;
      parentId?: string | null;
      title: string;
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
    }
  | {
      kind: "task.update";
      taskId: string;
      projectId: string;
      title?: VersionedField<string>;
      description?: VersionedField<string>;
      priority?: VersionedField<Priority>;
      sectionId?: VersionedField<string | null>;
      parentId?: VersionedField<string | null>;
      completed?: VersionedField<boolean>;
      schedule?: VersionedField<TaskScheduleInput>;
      durationMinutes?: VersionedField<number | null>;
      deadlineDate?: VersionedField<string | null>;
      reminders?: VersionedField<TaskReminder[]>;
      expectedScheduleVersion?: number;
      expectedCompletedVersion?: number;
      clearRemindersPaused?: boolean;
    }
  | {
      kind: "task.completeOccurrence";
      taskId: string;
      projectId: string;
      occurrenceId: string;
      completedOnDate: string;
      forever?: boolean;
      expectedScheduleVersion?: number;
    }
  | {
      kind: "task.setLabels";
      taskId: string;
      projectId: string;
      addLabelIds?: string[];
      removeLabelIds?: string[];
    }
  | {
      kind: "task.move";
      taskId: string;
      fromProjectId: string;
      toProjectId: string;
      toGrantId: string;
      toSectionId?: string | null;
      attachmentConfirmation?: string;
    }
  | {
      kind: "task.delete";
      taskId: string;
      projectId: string;
    }
  | {
      kind: "view.setPreference";
      viewKey: string;
      layout: LayoutView;
      groupBy: GroupByOption;
      calendarSpan: CalendarSpan | null;
      boardGroupKey: string | null;
      tableColumns?: TableColumnKey[] | null;
    }
  | {
      kind: "focus.recordSession";
      sessionId: string;
      taskId: string;
      projectId: string;
      mode: FocusMode;
      startedAt: string;
      completedAt: string;
      durationSeconds: number;
      plannedSeconds: number | null;
    }
);

export interface WorkspaceReceipt {
  receipt: string;
  outcome: "applied" | "conflict";
  conflicts?: WorkspaceConflictField[];
}

export interface WorkspaceSnapshotPage {
  tasks: WorkspaceTask[];
  sections: WorkspaceSection[];
  labels: WorkspaceLabel[];
  more: boolean;
}

export interface WorkspaceConflictDraft {
  fields: WorkspaceConflictField[];
  deleted: boolean;
  localTitle?: string;
  localDescription?: string;
  localPriority?: Priority;
  localSectionId?: string | null;
  localParentId?: string | null;
  localCompleted?: boolean;
  localDueDate?: string | null;
  localDueTime?: string | null;
  localDueTz?: string | null;
  localRecurrence?: RecurrenceSpec | null;
  localDurationMinutes?: number | null;
  localDeadlineDate?: string | null;
  localReminders?: TaskReminder[];
  titleBaseVersion?: number;
  descriptionBaseVersion?: number;
  priorityBaseVersion?: number;
  sectionBaseVersion?: number;
  parentBaseVersion?: number;
  completedBaseVersion?: number;
  scheduleBaseVersion?: number;
  durationBaseVersion?: number;
  deadlineBaseVersion?: number;
  reminderBaseVersion?: number;
  completedVsReschedule?: boolean;
}

const CONTROL_PATTERN = /[\p{Cc}\u2028\u2029]/u;
const LONE_SURROGATE_PATTERN = /[\ud800-\udfff]/u;

export function validPlainName(value: unknown, maxLength: number): value is string {
  if (typeof value !== "string") return false;
  if (CONTROL_PATTERN.test(value) || LONE_SURROGATE_PATTERN.test(value)) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return false;
  return !SHARED_LINK_PATTERN.test(trimmed);
}

export function validDescription(value: unknown, allowLinks: boolean): value is string {
  if (typeof value !== "string") return false;
  if (value.length > MAX_DESCRIPTION_LENGTH) return false;
  if (value.includes("\0") || LONE_SURROGATE_PATTERN.test(value)) return false;
  if (!allowLinks && value.length > 0 && SHARED_LINK_PATTERN.test(value)) return false;
  return true;
}

export function validPriority(value: unknown): value is Priority {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function validLabelColor(value: unknown): value is LabelColor {
  return typeof value === "string" && (LABEL_COLORS as readonly string[]).includes(value);
}

const UUID_V4_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const LAYOUT_VIEWS = new Set<LayoutView>(["list", "board", "calendar", "table"]);
const GROUP_BY_OPTIONS = new Set<GroupByOption>(["section", "label", "priority"]);
const CALENDAR_SPANS = new Set<CalendarSpan>(["day", "week", "month"]);
const TABLE_COLUMN_KEY_SET = new Set<TableColumnKey>(TABLE_COLUMN_KEYS);

export function validTableColumns(value: unknown): value is TableColumnKey[] {
  if (!Array.isArray(value) || value.length > TABLE_COLUMN_KEYS.length) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !TABLE_COLUMN_KEY_SET.has(item as TableColumnKey)) {
      return false;
    }
    if (seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

export function validViewKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value === "today" || value === "upcoming" || value === "inbox") return true;
  if (value.startsWith("project:")) {
    return UUID_V4_PATTERN.test(value.slice("project:".length));
  }
  if (value.startsWith("label:")) {
    return UUID_V4_PATTERN.test(value.slice("label:".length));
  }
  return false;
}

export function validLayoutView(value: unknown): value is LayoutView {
  return typeof value === "string" && LAYOUT_VIEWS.has(value as LayoutView);
}

export function validGroupByOption(value: unknown): value is GroupByOption {
  return typeof value === "string" && GROUP_BY_OPTIONS.has(value as GroupByOption);
}

export function validCalendarSpan(value: unknown): value is CalendarSpan {
  return typeof value === "string" && CALENDAR_SPANS.has(value as CalendarSpan);
}

export function validBoardGroupKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > MAX_BOARD_GROUP_KEY_LENGTH) return false;
  if (CONTROL_PATTERN.test(value) || LONE_SURROGATE_PATTERN.test(value)) return false;
  return true;
}
