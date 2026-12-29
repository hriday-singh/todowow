import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { attachmentAudience } from "./attachments";
import {
  MAX_LABEL_NAME_LENGTH,
  MAX_PROJECT_DEPTH,
  MAX_PROJECT_NAME_LENGTH,
  MAX_SECTION_NAME_LENGTH,
  MAX_TASK_DEPTH,
  advanceOccurrence,
  computeReminderFireTimes,
  validBoardGroupKey,
  validCalendarSpan,
  validCivilDate,
  validDescription,
  validDurationMinutes,
  validFocusDurationSeconds,
  validFocusMode,
  validGroupByOption,
  validInboxText,
  validIsoTimestamp,
  validLabelColor,
  validLayoutView,
  validPlainName,
  validPriority,
  validPrivateUrls,
  validRecurrenceSpec,
  validSharedTitle,
  validTableColumns,
  validTaskReminders,
  validTimeZone,
  validViewKey,
  validWallTime,
  type InboxScope,
  type LabelColor,
  type Priority,
  type ProjectScope,
  type RecurrenceSpec,
  type TableColumnKey,
  type TaskReminder,
  type TaskScheduleInput,
  type VersionedField,
  type WorkspaceConflictField,
  type WorkspaceFocusSession,
  type WorkspaceLabel,
  type WorkspaceOperation,
  type WorkspaceProjectGrant,
  type WorkspaceProjectKind,
  type WorkspaceReceipt,
  type WorkspaceSection,
  type WorkspaceSnapshotPage,
  type WorkspaceTask,
  type WorkspaceViewPreference,
} from "@todowow/shared";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const pageSize = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]) {
  const keys = Object.keys(record);
  return keys.length === expected.length && expected.every(key => Object.hasOwn(record, key));
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: string[]) {
  const allowedSet = new Set(allowed);
  return Object.keys(record).every(key => allowedSet.has(key));
}

function isUuidList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isUuid);
}

function dedupe(values: string[]): string[] {
  return Array.from(new Set(values));
}

function isProjectScope(scope: InboxScope | ProjectScope): scope is ProjectScope {
  return "projectId" in scope && "grantId" in scope;
}

function isSharedProjectKind(kind: string): boolean {
  return kind === "restricted" || kind === "team";
}

function parseVersionedField<T>(
  raw: unknown,
  checkValue: (value: unknown) => value is T,
): VersionedField<T> {
  if (!isRecord(raw) || !hasExactKeys(raw, ["value", "baseVersion"])) {
    throw new Error("Invalid");
  }
  if (!isPositiveSafeInt(raw.baseVersion) || !checkValue(raw.value)) {
    throw new Error("Invalid");
  }
  return { value: raw.value, baseVersion: raw.baseVersion };
}

function isOccurrenceId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 120 && value.trim().length > 0;
}

function isMoveMode(value: unknown): value is "occurrence" | "rule" {
  return value === "occurrence" || value === "rule";
}

function validTaskScheduleInput(value: unknown): value is TaskScheduleInput {
  if (!isRecord(value)) return false;
  if (!hasOnlyKeys(value, ["dueDate", "dueTime", "dueTz", "recurrence", "occurrenceId", "moveMode"])) {
    return false;
  }
  if (
    !Object.hasOwn(value, "dueDate") ||
    !Object.hasOwn(value, "dueTime") ||
    !Object.hasOwn(value, "dueTz") ||
    !Object.hasOwn(value, "recurrence")
  ) {
    return false;
  }
  if (value.dueDate !== null && !validCivilDate(value.dueDate)) return false;
  if (value.dueTime !== null && !validWallTime(value.dueTime)) return false;
  if (value.dueTz !== null && !validTimeZone(value.dueTz)) return false;
  if (value.recurrence !== null && !validRecurrenceSpec(value.recurrence)) return false;
  if (Object.hasOwn(value, "occurrenceId") && value.occurrenceId !== null && !isOccurrenceId(value.occurrenceId)) {
    return false;
  }
  if (Object.hasOwn(value, "moveMode") && !isMoveMode(value.moveMode)) return false;
  if (value.dueDate === null && (value.dueTime !== null || value.recurrence !== null)) return false;
  return true;
}

function extractDayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

function parseStoredRecurrence(raw: unknown): RecurrenceSpec | null {
  if (raw === null || raw === undefined) return null;
  return JSON.parse(String(raw)) as RecurrenceSpec;
}

function parseStoredReminders(raw: unknown): TaskReminder[] {
  if (raw === null || raw === undefined) return [];
  return JSON.parse(String(raw)) as TaskReminder[];
}

function normalizeCreateRecurrence(spec: RecurrenceSpec, dueDate: string): RecurrenceSpec {
  const next: RecurrenceSpec = { ...spec };
  if (next.anchorDate === undefined) {
    next.anchorDate = dueDate;
    if ((next.frequency === "monthly" || next.frequency === "yearly") && next.anchorDay === undefined) {
      next.anchorDay = extractDayOfMonth(dueDate);
    }
  }
  return next;
}

function normalizeUpdateRecurrence(
  spec: RecurrenceSpec,
  dueDate: string,
  existingRecurrence: RecurrenceSpec | null,
  moveMode: "occurrence" | "rule" | undefined,
): RecurrenceSpec {
  const next: RecurrenceSpec = { ...spec };
  if (moveMode === "occurrence" && existingRecurrence && existingRecurrence.anchorDate !== undefined) {
    next.anchorDate = existingRecurrence.anchorDate;
    if (existingRecurrence.anchorDay !== undefined) {
      next.anchorDay = existingRecurrence.anchorDay;
    } else if (next.frequency === "monthly" || next.frequency === "yearly") {
      next.anchorDay = extractDayOfMonth(existingRecurrence.anchorDate);
    }
    return next;
  }
  next.anchorDate = dueDate;
  if (next.frequency === "monthly" || next.frequency === "yearly") {
    next.anchorDay = extractDayOfMonth(dueDate);
  }
  return next;
}

function canonicalRecurrenceKey(spec: RecurrenceSpec | null): string | null {
  if (!spec) return null;
  return JSON.stringify({
    frequency: spec.frequency,
    mode: spec.mode,
    interval: spec.interval,
    daysOfWeek: spec.daysOfWeek ? [...spec.daysOfWeek].sort((a, b) => a - b) : null,
    anchorDay: spec.anchorDay ?? null,
    anchorDate: spec.anchorDate ?? null,
    untilDate: spec.untilDate ?? null,
  });
}

function canonicalRemindersKey(reminders: TaskReminder[]): string {
  return JSON.stringify(
    reminders.map(rem =>
      rem.kind === "relative"
        ? { id: rem.id, kind: rem.kind, offsetMinutes: rem.offsetMinutes }
        : { id: rem.id, kind: rem.kind, date: rem.date, time: rem.time, timeZone: rem.timeZone ?? null },
    ),
  );
}

function cancelActiveReminderInstances(db: DatabaseSync, taskId: string, now: string) {
  db.prepare(`
    UPDATE task_reminder_instances
    SET status = 'cancelled', updated_at = ?
    WHERE task_id = ? AND status IN ('scheduled', 'paused')
  `).run(now, taskId);
}

function pauseScheduledReminderInstances(db: DatabaseSync, taskId: string, now: string) {
  db.prepare(`
    UPDATE task_reminder_instances
    SET status = 'paused', updated_at = ?
    WHERE task_id = ? AND status = 'scheduled'
  `).run(now, taskId);
}

