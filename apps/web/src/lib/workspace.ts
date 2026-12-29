import {
  advanceOccurrence,
  validActiveFocusTimerState,
  validBoardGroupKey,
  validCalendarSpan,
  validCivilDate,
  validDurationMinutes,
  validFocusDurationSeconds,
  validFocusMode,
  validGroupByOption,
  validInboxText,
  validIsoTimestamp,
  validLabelColor,
  validLayoutView,
  validPriority,
  validPrivateUrls,
  validRecurrenceSpec,
  validSharedTitle,
  validTableColumns,
  validTaskReminders,
  validTimeZone,
  validViewKey,
  validWallTime,
  validWorkspaceFocusSession,
  type ActiveFocusTimerState,
  type InboxScope,
  type ProjectScope,
  type RecurrenceSpec,
  type TaskReminder,
  type TaskScheduleInput,
  type WorkspaceConflictDraft,
  type WorkspaceConflictField,
  type WorkspaceFocusSession,
  type WorkspaceLabel,
  type WorkspaceOperation,
  type WorkspaceProjectGrant,
  type WorkspaceProjectKind,
  type WorkspaceReceipt,
  type WorkspaceSection,
  type WorkspaceTask,
  type WorkspaceViewPreference,
} from "@todowow/shared";
import { read } from "./inbox";
import { fetchAttachmentAudience, type AttachmentAudienceResult } from "./attachments";

export type WorkspaceView =
  | { kind: "today" }
  | { kind: "upcoming" }
  | { kind: "inbox" }
  | { kind: "project"; grantId: string }
  | { kind: "label"; labelId: string };

export interface InboxCaptureScheduleOptions {
  dueDate?: string | null;
  dueTime?: string | null;
  dueTz?: string | null;
  durationMinutes?: number | null;
  deadlineDate?: string | null;
  recurrence?: RecurrenceSpec | null;
  reminders?: TaskReminder[];
}

export interface LocalWorkspaceProject extends WorkspaceProjectGrant {
  tasks: WorkspaceTask[];
  sections: WorkspaceSection[];
  labels: WorkspaceLabel[];
  loaded: boolean;
  creating?: boolean;
  pending: WorkspaceOperation[];
  drafts: Record<string, { title: string; baseVersion: number }>;
  conflicts: Record<string, WorkspaceConflictDraft>;
}

export interface PendingFocusSessionEntry {
  grantId: string;
  operation: Extract<WorkspaceOperation, { kind: "focus.recordSession" }>;
}

export interface WorkspaceMetaState {
  personalLabels: WorkspaceLabel[];
  accountPending: WorkspaceOperation[];
  inboxDraft: string;
  viewPreferences: Record<string, WorkspaceViewPreference>;
  focusSessions: WorkspaceFocusSession[];
  focusPending: PendingFocusSessionEntry[];
  activeFocusTimer: ActiveFocusTimerState | null;
}

export type WorkspaceSyncErrorKind = "session" | "revoked" | "blocked" | "offline";

export class WorkspaceSyncError extends Error {
  declare message: WorkspaceSyncErrorKind;

  constructor(kind: WorkspaceSyncErrorKind) {
    super(kind);
    this.name = "WorkspaceSyncError";
  }
}

export type WorkspaceBroadcastMessage =
  | { type: "revoked"; grantIds: string[] }
  | { type: "changed" };

type MetaRow =
  | { key: "personalLabels"; value: WorkspaceLabel[] }
  | { key: "accountPending"; value: WorkspaceOperation[] }
  | { key: "inboxDraft"; value: string }
  | { key: "viewPreferences"; value: Record<string, WorkspaceViewPreference> }
  | { key: "focusSessions"; value: WorkspaceFocusSession[] }
  | { key: "focusPending"; value: PendingFocusSessionEntry[] }
  | { key: "activeFocusTimer"; value: ActiveFocusTimerState | null };

const PROJECT_KINDS = new Set<WorkspaceProjectKind>(["inbox", "personal", "restricted", "team"]);
const CONFLICT_FIELDS = new Set<WorkspaceConflictField>([
  "title",
  "description",
  "priority",
  "sectionId",
  "parentId",
  "completed",
  "schedule",
  "durationMinutes",
  "deadlineDate",
  "reminders",
  "completed-vs-reschedule",
  "deleted",
]);
const PAGE_LIMIT = 50;

function validGrant(row: unknown): row is WorkspaceProjectGrant {
  if (!row || typeof row !== "object") return false;
  const grant = row as Partial<WorkspaceProjectGrant>;
  return (
    typeof grant.projectId === "string" &&
    grant.projectId.length > 0 &&
    typeof grant.grantId === "string" &&
    grant.grantId.length > 0 &&
    typeof grant.name === "string" &&
    (grant.role === undefined || grant.role === "viewer" || grant.role === "editor") &&
    typeof grant.kind === "string" &&
    PROJECT_KINDS.has(grant.kind as WorkspaceProjectKind) &&
    typeof grant.ownerId === "string" &&
    (grant.parentId === null || typeof grant.parentId === "string") &&
    typeof grant.description === "string" &&
    typeof grant.sortOrder === "number" &&
    Number.isFinite(grant.sortOrder) &&
    typeof grant.archived === "boolean" &&
    Number.isSafeInteger(grant.version) &&
    (grant.version ?? 0) > 0 &&
    Number.isSafeInteger(grant.openTaskCount) &&
    (grant.openTaskCount ?? -1) >= 0
  );
}

function validSection(row: unknown): row is WorkspaceSection {
  if (!row || typeof row !== "object") return false;
  const section = row as Partial<WorkspaceSection>;
  return (
    typeof section.id === "string" &&
    section.id.length > 0 &&
    typeof section.projectId === "string" &&
    section.projectId.length > 0 &&
    typeof section.name === "string" &&
    typeof section.description === "string" &&
    typeof section.sortOrder === "number" &&
    Number.isFinite(section.sortOrder) &&
    typeof section.collapsed === "boolean" &&
    typeof section.archived === "boolean" &&
    Number.isSafeInteger(section.version) &&
    (section.version ?? 0) > 0
  );
}

function validLabel(row: unknown): row is WorkspaceLabel {
  if (!row || typeof row !== "object") return false;
  const label = row as Partial<WorkspaceLabel>;
  return (
    typeof label.id === "string" &&
    label.id.length > 0 &&
    typeof label.name === "string" &&
    validLabelColor(label.color) &&
    (label.projectId === null || typeof label.projectId === "string") &&
    typeof label.archived === "boolean"
  );
}

