"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
} from "lucide-react";
import {
  addCivilDays,
  addCivilMonths,
  formatDurationMinutes,
  formatTimeBlockRange,
  getCalendarHours,
  getMonthGridDates,
  getTaskCalendarPlacement,
  getWeekDates,
  SHARED_LINK_PATTERN,
  validCivilDate,
  validWallTime,
  type CalendarPlacement,
  type CalendarSpan,
  type Priority,
  type WorkspaceTask,
} from "@todowow/shared";
import {
  TimePicker,
  TimePickerColumn,
  TimePickerColumns,
  TimePickerFooter,
  TimePickerNow,
  TimePickerPanel,
} from "@/components/reui/time-picker";
import { useIconReducedMotion } from "@/components/icons";
import { civilDateToLocalNoon, cn, formatCivilDateLabel } from "@/lib/utils";
import { AnimatedNumber } from "./AnimatedNumber";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";
import {
  DurationPicker,
  ScheduleDateTimePicker,
  type ScheduleValue,
} from "./SchedulePickers";

export interface CalendarTaskItem {
  task: WorkspaceTask;
  grantId: string;
  projectName: string;
  isShared: boolean;
  labelNames: string[];
}

export interface CalendarViewProps {
  items: CalendarTaskItem[];
  unscheduledItems: CalendarTaskItem[];
  span: CalendarSpan;
  onSpanChange: (span: CalendarSpan) => void;
  anchorDate: string;
  onAnchorDateChange: (date: string) => void;
  todayStr: string;
  viewerTz: string;
  onToggleComplete: (grantId: string, task: WorkspaceTask) => void;
  onEdit: (grantId: string, task: WorkspaceTask) => void;
  onTimeBlock: (
    grantId: string,
    task: WorkspaceTask,
    schedule: { dueDate: string; dueTime: string | null; durationMinutes: number | null },
  ) => void | Promise<void>;
  onQuickCreateBlock?: (input: {
    title: string;
    dueDate: string;
    dueTime: string;
    durationMinutes: number;
  }) => Promise<void>;
  className?: string;
}

interface PlacedCalendarItem {
  entry: CalendarTaskItem;
  placement: CalendarPlacement;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };
const TIME_PRESETS = ["08:00", "09:00", "10:00", "11:30", "13:00", "14:00", "16:00", "18:00"];
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const PRIORITY_STYLES: Record<Priority, string> = {
  1: "border-priority-1 text-priority-1",
  2: "border-priority-2 text-priority-2",
  3: "border-priority-3 text-priority-3",
  4: "border-priority-4 text-priority-4",
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function localDateToCivil(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatDayHeading(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(civilDateToLocalNoon(dateStr));
}

function formatShortDate(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
  }).format(civilDateToLocalNoon(dateStr));
}

function formatMonthHeading(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(civilDateToLocalNoon(dateStr));
}

function formatWeekdayShort(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(
    civilDateToLocalNoon(dateStr),
  );
}

function dayNumberText(dateStr: string): string {
  return String(Number(dateStr.slice(8, 10)));
}

