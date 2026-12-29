export type RecurrenceFrequency = "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
export type RecurrenceMode = "schedule" | "after-completion";

export interface RecurrenceSpec {
  frequency: RecurrenceFrequency;
  mode: RecurrenceMode;
  interval: number;
  daysOfWeek?: number[];
  anchorDay?: number;
  anchorDate?: string;
  untilDate?: string | null;
}

export type TaskReminder =
  | {
      id: string;
      kind: "relative";
      offsetMinutes: number;
    }
  | {
      id: string;
      kind: "fixed";
      date: string;
      time: string;
      timeZone?: string | null;
    };

export interface TaskScheduleInput {
  dueDate: string | null;
  dueTime: string | null;
  dueTz: string | null;
  recurrence: RecurrenceSpec | null;
  occurrenceId?: string | null;
  moveMode?: "occurrence" | "rule";
}

export interface ZonedResolution {
  iso: string;
  status: "exact" | "gap" | "fold";
  adjustedDate: string;
  adjustedTime: string;
  offsetLabel: string;
  secondIso?: string;
  secondOffsetLabel?: string;
}

export interface ViewerTimeDisplay {
  date: string;
  time: string;
  timeZone: string;
  offsetLabel: string;
  isFloating: boolean;
}

export interface ComputedReminderInstance {
  reminderId: string;
  fireAtIso: string;
}

export const MAX_DURATION_MINUTES = 1440;
export const MAX_REMINDERS_PER_TASK = 20;
export const MAX_REMINDER_OFFSET_MINUTES = 10_080;
export const DEFAULT_ALL_DAY_REMINDER_TIME = "09:00";

const CIVIL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WALL_TIME_PATTERN = /^(\d{2}):(\d{2})$/;
const REMINDER_ID_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;

const RECURRENCE_FREQUENCIES = new Set<RecurrenceFrequency>([
  "daily",
  "weekdays",
  "weekly",
  "monthly",
  "yearly",
]);

const RECURRENCE_MODES = new Set<RecurrenceMode>(["schedule", "after-completion"]);

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function parseCivilDate(date: string): { year: number; month: number; day: number } | null {
  const match = CIVIL_DATE_PATTERN.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 2200) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

function parseWallTime(time: string): { hour: number; minute: number } | null {
  const match = WALL_TIME_PATTERN.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function formatCivilDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

function formatWallTime(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

function civilDayNumber(date: string): number {
  const parsed = parseCivilDate(date);
  if (!parsed) throw new Error(`Invalid civil date: ${date}`);
  return Math.floor(Date.UTC(parsed.year, parsed.month - 1, parsed.day) / 86_400_000);
}

function dayOfWeek(date: string): number {
  const parsed = parseCivilDate(date);
  if (!parsed) throw new Error(`Invalid civil date: ${date}`);
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

function formatOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return `UTC${sign}${pad2(hours)}:${pad2(minutes)}`;
}

function wallPartsAt(
  epochMs: number,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  offsetMinutes: number;
} {
  const parts = getFormatter(timeZone).formatToParts(new Date(epochMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value) % 24;
    else if (part.type === "minute") minute = Number(part.value);
    else if (part.type === "second") second = Number(part.value);
  }
  const truncatedMs = Math.floor(epochMs / 1000) * 1000;
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMinutes = Math.round((localAsUtc - truncatedMs) / 60_000);
  return { year, month, day, hour, minute, second, offsetMinutes };
}

export function validCivilDate(value: unknown): value is string {
  return typeof value === "string" && parseCivilDate(value) !== null;
}

export function validWallTime(value: unknown): value is string {
  return typeof value === "string" && parseWallTime(value) !== null;
}

export function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > 64 || /\s/.test(value)) return false;
  try {
    getFormatter(value);
    return true;
  } catch {
    return false;
  }
}

export function validDurationMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_DURATION_MINUTES
  );
}

export function validRecurrenceSpec(value: unknown): value is RecurrenceSpec {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  const allowedKeys = new Set([
    "frequency",
    "mode",
    "interval",
    "daysOfWeek",
    "anchorDay",
    "anchorDate",
    "untilDate",
  ]);
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) return false;
  }
  if (!RECURRENCE_FREQUENCIES.has(rec.frequency as RecurrenceFrequency)) return false;
  if (!RECURRENCE_MODES.has(rec.mode as RecurrenceMode)) return false;
  if (
    typeof rec.interval !== "number" ||
    !Number.isInteger(rec.interval) ||
    rec.interval < 1 ||
    rec.interval > 365
  ) {
    return false;
  }
  if (rec.daysOfWeek !== undefined) {
    if (!Array.isArray(rec.daysOfWeek) || rec.daysOfWeek.length === 0 || rec.daysOfWeek.length > 7) {
      return false;
    }
    const seen = new Set<number>();
    for (const day of rec.daysOfWeek) {
      if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) return false;
      if (seen.has(day)) return false;
      seen.add(day);
    }
  }
  if (rec.anchorDay !== undefined) {
    if (
      typeof rec.anchorDay !== "number" ||
      !Number.isInteger(rec.anchorDay) ||
      rec.anchorDay < 1 ||
      rec.anchorDay > 31
    ) {
      return false;
    }
  }
  if (rec.anchorDate !== undefined && !validCivilDate(rec.anchorDate)) return false;
  if (rec.untilDate !== undefined && rec.untilDate !== null && !validCivilDate(rec.untilDate)) {
    return false;
  }
  return true;
}