function rebuildReminderInstances(
  db: DatabaseSync,
  taskId: string,
  occurrenceId: string | null,
  scheduleVersion: number,
  dueDate: string | null,
  dueTime: string | null,
  dueTz: string | null,
  reminders: TaskReminder[],
  paused: boolean,
  now: string,
) {
  cancelActiveReminderInstances(db, taskId, now);
  if (reminders.length === 0) return;
  const instances = computeReminderFireTimes(dueDate, dueTime, dueTz, reminders, "UTC");
  if (instances.length === 0) return;
  const status = paused ? "paused" : "scheduled";
  const insert = db.prepare(`
    INSERT INTO task_reminder_instances (
      id, task_id, reminder_id, occurrence_id, schedule_version, fire_at_iso, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const inst of instances) {
    insert.run(
      randomUUID(),
      taskId,
      inst.reminderId,
      occurrenceId,
      scheduleVersion,
      inst.fireAtIso,
      status,
      now,
      now,
    );
  }
}

function parseOperation(input: unknown): WorkspaceOperation {
  if (!isRecord(input) || !Object.hasOwn(input, "id") || !Object.hasOwn(input, "kind")) {
    throw new Error("Invalid");
  }
  const { id, kind } = input;
  if (!isUuid(id) || typeof kind !== "string") throw new Error("Invalid");

  switch (kind) {
    case "project.create": {
      if (!hasOnlyKeys(input, ["id", "kind", "projectId", "grantId", "name", "parentId", "description"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "grantId") ||
          !Object.hasOwn(input, "name") || !Object.hasOwn(input, "parentId")) {
        throw new Error("Invalid");
      }
      const { projectId, grantId, name, parentId } = input;
      if (!isUuid(projectId) || !isUuid(grantId) || !validPlainName(name, MAX_PROJECT_NAME_LENGTH)) {
        throw new Error("Invalid");
      }
      if (parentId !== null && !isUuid(parentId)) throw new Error("Invalid");
      const op: Extract<WorkspaceOperation, { kind: "project.create" }> = {
        id,
        kind,
        projectId,
        grantId,
        name: name.trim(),
        parentId,
      };
      if (Object.hasOwn(input, "description")) {
        if (!validDescription(input.description, true)) throw new Error("Invalid");
        op.description = input.description;
      }
      return op;
    }

    case "project.update": {
      if (!hasOnlyKeys(input, ["id", "kind", "projectId", "baseVersion", "name", "description", "parentId", "archived"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "baseVersion")) {
        throw new Error("Invalid");
      }
      const { projectId, baseVersion } = input;
      if (!isUuid(projectId) || !isPositiveSafeInt(baseVersion)) throw new Error("Invalid");
      const op: Extract<WorkspaceOperation, { kind: "project.update" }> = {
        id,
        kind,
        projectId,
        baseVersion,
      };
      let changed = false;
      if (Object.hasOwn(input, "name")) {
        if (!validPlainName(input.name, MAX_PROJECT_NAME_LENGTH)) throw new Error("Invalid");
        op.name = input.name.trim();
        changed = true;
      }
      if (Object.hasOwn(input, "description")) {
        if (!validDescription(input.description, true)) throw new Error("Invalid");
        op.description = input.description;
        changed = true;
      }
      if (Object.hasOwn(input, "parentId")) {
        if (input.parentId !== null && !isUuid(input.parentId)) throw new Error("Invalid");
        op.parentId = input.parentId;
        changed = true;
      }
      if (Object.hasOwn(input, "archived")) {
        if (typeof input.archived !== "boolean") throw new Error("Invalid");
        op.archived = input.archived;
        changed = true;
      }
      if (!changed) throw new Error("Invalid");
      return op;
    }

    case "section.create": {
      if (!hasOnlyKeys(input, ["id", "kind", "sectionId", "projectId", "name", "description"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "sectionId") || !Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "name")) {
        throw new Error("Invalid");
      }
      const { sectionId, projectId, name } = input;
      if (!isUuid(sectionId) || !isUuid(projectId) || !validPlainName(name, MAX_SECTION_NAME_LENGTH)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "section.create" }> = {
        id,
        kind,
        sectionId,
        projectId,
        name: name.trim(),
      };
      if (Object.hasOwn(input, "description")) {
        if (!validDescription(input.description, true)) throw new Error("Invalid");
        op.description = input.description;
      }
      return op;
    }

    case "section.update": {
      if (!hasOnlyKeys(input, [
        "id", "kind", "sectionId", "projectId", "baseVersion",
        "name", "description", "collapsed", "archived", "sortOrder",
      ])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "sectionId") || !Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "baseVersion")) {
        throw new Error("Invalid");
      }
      const { sectionId, projectId, baseVersion } = input;
      if (!isUuid(sectionId) || !isUuid(projectId) || !isPositiveSafeInt(baseVersion)) throw new Error("Invalid");
      const op: Extract<WorkspaceOperation, { kind: "section.update" }> = {
        id,
        kind,
        sectionId,
        projectId,
        baseVersion,
      };
      let changed = false;
      if (Object.hasOwn(input, "name")) {
        if (!validPlainName(input.name, MAX_SECTION_NAME_LENGTH)) throw new Error("Invalid");
        op.name = input.name.trim();
        changed = true;
      }
      if (Object.hasOwn(input, "description")) {
        if (!validDescription(input.description, true)) throw new Error("Invalid");
        op.description = input.description;
        changed = true;
      }
      if (Object.hasOwn(input, "collapsed")) {
        if (typeof input.collapsed !== "boolean") throw new Error("Invalid");
        op.collapsed = input.collapsed;
        changed = true;
      }
      if (Object.hasOwn(input, "archived")) {
        if (typeof input.archived !== "boolean") throw new Error("Invalid");
        op.archived = input.archived;
        changed = true;
      }
      if (Object.hasOwn(input, "sortOrder")) {
        if (!isSafeInt(input.sortOrder)) throw new Error("Invalid");
        op.sortOrder = input.sortOrder;
        changed = true;
      }
      if (!changed) throw new Error("Invalid");
      return op;
    }

    case "label.create": {
      if (!hasOnlyKeys(input, ["id", "kind", "labelId", "projectId", "name", "color"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "labelId") || !Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "name")) {
        throw new Error("Invalid");
      }
      const { labelId, projectId, name } = input;
      if (!isUuid(labelId) || (projectId !== null && !isUuid(projectId)) || !validPlainName(name, MAX_LABEL_NAME_LENGTH)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "label.create" }> = {
        id,
        kind,
        labelId,
        projectId,
        name: name.trim(),
      };
      if (Object.hasOwn(input, "color")) {
        if (!validLabelColor(input.color)) throw new Error("Invalid");
        op.color = input.color;
      }
      return op;
    }

    case "label.update": {
      if (!hasOnlyKeys(input, ["id", "kind", "labelId", "name", "color", "archived"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "labelId") || !isUuid(input.labelId)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "label.update" }> = {
        id,
        kind,
        labelId: input.labelId,
      };
      let changed = false;
      if (Object.hasOwn(input, "name")) {
        if (!validPlainName(input.name, MAX_LABEL_NAME_LENGTH)) throw new Error("Invalid");
        op.name = input.name.trim();
        changed = true;
      }
      if (Object.hasOwn(input, "color")) {
        if (!validLabelColor(input.color)) throw new Error("Invalid");
        op.color = input.color;
        changed = true;
      }
      if (Object.hasOwn(input, "archived")) {
        if (typeof input.archived !== "boolean") throw new Error("Invalid");
        op.archived = input.archived;
        changed = true;
      }
      if (!changed) throw new Error("Invalid");
      return op;
    }

    case "task.create": {
      if (!hasOnlyKeys(input, [
        "id", "kind", "taskId", "projectId", "sectionId", "parentId",
        "title", "description", "priority", "labelIds", "privateUrls",
        "dueDate", "dueTime", "dueTz", "durationMinutes", "deadlineDate",
        "recurrence", "reminders",
      ])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "taskId") || !Object.hasOwn(input, "projectId") || !Object.hasOwn(input, "title")) {
        throw new Error("Invalid");
      }
      const { taskId, projectId, title } = input;
      if (!isUuid(taskId) || !isUuid(projectId) || !validInboxText(title)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "task.create" }> = {
        id,
        kind,
        taskId,
        projectId,
        title,
      };
      if (Object.hasOwn(input, "sectionId")) {
        if (input.sectionId !== null && !isUuid(input.sectionId)) throw new Error("Invalid");
        op.sectionId = input.sectionId;
      }
      if (Object.hasOwn(input, "parentId")) {
        if (input.parentId !== null && !isUuid(input.parentId)) throw new Error("Invalid");
        op.parentId = input.parentId;
      }
      if (Object.hasOwn(input, "description")) {
        if (!validDescription(input.description, true)) throw new Error("Invalid");
        op.description = input.description;
      }
      if (Object.hasOwn(input, "priority")) {
        if (!validPriority(input.priority)) throw new Error("Invalid");
        op.priority = input.priority;
      }
      if (Object.hasOwn(input, "labelIds")) {
        if (!isUuidList(input.labelIds)) throw new Error("Invalid");
        op.labelIds = input.labelIds;
      }
      if (Object.hasOwn(input, "privateUrls")) {
        if (!validPrivateUrls(input.privateUrls, title)) throw new Error("Invalid");
        op.privateUrls = input.privateUrls;
      }
      if (Object.hasOwn(input, "dueDate")) {
        if (input.dueDate !== null && !validCivilDate(input.dueDate)) throw new Error("Invalid");
        op.dueDate = input.dueDate;
      }
      if (Object.hasOwn(input, "dueTime")) {
        if (input.dueTime !== null && !validWallTime(input.dueTime)) throw new Error("Invalid");
        op.dueTime = input.dueTime;
      }
      if (Object.hasOwn(input, "dueTz")) {
        if (input.dueTz !== null && !validTimeZone(input.dueTz)) throw new Error("Invalid");
        op.dueTz = input.dueTz;
      }
      if (Object.hasOwn(input, "durationMinutes")) {
        if (input.durationMinutes !== null && !validDurationMinutes(input.durationMinutes)) {
          throw new Error("Invalid");
        }
        op.durationMinutes = input.durationMinutes;
      }
      if (Object.hasOwn(input, "deadlineDate")) {
        if (input.deadlineDate !== null && !validCivilDate(input.deadlineDate)) throw new Error("Invalid");
        op.deadlineDate = input.deadlineDate;
      }
      if (Object.hasOwn(input, "recurrence")) {
        if (input.recurrence !== null && !validRecurrenceSpec(input.recurrence)) throw new Error("Invalid");
        op.recurrence = input.recurrence;
      }
      if (Object.hasOwn(input, "reminders")) {
        if (!validTaskReminders(input.reminders)) throw new Error("Invalid");
        op.reminders = input.reminders;
      }
      const effectiveDueDate = op.dueDate ?? null;
      if (effectiveDueDate === null) {
        if (op.dueTime !== undefined && op.dueTime !== null) throw new Error("Invalid");
        if (op.recurrence !== undefined && op.recurrence !== null) throw new Error("Invalid");
      }
      return op;
    }

    case "task.update": {
      if (!hasOnlyKeys(input, [
        "id", "kind", "taskId", "projectId",
        "title", "description", "priority", "sectionId", "parentId", "completed",
        "schedule", "durationMinutes", "deadlineDate", "reminders",
        "expectedScheduleVersion", "expectedCompletedVersion", "clearRemindersPaused",
      ])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "taskId") || !Object.hasOwn(input, "projectId")) {
        throw new Error("Invalid");
      }
      const { taskId, projectId } = input;
      if (!isUuid(taskId) || !isUuid(projectId)) throw new Error("Invalid");
      const op: Extract<WorkspaceOperation, { kind: "task.update" }> = {
        id,
        kind,
        taskId,
        projectId,
      };
      let changed = false;
      if (Object.hasOwn(input, "title")) {
        op.title = parseVersionedField(input.title, validInboxText);
        changed = true;
      }
      if (Object.hasOwn(input, "description")) {
        op.description = parseVersionedField(
          input.description,
          (value): value is string => validDescription(value, true),
        );
        changed = true;
      }
      if (Object.hasOwn(input, "priority")) {
        op.priority = parseVersionedField(input.priority, validPriority);
        changed = true;
      }
      if (Object.hasOwn(input, "sectionId")) {
        op.sectionId = parseVersionedField(
          input.sectionId,
          (value): value is string | null => value === null || isUuid(value),
        );
        changed = true;
      }
      if (Object.hasOwn(input, "parentId")) {
        op.parentId = parseVersionedField(
          input.parentId,
          (value): value is string | null => value === null || isUuid(value),
        );
        changed = true;
      }
      if (Object.hasOwn(input, "completed")) {
        op.completed = parseVersionedField(
          input.completed,
          (value): value is boolean => typeof value === "boolean",
        );
        changed = true;
      }
      if (Object.hasOwn(input, "schedule")) {
        op.schedule = parseVersionedField(input.schedule, validTaskScheduleInput);
        changed = true;
      }
      if (Object.hasOwn(input, "durationMinutes")) {
        op.durationMinutes = parseVersionedField(
          input.durationMinutes,
          (value): value is number | null => value === null || validDurationMinutes(value),
        );
        changed = true;
      }
      if (Object.hasOwn(input, "deadlineDate")) {
        op.deadlineDate = parseVersionedField(
          input.deadlineDate,
          (value): value is string | null => value === null || validCivilDate(value),
        );
        changed = true;
      }
      if (Object.hasOwn(input, "reminders")) {
        op.reminders = parseVersionedField(input.reminders, validTaskReminders);
        changed = true;
      }
      if (Object.hasOwn(input, "expectedScheduleVersion")) {
        if (!isPositiveSafeInt(input.expectedScheduleVersion)) throw new Error("Invalid");
        op.expectedScheduleVersion = input.expectedScheduleVersion;
      }
      if (Object.hasOwn(input, "expectedCompletedVersion")) {
        if (!isPositiveSafeInt(input.expectedCompletedVersion)) throw new Error("Invalid");
        op.expectedCompletedVersion = input.expectedCompletedVersion;
      }
      if (Object.hasOwn(input, "clearRemindersPaused")) {
        if (typeof input.clearRemindersPaused !== "boolean") throw new Error("Invalid");
        op.clearRemindersPaused = input.clearRemindersPaused;
        if (input.clearRemindersPaused) changed = true;
      }
      if (!changed) throw new Error("Invalid");
      return op;
    }

    case "task.completeOccurrence": {
      if (!hasOnlyKeys(input, [
        "id", "kind", "taskId", "projectId", "occurrenceId",
        "completedOnDate", "forever", "expectedScheduleVersion",
      ])) {
        throw new Error("Invalid");
      }
      if (
        !Object.hasOwn(input, "taskId") ||
        !Object.hasOwn(input, "projectId") ||
        !Object.hasOwn(input, "occurrenceId") ||
        !Object.hasOwn(input, "completedOnDate")
      ) {
        throw new Error("Invalid");
      }
      const { taskId, projectId, occurrenceId, completedOnDate } = input;
      if (!isUuid(taskId) || !isUuid(projectId) || !isOccurrenceId(occurrenceId) || !validCivilDate(completedOnDate)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "task.completeOccurrence" }> = {
        id,
        kind,
        taskId,
        projectId,
        occurrenceId,
        completedOnDate,
      };
      if (Object.hasOwn(input, "forever")) {
        if (typeof input.forever !== "boolean") throw new Error("Invalid");
        op.forever = input.forever;
      }
      if (Object.hasOwn(input, "expectedScheduleVersion")) {
        if (!isPositiveSafeInt(input.expectedScheduleVersion)) throw new Error("Invalid");
        op.expectedScheduleVersion = input.expectedScheduleVersion;
      }
      return op;
    }

    case "task.setLabels": {
      if (!hasOnlyKeys(input, ["id", "kind", "taskId", "projectId", "addLabelIds", "removeLabelIds"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "taskId") || !Object.hasOwn(input, "projectId")) {
        throw new Error("Invalid");
      }
      const { taskId, projectId } = input;
      if (!isUuid(taskId) || !isUuid(projectId)) throw new Error("Invalid");
      const op: Extract<WorkspaceOperation, { kind: "task.setLabels" }> = {
        id,
        kind,
        taskId,
        projectId,
      };
      if (Object.hasOwn(input, "addLabelIds")) {
        if (!isUuidList(input.addLabelIds)) throw new Error("Invalid");
        op.addLabelIds = input.addLabelIds;
      }
      if (Object.hasOwn(input, "removeLabelIds")) {
        if (!isUuidList(input.removeLabelIds)) throw new Error("Invalid");
        op.removeLabelIds = input.removeLabelIds;
      }
      return op;
    }

    case "task.move": {
      if (!hasOnlyKeys(input, ["id", "kind", "taskId", "fromProjectId", "toProjectId", "toGrantId", "toSectionId", "attachmentConfirmation"])) {
        throw new Error("Invalid");
      }
      if (!Object.hasOwn(input, "taskId") || !Object.hasOwn(input, "fromProjectId") ||
          !Object.hasOwn(input, "toProjectId") || !Object.hasOwn(input, "toGrantId")) {
        throw new Error("Invalid");
      }
      const { taskId, fromProjectId, toProjectId, toGrantId } = input;
      if (!isUuid(taskId) || !isUuid(fromProjectId) || !isUuid(toProjectId) || !isUuid(toGrantId)) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "task.move" }> = {
        id,
        kind,
        taskId,
        fromProjectId,
        toProjectId,
        toGrantId,
      };
      if (Object.hasOwn(input, "attachmentConfirmation")) {
        const token = input.attachmentConfirmation;
        if (typeof token !== "string" || !token || token.length > 256) throw new Error("Invalid");
        op.attachmentConfirmation = token;
      }
      if (Object.hasOwn(input, "toSectionId")) {
        if (input.toSectionId !== null && !isUuid(input.toSectionId)) throw new Error("Invalid");
        op.toSectionId = input.toSectionId;
      }
      return op;
    }

    case "task.delete": {
      if (!hasExactKeys(input, ["id", "kind", "taskId", "projectId"])) {
        throw new Error("Invalid");
      }
      if (!isUuid(input.taskId) || !isUuid(input.projectId)) throw new Error("Invalid");
      return { id, kind, taskId: input.taskId, projectId: input.projectId };
    }

    case "view.setPreference": {
      if (!hasOnlyKeys(input, ["id", "kind", "viewKey", "layout", "groupBy", "calendarSpan", "boardGroupKey", "tableColumns"])) {
        throw new Error("Invalid");
      }
      if (
        !Object.hasOwn(input, "viewKey") ||
        !Object.hasOwn(input, "layout") ||
        !Object.hasOwn(input, "groupBy") ||
        !Object.hasOwn(input, "calendarSpan") ||
        !Object.hasOwn(input, "boardGroupKey")
      ) {
        throw new Error("Invalid");
      }
      if (
        !validViewKey(input.viewKey) ||
        !validLayoutView(input.layout) ||
        !validGroupByOption(input.groupBy) ||
        !(input.calendarSpan === null || validCalendarSpan(input.calendarSpan)) ||
        !(input.boardGroupKey === null || validBoardGroupKey(input.boardGroupKey))
      ) {
        throw new Error("Invalid");
      }
      const op: Extract<WorkspaceOperation, { kind: "view.setPreference" }> = {
        id,
        kind,
        viewKey: input.viewKey,
        layout: input.layout,
        groupBy: input.groupBy,
        calendarSpan: input.calendarSpan,
        boardGroupKey: input.boardGroupKey,
      };
      if (Object.hasOwn(input, "tableColumns")) {
        if (input.tableColumns !== null && !validTableColumns(input.tableColumns)) {
          throw new Error("Invalid");
        }
        op.tableColumns = input.tableColumns === null ? null : [...input.tableColumns];
      }
      return op;
    }

    case "focus.recordSession": {
      if (!hasExactKeys(input, [
        "id", "kind", "sessionId", "taskId", "projectId", "mode",
        "startedAt", "completedAt", "durationSeconds", "plannedSeconds",
      ])) {
        throw new Error("Invalid");
      }
      if (!isUuid(input.sessionId) || !isUuid(input.taskId) || !isUuid(input.projectId)) {
        throw new Error("Invalid");
      }
      if (!validFocusMode(input.mode)) {
        throw new Error("Invalid");
      }
      if (
        !validIsoTimestamp(input.startedAt) ||
        !validIsoTimestamp(input.completedAt) ||
        Date.parse(input.startedAt) > Date.parse(input.completedAt)
      ) {
        throw new Error("Invalid");
      }
      if (!validFocusDurationSeconds(input.durationSeconds)) {
        throw new Error("Invalid");
      }
      if (input.mode === "countdown") {
        if (!validFocusDurationSeconds(input.plannedSeconds)) {
          throw new Error("Invalid");
        }
      } else if (input.plannedSeconds !== null) {
        throw new Error("Invalid");
      }
      return {
        id,
        kind,
        sessionId: input.sessionId,
        taskId: input.taskId,
        projectId: input.projectId,
        mode: input.mode,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        durationSeconds: input.durationSeconds,
        plannedSeconds: input.plannedSeconds,
      };
    }

    default:
      throw new Error("Invalid");
  }
}

export function checkInboxScope(db: DatabaseSync, actor: string, scope: InboxScope) {
  if (!actor || scope.ownerId !== actor) throw new Error("Session");
  const row = db.prepare("SELECT generation FROM sync_state WHERE singleton = 1").get();
  if (!row || String(row.generation) !== scope.generation) throw new Error("Generation");
}

export function checkGrant(db: DatabaseSync, actor: string, projectId: string, grantId: string, write = false) {
  const grant = db.prepare(
    "SELECT grant_id, role FROM project_grants WHERE user_id = ? AND project_id = ?"
  ).get(actor, projectId);
  if (!grant || String(grant.grant_id) !== grantId) throw new Error("Forbidden");
  if (write && grant.role !== "editor") throw new Error("ReadOnly");
}

function checkProjectScope(db: DatabaseSync, actor: string, scope: ProjectScope) {
  checkInboxScope(db, actor, scope);
  checkGrant(db, actor, scope.projectId, scope.grantId);
}

function ensureInboxProjectInternal(db: DatabaseSync, actor: string): { projectId: string; grantId: string } {
  if (!actor) throw new Error("Session");
  const existing = db.prepare(`
    SELECT p.id, g.grant_id
    FROM projects p
    LEFT JOIN project_grants g ON g.project_id = p.id AND g.user_id = p.owner_id
    WHERE p.owner_id = ? AND p.kind = 'inbox'
  `).get(actor);

  let projectId: string;
  let grantId: string;
  if (existing) {
    projectId = String(existing.id);
    if (existing.grant_id) {
      grantId = String(existing.grant_id);
    } else {
      grantId = randomUUID();
      db.prepare(
        "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)"
      ).run(projectId, actor, grantId);
    }
  } else {
    projectId = randomUUID();
    grantId = randomUUID();
    db.prepare(`
      INSERT INTO projects (id, name, owner_id, kind, parent_id, description, sort_order, archived, version)
      VALUES (?, 'Inbox', ?, 'inbox', NULL, '', 0, 0, 1)
    `).run(projectId, actor);
    db.prepare(
      "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)"
    ).run(projectId, actor, grantId);
  }

  db.prepare(`
    INSERT OR IGNORE INTO tasks (id, project_id, created_by, title, completed)
    SELECT it.id, ?, it.owner_id, it.body, it.completed
    FROM inbox_tasks it
    WHERE it.owner_id = ?
  `).run(projectId, actor);

  db.prepare(`
    INSERT OR IGNORE INTO task_private_links (owner_id, task_id, urls)
    SELECT ipl.owner_id, ipl.task_id, ipl.urls
    FROM inbox_private_links ipl
    JOIN tasks t ON t.id = ipl.task_id AND t.created_by = ipl.owner_id
    WHERE ipl.owner_id = ?
  `).run(actor);

  return { projectId, grantId };
}

export function ensureInboxProject(
  db: DatabaseSync,
  actor: string,
): { projectId: string; grantId: string } {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = ensureInboxProjectInternal(db, actor);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function mapLabel(row: Record<string, unknown>): WorkspaceLabel {
  return {
    id: String(row.id),
    name: String(row.name),
    color: String(row.color) as LabelColor,
    projectId: row.project_id === null ? null : String(row.project_id),
    archived: row.archived === 1,
  };
}

function mapSection(row: Record<string, unknown>): WorkspaceSection {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    name: String(row.name),
    description: String(row.description),
    sortOrder: Number(row.sort_order),
    collapsed: row.collapsed === 1,
    archived: row.archived === 1,
    version: Number(row.version),
  };
}

export function listWorkspaceGrants(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope,
  after: string | null,
): { projects: WorkspaceProjectGrant[]; more: boolean } {
  db.exec("BEGIN IMMEDIATE");
  try {
    checkInboxScope(db, actor, scope);
    ensureInboxProjectInternal(db, actor);
    const rows = db.prepare(`
      SELECT
        g.project_id,
        g.grant_id, g.role,
        p.name,
        p.kind,
        p.owner_id,
        p.parent_id,
        p.description,
        p.sort_order,
        p.archived,
        p.version,
        (
          SELECT COUNT(*)
          FROM tasks t
          WHERE t.project_id = p.id AND t.deleted = 0 AND t.completed = 0
        ) AS open_task_count
      FROM project_grants g
      JOIN projects p ON p.id = g.project_id
      WHERE g.user_id = ? AND g.project_id > ?
      ORDER BY g.project_id ASC
      LIMIT ?
    `).all(actor, after ?? "", pageSize + 1);
    db.exec("COMMIT");
    const page = rows.slice(0, pageSize);
    return {
      projects: page.map(row => ({
        projectId: String(row.project_id),
        grantId: String(row.grant_id),
        role: row.role === "viewer" ? "viewer" : "editor",
        name: String(row.name),
        kind: String(row.kind) as WorkspaceProjectKind,
        ownerId: String(row.owner_id),
        parentId: row.owner_id !== actor || row.parent_id === null ? null : String(row.parent_id),
        description: String(row.description),
        sortOrder: Number(row.sort_order),
        archived: row.archived === 1,
        version: Number(row.version),
        openTaskCount: Number(row.open_task_count),
      })),
      more: rows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listPersonalLabels(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope,
): { labels: WorkspaceLabel[] } {
  db.exec("BEGIN");
  try {
    checkInboxScope(db, actor, scope);
    const rows = db.prepare(`
      SELECT id, name, color, project_id, archived
      FROM labels
      WHERE owner_id = ? AND project_id IS NULL
      ORDER BY lower(name), id
    `).all(actor) as Array<Record<string, unknown>>;
    db.exec("COMMIT");
    return { labels: rows.map(mapLabel) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function hasViewKeyAccess(db: DatabaseSync, actor: string, viewKey: string): boolean {
  if (viewKey === "today" || viewKey === "upcoming" || viewKey === "inbox") {
    return true;
  }
  if (viewKey.startsWith("project:")) {
    const projectId = viewKey.slice("project:".length);
    const row = db.prepare(
      "SELECT 1 FROM project_grants WHERE user_id = ? AND project_id = ?"
    ).get(actor, projectId);
    return !!row;
  }
  if (viewKey.startsWith("label:")) {
    const labelId = viewKey.slice("label:".length);
    const row = db.prepare(`
      SELECT 1
      FROM labels l
      WHERE l.id = ?
        AND (
          (l.project_id IS NULL AND l.owner_id = ?)
          OR (
            l.project_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM project_grants g
              WHERE g.user_id = ? AND g.project_id = l.project_id
            )
          )
        )
    `).get(labelId, actor, actor);
    return !!row;
  }
  return false;
}

function checkViewKeyAccess(db: DatabaseSync, actor: string, viewKey: string) {
  if (!hasViewKeyAccess(db, actor, viewKey)) {
    throw new Error("Forbidden");
  }
}

export function listViewPreferences(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope,
): { preferences: WorkspaceViewPreference[] } {
  db.exec("BEGIN");
  try {
    checkInboxScope(db, actor, scope);
    const rows = db.prepare(`
      SELECT view_key, layout, group_by, calendar_span, board_group_key, table_columns_json
      FROM user_view_preferences
      WHERE user_id = ?
      ORDER BY view_key ASC
    `).all(actor) as Array<Record<string, unknown>>;

    const preferences: WorkspaceViewPreference[] = [];
    for (const row of rows) {
      const viewKey = String(row.view_key);
      if (!hasViewKeyAccess(db, actor, viewKey)) continue;
      const pref: WorkspaceViewPreference = {
        viewKey,
        layout: String(row.layout) as WorkspaceViewPreference["layout"],
        groupBy: String(row.group_by) as WorkspaceViewPreference["groupBy"],
        calendarSpan: row.calendar_span === null
          ? null
          : (String(row.calendar_span) as WorkspaceViewPreference["calendarSpan"]),
        boardGroupKey: row.board_group_key === null ? null : String(row.board_group_key),
      };
      if (row.table_columns_json !== null && row.table_columns_json !== undefined) {
        pref.tableColumns = JSON.parse(String(row.table_columns_json)) as TableColumnKey[];
      }
      preferences.push(pref);
    }

    db.exec("COMMIT");
    return { preferences };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listFocusSessions(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope,
  after: string | null,
): { sessions: WorkspaceFocusSession[]; more: boolean } {
  db.exec("BEGIN");
  try {
    checkInboxScope(db, actor, scope);
    const rows = db.prepare(`
      SELECT
        fs.id,
        fs.task_id,
        fs.project_id,
        fs.mode,
        fs.started_at,
        fs.completed_at,
        fs.duration_seconds,
        fs.planned_seconds,
        CASE
          WHEN fs.task_id IS NOT NULL
            AND fs.project_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM project_grants g
              WHERE g.user_id = fs.owner_id AND g.project_id = fs.project_id
            )
            AND EXISTS (
              SELECT 1 FROM tasks t
              WHERE t.id = fs.task_id AND t.project_id = fs.project_id
            )
          THEN 1
          ELSE 0
        END AS has_access
      FROM focus_sessions fs
      WHERE fs.owner_id = ? AND fs.id > ?
      ORDER BY fs.id ASC
      LIMIT ?
    `).all(actor, after ?? "", pageSize + 1) as Array<Record<string, unknown>>;

    db.exec("COMMIT");
    const page = rows.slice(0, pageSize);
    return {
      sessions: page.map(row => {
        const hasAccess = Number(row.has_access) === 1 && row.task_id !== null && row.project_id !== null;
        return {
          id: String(row.id),
          taskId: hasAccess ? String(row.task_id) : null,
          projectId: hasAccess ? String(row.project_id) : null,
          mode: String(row.mode) as WorkspaceFocusSession["mode"],
          startedAt: String(row.started_at),
          completedAt: String(row.completed_at),
          durationSeconds: Number(row.duration_seconds),
          plannedSeconds: row.planned_seconds === null ? null : Number(row.planned_seconds),
        };
      }),
      more: rows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listProjectSnapshot(
  db: DatabaseSync,
  actor: string,
  scope: ProjectScope,
  after: string | null,
): WorkspaceSnapshotPage {
  db.exec("BEGIN");
  try {
    checkProjectScope(db, actor, scope);
    const owner = db.prepare("SELECT owner_id FROM projects WHERE id = ?").get(scope.projectId)?.owner_id === actor;
    const taskRows = db.prepare(`
      SELECT
        id, project_id, section_id, parent_id, parent_version, sort_order,
        title, title_version, description, description_version,
        priority, priority_version, section_version,
        completed, completed_version, completed_at,
        due_date, due_time, due_tz, duration_minutes, deadline_date,
        recurrence_json, occurrence_id,
        schedule_version, duration_version, deadline_version,
        reminders_json, reminder_version, reminders_paused,
        deleted
      FROM tasks
      WHERE project_id = ? AND id > ? AND (deleted = 0 OR ? = 1)
      ORDER BY id ASC
      LIMIT ?
    `).all(scope.projectId, after ?? "", Number(owner), pageSize + 1);

    const page = taskRows.slice(0, pageSize);
    const taskIds = page.map(row => String(row.id));
    const labelsByTask = new Map<string, string[]>();
    const linksByTask = new Map<string, string[]>();

    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => "?").join(", ");
      const labelRows = db.prepare(`
        SELECT tl.task_id, tl.label_id
        FROM task_labels tl
        JOIN labels l ON l.id = tl.label_id
        WHERE tl.task_id IN (${placeholders})
          AND ((l.project_id IS NULL AND l.owner_id = ?) OR l.project_id = ?)
        ORDER BY lower(l.name), l.id
      `).all(...taskIds, actor, scope.projectId);

      for (const row of labelRows) {
        const tid = String(row.task_id);
        const list = labelsByTask.get(tid);
        if (list) list.push(String(row.label_id));
        else labelsByTask.set(tid, [String(row.label_id)]);
      }

      const linkRows = db.prepare(`
        SELECT task_id, urls
        FROM task_private_links
        WHERE owner_id = ? AND task_id IN (${placeholders})
      `).all(actor, ...taskIds);

      for (const row of linkRows) {
        linksByTask.set(String(row.task_id), JSON.parse(String(row.urls)) as string[]);
      }
    }

    const tasks: WorkspaceTask[] = page.map(row => {
      const id = String(row.id);
      const task: WorkspaceTask = {
        id,
        projectId: String(row.project_id),
        sectionId: row.section_id === null ? null : String(row.section_id),
        parentId: row.parent_id === null ? null : String(row.parent_id),
        parentVersion: Number(row.parent_version),
        sortOrder: Number(row.sort_order),
        title: String(row.title),
        titleVersion: Number(row.title_version),
        description: String(row.description),
        descriptionVersion: Number(row.description_version),
        priority: Number(row.priority) as Priority,
        priorityVersion: Number(row.priority_version),
        sectionVersion: Number(row.section_version),
        completed: row.completed === 1,
        completedVersion: Number(row.completed_version),
        completedAt: row.completed_at === null ? null : String(row.completed_at),
        dueDate: row.due_date === null ? null : String(row.due_date),
        dueTime: row.due_time === null ? null : String(row.due_time),
        dueTz: row.due_tz === null ? null : String(row.due_tz),
        durationMinutes: row.duration_minutes === null ? null : Number(row.duration_minutes),
        deadlineDate: row.deadline_date === null ? null : String(row.deadline_date),
        recurrence: parseStoredRecurrence(row.recurrence_json),
        occurrenceId: row.occurrence_id === null ? null : String(row.occurrence_id),
        scheduleVersion: Number(row.schedule_version),
        durationVersion: Number(row.duration_version),
        deadlineVersion: Number(row.deadline_version),
        reminders: parseStoredReminders(row.reminders_json),
        reminderVersion: Number(row.reminder_version),
        remindersPaused: row.reminders_paused === 1,
        deleted: row.deleted === 1,
        labelIds: labelsByTask.get(id) ?? [],
      };
      const privateUrls = linksByTask.get(id);
      if (privateUrls) task.privateUrls = privateUrls;
      return task;
    });

    let sections: WorkspaceSection[] = [];
    let labels: WorkspaceLabel[] = [];
    if (after === null) {
      const sectionRows = db.prepare(`
        SELECT id, project_id, name, description, sort_order, collapsed, archived, version
        FROM project_sections
        WHERE project_id = ?
        ORDER BY sort_order, id
      `).all(scope.projectId) as Array<Record<string, unknown>>;
      sections = sectionRows.map(mapSection);

      const sharedLabelRows = db.prepare(`
        SELECT id, name, color, project_id, archived
        FROM labels
        WHERE project_id = ?
        ORDER BY lower(name), id
      `).all(scope.projectId) as Array<Record<string, unknown>>;
      labels = sharedLabelRows.map(mapLabel);
    }

    db.exec("COMMIT");
    return {
      tasks,
      sections,
      labels,
      more: taskRows.length > page.length,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function getAncestorDepth(
  db: DatabaseSync,
  actor: string,
  parentId: string,
  movingProjectId: string | null,
): number {
  let currentId: string | null = parentId;
  let depth = 0;
  const visited = new Set<string>();
  while (currentId !== null) {
    if (currentId === movingProjectId || visited.has(currentId)) {
      throw new Error("Invalid");
    }
    visited.add(currentId);
    const parent = db.prepare(
      "SELECT owner_id, kind, parent_id FROM projects WHERE id = ?"
    ).get(currentId) as { owner_id: unknown; kind: unknown; parent_id: unknown } | undefined;
    if (!parent) throw new Error("Conflict");
    if (String(parent.owner_id) !== actor) throw new Error("Forbidden");
    if (String(parent.kind) !== "personal") throw new Error("Invalid");
    depth += 1;
    if (depth >= MAX_PROJECT_DEPTH) throw new Error("Invalid");
    currentId = parent.parent_id === null ? null : String(parent.parent_id);
  }
  return depth;
}

function getSubtreeHeight(db: DatabaseSync, projectId: string): number {
  const row = db.prepare(`
    WITH RECURSIVE tree(id, height) AS (
      SELECT id, 0 FROM projects WHERE id = ?
      UNION ALL
      SELECT p.id, t.height + 1
      FROM projects p
      JOIN tree t ON p.parent_id = t.id
    )
    SELECT MAX(height) AS max_height FROM tree
  `).get(projectId);
  return Number(row?.max_height ?? 0);
}

function getTaskAncestorDepth(
  db: DatabaseSync,
  projectId: string,
  parentId: string,
  movingTaskId: string | null,
): number {
  let currentId: string | null = parentId;
  let depth = 0;
  const visited = new Set<string>();
  const lookup = db.prepare("SELECT project_id, parent_id, deleted FROM tasks WHERE id = ?");
  while (currentId !== null) {
    if (currentId === movingTaskId || visited.has(currentId)) {
      throw new Error("Invalid");
    }
    visited.add(currentId);
    const row = lookup.get(currentId) as
      | { project_id: unknown; parent_id: unknown; deleted: unknown }
      | undefined;
    if (!row || String(row.project_id) !== projectId) {
      throw new Error("Invalid");
    }
    if (Number(row.deleted) === 1) {
      throw new Error("Conflict");
    }
    depth += 1;
    if (depth > MAX_TASK_DEPTH) {
      throw new Error("Invalid");
    }
    currentId = row.parent_id === null ? null : String(row.parent_id);
  }
  return depth;
}

function getTaskSubtreeHeight(db: DatabaseSync, projectId: string, taskId: string): number {
  const row = db.prepare(`
    WITH RECURSIVE tree(id, height, path) AS (
      SELECT id, 0, '/' || id || '/' FROM tasks WHERE id = ? AND project_id = ? AND deleted = 0
      UNION ALL
      SELECT t.id, tree.height + 1, tree.path || t.id || '/'
      FROM tasks t
      JOIN tree ON t.parent_id = tree.id
      WHERE t.project_id = ? AND t.deleted = 0
        AND tree.height < 16
        AND instr(tree.path, '/' || t.id || '/') = 0
    )
    SELECT MAX(height) AS max_height FROM tree
  `).get(taskId, projectId, projectId);
  return Number(row?.max_height ?? 0);
}

function getTaskSubtreeIdsBfs(db: DatabaseSync, projectId: string, rootTaskId: string): string[] {
  const result: string[] = [rootTaskId];
  const visited = new Set<string>([rootTaskId]);
  const query = db.prepare(
    "SELECT id FROM tasks WHERE project_id = ? AND parent_id = ? AND deleted = 0 ORDER BY sort_order, id"
  );
  let index = 0;
  while (index < result.length) {
    const currentId = result[index++];
    const children = query.all(projectId, currentId);
    for (const row of children) {
      const childId = String(row.id);
      if (!visited.has(childId)) {
        visited.add(childId);
        result.push(childId);
      }
    }
  }
  return result;
}

function checkVisibleLabels(db: DatabaseSync, actor: string, projectId: string, labelIds: string[]) {
  const check = db.prepare("SELECT owner_id, project_id FROM labels WHERE id = ?");
  for (const labelId of labelIds) {
    const label = check.get(labelId);
    if (!label) throw new Error("Forbidden");
    const isPersonal = label.project_id === null && String(label.owner_id) === actor;
    const isShared = label.project_id !== null && String(label.project_id) === projectId;
    if (!isPersonal && !isShared) throw new Error("Forbidden");
  }
}

function checkSectionInProject(db: DatabaseSync, sectionId: string, projectId: string) {
  const section = db.prepare("SELECT project_id FROM project_sections WHERE id = ?").get(sectionId);
  if (!section || String(section.project_id) !== projectId) throw new Error("Invalid");
}

function findReceipt(
  db: DatabaseSync,
  actor: string,
  operationId: string,
  grantId: string,
  request: string,
): WorkspaceReceipt | null {
  const receipt = db.prepare(
    "SELECT grant_id, request, outcome, conflicts FROM workspace_receipts WHERE actor_id = ? AND operation_id = ?"
  ).get(actor, operationId);
  if (!receipt) return null;
  if (String(receipt.grant_id) !== grantId || String(receipt.request) !== request) {
    throw new Error("Conflict");
  }
  const outcome: WorkspaceReceipt["outcome"] = receipt.outcome === "conflict" ? "conflict" : "applied";
  const result: WorkspaceReceipt = { receipt: operationId, outcome };
  if (receipt.conflicts !== null && receipt.conflicts !== undefined) {
    result.conflicts = JSON.parse(String(receipt.conflicts)) as WorkspaceConflictField[];
  }
  return result;
}

function storeReceipt(
  db: DatabaseSync,
  actor: string,
  operationId: string,
  grantId: string,
  request: string,
  outcome: WorkspaceReceipt["outcome"],
  conflicts?: WorkspaceConflictField[],
): WorkspaceReceipt {
  const hasConflicts = !!conflicts && conflicts.length > 0;
  db.prepare(`
    INSERT INTO workspace_receipts (actor_id, operation_id, grant_id, request, outcome, conflicts)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(actor, operationId, grantId, request, outcome, hasConflicts ? JSON.stringify(conflicts) : null);
  return hasConflicts ? { receipt: operationId, outcome, conflicts } : { receipt: operationId, outcome };
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("errcode" in error)) return false;
  const code = Number((error as { errcode: unknown }).errcode);
  return code === 1555 || code === 2067 || code === 19;
}