function TaskCompleteCheckbox({
  task,
  grantId,
  onToggleComplete,
}: {
  task: WorkspaceTask;
  grantId: string;
  onToggleComplete: (grantId: string, task: WorkspaceTask) => void;
}) {
  const reduced = useIconReducedMotion();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={task.completed}
      disabled={task.readOnly}
      aria-label={
        task.readOnly
          ? `${task.title} (Priority ${task.priority}, read only)`
          : `Mark ${task.title} complete (Priority ${task.priority})`
      }
      onClick={() => {
        if (!task.readOnly) onToggleComplete(grantId, task);
      }}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55"
    >
      <motion.span
        animate={reduced ? undefined : { scale: task.completed ? [0.92, 1] : 1 }}
        transition={{ duration: 0.16, ease: EASE_OUT }}
        className={cn(
          "inline-flex size-5 items-center justify-center rounded-full border-[1.75px] transition-[background-color,border-color] duration-150 ease-[var(--ease-out)]",
          PRIORITY_STYLES[task.priority],
          task.completed && "border-primary bg-primary text-primary-foreground",
        )}
      >
        {task.completed && (
          <svg
            viewBox="0 0 14 14"
            fill="none"
            className="size-3"
            aria-hidden="true"
          >
            <path
              d="M3 7.2L5.8 10L11 4.2"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </motion.span>
    </button>
  );
}

/**
 * Responsive Calendar view supporting Day, Week, and Month ranges with an unscheduled tray
 * and a non-native time-block dialog (including optional quick-create mode).
 */
export function CalendarView({
  items,
  unscheduledItems,
  span,
  onSpanChange,
  anchorDate,
  onAnchorDateChange,
  todayStr,
  viewerTz,
  onToggleComplete,
  onEdit,
  onTimeBlock,
  onQuickCreateBlock,
  className,
}: CalendarViewProps) {
  const reduced = useIconReducedMotion();
  const tomorrowStr = addCivilDays(todayStr, 1);
  const safeAnchor = validCivilDate(anchorDate) ? anchorDate : todayStr;
  const [dateDirection, setDateDirection] = useState(1);
  const [trayOpen, setTrayOpen] = useState(true);

  const [blockOpen, setBlockOpen] = useState(false);
  const [blockMode, setBlockMode] = useState<"existing" | "create">("existing");
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [draftDate, setDraftDate] = useState<string>(safeAnchor);
  const [draftTime, setDraftTime] = useState<string>("09:00");
  const [draftDuration, setDraftDuration] = useState<number>(45);
  const [draftTitle, setDraftTitle] = useState<string>("");
  const [editingTimedBlock, setEditingTimedBlock] = useState<boolean>(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const placedByDate = useMemo(() => {
    const map = new Map<string, PlacedCalendarItem[]>();
    for (const entry of items) {
      const placement = getTaskCalendarPlacement(entry.task, viewerTz);
      if (!placement) continue;
      const list = map.get(placement.date);
      if (list) list.push({ entry, placement });
      else map.set(placement.date, [{ entry, placement }]);
    }
    return map;
  }, [items, viewerTz]);

  const weekDates = useMemo(() => getWeekDates(safeAnchor), [safeAnchor]);
  const monthCells = useMemo(() => getMonthGridDates(safeAnchor), [safeAnchor]);

  const dayEntries = useMemo(() => {
    const list = placedByDate.get(safeAnchor) ?? [];
    const allDay = list.filter((row) => !row.placement.isTimed);
    const timed = list
      .filter((row) => row.placement.isTimed && row.placement.time !== null)
      .sort((a, b) => (a.placement.time ?? "").localeCompare(b.placement.time ?? ""));
    return { allDay, timed };
  }, [placedByDate, safeAnchor]);

  const calendarHours = useMemo(
    () => getCalendarHours(dayEntries.timed.map((row) => ({ time: row.placement.time }))),
    [dayEntries.timed],
  );

  const blockableCandidates = useMemo(() => {
    const seen = new Set<string>();
    const combined: CalendarTaskItem[] = [];
    for (const item of unscheduledItems) {
      if (item.task.readOnly || seen.has(item.task.id)) continue;
      seen.add(item.task.id);
      combined.push(item);
    }
    for (const item of items) {
      if (item.task.readOnly || seen.has(item.task.id)) continue;
      seen.add(item.task.id);
      combined.push(item);
    }
    return combined;
  }, [items, unscheduledItems]);

  const canCreateBlocks = blockableCandidates.length > 0 || Boolean(onQuickCreateBlock);

  const selectedCandidate = useMemo(
    () => blockableCandidates.find((entry) => entry.task.id === selectedTaskId) ?? null,
    [blockableCandidates, selectedTaskId],
  );

  const selectOptions = useMemo(
    () =>
      blockableCandidates.map((entry) => ({
        value: entry.task.id,
        label: entry.task.title,
        hint: entry.projectName,
      })),
    [blockableCandidates],
  );

  const heading = useMemo(() => {
    if (span === "day") return formatDayHeading(safeAnchor);
    if (span === "week") {
      return `${formatShortDate(weekDates[0])} to ${formatShortDate(weekDates[6])}`;
    }
    return formatMonthHeading(safeAnchor);
  }, [span, safeAnchor, weekDates]);

  const stepAnchor = (direction: -1 | 1) => {
    setDateDirection(direction);
    if (span === "day") onAnchorDateChange(addCivilDays(safeAnchor, direction));
    else if (span === "week") onAnchorDateChange(addCivilDays(safeAnchor, direction * 7));
    else onAnchorDateChange(addCivilMonths(safeAnchor, direction));
  };

  const openForTask = (
    entry: CalendarTaskItem,
    opts?: { date?: string; time?: string; isTimed?: boolean },
  ) => {
    const placement = getTaskCalendarPlacement(entry.task, viewerTz);
    const defaultDate =
      opts?.date ??
      (placement && validCivilDate(placement.date) ? placement.date : safeAnchor);
    const defaultTime =
      opts?.time ??
      (placement?.time && validWallTime(placement.time) ? placement.time : "09:00");
    setBlockMode("existing");
    setSelectedTaskId(entry.task.id);
    setDraftDate(defaultDate);
    setDraftTime(defaultTime);
    setDraftDuration(
      entry.task.durationMinutes !== null && entry.task.durationMinutes > 0
        ? entry.task.durationMinutes
        : 45,
    );
    setDraftTitle("");
    setEditingTimedBlock(Boolean(opts?.isTimed ?? placement?.isTimed));
    setDialogError(null);
    setBlockOpen(true);
  };

  const openForSlot = (date: string, time: string) => {
    const fallbackCandidate = blockableCandidates[0] ?? null;
    if (fallbackCandidate) {
      setBlockMode("existing");
      setSelectedTaskId(fallbackCandidate.task.id);
      setDraftDuration(
        fallbackCandidate.task.durationMinutes !== null &&
          fallbackCandidate.task.durationMinutes > 0
          ? fallbackCandidate.task.durationMinutes
          : 45,
      );
    } else if (onQuickCreateBlock) {
      setBlockMode("create");
      setSelectedTaskId("");
      setDraftDuration(45);
    } else {
      setBlockMode("existing");
      setSelectedTaskId("");
      setDraftDuration(45);
    }
    setDraftDate(validCivilDate(date) ? date : safeAnchor);
    setDraftTime(validWallTime(time) ? time : "09:00");
    setDraftTitle("");
    setEditingTimedBlock(false);
    setDialogError(null);
    setBlockOpen(true);
  };

  const handleSaveBlock = async () => {
    setDialogError(null);
    if (!validCivilDate(draftDate)) {
      setDialogError("Choose a valid date.");
      return;
    }
    if (!validWallTime(draftTime)) {
      setDialogError("Choose a valid start time.");
      return;
    }

    const durationMinutes = draftDuration > 0 ? draftDuration : null;

    if (blockMode === "create") {
      if (!onQuickCreateBlock) {
        setDialogError("Creating new tasks is not available here.");
        return;
      }
      const trimmed = draftTitle.trim();
      if (trimmed.length === 0) {
        setDialogError("Enter a task title.");
        return;
      }
      if (SHARED_LINK_PATTERN.test(trimmed)) {
        setDialogError("Remove link text from the title before saving.");
        return;
      }
      setSubmitting(true);
      try {
        await onQuickCreateBlock({
          title: trimmed,
          dueDate: draftDate,
          dueTime: draftTime,
          durationMinutes: durationMinutes ?? 45,
        });
        setBlockOpen(false);
      } catch (err) {
        setDialogError(
          err instanceof Error ? err.message : "Could not create the time block.",
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedCandidate) {
      setDialogError("Select a task to time-block.");
      return;
    }

    setSubmitting(true);
    try {
      await onTimeBlock(selectedCandidate.grantId, selectedCandidate.task, {
        dueDate: draftDate,
        dueTime: draftTime,
        durationMinutes,
      });
      setBlockOpen(false);
    } catch (err) {
      setDialogError(
        err instanceof Error ? err.message : "Could not save the time block.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearTime = async () => {
    if (!selectedCandidate) return;
    setDialogError(null);
    setSubmitting(true);
    try {
      await onTimeBlock(selectedCandidate.grantId, selectedCandidate.task, {
        dueDate: draftDate,
        dueTime: null,
        durationMinutes: draftDuration > 0 ? draftDuration : null,
      });
      setBlockOpen(false);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Could not clear the time.");
    } finally {
      setSubmitting(false);
    }
  };

  const schedulePickerValue: ScheduleValue = {
    date: validCivilDate(draftDate) ? civilDateToLocalNoon(draftDate) : null,
    time: validWallTime(draftTime) ? draftTime : null,
    hourCycle: 24,
    recurrence: "none",
  };

  const handleSchedulePickerChange = (next: ScheduleValue) => {
    if (next.date) setDraftDate(localDateToCivil(next.date));
    if (next.time && validWallTime(next.time)) setDraftTime(next.time);
  };

  const prevLabel =
    span === "day" ? "Previous day" : span === "week" ? "Previous week" : "Previous month";
  const nextLabel =
    span === "day" ? "Next day" : span === "week" ? "Next week" : "Next month";

  const renderAgendaForDate = (targetDate: string) => {
    const list = placedByDate.get(targetDate) ?? [];
    const allDay = list.filter((row) => !row.placement.isTimed);
    const timed = list
      .filter((row) => row.placement.isTimed && row.placement.time !== null)
      .sort((a, b) => (a.placement.time ?? "").localeCompare(b.placement.time ?? ""));

    return (
      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-foreground">
            {formatShortDate(targetDate)}
          </h4>
          {canCreateBlocks && (
            <button
              type="button"
              onClick={() => openForSlot(targetDate, "09:00")}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <CalendarPlus className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Time-block</span>
            </button>
          )}
        </div>

        {allDay.length === 0 && timed.length === 0 ? (
          <p className="py-3 text-xs text-muted-foreground">No tasks scheduled for this day.</p>
        ) : (
          <div className="space-y-2">
            {allDay.map(({ entry }) => (
              <div
                key={entry.task.id}
                className="flex items-start gap-1 rounded-lg border border-border bg-background px-2 py-1.5"
              >
                <TaskCompleteCheckbox
                  task={entry.task}
                  grantId={entry.grantId}
                  onToggleComplete={onToggleComplete}
                />
                <div className="min-w-0 flex-1 py-2">
                  <p
                    className={cn(
                      "text-sm font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                      entry.task.completed && "text-muted-foreground line-through",
                    )}
                  >
                    {entry.task.title}
                  </p>
                  <p className="text-xs text-muted-foreground">All day</p>
                </div>
                <div className="flex shrink-0 items-center gap-1 self-center">
                  {!entry.task.readOnly && (
                    <button
                      type="button"
                      onClick={() => openForTask(entry, { date: targetDate, isTimed: false })}
                      className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2 text-xs font-medium text-brand-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      Time-block
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={entry.task.readOnly ? `View ${entry.task.title}` : `Edit ${entry.task.title}`}
                    onClick={() => onEdit(entry.grantId, entry.task)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2 text-xs font-medium text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    {entry.task.readOnly ? "View" : "Edit"}
                  </button>
                </div>
              </div>
            ))}

            {timed.map(({ entry, placement }) => (
              <div
                key={entry.task.id}
                className="flex items-start gap-1 rounded-lg border border-border border-l-[3px] border-l-brand-accent bg-accent/30 px-2 py-1.5"
              >
                <TaskCompleteCheckbox
                  task={entry.task}
                  grantId={entry.grantId}
                  onToggleComplete={onToggleComplete}
                />
                <div className="min-w-0 flex-1 py-2">
                  <p
                    className={cn(
                      "text-sm font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                      entry.task.completed && "text-muted-foreground line-through",
                    )}
                  >
                    {entry.task.title}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-muted-foreground">
                    {formatTimeBlockRange(placement.time!, placement.durationMinutes)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={entry.task.readOnly ? `View ${entry.task.title}` : `Edit ${entry.task.title}`}
                  onClick={() => onEdit(entry.grantId, entry.task)}
                  className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center self-center rounded-md px-2.5 text-xs font-medium text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  {entry.task.readOnly ? "View" : "Edit"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={cn("min-w-0 space-y-4", className)}>
      {/* Header */}
      <div className="space-y-3 rounded-xl border border-border bg-sidebar/60 p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h3
              key={`${span}-${heading}`}
              initial={reduced ? { opacity: 1 } : { opacity: 0, x: dateDirection * 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: dateDirection * -12 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="text-base font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]"
            >
              {heading}
            </motion.h3>
          </AnimatePresence>
          <span className="text-xs text-muted-foreground">{viewerTz}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={prevLabel}
              onClick={() => stepAnchor(-1)}
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDateDirection(safeAnchor <= todayStr ? 1 : -1);
                onAnchorDateChange(todayStr);
              }}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              Today
            </button>
            <button
              type="button"
              aria-label={nextLabel}
              onClick={() => stepAnchor(1)}
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="group"
            aria-label="Calendar range"
            className="grid w-full grid-cols-3 gap-1 rounded-lg bg-muted p-1 sm:inline-flex sm:w-auto"
          >
            {(["day", "week", "month"] as const).map((option) => {
              const selected = span === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSpanChange(option)}
                  className={cn(
                    "relative min-h-11 sm:min-h-9 rounded-sm px-3 text-xs font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    selected
                      ? "text-foreground"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {selected && (
                    <motion.span
                      layoutId="calendar-view-span-pill"
                      transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                      className="absolute inset-0 rounded-sm border border-border bg-background"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{option}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main calendar surface */}
      <AnimatePresence mode="wait" initial={false}>
        {span === "day" && (
          <motion.div
            key={`day-${safeAnchor}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3"
          >
            {/* All-day strip */}
            <section
              aria-label="All-day tasks"
              className="space-y-2 rounded-xl border border-border bg-card p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  All day
                </h4>
                <AnimatedNumber
                  value={dayEntries.allDay.length}
                  className="text-xs text-muted-foreground"
                />
              </div>

              {dayEntries.allDay.length === 0 ? (
                <p className="text-xs text-muted-foreground">No all-day tasks scheduled.</p>
              ) : (
                <div className="space-y-2">
                  {dayEntries.allDay.map(({ entry }) => (
                    <div
                      key={entry.task.id}
                      className="flex flex-wrap items-start gap-2 rounded-lg border border-border bg-sidebar/50 px-2 py-1.5"
                    >
                      <TaskCompleteCheckbox
                        task={entry.task}
                        grantId={entry.grantId}
                        onToggleComplete={onToggleComplete}
                      />
                      <div className="min-w-0 flex-1 py-2">
                        <p
                          className={cn(
                            "text-sm font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                            entry.task.completed && "text-muted-foreground line-through",
                          )}
                        >
                          {entry.task.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{entry.projectName}</span>
                          {entry.task.durationMinutes !== null &&
                            entry.task.durationMinutes > 0 && (
                              <span className="inline-flex items-start gap-1 tabular-nums">
                                <Clock className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                                <span>{formatDurationMinutes(entry.task.durationMinutes)}</span>
                              </span>
                            )}
                          {entry.task.deadlineDate && (
                            <span className="inline-flex items-start gap-1 rounded-sm bg-accent px-1.5 py-0.5 text-xs tabular-nums text-accent-foreground">
                              <Flag className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                              <span>Deadline {formatCivilDateLabel(entry.task.deadlineDate, todayStr, tomorrowStr)}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 self-center">
                        {!entry.task.readOnly && (
                          <button
                            type="button"
                            onClick={() => openForTask(entry, { date: safeAnchor, isTimed: false })}
                            className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                          >
                            Time-block
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={entry.task.readOnly ? `View ${entry.task.title}` : `Edit ${entry.task.title}`}
                          onClick={() => onEdit(entry.grantId, entry.task)}
                          className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          {entry.task.readOnly ? "View" : "Edit"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Hourly timeline */}
            <div className="divide-y divide-border rounded-xl border border-border bg-card">
              {calendarHours.map((hour) => {
                const hourLabel = `${pad2(hour)}:00`;
                const hourBlocks = dayEntries.timed.filter(
                  (row) => Number(row.placement.time!.slice(0, 2)) === hour,
                );
                return (
                  <div
                    key={hour}
                    className="flex min-w-0 flex-col gap-2 px-3 py-2 sm:flex-row sm:items-start sm:gap-3"
                  >
                    <div className="flex items-center justify-between gap-2 sm:w-14 sm:shrink-0 sm:pt-2">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {hourLabel}
                      </span>
                      {canCreateBlocks && (
                        <button
                          type="button"
                          aria-label={`Time-block at ${hourLabel} on ${safeAnchor}`}
                          onClick={() => openForSlot(safeAnchor, hourLabel)}
                          className="inline-flex min-h-11 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors sm:hidden focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          Time-block
                        </button>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      {hourBlocks.map(({ entry, placement }) => (
                        <div
                          key={entry.task.id}
                          className="flex flex-wrap items-start gap-2 rounded-lg border border-border border-l-[3px] border-l-brand-accent bg-accent/35 px-2 py-1.5"
                        >
                          <TaskCompleteCheckbox
                            task={entry.task}
                            grantId={entry.grantId}
                            onToggleComplete={onToggleComplete}
                          />
                          <div className="min-w-0 flex-1 py-2">
                            <p
                              className={cn(
                                "text-sm font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                                entry.task.completed && "text-muted-foreground line-through",
                              )}
                            >
                              {entry.task.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span className="font-mono tabular-nums text-foreground/80">
                                {formatTimeBlockRange(
                                  placement.time!,
                                  placement.durationMinutes,
                                )}
                              </span>
                              <span>{entry.projectName}</span>
                              {entry.task.durationMinutes !== null &&
                                entry.task.durationMinutes > 0 && (
                                  <span className="tabular-nums">
                                    {formatDurationMinutes(entry.task.durationMinutes)}
                                  </span>
                                )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 self-center">
                            {!entry.task.readOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  openForTask(entry, {
                                    date: safeAnchor,
                                    time: placement.time ?? hourLabel,
                                    isTimed: true,
                                  })
                                }
                                className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                              >
                                Move block
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={entry.task.readOnly ? `View ${entry.task.title}` : `Edit ${entry.task.title}`}
                              onClick={() => onEdit(entry.grantId, entry.task)}
                              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                            >
                              {entry.task.readOnly ? "View" : "Edit"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {canCreateBlocks && (
                      <button
                        type="button"
                        aria-label={`Time-block at ${hourLabel} on ${safeAnchor}`}
                        onClick={() => openForSlot(safeAnchor, hourLabel)}
                        className="hidden min-h-9 shrink-0 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors sm:inline-flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      >
                        Time-block
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {span === "week" && (
          <motion.div
            key={`week-${weekDates[0]}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3"
          >
            {/* Phone: 7-day selector strip + agenda */}
            <div className="space-y-3 md:hidden">
              <div className="grid grid-cols-7 gap-1">
                {weekDates.map((date) => {
                  const selected = date === safeAnchor;
                  const isToday = date === todayStr;
                  const count = (placedByDate.get(date) ?? []).length;
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onAnchorDateChange(date)}
                      className={cn(
                        "flex min-h-11 flex-col items-center justify-center rounded-lg border px-0.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                        selected
                          ? "border-primary bg-accent text-accent-foreground"
                          : isToday
                            ? "border-primary/50 bg-background text-foreground"
                            : "border-border bg-card text-foreground",
                      )}
                    >
                      <span className="text-[10px] text-muted-foreground">
                        {formatWeekdayShort(date).slice(0, 2)}
                      </span>
                      <span className="font-semibold tabular-nums">{dayNumberText(date)}</span>
                      <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-brand-accent" style={{ opacity: count > 0 ? 1 : 0 }} />
                    </button>
                  );
                })}
              </div>
              {renderAgendaForDate(safeAnchor)}
            </div>

            {/* Desktop: 7 columns */}
            <div className="hidden gap-2 md:grid md:grid-cols-7">
              {weekDates.map((date) => {
                const list = placedByDate.get(date) ?? [];
                const allDay = list.filter((row) => !row.placement.isTimed);
                const timed = list
                  .filter((row) => row.placement.isTimed && row.placement.time !== null)
                  .sort((a, b) => (a.placement.time ?? "").localeCompare(b.placement.time ?? ""));
                const isToday = date === todayStr;
                return (
                  <section
                    key={date}
                    aria-label={formatShortDate(date)}
                    className={cn(
                      "flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-2",
                      isToday ? "border-primary" : "border-border",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onAnchorDateChange(date);
                        onSpanChange("day");
                      }}
                      className="flex min-h-9 w-full items-center justify-between gap-1 rounded-md px-1.5 text-left text-xs transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <span className="font-medium text-muted-foreground">
                        {formatWeekdayShort(date)}
                      </span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          isToday ? "text-primary" : "text-foreground",
                        )}
                      >
                        {dayNumberText(date)}
                      </span>
                    </button>

                    <div className="flex-1 space-y-1.5">
                      {allDay.map(({ entry }) => (
                        <button
                          key={entry.task.id}
                          type="button"
                          onClick={() => onEdit(entry.grantId, entry.task)}
                          className="w-full rounded-md border border-border bg-sidebar px-2 py-1.5 text-left text-xs text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          <p
                            className={cn(
                              "font-medium [overflow-wrap:anywhere]",
                              entry.task.completed && "text-muted-foreground line-through",
                            )}
                          >
                            {entry.task.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground">All day</p>
                        </button>
                      ))}

                      {timed.map(({ entry, placement }) => (
                        <button
                          key={entry.task.id}
                          type="button"
                          onClick={() => onEdit(entry.grantId, entry.task)}
                          className="w-full rounded-md border border-border border-l-[3px] border-l-brand-accent bg-accent/35 px-2 py-1.5 text-left text-xs text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {formatTimeBlockRange(placement.time!, placement.durationMinutes)}
                          </p>
                          <p
                            className={cn(
                              "font-medium [overflow-wrap:anywhere]",
                              entry.task.completed && "text-muted-foreground line-through",
                            )}
                          >
                            {entry.task.title}
                          </p>
                        </button>
                      ))}
                    </div>

                    {canCreateBlocks && (
                      <button
                        type="button"
                        onClick={() => openForSlot(date, "09:00")}
                        className="inline-flex min-h-9 w-full items-center justify-center rounded-md border border-dashed border-border text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      >
                        + Block
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </motion.div>
        )}

        {span === "month" && (
          <motion.div
            key={`month-${safeAnchor.slice(0, 7)}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3"
          >
            {/* Phone: compact 7-column grid + selected day agenda */}
            <div className="space-y-3 md:hidden">
              <div className="rounded-xl border border-border bg-card p-2">
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
                  {WEEKDAY_LABELS.map((day) => (
                    <span key={day}>{day.slice(0, 2)}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {monthCells.map((cell) => {
                    const count = (placedByDate.get(cell.date) ?? []).length;
                    const selected = cell.date === safeAnchor;
                    const isToday = cell.date === todayStr;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onAnchorDateChange(cell.date)}
                        className={cn(
                          "flex min-h-11 flex-col items-center justify-center rounded-lg border text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                          selected
                            ? "border-primary bg-accent font-semibold text-accent-foreground"
                            : isToday
                              ? "border-primary/60 bg-background font-semibold text-foreground"
                              : cell.inMonth
                                ? "border-transparent text-foreground"
                                : "border-transparent text-muted-foreground/60",
                        )}
                      >
                        <span className="tabular-nums">{dayNumberText(cell.date)}</span>
                        <span
                          className="mt-0.5 h-1.5 w-1.5 rounded-full bg-brand-accent"
                          style={{ opacity: count > 0 ? 1 : 0 }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
              {renderAgendaForDate(safeAnchor)}
            </div>

            {/* Desktop: 7-column month grid */}
            <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
              <div className="grid grid-cols-7 border-b border-border bg-muted/50 text-center text-xs font-medium text-muted-foreground">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label} className="px-2 py-2">
                    {label}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-border">
                {monthCells.map((cell) => {
                  const list = placedByDate.get(cell.date) ?? [];
                  const isToday = cell.date === todayStr;
                  return (
                    <div
                      key={cell.date}
                      className={cn(
                        "min-h-[108px] min-w-0 p-1.5",
                        !cell.inMonth && "bg-muted/25",
                        isToday && "ring-1 ring-inset ring-primary",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onAnchorDateChange(cell.date);
                          onSpanChange("day");
                        }}
                        className={cn(
                          "mb-1 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-xs font-medium tabular-nums transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                          isToday
                            ? "bg-primary text-primary-foreground"
                            : cell.inMonth
                              ? "text-foreground"
                              : "text-muted-foreground",
                        )}
                      >
                        {dayNumberText(cell.date)}
                      </button>

                      <div className="space-y-1">
                        {list.slice(0, 3).map(({ entry, placement }) => (
                          <button
                            key={entry.task.id}
                            type="button"
                            onClick={() => onEdit(entry.grantId, entry.task)}
                            className={cn(
                              "block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                              placement.isTimed
                                ? "bg-accent text-accent-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent/80"
                                : "bg-muted text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/80",
                              entry.task.completed && "line-through opacity-70",
                            )}
                          >
                            {placement.time ? `${placement.time} ` : ""}
                            {entry.task.title}
                          </button>
                        ))}
                        {list.length > 3 && (
                          <p className="px-1 text-[11px] tabular-nums text-muted-foreground">
                            +{list.length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible unscheduled tray */}
      <section
        aria-label="Unscheduled tasks"
        className="rounded-xl border border-border bg-card"
      >
        <button
          type="button"
          aria-expanded={trayOpen}
          onClick={() => setTrayOpen((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2 text-left text-sm font-semibold text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        >
          <span className="inline-flex items-center gap-2">
            <span>Unscheduled tasks</span>
            <AnimatedNumber
              value={unscheduledItems.length}
              className="text-xs font-medium text-muted-foreground"
            />
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-[var(--ease-out)]",
              trayOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>

        <AnimatePresence initial={false}>
          {trayOpen && (
            <motion.div
              key="unscheduled-body"
              initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="overflow-hidden border-t border-border"
            >
              {unscheduledItems.length === 0 ? (
                <p className="px-4 py-4 text-xs text-muted-foreground">
                  Every open task has a date scheduled.
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {unscheduledItems.map((entry) => (
                    <li
                      key={entry.task.id}
                      className="flex flex-wrap items-start gap-2 px-3 py-2"
                    >
                      <TaskCompleteCheckbox
                        task={entry.task}
                        grantId={entry.grantId}
                        onToggleComplete={onToggleComplete}
                      />
                      <div className="min-w-0 flex-1 py-2">
                        <p
                          className={cn(
                            "text-sm font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                            entry.task.completed && "text-muted-foreground line-through",
                          )}
                        >
                          {entry.task.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{entry.projectName}</span>
                          {entry.task.durationMinutes !== null &&
                            entry.task.durationMinutes > 0 && (
                              <span className="inline-flex items-start gap-1 rounded-sm bg-muted px-1.5 py-0.5 tabular-nums">
                                <Clock className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                                <span>{formatDurationMinutes(entry.task.durationMinutes)}</span>
                              </span>
                            )}
                          {entry.task.deadlineDate && (
                            <span className="inline-flex items-start gap-1 rounded-sm bg-accent px-1.5 py-0.5 tabular-nums text-accent-foreground">
                              <Flag className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                              <span>Deadline {formatCivilDateLabel(entry.task.deadlineDate, todayStr, tomorrowStr)}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      {!entry.task.readOnly && (
                        <button
                          type="button"
                          onClick={() => openForTask(entry, { date: safeAnchor, isTimed: false })}
                          className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center self-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          Time-block
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Time-block dialog/sheet */}
      <ResponsiveDialog
        open={blockOpen}
        onOpenChange={(next) => {
          if (!submitting) setBlockOpen(next);
        }}
        title={blockMode === "create" ? "Create time block" : "Time-block task"}
        description="Schedule a focused block without changing any hard deadline."
        detent="auto"
        footer={
          <>
            {editingTimedBlock && blockMode === "existing" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleClearTime}
                className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Clear time
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => setBlockOpen(false)}
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveBlock}
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-[opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {submitting ? "Saving..." : "Save time block"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {onQuickCreateBlock && (
            <div
              role="group"
              aria-label="Time-block mode"
              className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            >
              <button
                type="button"
                aria-pressed={blockMode === "existing"}
                onClick={() => {
                  setBlockMode("existing");
                  setDialogError(null);
                }}
                className={cn(
                  "min-h-11 sm:min-h-9 rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  blockMode === "existing"
                    ? "border border-border bg-background text-foreground"
                    : "text-muted-foreground",
                )}
              >
                Existing task
              </button>
              <button
                type="button"
                aria-pressed={blockMode === "create"}
                onClick={() => {
                  setBlockMode("create");
                  setDialogError(null);
                }}
                className={cn(
                  "min-h-11 sm:min-h-9 rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  blockMode === "create"
                    ? "border border-border bg-background text-foreground"
                    : "text-muted-foreground",
                )}
              >
                Create new task
              </button>
            </div>
          )}

          {blockMode === "existing" ? (
            <div className="space-y-2">
              <label
                htmlFor="timeblock-task-select"
                className="text-xs font-medium text-foreground"
              >
                Task
              </label>
              <AdaptiveSelect
                id="timeblock-task-select"
                title="Select task"
                value={selectedTaskId}
                onChange={(nextId) => {
                  setSelectedTaskId(nextId);
                  const nextEntry = blockableCandidates.find((c) => c.task.id === nextId);
                  if (nextEntry) {
                    setDraftDuration(
                      nextEntry.task.durationMinutes !== null &&
                        nextEntry.task.durationMinutes > 0
                        ? nextEntry.task.durationMinutes
                        : 45,
                    );
                  }
                }}
                options={selectOptions}
                placeholder="Choose a task"
              />
              {selectedCandidate?.task.deadlineDate && (
                <p className="rounded-lg border border-primary/25 bg-accent px-3 py-2 text-xs text-accent-foreground">
                  Existing deadline ({selectedCandidate.task.deadlineDate}) stays unchanged.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="timeblock-new-title"
                className="text-xs font-medium text-foreground"
              >
                Task title
              </label>
              <input
                id="timeblock-new-title"
                type="text"
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                placeholder="Draft release checklist"
                className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-xs font-medium text-foreground">Date and time</span>
            <ScheduleDateTimePicker
              id="timeblock-schedule-picker"
              value={schedulePickerValue}
              onChange={handleSchedulePickerChange}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-foreground">Start time presets</span>
            <div className="grid grid-cols-4 gap-2">
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={draftTime === preset}
                  onClick={() => setDraftTime(preset)}
                  className={cn(
                    "min-h-11 sm:min-h-9 rounded-md border px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    draftTime === preset
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-center rounded-lg border border-border bg-sidebar p-2 [--time-picker-option-height:2.75rem] [--time-picker-rows:3] md:[--time-picker-option-height:2rem] md:[--time-picker-rows:3]">
            <TimePicker
              id="timeblock-time-picker"
              value={draftTime}
              onValueChange={(next) => {
                if (next && validWallTime(next)) setDraftTime(next);
              }}
              hourCycle={24}
              minuteStep={5}
              aria-label="Start time"
            >
              <TimePickerPanel className="w-full">
                <TimePickerColumns className="justify-center divide-border">
                  <TimePickerColumn type="hour" label="Hour" />
                  <TimePickerColumn type="minute" label="Min" />
                </TimePickerColumns>
                <TimePickerFooter className="mt-2 justify-end border-t border-border pt-2">
                  <TimePickerNow className="min-h-11 sm:min-h-8 px-3" />
                </TimePickerFooter>
              </TimePickerPanel>
            </TimePicker>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-foreground">Duration</span>
            <DurationPicker
              id="timeblock-duration-picker"
              valueMinutes={draftDuration}
              onChange={(minutes) => setDraftDuration(minutes)}
              className="w-full"
            />
          </div>

          {dialogError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {dialogError}
            </p>
          )}
        </div>
      </ResponsiveDialog>
    </div>
  );
}
