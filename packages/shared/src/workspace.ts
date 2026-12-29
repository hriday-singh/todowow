import { SHARED_LINK_PATTERN } from "./projects";
import type { RecurrenceSpec, TaskReminder, TaskScheduleInput } from "./schedule";
import type { Priority } from "./types";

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

export interface WorkspaceProjectGrant {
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
  id: string;
  projectId: string;
  sectionId: string | null;
  parentId: string | null;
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
    }
  | {
      kind: "task.delete";
      taskId: string;
      projectId: string;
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