export function applyWorkspaceOperation(
  db: DatabaseSync,
  actor: string,
  scope: InboxScope | ProjectScope,
  input: unknown,
): WorkspaceReceipt {
  const op = parseOperation(input);
  const request = JSON.stringify(op);

  db.exec("BEGIN IMMEDIATE");
  try {
    checkInboxScope(db, actor, scope);

    let receiptGrantId: string;
    let labelRow: Record<string, unknown> | undefined;

    if (
      op.kind === "project.create" ||
      op.kind === "view.setPreference" ||
      (op.kind === "label.create" && op.projectId === null)
    ) {
      if (isProjectScope(scope)) {
        checkGrant(db, actor, scope.projectId, scope.grantId);
        receiptGrantId = scope.grantId;
      } else {
        receiptGrantId = ensureInboxProjectInternal(db, actor).grantId;
      }
      if (op.kind === "view.setPreference") {
        checkViewKeyAccess(db, actor, op.viewKey);
      }
    } else if (op.kind === "label.update") {
      if (isProjectScope(scope)) {
        checkGrant(db, actor, scope.projectId, scope.grantId, true);
        receiptGrantId = scope.grantId;
      } else {
        labelRow = db.prepare(
          "SELECT id, owner_id, project_id, name, color, archived FROM labels WHERE id = ?"
        ).get(op.labelId) as Record<string, unknown> | undefined;
        if (labelRow) {
          if (labelRow.project_id !== null) throw new Error("Forbidden");
          if (String(labelRow.owner_id) !== actor) throw new Error("Forbidden");
        }
        receiptGrantId = ensureInboxProjectInternal(db, actor).grantId;
      }
    } else if (op.kind === "task.move") {
      if (!isProjectScope(scope) || scope.projectId !== op.fromProjectId) {
        throw new Error("Forbidden");
      }
      checkGrant(db, actor, scope.projectId, scope.grantId, true);
      checkGrant(db, actor, op.toProjectId, op.toGrantId, true);
      receiptGrantId = scope.grantId;
    } else {
      if (!isProjectScope(scope) || scope.projectId !== op.projectId) {
        throw new Error("Forbidden");
      }
      checkGrant(db, actor, scope.projectId, scope.grantId, op.kind !== "focus.recordSession");
      receiptGrantId = scope.grantId;
    }

    const replay = findReceipt(db, actor, op.id, receiptGrantId, request);
    if (replay) {
      db.exec("COMMIT");
      return replay;
    }

    const now = new Date().toISOString();
    let outcome: WorkspaceReceipt["outcome"] = "applied";
    let conflicts: WorkspaceConflictField[] | undefined;

    switch (op.kind) {
      case "project.create": {
        if (op.parentId !== null) {
          const ancestorDepth = getAncestorDepth(db, actor, op.parentId, null);
          if (ancestorDepth + 1 > MAX_PROJECT_DEPTH) throw new Error("Invalid");
        }
        const dupProject = db.prepare("SELECT 1 FROM projects WHERE id = ?").get(op.projectId);
        const dupGrant = db.prepare("SELECT 1 FROM project_grants WHERE grant_id = ?").get(op.grantId);
        if (dupProject || dupGrant) throw new Error("Conflict");
        db.prepare(`
          INSERT INTO projects (id, name, owner_id, kind, parent_id, description, sort_order, archived, version)
          VALUES (?, ?, ?, 'personal', ?, ?, 0, 0, 1)
        `).run(op.projectId, op.name, actor, op.parentId, op.description ?? "");
        db.prepare(
          "INSERT INTO project_grants (project_id, user_id, grant_id) VALUES (?, ?, ?)"
        ).run(op.projectId, actor, op.grantId);
        break;
      }

      case "project.update": {
        const project = db.prepare(
          "SELECT owner_id, kind, name, description, parent_id, archived, version FROM projects WHERE id = ?"
        ).get(op.projectId);
        if (!project) throw new Error("Conflict");
        if (String(project.owner_id) !== actor) throw new Error("Forbidden");
        const projectKind = String(project.kind);
        if (projectKind === "inbox") throw new Error("Invalid");
        if (projectKind !== "personal" && op.parentId !== undefined && op.parentId !== null) {
          throw new Error("Invalid");
        }
        if (op.description !== undefined && !validDescription(op.description, projectKind === "personal")) {
          throw new Error("Invalid");
        }
        if (op.parentId !== undefined && op.parentId !== null) {
          const ancestorDepth = getAncestorDepth(db, actor, op.parentId, op.projectId);
          const subtreeHeight = getSubtreeHeight(db, op.projectId);
          if (ancestorDepth + 1 + subtreeHeight > MAX_PROJECT_DEPTH) throw new Error("Invalid");
        }
        const nextName = op.name ?? String(project.name);
        const nextDescription = op.description ?? String(project.description);
        const nextParentId = op.parentId !== undefined ? op.parentId : (project.parent_id === null ? null : String(project.parent_id));
        const nextArchived = op.archived !== undefined ? (op.archived ? 1 : 0) : Number(project.archived);

        if (Number(project.version) !== op.baseVersion) {
          const unchanged =
            nextName === String(project.name) &&
            nextDescription === String(project.description) &&
            nextParentId === (project.parent_id === null ? null : String(project.parent_id)) &&
            nextArchived === Number(project.archived);
          if (!unchanged) outcome = "conflict";
        } else {
          db.prepare(`
            UPDATE projects
            SET name = ?, description = ?, parent_id = ?, archived = ?, version = version + 1
            WHERE id = ?
          `).run(nextName, nextDescription, nextParentId, nextArchived, op.projectId);
        }
        break;
      }

      case "section.create": {
        const project = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.projectId);
        if (!project) throw new Error("Conflict");
        const isShared = isSharedProjectKind(String(project.kind));
        if (op.description !== undefined && !validDescription(op.description, !isShared)) {
          throw new Error("Invalid");
        }
        if (db.prepare("SELECT 1 FROM project_sections WHERE id = ?").get(op.sectionId)) {
          throw new Error("Conflict");
        }
        db.prepare(`
          INSERT INTO project_sections (id, project_id, name, description, sort_order, collapsed, archived, version)
          VALUES (?, ?, ?, ?, 0, 0, 0, 1)
        `).run(op.sectionId, op.projectId, op.name, op.description ?? "");
        break;
      }

      case "section.update": {
        const project = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.projectId);
        if (!project) throw new Error("Conflict");
        const isShared = isSharedProjectKind(String(project.kind));
        if (op.description !== undefined && !validDescription(op.description, !isShared)) {
          throw new Error("Invalid");
        }
        const section = db.prepare(
          "SELECT name, description, collapsed, archived, sort_order, version FROM project_sections WHERE id = ? AND project_id = ?"
        ).get(op.sectionId, op.projectId);
        if (!section) throw new Error("Conflict");

        const nextName = op.name ?? String(section.name);
        const nextDescription = op.description ?? String(section.description);
        const nextCollapsed = op.collapsed !== undefined ? (op.collapsed ? 1 : 0) : Number(section.collapsed);
        const nextArchived = op.archived !== undefined ? (op.archived ? 1 : 0) : Number(section.archived);
        const nextSortOrder = op.sortOrder ?? Number(section.sort_order);

        if (Number(section.version) !== op.baseVersion) {
          const unchanged =
            nextName === String(section.name) &&
            nextDescription === String(section.description) &&
            nextCollapsed === Number(section.collapsed) &&
            nextArchived === Number(section.archived) &&
            nextSortOrder === Number(section.sort_order);
          if (!unchanged) outcome = "conflict";
        } else {
          db.prepare(`
            UPDATE project_sections
            SET name = ?, description = ?, collapsed = ?, archived = ?, sort_order = ?, version = version + 1
            WHERE id = ? AND project_id = ?
          `).run(nextName, nextDescription, nextCollapsed, nextArchived, nextSortOrder, op.sectionId, op.projectId);
        }
        break;
      }

      case "label.create": {
        if (op.projectId !== null) {
          const project = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.projectId);
          if (!project) throw new Error("Conflict");
          if (String(project.kind) === "inbox") throw new Error("Invalid");
          const dupName = db.prepare(
            "SELECT 1 FROM labels WHERE project_id = ? AND lower(name) = lower(?)"
          ).get(op.projectId, op.name);
          if (dupName) throw new Error("Conflict");
        } else {
          const dupName = db.prepare(
            "SELECT 1 FROM labels WHERE owner_id = ? AND project_id IS NULL AND lower(name) = lower(?)"
          ).get(actor, op.name);
          if (dupName) throw new Error("Conflict");
        }
        if (db.prepare("SELECT 1 FROM labels WHERE id = ?").get(op.labelId)) {
          throw new Error("Conflict");
        }
        db.prepare(`
          INSERT INTO labels (id, owner_id, project_id, name, color, archived)
          VALUES (?, ?, ?, ?, ?, 0)
        `).run(op.labelId, actor, op.projectId, op.name, op.color ?? "slate");
        break;
      }

      case "label.update": {
        const label = labelRow ?? (db.prepare(
          "SELECT id, owner_id, project_id, name, color, archived FROM labels WHERE id = ?"
        ).get(op.labelId) as Record<string, unknown> | undefined);
        if (!label) throw new Error("Conflict");
        if (label.project_id === null) {
          if (String(label.owner_id) !== actor) throw new Error("Forbidden");
        } else {
          if (!isProjectScope(scope) || String(label.project_id) !== scope.projectId) {
            throw new Error("Forbidden");
          }
        }
        const nextName = op.name ?? String(label.name);
        const nextColor = op.color ?? String(label.color);
        const nextArchived = op.archived !== undefined ? (op.archived ? 1 : 0) : Number(label.archived);

        if (op.name !== undefined) {
          if (label.project_id === null) {
            const dupName = db.prepare(
              "SELECT 1 FROM labels WHERE owner_id = ? AND project_id IS NULL AND lower(name) = lower(?) AND id != ?"
            ).get(actor, op.name, op.labelId);
            if (dupName) throw new Error("Conflict");
          } else {
            const dupName = db.prepare(
              "SELECT 1 FROM labels WHERE project_id = ? AND lower(name) = lower(?) AND id != ?"
            ).get(String(label.project_id), op.name, op.labelId);
            if (dupName) throw new Error("Conflict");
          }
        }

        db.prepare(
          "UPDATE labels SET name = ?, color = ?, archived = ? WHERE id = ?"
        ).run(nextName, nextColor, nextArchived, op.labelId);
        break;
      }

      case "task.create": {
        const project = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.projectId);
        if (!project) throw new Error("Conflict");
        const isShared = isSharedProjectKind(String(project.kind));
        if (isShared) {
          if (!validSharedTitle(op.title)) throw new Error("Invalid");
          if (op.description !== undefined && !validDescription(op.description, false)) {
            throw new Error("Invalid");
          }
          if (op.privateUrls !== undefined) throw new Error("Invalid");
        }
        if (db.prepare("SELECT 1 FROM tasks WHERE id = ?").get(op.taskId)) {
          throw new Error("Conflict");
        }
        if (op.sectionId !== undefined && op.sectionId !== null) {
          checkSectionInProject(db, op.sectionId, op.projectId);
        }
        let effectiveSectionId: string | null = op.sectionId ?? null;
        const parentId: string | null = op.parentId ?? null;
        if (parentId !== null) {
          if (parentId === op.taskId) throw new Error("Invalid");
          const parentDepth = getTaskAncestorDepth(db, op.projectId, parentId, op.taskId);
          if (parentDepth + 1 > MAX_TASK_DEPTH) throw new Error("Invalid");
          if (op.sectionId === undefined) {
            const parentRow = db.prepare(
              "SELECT section_id FROM tasks WHERE id = ? AND project_id = ?"
            ).get(parentId, op.projectId);
            if (parentRow && parentRow.section_id !== null) {
              effectiveSectionId = String(parentRow.section_id);
            }
          }
        }
        const labelIds = op.labelIds ? dedupe(op.labelIds) : [];
        if (labelIds.length > 0) checkVisibleLabels(db, actor, op.projectId, labelIds);

        const dueDate = op.dueDate ?? null;
        const dueTime = dueDate !== null ? (op.dueTime ?? null) : null;
        const dueTz = dueDate !== null ? (op.dueTz ?? null) : null;
        const durationMinutes = op.durationMinutes ?? null;
        const deadlineDate = op.deadlineDate ?? null;
        const recurrence = dueDate !== null && op.recurrence
          ? normalizeCreateRecurrence(op.recurrence, dueDate)
          : null;
        const occurrenceId = dueDate !== null ? randomUUID() : null;
        const reminders = op.reminders ?? [];

        db.prepare(`
          INSERT INTO tasks (
            id, project_id, section_id, parent_id, created_by, title, description, priority,
            due_date, due_time, due_tz, duration_minutes, deadline_date,
            recurrence_json, occurrence_id, reminders_json,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          op.taskId,
          op.projectId,
          effectiveSectionId,
          parentId,
          actor,
          op.title,
          op.description ?? "",
          op.priority ?? 4,
          dueDate,
          dueTime,
          dueTz,
          durationMinutes,
          deadlineDate,
          recurrence ? JSON.stringify(recurrence) : null,
          occurrenceId,
          JSON.stringify(reminders),
          now,
          now,
        );

        rebuildReminderInstances(
          db,
          op.taskId,
          occurrenceId,
          1,
          dueDate,
          dueTime,
          dueTz,
          reminders,
          false,
          now,
        );

        if (labelIds.length > 0) {
          const insertLabel = db.prepare(
            "INSERT INTO task_labels (task_id, label_id, added_by) VALUES (?, ?, ?)"
          );
          for (const labelId of labelIds) {
            insertLabel.run(op.taskId, labelId, actor);
          }
        }

        if (op.privateUrls !== undefined) {
          db.prepare(
            "INSERT INTO task_private_links (owner_id, task_id, urls) VALUES (?, ?, ?)"
          ).run(actor, op.taskId, JSON.stringify(op.privateUrls));
        }
        break;
      }

      case "task.update": {
        const project = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.projectId);
        if (!project) throw new Error("Conflict");
        const isShared = isSharedProjectKind(String(project.kind));
        const task = db.prepare(`
          SELECT
            title, title_version, description, description_version,
            priority, priority_version, section_id, section_version,
            parent_id, parent_version,
            completed, completed_version, completed_at,
            due_date, due_time, due_tz, duration_minutes, deadline_date,
            recurrence_json, occurrence_id,
            schedule_version, duration_version, deadline_version,
            reminders_json, reminder_version, reminders_paused,
            deleted
          FROM tasks
          WHERE id = ? AND project_id = ?
        `).get(op.taskId, op.projectId);
        if (!task) throw new Error("Conflict");

        if (Number(task.deleted) === 1) {
          outcome = "conflict";
          conflicts = ["deleted"];
          break;
        }

        if (op.title !== undefined && isShared && !validSharedTitle(op.title.value)) {
          throw new Error("Invalid");
        }
        if (op.description !== undefined && isShared && !validDescription(op.description.value, false)) {
          throw new Error("Invalid");
        }
        if (op.sectionId !== undefined && op.sectionId.value !== null) {
          checkSectionInProject(db, op.sectionId.value, op.projectId);
        }

        const fieldConflicts: WorkspaceConflictField[] = [];
        const updates: string[] = [];
        const params: Array<string | number | null> = [];

        if (op.title !== undefined) {
          if (Number(task.title_version) === op.title.baseVersion) {
            updates.push("title = ?", "title_version = title_version + 1");
            params.push(op.title.value);
          } else if (String(task.title) !== op.title.value) {
            fieldConflicts.push("title");
          }
        }

        if (op.description !== undefined) {
          if (Number(task.description_version) === op.description.baseVersion) {
            updates.push("description = ?", "description_version = description_version + 1");
            params.push(op.description.value);
          } else if (String(task.description) !== op.description.value) {
            fieldConflicts.push("description");
          }
        }

        if (op.priority !== undefined) {
          if (Number(task.priority_version) === op.priority.baseVersion) {
            updates.push("priority = ?", "priority_version = priority_version + 1");
            params.push(op.priority.value);
          } else if (Number(task.priority) !== op.priority.value) {
            fieldConflicts.push("priority");
          }
        }

        if (op.sectionId !== undefined) {
          const currentSectionId = task.section_id === null ? null : String(task.section_id);
          if (Number(task.section_version) === op.sectionId.baseVersion) {
            updates.push("section_id = ?", "section_version = section_version + 1");
            params.push(op.sectionId.value);
          } else if (currentSectionId !== op.sectionId.value) {
            fieldConflicts.push("sectionId");
          }
        }

        if (op.parentId !== undefined) {
          const currentParentId = task.parent_id === null ? null : String(task.parent_id);
          if (op.parentId.value !== null) {
            if (op.parentId.value === op.taskId) throw new Error("Invalid");
            const parentDepth = getTaskAncestorDepth(db, op.projectId, op.parentId.value, op.taskId);
            const subtreeHeight = getTaskSubtreeHeight(db, op.projectId, op.taskId);
            if (parentDepth + 1 + subtreeHeight > MAX_TASK_DEPTH) throw new Error("Invalid");
          }
          if (Number(task.parent_version) === op.parentId.baseVersion) {
            updates.push("parent_id = ?", "parent_version = parent_version + 1");
            params.push(op.parentId.value);
          } else if (currentParentId !== op.parentId.value) {
            fieldConflicts.push("parentId");
          }
        }

        const currentCompleted = task.completed === 1;
        const currentCompletedVersion = Number(task.completed_version);
        const currentDueDate = task.due_date === null ? null : String(task.due_date);
        const currentDueTime = task.due_time === null ? null : String(task.due_time);
        const currentDueTz = task.due_tz === null ? null : String(task.due_tz);
        const currentDuration = task.duration_minutes === null ? null : Number(task.duration_minutes);
        const currentDeadline = task.deadline_date === null ? null : String(task.deadline_date);
        const currentRecurrence = parseStoredRecurrence(task.recurrence_json);
        const currentOccurrenceId = task.occurrence_id === null ? null : String(task.occurrence_id);
        const currentScheduleVersion = Number(task.schedule_version);
        const currentDurationVersion = Number(task.duration_version);
        const currentDeadlineVersion = Number(task.deadline_version);
        const currentReminders = parseStoredReminders(task.reminders_json);
        const currentReminderVersion = Number(task.reminder_version);
        const currentRemindersPaused = task.reminders_paused === 1;

        let nextCompleted = currentCompleted;
        let completedChanged = false;
        let pauseForC34 = false;

        if (op.completed !== undefined) {
          if (
            op.completed.value === true &&
            op.expectedScheduleVersion !== undefined &&
            op.expectedScheduleVersion !== currentScheduleVersion
          ) {
            pauseForC34 = true;
            fieldConflicts.push("completed-vs-reschedule");
          } else if (currentCompletedVersion === op.completed.baseVersion) {
            updates.push("completed = ?", "completed_version = completed_version + 1", "completed_at = ?");
            params.push(op.completed.value ? 1 : 0, op.completed.value ? now : null);
            nextCompleted = op.completed.value;
            completedChanged = currentCompleted !== nextCompleted;
          } else if (currentCompleted !== op.completed.value) {
            fieldConflicts.push("completed");
          }
        }

        let nextDueDate = currentDueDate;
        let nextDueTime = currentDueTime;
        let nextDueTz = currentDueTz;
        let nextRecurrence = currentRecurrence;
        let nextOccurrenceId = currentOccurrenceId;
        let nextScheduleVersion = currentScheduleVersion;
        let scheduleChanged = false;

        if (op.schedule !== undefined) {
          const req = op.schedule.value;
          const candidateDueDate = req.dueDate;
          const candidateDueTime = candidateDueDate !== null ? req.dueTime : null;
          const candidateDueTz = candidateDueDate !== null ? req.dueTz : null;
          const candidateRecurrence = candidateDueDate !== null && req.recurrence
            ? normalizeUpdateRecurrence(req.recurrence, candidateDueDate, currentRecurrence, req.moveMode)
            : null;
          const scheduleMatches =
            currentDueDate === candidateDueDate &&
            currentDueTime === candidateDueTime &&
            currentDueTz === candidateDueTz &&
            canonicalRecurrenceKey(currentRecurrence) === canonicalRecurrenceKey(candidateRecurrence);

          if (currentScheduleVersion === op.schedule.baseVersion) {
            if (
              op.expectedCompletedVersion !== undefined &&
              op.expectedCompletedVersion !== currentCompletedVersion &&
              currentCompleted
            ) {
              pauseForC34 = true;
              if (!fieldConflicts.includes("completed-vs-reschedule")) {
                fieldConflicts.push("completed-vs-reschedule");
              }
            } else {
              nextDueDate = candidateDueDate;
              nextDueTime = candidateDueTime;
              nextDueTz = candidateDueTz;
              nextRecurrence = candidateRecurrence;
              nextOccurrenceId = nextDueDate !== null ? randomUUID() : null;
              nextScheduleVersion = currentScheduleVersion + 1;
              scheduleChanged = true;
              updates.push(
                "due_date = ?",
                "due_time = ?",
                "due_tz = ?",
                "recurrence_json = ?",
                "occurrence_id = ?",
                "schedule_version = schedule_version + 1",
              );
              params.push(
                nextDueDate,
                nextDueTime,
                nextDueTz,
                nextRecurrence ? JSON.stringify(nextRecurrence) : null,
                nextOccurrenceId,
              );
            }
          } else if (!scheduleMatches) {
            fieldConflicts.push("schedule");
          }
        }

        if (op.durationMinutes !== undefined) {
          if (currentDurationVersion === op.durationMinutes.baseVersion) {
            updates.push("duration_minutes = ?", "duration_version = duration_version + 1");
            params.push(op.durationMinutes.value);
          } else if (currentDuration !== op.durationMinutes.value) {
            fieldConflicts.push("durationMinutes");
          }
        }

        if (op.deadlineDate !== undefined) {
          if (currentDeadlineVersion === op.deadlineDate.baseVersion) {
            updates.push("deadline_date = ?", "deadline_version = deadline_version + 1");
            params.push(op.deadlineDate.value);
          } else if (currentDeadline !== op.deadlineDate.value) {
            fieldConflicts.push("deadlineDate");
          }
        }

        let nextReminders = currentReminders;
        let remindersChanged = false;

        if (op.reminders !== undefined) {
          if (currentReminderVersion === op.reminders.baseVersion) {
            nextReminders = op.reminders.value;
            remindersChanged = true;
            updates.push("reminders_json = ?", "reminder_version = reminder_version + 1");
            params.push(JSON.stringify(nextReminders));
          } else if (canonicalRemindersKey(currentReminders) !== canonicalRemindersKey(op.reminders.value)) {
            fieldConflicts.push("reminders");
          }
        }

        let nextRemindersPaused = currentRemindersPaused;
        if (pauseForC34) {
          nextRemindersPaused = true;
          updates.push("reminders_paused = 1");
          if (scheduleChanged && !nextCompleted) {
            rebuildReminderInstances(
              db,
              op.taskId,
              nextOccurrenceId,
              nextScheduleVersion,
              nextDueDate,
              nextDueTime,
              nextDueTz,
              nextReminders,
              true,
              now,
            );
          } else {
            pauseScheduledReminderInstances(db, op.taskId, now);
          }
        } else if (completedChanged && nextCompleted) {
          if (op.clearRemindersPaused === true) {
            nextRemindersPaused = false;
            updates.push("reminders_paused = 0");
          }
          cancelActiveReminderInstances(db, op.taskId, now);
        } else {
          if (op.clearRemindersPaused === true) {
            nextRemindersPaused = false;
            updates.push("reminders_paused = 0");
          }
          const needsRebuild =
            scheduleChanged ||
            remindersChanged ||
            (completedChanged && !nextCompleted) ||
            op.clearRemindersPaused === true;
          if (needsRebuild && !nextCompleted) {
            rebuildReminderInstances(
              db,
              op.taskId,
              nextOccurrenceId,
              nextScheduleVersion,
              nextDueDate,
              nextDueTime,
              nextDueTz,
              nextReminders,
              nextRemindersPaused,
              now,
            );
          }
        }

        if (updates.length > 0) {
          updates.push("updated_at = ?");
          params.push(now, op.taskId, op.projectId);
          db.prepare(`UPDATE tasks SET ${updates.join(", ")} WHERE id = ? AND project_id = ?`).run(...params);
        }

        if (fieldConflicts.length > 0) {
          outcome = "conflict";
          conflicts = fieldConflicts;
        }
        break;
      }

      case "task.completeOccurrence": {
        const task = db.prepare(`
          SELECT
            due_date, due_time, due_tz, recurrence_json, occurrence_id,
            schedule_version, completed, completed_version, reminders_json,
            reminders_paused, deleted
          FROM tasks
          WHERE id = ? AND project_id = ?
        `).get(op.taskId, op.projectId);
        if (!task) throw new Error("Conflict");

        if (Number(task.deleted) === 1) {
          outcome = "conflict";
          conflicts = ["deleted"];
          break;
        }

        // C24 idempotency: completing the same occurrence twice advances only once.
        const existingCompletion = db.prepare(
          "SELECT 1 FROM task_occurrence_completions WHERE task_id = ? AND occurrence_id = ?"
        ).get(op.taskId, op.occurrenceId);
        if (existingCompletion) {
          outcome = "applied";
          break;
        }

        // C34 completion-vs-reschedule guard.
        if (
          op.expectedScheduleVersion !== undefined &&
          op.expectedScheduleVersion !== Number(task.schedule_version)
        ) {
          db.prepare(
            "UPDATE tasks SET reminders_paused = 1, updated_at = ? WHERE id = ? AND project_id = ?"
          ).run(now, op.taskId, op.projectId);
          pauseScheduledReminderInstances(db, op.taskId, now);
          outcome = "conflict";
          conflicts = ["completed-vs-reschedule"];
          break;
        }

        const dueDate = task.due_date === null ? null : String(task.due_date);
        const dueTime = task.due_time === null ? null : String(task.due_time);
        const dueTz = task.due_tz === null ? null : String(task.due_tz);
        const recurrence = parseStoredRecurrence(task.recurrence_json);
        const reminders = parseStoredReminders(task.reminders_json);

        if (op.forever === true || !recurrence || !dueDate) {
          db.prepare(`
            INSERT INTO task_occurrence_completions (task_id, occurrence_id, completed_by, completed_at, next_due_date)
            VALUES (?, ?, ?, ?, NULL)
          `).run(op.taskId, op.occurrenceId, actor, now);
          db.prepare(`
            UPDATE tasks
            SET completed = 1, completed_version = completed_version + 1, completed_at = ?,
                reminders_paused = 0, updated_at = ?
            WHERE id = ? AND project_id = ?
          `).run(now, now, op.taskId, op.projectId);
          cancelActiveReminderInstances(db, op.taskId, now);
          break;
        }

        const { nextDueDate, nextRecurrence } = advanceOccurrence(dueDate, recurrence, op.completedOnDate);

        db.prepare(`
          INSERT INTO task_occurrence_completions (task_id, occurrence_id, completed_by, completed_at, next_due_date)
          VALUES (?, ?, ?, ?, ?)
        `).run(op.taskId, op.occurrenceId, actor, now, nextDueDate);

        if (nextDueDate === null || !nextRecurrence) {
          // C14 untilDate reached: mark complete and cancel active reminders.
          db.prepare(`
            UPDATE tasks
            SET completed = 1, completed_version = completed_version + 1, completed_at = ?,
                recurrence_json = NULL, occurrence_id = NULL, reminders_paused = 0, updated_at = ?
            WHERE id = ? AND project_id = ?
          `).run(now, now, op.taskId, op.projectId);
          cancelActiveReminderInstances(db, op.taskId, now);
        } else {
          const nextOccurrenceId = randomUUID();
          const nextScheduleVersion = Number(task.schedule_version) + 1;
          db.prepare(`
            UPDATE tasks
            SET due_date = ?, recurrence_json = ?, occurrence_id = ?,
                schedule_version = ?, reminders_paused = 0, updated_at = ?
            WHERE id = ? AND project_id = ?
          `).run(
            nextDueDate,
            JSON.stringify(nextRecurrence),
            nextOccurrenceId,
            nextScheduleVersion,
            now,
            op.taskId,
            op.projectId,
          );
          rebuildReminderInstances(
            db,
            op.taskId,
            nextOccurrenceId,
            nextScheduleVersion,
            nextDueDate,
            dueTime,
            dueTz,
            reminders,
            false,
            now,
          );
        }
        break;
      }

      case "task.setLabels": {
        const task = db.prepare(
          "SELECT deleted FROM tasks WHERE id = ? AND project_id = ?"
        ).get(op.taskId, op.projectId);
        if (!task) throw new Error("Conflict");
        if (Number(task.deleted) === 1) {
          outcome = "conflict";
          conflicts = ["deleted"];
          break;
        }
        const removeIds = op.removeLabelIds ? dedupe(op.removeLabelIds) : [];
        const addIds = op.addLabelIds ? dedupe(op.addLabelIds) : [];
        const allIds = dedupe([...removeIds, ...addIds]);
        if (allIds.length > 0) checkVisibleLabels(db, actor, op.projectId, allIds);

        if (removeIds.length > 0) {
          const del = db.prepare("DELETE FROM task_labels WHERE task_id = ? AND label_id = ?");
          for (const labelId of removeIds) {
            del.run(op.taskId, labelId);
          }
        }
        if (addIds.length > 0) {
          const ins = db.prepare(
            "INSERT OR IGNORE INTO task_labels (task_id, label_id, added_by) VALUES (?, ?, ?)"
          );
          for (const labelId of addIds) {
            ins.run(op.taskId, labelId, actor);
          }
        }
        if (allIds.length > 0) {
          db.prepare("UPDATE tasks SET updated_at = ? WHERE id = ? AND project_id = ?").run(
            now,
            op.taskId,
            op.projectId,
          );
        }
        break;
      }

      case "task.move": {
        const task = db.prepare(
          "SELECT title, description, deleted FROM tasks WHERE id = ? AND project_id = ?"
        ).get(op.taskId, op.fromProjectId);
        if (!task) throw new Error("Conflict");
        if (Number(task.deleted) === 1) {
          outcome = "conflict";
          conflicts = ["deleted"];
          break;
        }
        const targetProject = db.prepare("SELECT kind FROM projects WHERE id = ?").get(op.toProjectId);
        if (!targetProject) throw new Error("Conflict");
        if (op.toSectionId !== undefined && op.toSectionId !== null) {
          checkSectionInProject(db, op.toSectionId, op.toProjectId);
        }
        const subtreeIds = getTaskSubtreeIdsBfs(db, op.fromProjectId, op.taskId);
        if (isSharedProjectKind(String(targetProject.kind))) {
          const checkContent = db.prepare("SELECT title, description FROM tasks WHERE id = ? AND project_id = ?");
          for (const id of subtreeIds) {
            const row = checkContent.get(id, op.fromProjectId);
            if (!row) throw new Error("Conflict");
            if (!validSharedTitle(String(row.title))) throw new Error("Invalid");
            if (!validDescription(String(row.description), false)) throw new Error("Invalid");
          }
        }
        if (op.fromProjectId !== op.toProjectId) {
          const preview = attachmentAudience(db, op.taskId, op.fromProjectId, op.toProjectId);
          if ((preview.count || op.attachmentConfirmation) && preview.confirmation !== op.attachmentConfirmation) {
            throw new Error("Conflict");
          }
          db.prepare(`
            UPDATE tasks
            SET parent_id = NULL, parent_version = parent_version + 1,
                project_id = ?, section_id = ?, section_version = section_version + 1, updated_at = ?
            WHERE id = ? AND project_id = ?
          `).run(op.toProjectId, op.toSectionId ?? null, now, op.taskId, op.fromProjectId);

          if (subtreeIds.length > 1) {
            const moveDescendant = db.prepare(`
              UPDATE tasks
              SET project_id = ?, section_id = ?, section_version = section_version + 1, updated_at = ?
              WHERE id = ? AND project_id = ?
            `);
            for (let i = 1; i < subtreeIds.length; i += 1) {
              moveDescendant.run(op.toProjectId, op.toSectionId ?? null, now, subtreeIds[i], op.fromProjectId);
            }
          }

          const deleteSharedLabels = db.prepare(`
            DELETE FROM task_labels
            WHERE task_id = ?
              AND label_id IN (SELECT id FROM labels WHERE project_id IS NOT NULL)
          `);
          const updateFocusSessions = db.prepare(`
            UPDATE focus_sessions
            SET
              task_id = CASE
                WHEN EXISTS (
                  SELECT 1 FROM project_grants g
                  WHERE g.project_id = ? AND g.user_id = focus_sessions.owner_id
                ) THEN task_id
                ELSE NULL
              END,
              project_id = CASE
                WHEN EXISTS (
                  SELECT 1 FROM project_grants g
                  WHERE g.project_id = ? AND g.user_id = focus_sessions.owner_id
                ) THEN ?
                ELSE NULL
              END
            WHERE task_id = ?
          `);
          for (const id of subtreeIds) {
            deleteSharedLabels.run(id);
            updateFocusSessions.run(op.toProjectId, op.toProjectId, op.toProjectId, id);
          }
        } else {
          db.prepare(`
            UPDATE tasks
            SET section_id = ?, section_version = section_version + 1, updated_at = ?
            WHERE id = ? AND project_id = ?
          `).run(op.toSectionId ?? null, now, op.taskId, op.fromProjectId);
        }
        break;
      }

      case "task.delete": {
        const task = db.prepare(
          "SELECT deleted FROM tasks WHERE id = ? AND project_id = ?"
        ).get(op.taskId, op.projectId);
        if (!task) throw new Error("Conflict");
        if (Number(task.deleted) === 0) {
          const subtreeIds = getTaskSubtreeIdsBfs(db, op.projectId, op.taskId);
          const softDelete = db.prepare(
            "UPDATE tasks SET deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ? AND project_id = ?"
          );
          for (const id of subtreeIds) {
            softDelete.run(now, now, id, op.projectId);
            cancelActiveReminderInstances(db, id, now);
          }
        }
        break;
      }

      case "view.setPreference": {
        const hasTableColumns = op.tableColumns !== undefined;
        const tableColumnsJson = op.tableColumns ? JSON.stringify(op.tableColumns) : null;
        db.prepare(`
          INSERT INTO user_view_preferences (
            user_id, view_key, layout, group_by, calendar_span, board_group_key, table_columns_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, view_key) DO UPDATE SET
            layout = excluded.layout,
            group_by = excluded.group_by,
            calendar_span = excluded.calendar_span,
            board_group_key = excluded.board_group_key,
            table_columns_json = CASE
              WHEN ? = 1 THEN excluded.table_columns_json
              ELSE user_view_preferences.table_columns_json
            END,
            updated_at = excluded.updated_at
        `).run(
          actor,
          op.viewKey,
          op.layout,
          op.groupBy,
          op.calendarSpan,
          op.boardGroupKey,
          tableColumnsJson,
          now,
          hasTableColumns ? 1 : 0,
        );
        break;
      }

      case "focus.recordSession": {
        const task = db.prepare(
          "SELECT id FROM tasks WHERE id = ? AND project_id = ?"
        ).get(op.taskId, op.projectId);
        if (!task) throw new Error("Conflict");
        if (db.prepare("SELECT 1 FROM focus_sessions WHERE id = ?").get(op.sessionId)) {
          throw new Error("Conflict");
        }
        db.prepare(`
          INSERT INTO focus_sessions (
            id, owner_id, task_id, project_id, mode,
            started_at, completed_at, duration_seconds, planned_seconds, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          op.sessionId,
          actor,
          op.taskId,
          op.projectId,
          op.mode,
          op.startedAt,
          op.completedAt,
          op.durationSeconds,
          op.plannedSeconds,
          now,
        );
        break;
      }
    }

    const result = storeReceipt(db, actor, op.id, receiptGrantId, request, outcome, conflicts);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    if (isUniqueConstraintError(error)) throw new Error("Conflict");
    throw error;
  }
}