function validVersion(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function cloneRecurrence(spec: RecurrenceSpec | null): RecurrenceSpec | null {
  if (!spec) return null;
  return {
    ...spec,
    ...(spec.daysOfWeek ? { daysOfWeek: [...spec.daysOfWeek] } : {}),
  };
}

function validViewPreference(row: unknown): row is WorkspaceViewPreference {
  if (!row || typeof row !== "object") return false;
  const pref = row as Partial<WorkspaceViewPreference>;
  return (
    validViewKey(pref.viewKey) &&
    validLayoutView(pref.layout) &&
    validGroupByOption(pref.groupBy) &&
    (pref.calendarSpan === null || validCalendarSpan(pref.calendarSpan)) &&
    (pref.boardGroupKey === null || validBoardGroupKey(pref.boardGroupKey)) &&
    (pref.tableColumns === undefined ||
      pref.tableColumns === null ||
      validTableColumns(pref.tableColumns))
  );
}

function validFocusSessionOp(
  row: unknown,
): row is Extract<WorkspaceOperation, { kind: "focus.recordSession" }> {
  if (!row || typeof row !== "object") return false;
  const op = row as Partial<Extract<WorkspaceOperation, { kind: "focus.recordSession" }>>;
  if (op.kind !== "focus.recordSession") return false;
  if (typeof op.id !== "string" || op.id.length === 0) return false;
  if (typeof op.sessionId !== "string" || op.sessionId.length === 0) return false;
  if (typeof op.taskId !== "string" || op.taskId.length === 0) return false;
  if (typeof op.projectId !== "string" || op.projectId.length === 0) return false;
  if (!validFocusMode(op.mode)) return false;
  if (!validIsoTimestamp(op.startedAt) || !validIsoTimestamp(op.completedAt)) return false;
  if (Date.parse(op.startedAt) > Date.parse(op.completedAt)) return false;
  if (!validFocusDurationSeconds(op.durationSeconds)) return false;
  if (op.mode === "countdown") {
    if (!validFocusDurationSeconds(op.plannedSeconds)) return false;
  } else if (op.plannedSeconds !== null) {
    return false;
  }
  return true;
}

function validPendingFocusSessionEntry(row: unknown): row is PendingFocusSessionEntry {
  if (!row || typeof row !== "object") return false;
  const entry = row as Partial<PendingFocusSessionEntry>;
  return (
    typeof entry.grantId === "string" &&
    entry.grantId.length > 0 &&
    validFocusSessionOp(entry.operation)
  );
}

function validTask(row: unknown, kind: WorkspaceProjectKind): row is WorkspaceTask {
  if (!row || typeof row !== "object") return false;
  const task = row as Partial<WorkspaceTask>;
  const personal = kind === "inbox" || kind === "personal";
  const titleValid = personal || task.deleted === true ? validInboxText(task.title) : validSharedTitle(task.title);
  return (
    typeof task.id === "string" &&
    task.id.length > 0 &&
    typeof task.projectId === "string" &&
    task.projectId.length > 0 &&
    (task.sectionId === null || typeof task.sectionId === "string") &&
    (task.parentId === null || typeof task.parentId === "string") &&
    validVersion(task.parentVersion) &&
    typeof task.sortOrder === "number" &&
    Number.isFinite(task.sortOrder) &&
    titleValid &&
    validVersion(task.titleVersion) &&
    typeof task.description === "string" &&
    validVersion(task.descriptionVersion) &&
    validPriority(task.priority) &&
    validVersion(task.priorityVersion) &&
    validVersion(task.sectionVersion) &&
    typeof task.completed === "boolean" &&
    validVersion(task.completedVersion) &&
    (task.completedAt === null || typeof task.completedAt === "string") &&
    (task.dueDate === null || validCivilDate(task.dueDate)) &&
    (task.dueTime === null || validWallTime(task.dueTime)) &&
    (task.dueTz === null || validTimeZone(task.dueTz)) &&
    (task.durationMinutes === null || validDurationMinutes(task.durationMinutes)) &&
    (task.deadlineDate === null || validCivilDate(task.deadlineDate)) &&
    (task.recurrence === null || validRecurrenceSpec(task.recurrence)) &&
    (task.occurrenceId === null ||
      (typeof task.occurrenceId === "string" && task.occurrenceId.length > 0)) &&
    validVersion(task.scheduleVersion) &&
    validVersion(task.durationVersion) &&
    validVersion(task.deadlineVersion) &&
    validTaskReminders(task.reminders) &&
    validVersion(task.reminderVersion) &&
    typeof task.remindersPaused === "boolean" &&
    typeof task.deleted === "boolean" &&
    Array.isArray(task.labelIds) &&
    task.labelIds.every(id => typeof id === "string") &&
    (task.privateUrls === undefined ||
      (Array.isArray(task.privateUrls) && task.privateUrls.every(url => typeof url === "string")))
  );
}

export async function postWorkspace(resource: string, body: object) {
  let response: Response;
  try {
    response = await fetch("/api/workspace/" + resource, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      credentials: "same-origin",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new WorkspaceSyncError("offline");
  }
  if (response.status === 401) throw new WorkspaceSyncError("session");
  if (response.status === 403) {
    let payload: { error?: unknown } | null = null;
    try {
      payload = (await response.json()) as { error?: unknown };
    } catch {
      payload = null;
    }
    if (payload?.error === "revoked") throw new WorkspaceSyncError("revoked");
    throw new WorkspaceSyncError("blocked");
  }
  if (response.status === 400 || response.status === 409) throw new WorkspaceSyncError("blocked");
  if (response.status === 429 || response.status >= 500 || !response.ok) {
    throw new WorkspaceSyncError("offline");
  }
  try {
    return await response.json();
  } catch {
    throw new WorkspaceSyncError("blocked");
  }
}

async function fetchGrants(scope: InboxScope): Promise<WorkspaceProjectGrant[]> {
  const rows: WorkspaceProjectGrant[] = [];
  let after: string | null = null;
  for (;;) {
    const page = (await postWorkspace("grants", { scope, after })) as {
      projects?: unknown;
      more?: unknown;
    };
    if (
      !Array.isArray(page?.projects) ||
      typeof page.more !== "boolean" ||
      page.projects.length > PAGE_LIMIT ||
      (page.more && page.projects.length === 0)
    ) {
      throw new WorkspaceSyncError("blocked");
    }
    for (const item of page.projects) {
      if (!validGrant(item) || item.projectId <= (after ?? "")) {
        throw new WorkspaceSyncError("blocked");
      }
      rows.push(item);
      after = item.projectId;
    }
    if (!page.more) return rows;
  }
}

async function fetchPersonalLabels(scope: InboxScope): Promise<WorkspaceLabel[]> {
  const payload = (await postWorkspace("labels", { scope })) as { labels?: unknown };
  if (!Array.isArray(payload?.labels) || !payload.labels.every(validLabel)) {
    throw new WorkspaceSyncError("blocked");
  }
  return payload.labels;
}

async function fetchViewPreferences(scope: InboxScope): Promise<WorkspaceViewPreference[]> {
  const payload = (await postWorkspace("preferences", { scope })) as { preferences?: unknown };
  if (
    !Array.isArray(payload?.preferences) ||
    !payload.preferences.every(validViewPreference)
  ) {
    throw new WorkspaceSyncError("blocked");
  }
  return payload.preferences;
}

async function fetchFocusSessions(scope: InboxScope): Promise<WorkspaceFocusSession[]> {
  const rows: WorkspaceFocusSession[] = [];
  let after: string | null = null;
  for (;;) {
    const page = (await postWorkspace("focus-sessions", { scope, after })) as {
      sessions?: unknown;
      more?: unknown;
    };
    if (
      !Array.isArray(page?.sessions) ||
      typeof page.more !== "boolean" ||
      page.sessions.length > PAGE_LIMIT ||
      (page.more && page.sessions.length === 0)
    ) {
      throw new WorkspaceSyncError("blocked");
    }
    for (const item of page.sessions) {
      if (!validWorkspaceFocusSession(item) || item.id <= (after ?? "")) {
        throw new WorkspaceSyncError("blocked");
      }
      rows.push(item);
      after = item.id;
    }
    if (!page.more) return rows;
  }
}

async function fetchSnapshot(scope: ProjectScope, kind: WorkspaceProjectKind) {
  const tasks: WorkspaceTask[] = [];
  let sections: WorkspaceSection[] = [];
  let labels: WorkspaceLabel[] = [];
  let after: string | null = null;
  for (;;) {
    const page = (await postWorkspace("snapshot", { scope, after })) as {
      tasks?: unknown;
      sections?: unknown;
      labels?: unknown;
      more?: unknown;
    };
    if (
      !Array.isArray(page?.tasks) ||
      typeof page.more !== "boolean" ||
      page.tasks.length > PAGE_LIMIT ||
      (page.more && page.tasks.length === 0)
    ) {
      throw new WorkspaceSyncError("blocked");
    }
    if (after === null) {
      if (
        !Array.isArray(page.sections) ||
        !page.sections.every(validSection) ||
        !Array.isArray(page.labels) ||
        !page.labels.every(validLabel)
      ) {
        throw new WorkspaceSyncError("blocked");
      }
      sections = page.sections;
      labels = page.labels;
    }
    for (const item of page.tasks) {
      if (!validTask(item, kind) || item.id <= (after ?? "")) {
        throw new WorkspaceSyncError("blocked");
      }
      tasks.push(item);
      after = item.id;
    }
    if (!page.more) return { tasks, sections, labels };
  }
}

function toLocalProject(grant: WorkspaceProjectGrant | LocalWorkspaceProject): LocalWorkspaceProject {
  if ("tasks" in grant && Array.isArray(grant.tasks)) {
    return {
      ...grant,
      tasks: [...grant.tasks],
      sections: [...grant.sections],
      labels: [...grant.labels],
      pending: [...grant.pending],
      drafts: { ...grant.drafts },
      conflicts: { ...grant.conflicts },
    };
  }
  return {
    ...grant,
    tasks: [],
    sections: [],
    labels: [],
    loaded: true,
    pending: [],
    drafts: {},
    conflicts: {},
  };
}

function mergeGrantFields(
  existing: LocalWorkspaceProject,
  grant: WorkspaceProjectGrant,
): LocalWorkspaceProject {
  return {
    ...existing,
    creating: false,
    projectId: grant.projectId,
    grantId: grant.grantId,
    name: grant.name,
    kind: grant.kind,
    role: grant.role,
    ownerId: grant.ownerId,
    parentId: grant.parentId,
    description: grant.description,
    sortOrder: grant.sortOrder,
    archived: grant.archived,
    version: grant.version,
    openTaskCount: grant.openTaskCount,
  };
}

export function mergeConflictDraft(
  existing: WorkspaceConflictDraft | undefined,
  op: WorkspaceOperation,
  rawFields: WorkspaceConflictField[],
): WorkspaceConflictDraft | undefined {
  if (
    op.kind !== "task.update" &&
    op.kind !== "task.completeOccurrence" &&
    op.kind !== "task.move" &&
    op.kind !== "task.delete"
  ) {
    return existing;
  }
  const fields = new Set<WorkspaceConflictField>(existing?.fields ?? []);
  for (const field of rawFields) fields.add(field);
  const deleted = existing?.deleted === true || fields.has("deleted");
  const completedVsReschedule =
    existing?.completedVsReschedule === true || fields.has("completed-vs-reschedule");
  const draft: WorkspaceConflictDraft = {
    ...existing,
    fields: [...fields],
    deleted,
    ...(completedVsReschedule ? { completedVsReschedule: true } : {}),
  };
  if (op.kind === "task.update") {
    const keepAll = rawFields.length === 0 || deleted;
    if (op.title !== undefined && (keepAll || fields.has("title"))) {
      draft.localTitle = op.title.value;
      draft.titleBaseVersion = op.title.baseVersion;
      if (rawFields.length === 0) fields.add("title");
    }
    if (op.description !== undefined && (keepAll || fields.has("description"))) {
      draft.localDescription = op.description.value;
      draft.descriptionBaseVersion = op.description.baseVersion;
      if (rawFields.length === 0) fields.add("description");
    }
    if (op.priority !== undefined && (keepAll || fields.has("priority"))) {
      draft.localPriority = op.priority.value;
      draft.priorityBaseVersion = op.priority.baseVersion;
      if (rawFields.length === 0) fields.add("priority");
    }
    if (op.sectionId !== undefined && (keepAll || fields.has("sectionId"))) {
      draft.localSectionId = op.sectionId.value;
      draft.sectionBaseVersion = op.sectionId.baseVersion;
      if (rawFields.length === 0) fields.add("sectionId");
    }
    if (op.parentId !== undefined && (keepAll || fields.has("parentId"))) {
      draft.localParentId = op.parentId.value;
      draft.parentBaseVersion = op.parentId.baseVersion;
      if (rawFields.length === 0) fields.add("parentId");
    }
    if (
      op.completed !== undefined &&
      (keepAll || fields.has("completed") || fields.has("completed-vs-reschedule"))
    ) {
      draft.localCompleted = op.completed.value;
      draft.completedBaseVersion = op.completed.baseVersion;
      if (rawFields.length === 0) fields.add("completed");
    }
    if (
      op.schedule !== undefined &&
      (keepAll || fields.has("schedule") || fields.has("completed-vs-reschedule"))
    ) {
      draft.localDueDate = op.schedule.value.dueDate;
      draft.localDueTime = op.schedule.value.dueTime;
      draft.localDueTz = op.schedule.value.dueTz;
      draft.localRecurrence = cloneRecurrence(op.schedule.value.recurrence);
      draft.scheduleBaseVersion = op.schedule.baseVersion;
      if (rawFields.length === 0) fields.add("schedule");
    }
    if (op.durationMinutes !== undefined && (keepAll || fields.has("durationMinutes"))) {
      draft.localDurationMinutes = op.durationMinutes.value;
      draft.durationBaseVersion = op.durationMinutes.baseVersion;
      if (rawFields.length === 0) fields.add("durationMinutes");
    }
    if (op.deadlineDate !== undefined && (keepAll || fields.has("deadlineDate"))) {
      draft.localDeadlineDate = op.deadlineDate.value;
      draft.deadlineBaseVersion = op.deadlineDate.baseVersion;
      if (rawFields.length === 0) fields.add("deadlineDate");
    }
    if (op.reminders !== undefined && (keepAll || fields.has("reminders"))) {
      draft.localReminders = op.reminders.value.map(reminder => ({ ...reminder }));
      draft.reminderBaseVersion = op.reminders.baseVersion;
      if (rawFields.length === 0) fields.add("reminders");
    }
    draft.fields = [...fields];
  } else if (op.kind === "task.completeOccurrence") {
    if (op.expectedScheduleVersion !== undefined) {
      draft.scheduleBaseVersion = op.expectedScheduleVersion;
    }
    if (completedVsReschedule || fields.has("completed")) {
      draft.localCompleted = true;
    }
    draft.fields = [...fields];
  }
  return draft;
}

export function buildConflictResolutionOp(
  project: Pick<LocalWorkspaceProject, "projectId" | "kind">,
  taskId: string,
  resolution: "keep-server" | "use-local" | "save-as-new" | "discard",
  merged: WorkspaceConflictDraft | undefined,
  serverTask: WorkspaceTask | undefined,
): WorkspaceOperation | undefined {
  const shouldClearPause =
    merged?.completedVsReschedule === true || serverTask?.remindersPaused === true;

  if (resolution === "keep-server") {
    if (shouldClearPause && serverTask && !serverTask.deleted) {
      return {
        id: crypto.randomUUID(),
        kind: "task.update",
        taskId,
        projectId: project.projectId,
        clearRemindersPaused: true,
      };
    }
    return undefined;
  }

  if (resolution === "use-local" && merged && !merged.deleted && serverTask) {
    const hasLocalSchedule =
      merged.localDueDate !== undefined ||
      merged.localDueTime !== undefined ||
      merged.localDueTz !== undefined ||
      merged.localRecurrence !== undefined;
    const scheduleDueDate =
      merged.localDueDate !== undefined ? merged.localDueDate : serverTask.dueDate;
    const scheduleValue: TaskScheduleInput =
      scheduleDueDate === null
        ? { dueDate: null, dueTime: null, dueTz: null, recurrence: null }
        : {
            dueDate: scheduleDueDate,
            dueTime:
              merged.localDueTime !== undefined ? merged.localDueTime : serverTask.dueTime,
            dueTz: merged.localDueTz !== undefined ? merged.localDueTz : serverTask.dueTz,
            recurrence:
              merged.localRecurrence !== undefined
                ? cloneRecurrence(merged.localRecurrence)
                : cloneRecurrence(serverTask.recurrence),
          };

    return {
      id: crypto.randomUUID(),
      kind: "task.update",
      taskId,
      projectId: project.projectId,
      ...(merged.localTitle !== undefined
        ? { title: { value: merged.localTitle, baseVersion: serverTask.titleVersion } }
        : {}),
      ...(merged.localDescription !== undefined
        ? {
            description: {
              value: merged.localDescription,
              baseVersion: serverTask.descriptionVersion,
            },
          }
        : {}),
      ...(merged.localPriority !== undefined
        ? {
            priority: {
              value: merged.localPriority,
              baseVersion: serverTask.priorityVersion,
            },
          }
        : {}),
      ...(merged.localSectionId !== undefined
        ? {
            sectionId: {
              value: merged.localSectionId,
              baseVersion: serverTask.sectionVersion,
            },
          }
        : {}),
      ...(merged.localParentId !== undefined
        ? {
            parentId: {
              value: merged.localParentId,
              baseVersion: serverTask.parentVersion,
            },
          }
        : {}),
      ...(merged.localCompleted !== undefined
        ? {
            completed: {
              value: merged.localCompleted,
              baseVersion: serverTask.completedVersion,
            },
          }
        : {}),
      ...(hasLocalSchedule
        ? {
            schedule: {
              value: scheduleValue,
              baseVersion: serverTask.scheduleVersion,
            },
          }
        : {}),
      ...(merged.localDurationMinutes !== undefined
        ? {
            durationMinutes: {
              value: merged.localDurationMinutes,
              baseVersion: serverTask.durationVersion,
            },
          }
        : {}),
      ...(merged.localDeadlineDate !== undefined
        ? {
            deadlineDate: {
              value: merged.localDeadlineDate,
              baseVersion: serverTask.deadlineVersion,
            },
          }
        : {}),
      ...(merged.localReminders !== undefined
        ? {
            reminders: {
              value: merged.localReminders.map(reminder => ({ ...reminder })),
              baseVersion: serverTask.reminderVersion,
            },
          }
        : {}),
      ...(shouldClearPause ? { clearRemindersPaused: true } : {}),
    };
  }

  if (
    (resolution === "save-as-new" ||
      (resolution === "use-local" && (!serverTask || merged?.deleted))) &&
    merged
  ) {
    const allowPrivateUrls = project.kind === "inbox" || project.kind === "personal";
    const dueDate =
      merged.localDueDate !== undefined ? merged.localDueDate : (serverTask?.dueDate ?? null);
    const dueTime =
      dueDate === null
        ? null
        : merged.localDueTime !== undefined
          ? merged.localDueTime
          : (serverTask?.dueTime ?? null);
    const dueTz =
      dueDate === null
        ? null
        : merged.localDueTz !== undefined
          ? merged.localDueTz
          : (serverTask?.dueTz ?? null);
    const recurrence =
      dueDate === null
        ? null
        : merged.localRecurrence !== undefined
          ? cloneRecurrence(merged.localRecurrence)
          : cloneRecurrence(serverTask?.recurrence ?? null);
    const durationMinutes =
      merged.localDurationMinutes !== undefined
        ? merged.localDurationMinutes
        : (serverTask?.durationMinutes ?? null);
    const deadlineDate =
      merged.localDeadlineDate !== undefined
        ? merged.localDeadlineDate
        : (serverTask?.deadlineDate ?? null);
    const reminders =
      merged.localReminders !== undefined
        ? merged.localReminders.map(reminder => ({ ...reminder }))
        : serverTask?.reminders?.length
          ? serverTask.reminders.map(reminder => ({ ...reminder }))
          : undefined;
    return {
      id: crypto.randomUUID(),
      kind: "task.create",
      taskId: crypto.randomUUID(),
      projectId: project.projectId,
      title: merged.localTitle ?? serverTask?.title ?? "Untitled task",
      ...(merged.localDescription !== undefined || serverTask?.description
        ? { description: merged.localDescription ?? serverTask?.description ?? "" }
        : {}),
      ...(merged.localPriority !== undefined || serverTask?.priority !== undefined
        ? { priority: merged.localPriority ?? serverTask?.priority ?? 4 }
        : {}),
      ...(merged.localSectionId !== undefined
        ? { sectionId: merged.localSectionId }
        : serverTask?.sectionId !== undefined
          ? { sectionId: serverTask.sectionId }
          : {}),
      ...(serverTask?.labelIds.length ? { labelIds: [...serverTask.labelIds] } : {}),
      ...(allowPrivateUrls && serverTask?.privateUrls?.length
        ? { privateUrls: [...serverTask.privateUrls] }
        : {}),
      ...(dueDate !== null ? { dueDate } : {}),
      ...(dueTime !== null ? { dueTime } : {}),
      ...(dueTz !== null ? { dueTz } : {}),
      ...(durationMinutes !== null ? { durationMinutes } : {}),
      ...(deadlineDate !== null ? { deadlineDate } : {}),
      ...(recurrence !== null ? { recurrence } : {}),
      ...(reminders ? { reminders } : {}),
    };
  }

  return undefined;
}

function collectLocalDescendantIds(
  tasks: Map<string, WorkspaceTask>,
  rootId: string,
): Set<string> {
  const ids = new Set<string>([rootId]);
  const childrenByParent = new Map<string, string[]>();
  for (const task of tasks.values()) {
    if (task.deleted || task.parentId === null) continue;
    const list = childrenByParent.get(task.parentId);
    if (list) list.push(task.id);
    else childrenByParent.set(task.parentId, [task.id]);
  }
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenByParent.get(current);
    if (!children) continue;
    for (const childId of children) {
      if (!ids.has(childId)) {
        ids.add(childId);
        queue.push(childId);
      }
    }
  }
  return ids;
}

function projectTaskMap(project: LocalWorkspaceProject): Map<string, WorkspaceTask> {
  const tasks = new Map<string, WorkspaceTask>(
    project.tasks.map(task => [
      task.id,
      {
        ...task,
        labelIds: [...task.labelIds],
        reminders: task.reminders.map(reminder => ({ ...reminder })),
        recurrence: cloneRecurrence(task.recurrence),
        ...(task.privateUrls ? { privateUrls: [...task.privateUrls] } : {}),
      },
    ]),
  );
  for (const op of project.pending) {
    if (op.kind === "task.create") {
      const dueDate = op.dueDate ?? null;
      const parentId = op.parentId ?? null;
      const sectionId =
        op.sectionId !== undefined
          ? op.sectionId
          : parentId !== null
            ? (tasks.get(parentId)?.sectionId ?? null)
            : null;
      tasks.set(op.taskId, {
        id: op.taskId,
        projectId: op.projectId,
        sectionId,
        parentId,
        parentVersion: 1,
        sortOrder: tasks.size + 1,
        title: op.title,
        titleVersion: 1,
        description: op.description ?? "",
        descriptionVersion: 1,
        priority: op.priority ?? 4,
        priorityVersion: 1,
        sectionVersion: 1,
        completed: false,
        completedVersion: 1,
        completedAt: null,
        dueDate,
        dueTime: dueDate ? (op.dueTime ?? null) : null,
        dueTz: dueDate ? (op.dueTz ?? null) : null,
        durationMinutes: op.durationMinutes ?? null,
        deadlineDate: op.deadlineDate ?? null,
        recurrence: dueDate ? cloneRecurrence(op.recurrence ?? null) : null,
        occurrenceId: dueDate ? `local-${op.taskId}` : null,
        scheduleVersion: 1,
        durationVersion: 1,
        deadlineVersion: 1,
        reminders: op.reminders ? op.reminders.map(reminder => ({ ...reminder })) : [],
        reminderVersion: 1,
        remindersPaused: false,
        deleted: false,
        labelIds: op.labelIds ? [...op.labelIds] : [],
        ...(op.privateUrls?.length ? { privateUrls: [...op.privateUrls] } : {}),
      });
    } else if (op.kind === "task.update") {
      const task = tasks.get(op.taskId);
      if (!task) continue;
      if (op.title !== undefined) task.title = op.title.value;
      if (op.description !== undefined) task.description = op.description.value;
      if (op.priority !== undefined) task.priority = op.priority.value;
      if (op.sectionId !== undefined) task.sectionId = op.sectionId.value;
      if (op.parentId !== undefined) task.parentId = op.parentId.value;
      if (op.completed !== undefined) {
        task.completed = op.completed.value;
        task.completedAt = op.completed.value ? (task.completedAt ?? new Date().toISOString()) : null;
      }
      if (op.schedule !== undefined) {
        const next = op.schedule.value;
        if (next.dueDate === null) {
          task.dueDate = null;
          task.dueTime = null;
          task.dueTz = null;
          task.recurrence = null;
          task.occurrenceId = null;
        } else {
          task.dueDate = next.dueDate;
          task.dueTime = next.dueTime;
          task.dueTz = next.dueTz;
          task.recurrence = cloneRecurrence(next.recurrence);
          task.occurrenceId =
            next.occurrenceId !== undefined ? next.occurrenceId : (task.occurrenceId ?? `local-${task.id}`);
        }
      }
      if (op.durationMinutes !== undefined) task.durationMinutes = op.durationMinutes.value;
      if (op.deadlineDate !== undefined) task.deadlineDate = op.deadlineDate.value;
      if (op.reminders !== undefined) {
        task.reminders = op.reminders.value.map(reminder => ({ ...reminder }));
      }
      if (op.clearRemindersPaused) task.remindersPaused = false;
    } else if (op.kind === "task.completeOccurrence") {
      const task = tasks.get(op.taskId);
      if (!task) continue;
      if (!op.forever && task.dueDate && task.recurrence) {
        const { nextDueDate, nextRecurrence } = advanceOccurrence(
          task.dueDate,
          task.recurrence,
          op.completedOnDate,
        );
        if (nextDueDate && nextRecurrence) {
          task.dueDate = nextDueDate;
          task.recurrence = cloneRecurrence(nextRecurrence);
          task.occurrenceId = `local-${task.id}-${nextDueDate}`;
          task.completed = false;
          task.completedAt = null;
        } else {
          task.completed = true;
          task.completedAt = task.completedAt ?? new Date().toISOString();
        }
      } else {
        task.completed = true;
        task.completedAt = task.completedAt ?? new Date().toISOString();
      }
    } else if (op.kind === "task.setLabels") {
      const task = tasks.get(op.taskId);
      if (!task) continue;
      const next = new Set(task.labelIds);
      for (const id of op.removeLabelIds ?? []) next.delete(id);
      for (const id of op.addLabelIds ?? []) next.add(id);
      task.labelIds = [...next];
    } else if (op.kind === "task.move") {
      if (op.fromProjectId === project.projectId) {
        for (const id of collectLocalDescendantIds(tasks, op.taskId)) {
          tasks.delete(id);
        }
      }
    } else if (op.kind === "task.delete") {
      for (const id of collectLocalDescendantIds(tasks, op.taskId)) {
        const task = tasks.get(id);
        if (task) task.deleted = true;
      }
    }
  }
  if (project.role === "viewer") {
    for (const task of tasks.values()) task.readOnly = true;
  }
  return tasks;
}

export function visibleWorkspaceTasks(
  project: LocalWorkspaceProject,
  includeCompleted = false,
): WorkspaceTask[] {
  const tasks = projectTaskMap(project);
  return [...tasks.values()].filter(task => !task.deleted && (includeCompleted || !task.completed));
}

export function visibleFocusSessions(
  meta: Pick<WorkspaceMetaState, "focusSessions" | "focusPending">,
): WorkspaceFocusSession[] {
  const byId = new Map<string, WorkspaceFocusSession>();
  for (const session of meta.focusSessions) {
    byId.set(session.id, session);
  }
  for (const entry of meta.focusPending) {
    const op = entry.operation;
    if (byId.has(op.sessionId)) continue;
    byId.set(op.sessionId, {
      id: op.sessionId,
      taskId: op.taskId,
      projectId: op.projectId,
      mode: op.mode,
      startedAt: op.startedAt,
      completedAt: op.completedAt,
      durationSeconds: op.durationSeconds,
      plannedSeconds: op.plannedSeconds,
    });
  }
  return [...byId.values()].sort((a, b) => {
    if (a.completedAt !== b.completedAt) {
      return a.completedAt < b.completedAt ? 1 : -1;
    }
    if (a.id !== b.id) {
      return a.id < b.id ? 1 : -1;
    }
    return 0;
  });
}

export function sortWorkspaceProjects(projects: LocalWorkspaceProject[]): LocalWorkspaceProject[] {
  return [...projects].sort((a, b) => {
    const aInbox = a.kind === "inbox" ? 0 : 1;
    const bInbox = b.kind === "inbox" ? 0 : 1;
    if (aInbox !== bInbox) return aInbox - bInbox;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;
    return a.projectId.localeCompare(b.projectId);
  });
}

function getPendingCreateProjectIds(ops: WorkspaceOperation[]): Set<string> {
  const ids = new Set<string>();
  for (const op of ops) {
    if (op.kind === "project.create") ids.add(op.projectId);
  }
  return ids;
}

function getPendingCreateGrantIds(ops: WorkspaceOperation[]): Set<string> {
  const ids = new Set<string>();
  for (const op of ops) {
    if (op.kind === "project.create") ids.add(op.grantId);
  }
  return ids;
}

function getPendingPersonalLabelIds(ops: WorkspaceOperation[]): Set<string> {
  const ids = new Set<string>();
  for (const op of ops) {
    if (op.kind === "label.create" && op.projectId === null) ids.add(op.labelId);
  }
  return ids;
}

function getPendingViewPreferenceKeys(ops: WorkspaceOperation[]): Set<string> {
  const keys = new Set<string>();
  for (const op of ops) {
    if (op.kind === "view.setPreference") keys.add(op.viewKey);
  }
  return keys;
}

function purgeProjectViewPreferences(
  meta: WorkspaceMetaState,
  project: LocalWorkspaceProject,
): boolean {
  const keysToRemove = new Set<string>([`project:${project.projectId}`]);
  for (const label of project.labels) {
    if (label.projectId === project.projectId) {
      keysToRemove.add(`label:${label.id}`);
    }
  }
  let changed = false;
  let nextPrefs = meta.viewPreferences;
  for (const viewKey of keysToRemove) {
    if (viewKey in nextPrefs) {
      if (nextPrefs === meta.viewPreferences) nextPrefs = { ...meta.viewPreferences };
      delete nextPrefs[viewKey];
      changed = true;
    }
  }
  if (changed) {
    meta.viewPreferences = nextPrefs;
  }
  const nextPending = meta.accountPending.filter(
    op => !(op.kind === "view.setPreference" && keysToRemove.has(op.viewKey)),
  );
  if (nextPending.length !== meta.accountPending.length) {
    meta.accountPending = nextPending;
    changed = true;
  }
  return changed;
}

function purgeProjectFocusState(
  meta: WorkspaceMetaState,
  project: LocalWorkspaceProject,
): boolean {
  const taskIds = new Set<string>();
  for (const task of project.tasks) {
    taskIds.add(task.id);
  }
  for (const op of project.pending) {
    if ("taskId" in op && typeof op.taskId === "string" && op.taskId.length > 0) {
      taskIds.add(op.taskId);
    }
  }

  let changed = false;

  const nextPending = meta.focusPending.filter(
    entry =>
      entry.grantId !== project.grantId &&
      entry.operation.projectId !== project.projectId &&
      !taskIds.has(entry.operation.taskId),
  );
  if (nextPending.length !== meta.focusPending.length) {
    meta.focusPending = nextPending;
    changed = true;
  }

  let sessionsChanged = false;
  const nextSessions = meta.focusSessions.map(session => {
    if (
      session.projectId === project.projectId ||
      (session.taskId !== null && taskIds.has(session.taskId))
    ) {
      sessionsChanged = true;
      return { ...session, taskId: null, projectId: null };
    }
    return session;
  });
  if (sessionsChanged) {
    meta.focusSessions = nextSessions;
    changed = true;
  }

  if (
    meta.activeFocusTimer &&
    (meta.activeFocusTimer.grantId === project.grantId ||
      meta.activeFocusTimer.projectId === project.projectId ||
      taskIds.has(meta.activeFocusTimer.taskId))
  ) {
    meta.activeFocusTimer = null;
    changed = true;
  }

  return changed;
}

function referencesAnyLabel(op: WorkspaceOperation, labelIds: Set<string>): boolean {
  if (labelIds.size === 0) return false;
  if (op.kind === "task.create" && op.labelIds?.some(id => labelIds.has(id))) return true;
  if (op.kind === "task.setLabels") {
    if (op.addLabelIds?.some(id => labelIds.has(id))) return true;
    if (op.removeLabelIds?.some(id => labelIds.has(id))) return true;
  }
  if (op.kind === "label.update" && labelIds.has(op.labelId)) return true;
  return false;
}

// Never enqueue a move with a stale or unconfirmed audience.
export async function moveWithAudience(
  scope: ProjectScope,
  operation: Extract<WorkspaceOperation, { kind: "task.move" }>,
): Promise<AttachmentAudienceResult | undefined> {
  if (!operation.attachmentConfirmation) {
    const { taskId, toGrantId, toProjectId } = operation;
    const preview = await fetchAttachmentAudience({ scope, taskId }, toGrantId, toProjectId);
    if (preview.count) return preview;
  }
  try {
    const receipt = verifyReceipt(await postWorkspace("operations", { scope, operation }), operation.id);
    if (receipt.outcome !== "applied") throw new WorkspaceSyncError("blocked");
  } catch (error) {
    if (error instanceof WorkspaceSyncError && error.message === "offline") {
      throw new Error("Connect to check who can see the images. Refresh the task before trying again.");
    }
    throw new Error("The task or its audience may have changed. Review the destination and try again.");
  }
}

function verifyReceipt(result: unknown, expectedId: string): WorkspaceReceipt {
  if (!result || typeof result !== "object") throw new WorkspaceSyncError("blocked");
  const receipt = result as Partial<WorkspaceReceipt>;
  if (
    receipt.receipt !== expectedId ||
    (receipt.outcome !== "applied" && receipt.outcome !== "conflict")
  ) {
    throw new WorkspaceSyncError("blocked");
  }
  return {
    receipt: receipt.receipt,
    outcome: receipt.outcome,
    conflicts: Array.isArray(receipt.conflicts)
      ? receipt.conflicts.filter((f): f is WorkspaceConflictField =>
          typeof f === "string" && CONFLICT_FIELDS.has(f as WorkspaceConflictField),
        )
      : undefined,
  };
}

function projectOpMatchesProject(op: WorkspaceOperation, projectId: string): boolean {
  if (op.kind === "task.move") return op.fromProjectId === projectId;
  if (op.kind === "label.update") return true;
  if (op.kind === "label.create") return op.projectId === projectId;
  if (op.kind === "view.setPreference") return false;
  if (op.kind === "focus.recordSession") return false;
  return op.projectId === projectId;
}

export async function openWorkspace(scope: InboxScope) {
  if (!scope.ownerId || !scope.generation) throw new Error("Missing workspace scope");
  const name = "todowow:workspace:" + JSON.stringify([scope.ownerId, scope.generation]);
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains("projects")) {
      db.createObjectStore("projects", { keyPath: "grantId" });
    }
    if (!db.objectStoreNames.contains("meta")) {
      db.createObjectStore("meta", { keyPath: "key" });
    }
  };
  const db = await read(request);
  db.onversionchange = () => db.close();

  const channel: BroadcastChannel | null =
    typeof BroadcastChannel === "function" ? new BroadcastChannel(name) : null;

  function broadcast(message: WorkspaceBroadcastMessage) {
    try {
      channel?.postMessage(message);
    } catch {
      // Ignore closed channel errors during teardown.
    }
  }

  async function withLock<T>(work: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (locks && typeof locks.request === "function") {
      return locks.request(name, work);
    }
    return work();
  }

  async function transaction<T>(
    storeNames: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const tx = db.transaction(storeNames, mode, { durability: "strict" });
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Local save aborted"));
    });
    try {
      const value = await work(tx);
      await done;
      return value;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // Already aborted by IndexedDB.
      }
      await done.catch(() => {});
      throw error;
    }
  }

  async function readMetaFromTx(metaStore: IDBObjectStore): Promise<WorkspaceMetaState> {
    const rows = (await read(metaStore.getAll())) as MetaRow[];
    const state: WorkspaceMetaState = {
      personalLabels: [],
      accountPending: [],
      inboxDraft: "",
      viewPreferences: {},
      focusSessions: [],
      focusPending: [],
      activeFocusTimer: null,
    };
    for (const row of rows) {
      if (row.key === "personalLabels" && Array.isArray(row.value)) {
        state.personalLabels = row.value;
      } else if (row.key === "accountPending" && Array.isArray(row.value)) {
        state.accountPending = row.value;
      } else if (row.key === "inboxDraft" && typeof row.value === "string") {
        state.inboxDraft = row.value;
      } else if (
        row.key === "viewPreferences" &&
        row.value &&
        typeof row.value === "object" &&
        !Array.isArray(row.value)
      ) {
        state.viewPreferences = row.value;
      } else if (row.key === "focusSessions" && Array.isArray(row.value)) {
        state.focusSessions = row.value.filter(validWorkspaceFocusSession);
      } else if (row.key === "focusPending" && Array.isArray(row.value)) {
        state.focusPending = row.value.filter(validPendingFocusSessionEntry);
      } else if (row.key === "activeFocusTimer") {
        state.activeFocusTimer =
          row.value !== null && validActiveFocusTimerState(row.value) ? row.value : null;
      }
    }
    return state;
  }

  async function writeMetaToTx(metaStore: IDBObjectStore, state: WorkspaceMetaState) {
    await read(metaStore.put({ key: "personalLabels", value: state.personalLabels } satisfies MetaRow));
    await read(metaStore.put({ key: "accountPending", value: state.accountPending } satisfies MetaRow));
    await read(metaStore.put({ key: "inboxDraft", value: state.inboxDraft } satisfies MetaRow));
    await read(metaStore.put({ key: "viewPreferences", value: state.viewPreferences } satisfies MetaRow));
    await read(metaStore.put({ key: "focusSessions", value: state.focusSessions } satisfies MetaRow));
    await read(metaStore.put({ key: "focusPending", value: state.focusPending } satisfies MetaRow));
    await read(metaStore.put({ key: "activeFocusTimer", value: state.activeFocusTimer } satisfies MetaRow));
  }

  async function getState(): Promise<{ projects: LocalWorkspaceProject[]; meta: WorkspaceMetaState }> {
    return transaction(["projects", "meta"], "readonly", async tx => {
      const projects = (await read(tx.objectStore("projects").getAll())) as LocalWorkspaceProject[];
      const meta = await readMetaFromTx(tx.objectStore("meta"));
      return { projects: sortWorkspaceProjects(projects), meta };
    });
  }

  async function updateProject(
    grantId: string,
    edit: (project: LocalWorkspaceProject) => void,
  ): Promise<LocalWorkspaceProject> {
    return transaction(["projects"], "readwrite", async tx => {
      const store = tx.objectStore("projects");
      const current = (await read(store.get(grantId))) as LocalWorkspaceProject | undefined;
      if (!current) throw new WorkspaceSyncError("revoked");
      edit(current);
      await read(store.put(current));
      return current;
    });
  }

  async function updateMeta(edit: (meta: WorkspaceMetaState) => void): Promise<WorkspaceMetaState> {
    return transaction(["meta"], "readwrite", async tx => {
      const metaStore = tx.objectStore("meta");
      const current = await readMetaFromTx(metaStore);
      edit(current);
      await writeMetaToTx(metaStore, current);
      return current;
    });
  }

  async function enqueueAccountOp(
    op: WorkspaceOperation,
    optimisticProject?: WorkspaceProjectGrant | LocalWorkspaceProject,
    optimisticLabel?: WorkspaceLabel,
  ): Promise<{ meta: WorkspaceMetaState; project?: LocalWorkspaceProject }> {
    const result = await transaction(["projects", "meta"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const metaStore = tx.objectStore("meta");
      const meta = await readMetaFromTx(metaStore);
      meta.accountPending = [...meta.accountPending, op];

      if (optimisticLabel) {
        const index = meta.personalLabels.findIndex(label => label.id === optimisticLabel.id);
        if (index >= 0) {
          const next = [...meta.personalLabels];
          next[index] = optimisticLabel;
          meta.personalLabels = next;
        } else {
          meta.personalLabels = [...meta.personalLabels, optimisticLabel];
        }
      }
      await writeMetaToTx(metaStore, meta);

      let project: LocalWorkspaceProject | undefined;
      if (optimisticProject) {
        project = toLocalProject(optimisticProject);
        if (op.kind === "project.create") project.creating = true;
        await read(projectsStore.put(project));
      }
      return { meta, project };
    });
    broadcast({ type: "changed" });
    return result;
  }

  async function enqueueViewPreference(
    pref: WorkspaceViewPreference,
  ): Promise<WorkspaceMetaState> {
    if (!validViewPreference(pref)) {
      throw new Error("Invalid view preference.");
    }
    const nextMeta = await transaction(["meta"], "readwrite", async tx => {
      const metaStore = tx.objectStore("meta");
      const meta = await readMetaFromTx(metaStore);
      const existingPref = meta.viewPreferences[pref.viewKey];
      const nextTableColumns =
        pref.tableColumns !== undefined ? pref.tableColumns : existingPref?.tableColumns;
      const op: WorkspaceOperation = {
        id: crypto.randomUUID(),
        kind: "view.setPreference",
        viewKey: pref.viewKey,
        layout: pref.layout,
        groupBy: pref.groupBy,
        calendarSpan: pref.calendarSpan,
        boardGroupKey: pref.boardGroupKey,
        ...(pref.tableColumns !== undefined
          ? { tableColumns: pref.tableColumns === null ? null : [...pref.tableColumns] }
          : {}),
      };
      const filtered = meta.accountPending.filter(
        existing => !(existing.kind === "view.setPreference" && existing.viewKey === pref.viewKey),
      );
      meta.accountPending = [...filtered, op];
      meta.viewPreferences = {
        ...meta.viewPreferences,
        [pref.viewKey]: {
          viewKey: pref.viewKey,
          layout: pref.layout,
          groupBy: pref.groupBy,
          calendarSpan: pref.calendarSpan,
          boardGroupKey: pref.boardGroupKey,
          ...(nextTableColumns !== undefined
            ? { tableColumns: nextTableColumns === null ? null : [...nextTableColumns] }
            : {}),
        },
      };
      await writeMetaToTx(metaStore, meta);
      return meta;
    });
    broadcast({ type: "changed" });
    return nextMeta;
  }

  async function saveActiveFocusTimer(
    state: ActiveFocusTimerState | null,
  ): Promise<WorkspaceMetaState> {
    if (state !== null && !validActiveFocusTimerState(state)) {
      throw new Error("Invalid focus timer state.");
    }
    const nextMeta = await transaction(["meta"], "readwrite", async tx => {
      const metaStore = tx.objectStore("meta");
      const meta = await readMetaFromTx(metaStore);
      meta.activeFocusTimer = state ? { ...state } : null;
      await writeMetaToTx(metaStore, meta);
      return meta;
    });
    broadcast({ type: "changed" });
    return nextMeta;
  }

  async function enqueueFocusSession(
    grantId: string,
    op: Extract<WorkspaceOperation, { kind: "focus.recordSession" }>,
    nextTimerState: ActiveFocusTimerState | null,
  ): Promise<WorkspaceMetaState> {
    if (!grantId || !validFocusSessionOp(op)) {
      throw new Error("Invalid focus session.");
    }
    if (nextTimerState !== null && !validActiveFocusTimerState(nextTimerState)) {
      throw new Error("Invalid focus timer state.");
    }
    const nextMeta = await transaction(["projects", "meta"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const metaStore = tx.objectStore("meta");
      const project = (await read(projectsStore.get(grantId))) as LocalWorkspaceProject | undefined;
      if (!project || project.projectId !== op.projectId) {
        throw new WorkspaceSyncError("revoked");
      }
      const meta = await readMetaFromTx(metaStore);
      meta.focusPending = [...meta.focusPending, { grantId, operation: { ...op } }];
      meta.activeFocusTimer = nextTimerState ? { ...nextTimerState } : null;
      await writeMetaToTx(metaStore, meta);
      return meta;
    });
    broadcast({ type: "changed" });
    return nextMeta;
  }

  async function enqueueProjectOp(
    grantId: string,
    op: WorkspaceOperation,
  ): Promise<{ source: LocalWorkspaceProject; destination?: LocalWorkspaceProject }> {
    const result = await transaction(["projects"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const source = (await read(projectsStore.get(grantId))) as LocalWorkspaceProject | undefined;
      if (!source) throw new WorkspaceSyncError("revoked");

      let destination: LocalWorkspaceProject | undefined;
      if (op.kind === "task.move") {
        const currentTasks = projectTaskMap(source);
        const movingIds = collectLocalDescendantIds(currentTasks, op.taskId);
        const movingTasks = [...movingIds]
          .map(id => currentTasks.get(id))
          .filter((task): task is WorkspaceTask => task !== undefined && !task.deleted);
        const movingOpenCount = movingTasks.filter(task => !task.completed).length;
        source.pending = [...source.pending, op];
        source.openTaskCount = Math.max(0, source.openTaskCount - movingOpenCount);
        if (op.toGrantId !== grantId) {
          const target = (await read(projectsStore.get(op.toGrantId))) as
            | LocalWorkspaceProject
            | undefined;
          if (target && movingTasks.length > 0) {
            const targetSectionId = op.toSectionId ?? null;
            const nextTargetTasks = [...target.tasks];
            const indexById = new Map(nextTargetTasks.map((task, idx) => [task.id, idx]));
            for (const movingTask of movingTasks) {
              const movedTask: WorkspaceTask = {
                ...movingTask,
                projectId: op.toProjectId,
                sectionId: targetSectionId,
                parentId: movingTask.id === op.taskId ? null : movingTask.parentId,
              };
              const existingIdx = indexById.get(movingTask.id);
              if (existingIdx !== undefined) {
                nextTargetTasks[existingIdx] = movedTask;
              } else {
                indexById.set(movingTask.id, nextTargetTasks.length);
                nextTargetTasks.push(movedTask);
              }
            }
            target.tasks = nextTargetTasks;
            target.openTaskCount += movingOpenCount;
            await read(projectsStore.put(target));
            destination = target;
          }
        }
      } else {
        source.pending = [...source.pending, op];
        if (op.kind === "section.create") {
          source.sections = [
            ...source.sections,
            {
              id: op.sectionId,
              projectId: op.projectId,
              name: op.name,
              description: op.description ?? "",
              sortOrder: source.sections.length + 1,
              collapsed: false,
              archived: false,
              version: 1,
            },
          ];
        } else if (op.kind === "section.update") {
          source.sections = source.sections.map(section =>
            section.id === op.sectionId
              ? {
                  ...section,
                  ...(op.name !== undefined ? { name: op.name } : {}),
                  ...(op.description !== undefined ? { description: op.description } : {}),
                  ...(op.collapsed !== undefined ? { collapsed: op.collapsed } : {}),
                  ...(op.archived !== undefined ? { archived: op.archived } : {}),
                  ...(op.sortOrder !== undefined ? { sortOrder: op.sortOrder } : {}),
                }
              : section,
          );
        } else if (op.kind === "label.create" && op.projectId !== null) {
          source.labels = [
            ...source.labels,
            {
              id: op.labelId,
              name: op.name,
              color: op.color ?? "slate",
              projectId: op.projectId,
              archived: false,
            },
          ];
        } else if (op.kind === "label.update") {
          source.labels = source.labels.map(label =>
            label.id === op.labelId
              ? {
                  ...label,
                  ...(op.name !== undefined ? { name: op.name } : {}),
                  ...(op.color !== undefined ? { color: op.color } : {}),
                  ...(op.archived !== undefined ? { archived: op.archived } : {}),
                }
              : label,
          );
        } else if (op.kind === "project.update") {
          if (op.name !== undefined) source.name = op.name;
          if (op.description !== undefined) source.description = op.description;
          if (op.parentId !== undefined) source.parentId = op.parentId;
          if (op.archived !== undefined) source.archived = op.archived;
        }
      }

      await read(projectsStore.put(source));
      return { source, destination };
    });
    broadcast({ type: "changed" });
    return result;
  }

  async function captureInbox(
    grantId: string,
    titles: string[],
    privateUrls: string[] = [],
    scheduleOptions?: InboxCaptureScheduleOptions,
  ) {
    if (!titles.length || titles.some(title => !validInboxText(title))) {
      throw new Error("Enter a task of up to 65,536 characters.");
    }
    if (privateUrls.length && (titles.length !== 1 || !validPrivateUrls(privateUrls, titles[0]))) {
      throw new Error("Check the links. Use up to 100 web links and 65,536 characters in total.");
    }
    if (scheduleOptions) {
      if (
        scheduleOptions.dueDate !== undefined &&
        scheduleOptions.dueDate !== null &&
        !validCivilDate(scheduleOptions.dueDate)
      ) {
        throw new Error("Enter a valid due date.");
      }
      if (
        scheduleOptions.dueTime !== undefined &&
        scheduleOptions.dueTime !== null &&
        !validWallTime(scheduleOptions.dueTime)
      ) {
        throw new Error("Enter a valid due time.");
      }
      if (
        scheduleOptions.dueTz !== undefined &&
        scheduleOptions.dueTz !== null &&
        !validTimeZone(scheduleOptions.dueTz)
      ) {
        throw new Error("Enter a valid time zone.");
      }
      if (
        scheduleOptions.durationMinutes !== undefined &&
        scheduleOptions.durationMinutes !== null &&
        !validDurationMinutes(scheduleOptions.durationMinutes)
      ) {
        throw new Error("Enter a valid duration.");
      }
      if (
        scheduleOptions.deadlineDate !== undefined &&
        scheduleOptions.deadlineDate !== null &&
        !validCivilDate(scheduleOptions.deadlineDate)
      ) {
        throw new Error("Enter a valid deadline date.");
      }
      if (
        scheduleOptions.recurrence !== undefined &&
        scheduleOptions.recurrence !== null &&
        !validRecurrenceSpec(scheduleOptions.recurrence)
      ) {
        throw new Error("Enter a valid recurrence rule.");
      }
      if (scheduleOptions.reminders !== undefined && !validTaskReminders(scheduleOptions.reminders)) {
        throw new Error("Enter valid reminders.");
      }
    }
    const createdIds: string[] = [];
    const updated = await transaction(["projects", "meta"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const metaStore = tx.objectStore("meta");
      const inbox = (await read(projectsStore.get(grantId))) as LocalWorkspaceProject | undefined;
      if (!inbox) throw new WorkspaceSyncError("revoked");
      const meta = await readMetaFromTx(metaStore);
      const ops: WorkspaceOperation[] = titles.map(title => {
        const taskId = crypto.randomUUID();
        createdIds.push(taskId);
        return {
          id: crypto.randomUUID(),
          kind: "task.create",
          taskId,
          projectId: inbox.projectId,
          title,
          ...(privateUrls.length ? { privateUrls: [...privateUrls] } : {}),
          ...(scheduleOptions?.dueDate !== undefined ? { dueDate: scheduleOptions.dueDate } : {}),
          ...(scheduleOptions?.dueTime !== undefined ? { dueTime: scheduleOptions.dueTime } : {}),
          ...(scheduleOptions?.dueTz !== undefined ? { dueTz: scheduleOptions.dueTz } : {}),
          ...(scheduleOptions?.durationMinutes !== undefined
            ? { durationMinutes: scheduleOptions.durationMinutes }
            : {}),
          ...(scheduleOptions?.deadlineDate !== undefined
            ? { deadlineDate: scheduleOptions.deadlineDate }
            : {}),
          ...(scheduleOptions?.recurrence !== undefined
            ? { recurrence: cloneRecurrence(scheduleOptions.recurrence) }
            : {}),
          ...(scheduleOptions?.reminders !== undefined
            ? { reminders: scheduleOptions.reminders.map(reminder => ({ ...reminder })) }
            : {}),
        };
      });
      inbox.pending = [...inbox.pending, ...ops];
      meta.inboxDraft = "";
      await read(projectsStore.put(inbox));
      await writeMetaToTx(metaStore, meta);
      return inbox;
    });
    broadcast({ type: "changed" });
    return { project: updated, taskIds: createdIds };
  }

  async function reconcileGrants(): Promise<{
    projects: LocalWorkspaceProject[];
    personalLabels: WorkspaceLabel[];
    viewPreferences: Record<string, WorkspaceViewPreference>;
    focusSessions: WorkspaceFocusSession[];
    activeFocusTimer: ActiveFocusTimerState | null;
    removed: string[];
  }> {
    const grants = await fetchGrants(scope);
    return transaction(["projects", "meta"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const metaStore = tx.objectStore("meta");
      const meta = await readMetaFromTx(metaStore);
      const pendingCreateGrantIds = getPendingCreateGrantIds(meta.accountPending);
      const allowed = new Set(grants.map(grant => grant.grantId));
      const removed: string[] = [];
      let metaChanged = false;
      const keys = await read(projectsStore.getAllKeys());
      for (const rawKey of keys) {
        const key = String(rawKey);
        if (!allowed.has(key) && !pendingCreateGrantIds.has(key)) {
          const revoked = (await read(projectsStore.get(rawKey))) as
            | LocalWorkspaceProject
            | undefined;
          if (revoked) {
            const prefsPurged = purgeProjectViewPreferences(meta, revoked);
            const focusPurged = purgeProjectFocusState(meta, revoked);
            if (prefsPurged || focusPurged) {
              metaChanged = true;
            }
          }
          await read(projectsStore.delete(rawKey));
          removed.push(key);
        }
      }
      if (metaChanged) {
        await writeMetaToTx(metaStore, meta);
      }
      for (const grant of grants) {
        const existing = (await read(projectsStore.get(grant.grantId))) as
          | LocalWorkspaceProject
          | undefined;
        const next: LocalWorkspaceProject = existing
          ? mergeGrantFields(existing, grant)
          : {
              ...grant,
              tasks: [],
              sections: [],
              labels: [],
              loaded: false,
              pending: [],
              drafts: {},
              conflicts: {},
            };
        await read(projectsStore.put(next));
      }
      const allProjects = (await read(projectsStore.getAll())) as LocalWorkspaceProject[];
      return {
        projects: sortWorkspaceProjects(allProjects),
        personalLabels: meta.personalLabels,
        viewPreferences: meta.viewPreferences,
        focusSessions: visibleFocusSessions(meta),
        activeFocusTimer: meta.activeFocusTimer,
        removed,
      };
    });
  }

  async function removeRevokedGrant(grantId: string): Promise<{
    viewPreferences: Record<string, WorkspaceViewPreference>;
    focusSessions: WorkspaceFocusSession[];
    activeFocusTimer: ActiveFocusTimerState | null;
  }> {
    const result = await transaction(["projects", "meta"], "readwrite", async tx => {
      const projectsStore = tx.objectStore("projects");
      const metaStore = tx.objectStore("meta");
      const revoked = (await read(projectsStore.get(grantId))) as
        | LocalWorkspaceProject
        | undefined;
      const meta = await readMetaFromTx(metaStore);
      if (revoked) {
        const prefsPurged = purgeProjectViewPreferences(meta, revoked);
        const focusPurged = purgeProjectFocusState(meta, revoked);
        if (prefsPurged || focusPurged) {
          await writeMetaToTx(metaStore, meta);
        }
      }
      await read(projectsStore.delete(grantId));
      return {
        viewPreferences: meta.viewPreferences,
        focusSessions: visibleFocusSessions(meta),
        activeFocusTimer: meta.activeFocusTimer,
      };
    });
    broadcast({ type: "revoked", grantIds: [grantId] });
    return result;
  }

  async function refreshProject(
    project: LocalWorkspaceProject,
    unsentLabelIds: Set<string>,
    active: () => boolean,
  ): Promise<{ movedToGrantIds: string[] }> {
    const targetScope: ProjectScope = {
      ...scope,
      projectId: project.projectId,
      grantId: project.grantId,
    };
    const opsToSend = [...project.pending];
    const sentIds = new Set<string>();
    const conflictEntries: { op: WorkspaceOperation; fields: WorkspaceConflictField[] }[] = [];
    const movedToGrantIds: string[] = [];

    for (const op of opsToSend) {
      if (!active()) return { movedToGrantIds };
      if (!projectOpMatchesProject(op, project.projectId)) {
        throw new WorkspaceSyncError("blocked");
      }
      if (referencesAnyLabel(op, unsentLabelIds)) {
        throw new WorkspaceSyncError("offline");
      }
      const raw = await postWorkspace("operations", { scope: targetScope, operation: op });
      const receipt = verifyReceipt(raw, op.id);
      sentIds.add(op.id);
      if (receipt.outcome === "conflict") {
        conflictEntries.push({ op, fields: receipt.conflicts ?? [] });
      } else if (op.kind === "task.move") {
        movedToGrantIds.push(op.toGrantId);
      }
    }

    if (!active()) return { movedToGrantIds };
    const snapshot = await fetchSnapshot(targetScope, project.kind);
    if (!active()) return { movedToGrantIds };

    // Commit refreshed snapshot, drop only receipted operations, and merge conflict drafts atomically.
    await transaction(["projects"], "readwrite", async tx => {
      const store = tx.objectStore("projects");
      const current = (await read(store.get(project.grantId))) as LocalWorkspaceProject | undefined;
      if (!current) throw new WorkspaceSyncError("revoked");
      current.tasks = snapshot.tasks;
      current.sections = snapshot.sections;
      current.labels = snapshot.labels;
      current.loaded = true;
      current.pending = current.pending.filter(op => !sentIds.has(op.id));
      for (const entry of conflictEntries) {
        if (
          entry.op.kind === "task.update" ||
          entry.op.kind === "task.completeOccurrence" ||
          entry.op.kind === "task.move" ||
          entry.op.kind === "task.delete"
        ) {
          const merged = mergeConflictDraft(
            current.conflicts[entry.op.taskId],
            entry.op,
            entry.fields,
          );
          if (merged) current.conflicts[entry.op.taskId] = merged;
        }
      }
      await read(store.put(current));
    });

    return { movedToGrantIds };
  }

  async function sync(
    selectedView: WorkspaceView,
    display: (
      projects: LocalWorkspaceProject[],
      personalLabels: WorkspaceLabel[],
      viewPreferences: Record<string, WorkspaceViewPreference>,
      focusSessions?: WorkspaceFocusSession[],
      activeFocusTimer?: ActiveFocusTimerState | null,
    ) => void,
    active: () => boolean,
  ): Promise<void> {
    await withLock(async () => {
      if (!active()) return;

      // 1 & 2. Reconcile ALL grant pages first before sending any pending project operations.
      const reconciled = await reconcileGrants();
      const removedSet = new Set(reconciled.removed);
      if (reconciled.removed.length > 0) {
        broadcast({ type: "revoked", grantIds: reconciled.removed });
      }
      if (!active()) return;

      let currentProjects = reconciled.projects;
      let currentLabels = reconciled.personalLabels;
      let currentViewPreferences = reconciled.viewPreferences;
      let currentFocusSessions = reconciled.focusSessions;
      let currentActiveFocusTimer = reconciled.activeFocusTimer;
      display(
        currentProjects,
        currentLabels,
        currentViewPreferences,
        currentFocusSessions,
        currentActiveFocusTimer,
      );

      let failure: unknown;

      // 3. Flush accountPending sequentially before project operations.
      const initialMeta = (await getState()).meta;
      const sentAccountIds = new Set<string>();
      let createdProject = false;
      for (const op of initialMeta.accountPending) {
        if (!active()) return;
        try {
          const raw = await postWorkspace("operations", { scope, operation: op });
          verifyReceipt(raw, op.id);
          sentAccountIds.add(op.id);
          if (op.kind === "project.create") createdProject = true;
        } catch (error) {
          if (error instanceof WorkspaceSyncError && error.message === "session") throw error;
          failure = error;
          break;
        }
      }

      const latestMeta = await updateMeta(meta => {
        if (sentAccountIds.size > 0) {
          meta.accountPending = meta.accountPending.filter(op => !sentAccountIds.has(op.id));
        }
      });

      const unsentProjectIds = getPendingCreateProjectIds(latestMeta.accountPending);
      const unsentLabelIds = getPendingPersonalLabelIds(latestMeta.accountPending);

      if (!active()) return;

      if (createdProject) {
        try {
          const afterCreate = await reconcileGrants();
          if (afterCreate.removed.length > 0) {
            for (const id of afterCreate.removed) removedSet.add(id);
            broadcast({ type: "revoked", grantIds: afterCreate.removed });
          }
          currentProjects = afterCreate.projects;
        } catch (error) {
          if (error instanceof WorkspaceSyncError && error.message === "session") throw error;
          failure ??= error;
        }
      }

      if (!active()) return;

      try {
        const freshLabels = await fetchPersonalLabels(scope);
        const savedMeta = await updateMeta(meta => {
          meta.personalLabels = freshLabels;
        });
        currentLabels = savedMeta.personalLabels;
      } catch (error) {
        if (error instanceof WorkspaceSyncError && error.message === "session") throw error;
        failure ??= error;
      }

      if (!active()) return;

      try {
        const freshPreferences = await fetchViewPreferences(scope);
        const savedMeta = await updateMeta(meta => {
          const pendingViewKeys = getPendingViewPreferenceKeys(meta.accountPending);
          const next: Record<string, WorkspaceViewPreference> = {};
          for (const pref of freshPreferences) {
            if (!pendingViewKeys.has(pref.viewKey)) {
              next[pref.viewKey] = pref;
            }
          }
          for (const viewKey of pendingViewKeys) {
            if (meta.viewPreferences[viewKey]) {
              next[viewKey] = meta.viewPreferences[viewKey];
            }
          }
          meta.viewPreferences = next;
        });
        currentViewPreferences = savedMeta.viewPreferences;
      } catch (error) {
        if (error instanceof WorkspaceSyncError && error.message === "session") throw error;
        failure ??= error;
      }

      if (!active()) return;

      // 4. Refresh relevant projects and flush pending project operations.
      const latestState = await getState();
      currentProjects = latestState.projects;

      const needsTargetRefresh = new Set<string>();
      const refreshedGrants = new Set<string>();

      const shouldRefresh = (project: LocalWorkspaceProject): boolean => {
        if (removedSet.has(project.grantId)) return false;
        if (unsentProjectIds.has(project.projectId)) return false;
        if (project.pending.length > 0) return true;
        if (needsTargetRefresh.has(project.grantId)) return true;
        if (selectedView.kind === "label") return true;
        if (
          (selectedView.kind === "today" || selectedView.kind === "upcoming") &&
          !project.archived
        ) {
          return true;
        }
        if (selectedView.kind === "project" && selectedView.grantId === project.grantId) return true;
        if (selectedView.kind === "inbox" && project.kind === "inbox") return true;
        return false;
      };

      const runProjectPass = async (projectsToCheck: LocalWorkspaceProject[]) => {
        for (const project of projectsToCheck) {
          if (!active()) return;
          if (!shouldRefresh(project)) continue;
          if (refreshedGrants.has(project.grantId) && !needsTargetRefresh.has(project.grantId)) {
            continue;
          }
          needsTargetRefresh.delete(project.grantId);
          try {
            const { movedToGrantIds } = await refreshProject(project, unsentLabelIds, active);
            refreshedGrants.add(project.grantId);
            for (const targetGrantId of movedToGrantIds) {
              if (!removedSet.has(targetGrantId)) needsTargetRefresh.add(targetGrantId);
            }
          } catch (error) {
            if (error instanceof WorkspaceSyncError && error.message === "revoked") {
              const revokedResult = await removeRevokedGrant(project.grantId);
              currentViewPreferences = revokedResult.viewPreferences;
              currentFocusSessions = revokedResult.focusSessions;
              currentActiveFocusTimer = revokedResult.activeFocusTimer;
              removedSet.add(project.grantId);
              currentProjects = currentProjects.filter(row => !removedSet.has(row.grantId));
              if (active()) {
                display(
                  currentProjects,
                  currentLabels,
                  currentViewPreferences,
                  currentFocusSessions,
                  currentActiveFocusTimer,
                );
              }
            } else if (error instanceof WorkspaceSyncError && error.message === "session") {
              throw error;
            } else {
              failure ??= error;
            }
          }
        }
      };

      await runProjectPass(currentProjects);

      // Refresh any move target grants that were dirtied after their initial loop position.
      if (active() && needsTargetRefresh.size > 0) {
        const refreshedState = await getState();
        await runProjectPass(refreshedState.projects.filter(p => needsTargetRefresh.has(p.grantId)));
      }

      if (!active()) return;

      // 5. Flush pending focus sessions after project operations and task creation.
      const focusState = await getState();
      const focusUnsentProjectIds = getPendingCreateProjectIds(focusState.meta.accountPending);
      const focusUnsentTaskIds = new Set<string>();
      const projectByGrant = new Map<string, LocalWorkspaceProject>();
      for (const project of focusState.projects) {
        if (!removedSet.has(project.grantId)) {
          projectByGrant.set(project.grantId, project);
        }
        for (const op of project.pending) {
          if (op.kind === "task.create") {
            focusUnsentTaskIds.add(op.taskId);
          }
        }
      }

      const sentFocusOpIds = new Set<string>();
      const droppedFocusOpIds = new Set<string>();

      for (const entry of focusState.meta.focusPending) {
        if (!active()) return;
        const targetProject = projectByGrant.get(entry.grantId);
        if (removedSet.has(entry.grantId) || !targetProject) {
          droppedFocusOpIds.add(entry.operation.id);
          continue;
        }
        if (
          focusUnsentProjectIds.has(entry.operation.projectId) ||
          focusUnsentTaskIds.has(entry.operation.taskId)
        ) {
          continue;
        }
        const targetScope: ProjectScope = {
          ...scope,
          projectId: entry.operation.projectId,
          grantId: entry.grantId,
        };
        try {
          const raw = await postWorkspace("operations", { scope: targetScope, operation: entry.operation });
          verifyReceipt(raw, entry.operation.id);
          sentFocusOpIds.add(entry.operation.id);
        } catch (error) {
          if (error instanceof WorkspaceSyncError && error.message === "revoked") {
            const revokedResult = await removeRevokedGrant(entry.grantId);
            removedSet.add(entry.grantId);
            projectByGrant.delete(entry.grantId);
            currentProjects = currentProjects.filter(row => !removedSet.has(row.grantId));
            currentViewPreferences = revokedResult.viewPreferences;
            currentFocusSessions = revokedResult.focusSessions;
            currentActiveFocusTimer = revokedResult.activeFocusTimer;
            droppedFocusOpIds.add(entry.operation.id);
            if (active()) {
              display(
                currentProjects,
                currentLabels,
                currentViewPreferences,
                currentFocusSessions,
                currentActiveFocusTimer,
              );
            }
          } else if (error instanceof WorkspaceSyncError && error.message === "session") {
            throw error;
          } else {
            failure ??= error;
            break;
          }
        }
      }

      if (sentFocusOpIds.size > 0 || droppedFocusOpIds.size > 0) {
        const updatedFocusMeta = await updateMeta(meta => {
          meta.focusPending = meta.focusPending.filter(
            entry =>
              !sentFocusOpIds.has(entry.operation.id) && !droppedFocusOpIds.has(entry.operation.id),
          );
        });
        currentFocusSessions = visibleFocusSessions(updatedFocusMeta);
        currentActiveFocusTimer = updatedFocusMeta.activeFocusTimer;
      }

      if (!active()) return;

      try {
        const freshFocusSessions = await fetchFocusSessions(scope);
        const savedMeta = await updateMeta(meta => {
          meta.focusSessions = freshFocusSessions;
        });
        currentFocusSessions = visibleFocusSessions(savedMeta);
        currentActiveFocusTimer = savedMeta.activeFocusTimer;
      } catch (error) {
        if (error instanceof WorkspaceSyncError && error.message === "session") throw error;
        failure ??= error;
      }

      if (active()) {
        const finalState = await getState();
        if (active()) {
          display(
            finalState.projects,
            finalState.meta.personalLabels,
            finalState.meta.viewPreferences,
            visibleFocusSessions(finalState.meta),
            finalState.meta.activeFocusTimer,
          );
        }
      }

      if (failure) throw failure;
    });
  }

  return {
    channel,
    getState,
    updateProject,
    updateMeta,
    enqueueAccountOp,
    enqueueViewPreference,
    saveActiveFocusTimer,
    enqueueFocusSession,
    enqueueProjectOp,
    captureInbox,
    sync,
    close() {
      channel?.close();
      db.close();
    },
  };
}