export function validTaskReminders(value: unknown): value is TaskReminder[] {
  if (!Array.isArray(value) || value.length > MAX_REMINDERS_PER_TASK) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const rem = item as Record<string, unknown>;
    if (typeof rem.id !== "string" || !REMINDER_ID_PATTERN.test(rem.id)) return false;
    if (seen.has(rem.id)) return false;
    seen.add(rem.id);
    if (rem.kind === "relative") {
      const keys = Object.keys(rem);
      if (keys.some((k) => k !== "id" && k !== "kind" && k !== "offsetMinutes")) return false;
      if (
        typeof rem.offsetMinutes !== "number" ||
        !Number.isInteger(rem.offsetMinutes) ||
        rem.offsetMinutes < 0 ||
        rem.offsetMinutes > MAX_REMINDER_OFFSET_MINUTES
      ) {
        return false;
      }
    } else if (rem.kind === "fixed") {
      const keys = Object.keys(rem);
      if (
        keys.some(
          (k) => k !== "id" && k !== "kind" && k !== "date" && k !== "time" && k !== "timeZone",
        )
      ) {
        return false;
      }
      if (!validCivilDate(rem.date) || !validWallTime(rem.time)) return false;
      if (rem.timeZone !== undefined && rem.timeZone !== null && !validTimeZone(rem.timeZone)) {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

export function addCivilDays(date: string, deltaDays: number): string {
  const parsed = parseCivilDate(date);
  if (!parsed) throw new Error(`Invalid civil date: ${date}`);
  const next = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return formatCivilDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

export function localTodayDate(timeZone?: string, now: Date = new Date()): string {
  if (timeZone && validTimeZone(timeZone)) {
    const parts = wallPartsAt(now.getTime(), timeZone);
    return formatCivilDate(parts.year, parts.month, parts.day);
  }
  return formatCivilDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function resolveZonedDateTime(
  date: string,
  time: string,
  timeZone: string,
): ZonedResolution {
  const parsedDate = parseCivilDate(date);
  const parsedTime = parseWallTime(time);
  if (!parsedDate) throw new Error(`Invalid civil date: ${date}`);
  if (!parsedTime) throw new Error(`Invalid wall time: ${time}`);
  if (!validTimeZone(timeZone)) throw new Error(`Invalid time zone: ${timeZone}`);

  const targetUtc = Date.UTC(
    parsedDate.year,
    parsedDate.month - 1,
    parsedDate.day,
    parsedTime.hour,
    parsedTime.minute,
    0,
  );

  const offsets = new Set<number>();
  for (const shiftHours of [-24, -12, -6, -3, 0, 3, 6, 12, 24]) {
    offsets.add(wallPartsAt(targetUtc + shiftHours * 3_600_000, timeZone).offsetMinutes);
  }

  const matches: Array<{ ms: number; offsetMinutes: number }> = [];
  for (const offset of offsets) {
    const candidate = targetUtc - offset * 60_000;
    const actual = wallPartsAt(candidate, timeZone);
    if (
      actual.year === parsedDate.year &&
      actual.month === parsedDate.month &&
      actual.day === parsedDate.day &&
      actual.hour === parsedTime.hour &&
      actual.minute === parsedTime.minute
    ) {
      matches.push({ ms: candidate, offsetMinutes: actual.offsetMinutes });
    }
  }

  matches.sort((a, b) => a.ms - b.ms);

  if (matches.length === 1) {
    return {
      iso: new Date(matches[0].ms).toISOString(),
      status: "exact",
      adjustedDate: date,
      adjustedTime: time,
      offsetLabel: formatOffsetLabel(matches[0].offsetMinutes),
    };
  }

  if (matches.length >= 2) {
    return {
      iso: new Date(matches[0].ms).toISOString(),
      status: "fold",
      adjustedDate: date,
      adjustedTime: time,
      offsetLabel: formatOffsetLabel(matches[0].offsetMinutes),
      secondIso: new Date(matches[1].ms).toISOString(),
      secondOffsetLabel: formatOffsetLabel(matches[1].offsetMinutes),
    };
  }

  // DST spring gap: apply the pre-gap offset so minutes are preserved and the clock moves forward cleanly.
  const preGapOffset = wallPartsAt(targetUtc - 6 * 3_600_000, timeZone).offsetMinutes;
  const shiftedMs = targetUtc - preGapOffset * 60_000;
  const actual = wallPartsAt(shiftedMs, timeZone);
  return {
    iso: new Date(shiftedMs).toISOString(),
    status: "gap",
    adjustedDate: formatCivilDate(actual.year, actual.month, actual.day),
    adjustedTime: formatWallTime(actual.hour, actual.minute),
    offsetLabel: formatOffsetLabel(actual.offsetMinutes),
  };
}

export function formatTimeInViewerZone(
  date: string,
  time: string,
  sourceTz: string | null,
  viewerTz: string,
): ViewerTimeDisplay {
  const safeViewerTz = validTimeZone(viewerTz) ? viewerTz : "UTC";
  if (!sourceTz) {
    const resolved = resolveZonedDateTime(date, time, safeViewerTz);
    return {
      date: resolved.adjustedDate,
      time: resolved.adjustedTime,
      timeZone: safeViewerTz,
      offsetLabel: resolved.offsetLabel,
      isFloating: true,
    };
  }
  const sourceResolved = resolveZonedDateTime(date, time, sourceTz);
  const parts = wallPartsAt(Date.parse(sourceResolved.iso), safeViewerTz);
  return {
    date: formatCivilDate(parts.year, parts.month, parts.day),
    time: formatWallTime(parts.hour, parts.minute),
    timeZone: safeViewerTz,
    offsetLabel: formatOffsetLabel(parts.offsetMinutes),
    isFloating: false,
  };
}

function addMonthsAnchored(date: string, deltaMonths: number, anchorDay: number): string {
  const parsed = parseCivilDate(date);
  if (!parsed) throw new Error(`Invalid civil date: ${date}`);
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(nextYear, nextMonth);
  const clampedDay = Math.min(anchorDay, maxDay);
  return formatCivilDate(nextYear, nextMonth, clampedDay);
}

function addYearsAnchored(date: string, deltaYears: number, anchorMonth: number, anchorDay: number): string {
  const parsed = parseCivilDate(date);
  if (!parsed) throw new Error(`Invalid civil date: ${date}`);
  const nextYear = parsed.year + deltaYears;
  const maxDay = daysInMonth(nextYear, anchorMonth);
  return formatCivilDate(nextYear, anchorMonth, Math.min(anchorDay, maxDay));
}

function stepSingleOccurrence(baseDate: string, spec: RecurrenceSpec): string {
  const parsed = parseCivilDate(baseDate);
  if (!parsed) throw new Error(`Invalid civil date: ${baseDate}`);
  const interval = spec.interval;

  if (spec.frequency === "daily") {
    return addCivilDays(baseDate, interval);
  }

  if (spec.frequency === "weekdays") {
    let cursor = baseDate;
    let remaining = interval;
    while (remaining > 0) {
      cursor = addCivilDays(cursor, 1);
      const dow = dayOfWeek(cursor);
      if (dow >= 1 && dow <= 5) remaining -= 1;
    }
    return cursor;
  }

  if (spec.frequency === "weekly") {
    if (spec.daysOfWeek && spec.daysOfWeek.length > 0) {
      const targetDays = [...spec.daysOfWeek].sort((a, b) => a - b);
      const baseDow = dayOfWeek(baseDate);
      const laterInSameWeek = targetDays.find((d) => d > baseDow);
      if (laterInSameWeek !== undefined) {
        return addCivilDays(baseDate, laterInSameWeek - baseDow);
      }
      const weekStartOffset = 7 * interval - baseDow + targetDays[0];
      return addCivilDays(baseDate, weekStartOffset);
    }
    return addCivilDays(baseDate, 7 * interval);
  }

  if (spec.frequency === "monthly") {
    const anchorDay = spec.anchorDay ?? parsed.day;
    return addMonthsAnchored(baseDate, interval, anchorDay);
  }

  // yearly
  const anchorDay = spec.anchorDay ?? parsed.day;
  return addYearsAnchored(baseDate, interval, parsed.month, anchorDay);
}

export function advanceOccurrence(
  dueDate: string,
  spec: RecurrenceSpec,
  completedOnDate: string,
): { nextDueDate: string | null; nextRecurrence: RecurrenceSpec | null } {
  if (!validCivilDate(dueDate) || !validCivilDate(completedOnDate)) {
    throw new Error("Invalid civil date for recurrence advancement.");
  }

  const parsedDue = parseCivilDate(dueDate)!;
  const parsedAnchor = spec.anchorDate ? parseCivilDate(spec.anchorDate)! : parsedDue;
  const anchorDay =
    spec.frequency === "monthly" || spec.frequency === "yearly"
      ? (spec.anchorDay ?? parsedAnchor.day)
      : spec.anchorDay;

  const baseSpec: RecurrenceSpec = {
    ...spec,
    ...(anchorDay !== undefined ? { anchorDay } : {}),
  };

  let nextDate: string;

  if (baseSpec.mode === "after-completion") {
    nextDate = stepSingleOccurrence(completedOnDate, {
      ...baseSpec,
      anchorDate: undefined,
    });
    if (baseSpec.frequency === "monthly" || baseSpec.frequency === "yearly") {
      const nextParsed = parseCivilDate(nextDate)!;
      baseSpec.anchorDay = nextParsed.day;
    }
  } else {
    const scheduleBase = baseSpec.anchorDate ?? dueDate;
    const minRequired =
      civilDayNumber(completedOnDate) >= civilDayNumber(dueDate) ? completedOnDate : dueDate;
    let candidate = stepSingleOccurrence(scheduleBase, baseSpec);
    let guard = 0;
    while (civilDayNumber(candidate) <= civilDayNumber(minRequired) && guard < 10_000) {
      candidate = stepSingleOccurrence(candidate, baseSpec);
      guard += 1;
    }
    nextDate = candidate;
  }

  if (baseSpec.untilDate && civilDayNumber(nextDate) > civilDayNumber(baseSpec.untilDate)) {
    return { nextDueDate: null, nextRecurrence: null };
  }

  return {
    nextDueDate: nextDate,
    nextRecurrence: {
      ...baseSpec,
      anchorDate: nextDate,
    },
  };
}

export function computeReminderFireTimes(
  dueDate: string | null,
  dueTime: string | null,
  dueTz: string | null,
  reminders: TaskReminder[],
  fallbackTimeZone: string = "UTC",
): ComputedReminderInstance[] {
  const effectiveTz = dueTz && validTimeZone(dueTz)
    ? dueTz
    : validTimeZone(fallbackTimeZone)
      ? fallbackTimeZone
      : "UTC";

  const results: ComputedReminderInstance[] = [];

  for (const reminder of reminders) {
    if (reminder.kind === "relative") {
      if (!dueDate) continue;
      const baseTime = dueTime ?? DEFAULT_ALL_DAY_REMINDER_TIME;
      const resolved = resolveZonedDateTime(dueDate, baseTime, effectiveTz);
      const fireMs = Date.parse(resolved.iso) - reminder.offsetMinutes * 60_000;
      results.push({ reminderId: reminder.id, fireAtIso: new Date(fireMs).toISOString() });
    } else {
      const remTz = reminder.timeZone && validTimeZone(reminder.timeZone)
        ? reminder.timeZone
        : effectiveTz;
      const resolved = resolveZonedDateTime(reminder.date, reminder.time, remTz);
      results.push({ reminderId: reminder.id, fireAtIso: resolved.iso });
    }
  }

  return results;
}

export function formatRecurrenceSummary(spec: RecurrenceSpec | null): string | null {
  if (!spec) return null;
  if (spec.mode === "after-completion") {
    if (spec.interval === 1) {
      if (spec.frequency === "daily") return "1 day after completion";
      if (spec.frequency === "weekdays") return "1 weekday after completion";
      if (spec.frequency === "weekly") return "1 week after completion";
      if (spec.frequency === "monthly") return "1 month after completion";
      return "1 year after completion";
    }
    const unit =
      spec.frequency === "daily"
        ? "days"
        : spec.frequency === "weekdays"
          ? "weekdays"
          : spec.frequency === "weekly"
            ? "weeks"
            : spec.frequency === "monthly"
              ? "months"
              : "years";
    return `${spec.interval} ${unit} after completion`;
  }
  if (spec.frequency === "weekdays" && spec.interval === 1) return "Every weekday";
  if (spec.frequency === "weekly" && spec.daysOfWeek && spec.daysOfWeek.length > 0) {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const label = spec.daysOfWeek.map((d) => names[d]).join(", ");
    return spec.interval === 1 ? `Weekly (${label})` : `Every ${spec.interval} weeks (${label})`;
  }
  if (spec.interval === 1) {
    if (spec.frequency === "daily") return "Daily";
    if (spec.frequency === "weekly") return "Weekly";
    if (spec.frequency === "monthly") return "Monthly";
    if (spec.frequency === "yearly") return "Yearly";
  }
  const unit =
    spec.frequency === "daily"
      ? "days"
      : spec.frequency === "weekdays"
        ? "weekdays"
        : spec.frequency === "weekly"
          ? "weeks"
          : spec.frequency === "monthly"
            ? "months"
            : "years";
  return `Every ${spec.interval} ${unit}`;
}
