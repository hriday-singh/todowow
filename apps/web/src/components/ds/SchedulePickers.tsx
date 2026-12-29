"use client";

import { cloneElement, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  nextMonday,
  nextSaturday,
  startOfDay,
} from "date-fns";
import {
  Bell,
  Calendar as CalendarIcon,
  Clock,
  Flag,
  Minus,
  Plus,
  Repeat,
  X,
} from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  TimePicker,
  TimePickerClear,
  TimePickerColumn,
  TimePickerColumns,
  TimePickerFooter,
  TimePickerNow,
  TimePickerPanel,
} from "@/components/reui/time-picker";
import { useIsMobile } from "@/hooks/use-mobile";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedDuration, AnimatedNumber } from "./AnimatedNumber";
import { ResponsiveDialog } from "./ResponsiveDialog";

export type RecurrenceRule =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "after-completion";

export interface ScheduleValue {
  date: Date | null;
  time: string | null;
  hourCycle: 12 | 24;
  recurrence: RecurrenceRule;
}

export type ReminderMode =
  | "none"
  | "at-time"
  | "10m-before"
  | "30m-before"
  | "1h-before"
  | "custom";

export interface ReminderValue {
  mode: ReminderMode;
  customDate: Date | null;
  customTime: string | null;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const RECURRENCE_OPTIONS: Array<{ value: RecurrenceRule; label: string; preview: string }> = [
  { value: "none", label: "No repeat", preview: "One-time task" },
  { value: "daily", label: "Every day", preview: "Repeats daily" },
  { value: "weekdays", label: "Every weekday", preview: "Monday to Friday" },
  { value: "weekly", label: "Every week", preview: "Same day each week" },
  { value: "monthly", label: "Every month", preview: "Keeps month-end day" },
  { value: "after-completion", label: "After completion", preview: "1 week after done" },
];

const TIME_PRESETS = ["09:00", "11:30", "14:00", "18:00"];
const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

const REMINDER_OPTIONS: Array<{ value: ReminderMode; label: string; hint: string }> = [
  { value: "none", label: "No reminder", hint: "Alerts stay off" },
  { value: "at-time", label: "At task time", hint: "On the scheduled minute" },
  { value: "10m-before", label: "10 min before", hint: "Moves when rescheduled" },
  { value: "30m-before", label: "30 min before", hint: "Moves when rescheduled" },
  { value: "1h-before", label: "1 hour before", hint: "Moves when rescheduled" },
  { value: "custom", label: "Custom date and time", hint: "Fixed alert timestamp" },
];

export function formatScheduleLabel(value: ScheduleValue): string {
  if (!value.date) return "No date";
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);
  let dateText: string;
  if (isSameDay(value.date, today)) dateText = "Today";
  else if (isSameDay(value.date, tomorrow)) dateText = "Tomorrow";
  else dateText = format(value.date, "d MMM");

  const timeText = value.time ? ` ${value.time}` : "";
  const repeatText = value.recurrence !== "none" ? " · Repeats" : "";
  return `${dateText}${timeText}${repeatText}`;
}

export function formatDeadlineLabel(date: Date | null): string {
  if (!date) return "Deadline";
  const today = startOfDay(new Date());
  if (isSameDay(date, today)) return "Due today";
  return `Due ${format(date, "d MMM")}`;
}

export function formatReminderLabel(value: ReminderValue): string {
  switch (value.mode) {
    case "none":
      return "Reminder";
    case "at-time":
      return "At task time";
    case "10m-before":
      return "10m before";
    case "30m-before":
      return "30m before";
    case "1h-before":
      return "1h before";
    case "custom":
      if (!value.customDate) return "Custom alert";
      return `${format(value.customDate, "d MMM")}${value.customTime ? ` ${value.customTime}` : ""}`;
  }
}

function AdaptivePicker({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  popoverClassName,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  trigger: ReactElement;
  popoverClassName?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <>
        {cloneElement(trigger as ReactElement<{ onClick?: () => void }>, {
          onClick: () => onOpenChange(true),
        })}
        <ResponsiveDialog
          open={open}
          onOpenChange={onOpenChange}
          mode="sheet"
          title={title}
          description={description}
          footer={footer}
        >
          {children}
        </ResponsiveDialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align="start"
        sideOffset={6}
        className={cn(
          "flex w-auto max-w-[calc(100vw-2rem)] max-h-[min(calc(100dvh-2rem),640px)] origin-(--transform-origin) flex-col gap-0 overflow-hidden rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-lg ring-0 transition-[transform,opacity] duration-150 ease-[var(--ease-out)] data-starting-style:scale-[0.96] data-starting-style:opacity-0 data-ending-style:scale-[0.96] data-ending-style:opacity-0",
          popoverClassName,
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-popover px-4 py-3">
            {footer}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function EmbeddedTimeSelector({
  value,
  hourCycle,
  onChange,
  onHourCycleChange,
  idPrefix,
  splitColumn = false,
}: {
  value: string | null;
  hourCycle: 12 | 24;
  onChange: (next: string | null) => void;
  onHourCycleChange: (next: 12 | 24) => void;
  idPrefix: string;
  splitColumn?: boolean;
}) {
  return (
    <div
      className={cn(
        "space-y-3 border-t border-border pt-3",
        splitColumn && "md:border-t-0 md:pt-0",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
          <Clock className="size-3.5 text-muted-foreground" aria-hidden="true" />
          Time
        </span>
        <div role="group" aria-label="Clock format" className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {([12, 24] as const).map((cycle) => (
            <button
              key={cycle}
              type="button"
              aria-pressed={hourCycle === cycle}
              onClick={() => onHourCycleChange(cycle)}
              className={cn(
                "min-h-11 sm:min-h-8 min-w-11 sm:min-w-10 rounded-sm border px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                hourCycle === cycle
                  ? "border-border bg-background text-foreground"
                  : "border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              )}
            >
              {cycle}h
            </button>
          ))}
        </div>
      </div>

      {/* One-tap quick time chips */}
      <div className="flex flex-wrap gap-2">
        {TIME_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={value === preset}
            onClick={() => onChange(preset)}
            className={cn(
              "min-h-11 sm:min-h-8 rounded-md border px-3 text-xs font-medium tabular-nums transition-[background-color,color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              value === preset
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
            )}
          >
            {preset}
          </button>
        ))}
      </div>

      {/* ReUI interactive TimePicker columns */}
      <div className="flex justify-center rounded-lg border border-border bg-sidebar p-2 [--time-picker-option-height:2.75rem] [--time-picker-rows:3] md:[--time-picker-option-height:2rem] md:[--time-picker-rows:3]">
        <TimePicker
          id={`${idPrefix}-time`}
          value={value ?? undefined}
          onValueChange={(next) => onChange(next)}
          hourCycle={hourCycle}
          minuteStep={5}
          aria-label="Choose time"
        >
          <TimePickerPanel className="w-full">
            <TimePickerColumns className="justify-center divide-border">
              <TimePickerColumn type="hour" label="Hour" />
              <TimePickerColumn type="minute" label="Min" />
              {hourCycle === 12 && <TimePickerColumn type="period" label="AM/PM" />}
            </TimePickerColumns>
            <TimePickerFooter className="mt-2 justify-between border-t border-border pt-2">
              <TimePickerNow className="min-h-11 sm:min-h-8 px-3" />
              <TimePickerClear className="min-h-11 sm:min-h-8 px-3" />
            </TimePickerFooter>
          </TimePickerPanel>
        </TimePicker>
      </div>
    </div>
  );
}

function TodoWowCalendar({
  selected,
  onSelect,
  className,
}: {
  selected: Date | undefined;
  onSelect: (date: Date | undefined) => void;
  className?: string;
}) {
  return (
    <Calendar
      mode="single"
      selected={selected}
      onSelect={onSelect}
      className={cn(
        "mx-auto w-full max-w-[320px] rounded-lg border border-border bg-background p-2 [--cell-size:2.75rem] md:[--cell-size:2.25rem]",
        className,
      )}
    />
  );
}

export interface ScheduleDateTimePickerProps {
  id?: string;
  value: ScheduleValue;
  onChange: (value: ScheduleValue) => void;
  className?: string;
}

/**
 * Non-native schedule selector combining quick date shortcuts, interactive Calendar grid,
 * `@reui/time-picker` hour/minute/period columns, and recurrence rules.
 */
export function ScheduleDateTimePicker({
  id = "schedule-datetime-picker",
  value,
  onChange,
  className,
}: ScheduleDateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const today = useMemo(() => startOfDay(new Date()), []);
  const quickDates = useMemo(
    () => [
      { key: "today", label: "Today", hint: format(today, "EEE"), date: today },
      { key: "tomorrow", label: "Tomorrow", hint: format(addDays(today, 1), "EEE"), date: addDays(today, 1) },
      { key: "weekend", label: "This weekend", hint: format(nextSaturday(today), "EEE"), date: nextSaturday(today) },
      { key: "monday", label: "Next Monday", hint: format(nextMonday(today), "EEE"), date: nextMonday(today) },
    ],
    [today],
  );

  const selectedRepeat = RECURRENCE_OPTIONS.find((item) => item.value === value.recurrence) ?? RECURRENCE_OPTIONS[0];

  const trigger = (
    <button
      id={id}
      type="button"
      className={cn(
        "inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        value.date && "border-primary/40 bg-accent/50 text-accent-foreground",
        className,
      )}
    >
      <CalendarIcon className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate tabular-nums">{formatScheduleLabel(value)}</span>
    </button>
  );

  return (
    <AdaptivePicker
      open={open}
      onOpenChange={setOpen}
      title="Date, time and repeat"
      description="Choose when to work on this task. Deadlines stay separate."
      trigger={trigger}
      popoverClassName="w-[360px] md:w-[600px]"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onChange({ ...value, date: null, time: null, recurrence: "none" });
              setOpen(false);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-[opacity,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            Done
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[276px_minmax(0,1fr)] md:items-start">
        <div className="space-y-3">
          {/* Quick dates */}
          <div className="grid grid-cols-2 gap-2">
            {quickDates.map((item) => {
              const active = value.date !== null && isSameDay(value.date, item.date);
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...value, date: item.date })}
                  className={cn(
                    "flex min-h-11 md:min-h-9 items-center justify-between gap-2 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    active
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                  )}
                >
                  <span>{item.label}</span>
                  <span className="text-muted-foreground">{item.hint}</span>
                </button>
              );
            })}
          </div>

          {/* Monthly Calendar grid */}
          <TodoWowCalendar
            selected={value.date ?? undefined}
            onSelect={(date) => onChange({ ...value, date: date ?? null })}
            className="md:max-w-none"
          />
        </div>

        <div className="space-y-3 md:border-l md:border-border md:pl-4">
          {/* Interactive ReUI TimePicker */}
          <EmbeddedTimeSelector
            idPrefix={id}
            value={value.time}
            hourCycle={value.hourCycle}
            splitColumn
            onChange={(time) =>
              onChange({
                ...value,
                date: value.date ?? today,
                time,
              })
            }
            onHourCycleChange={(hourCycle) => onChange({ ...value, hourCycle })}
          />

          {/* Recurrence rules */}
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                <Repeat className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Repeat
              </span>
              <span className="text-xs text-muted-foreground">{selectedRepeat.preview}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {RECURRENCE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={value.recurrence === option.value}
                  onClick={() => onChange({ ...value, recurrence: option.value })}
                  className={cn(
                    "min-h-11 sm:min-h-8 rounded-md border px-3 text-xs font-medium transition-[background-color,color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    value.recurrence === option.value
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AdaptivePicker>
  );
}

export interface DeadlinePickerProps {
  id?: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  className?: string;
}

/**
 * Dedicated hard deadline picker separate from the work schedule date.
 */
export function DeadlinePicker({
  id = "deadline-picker",
  value,
  onChange,
  className,
}: DeadlinePickerProps) {
  const [open, setOpen] = useState(false);
  const today = useMemo(() => startOfDay(new Date()), []);
  const shortcuts = useMemo(
    () => [
      { label: "In 3 days", date: addDays(today, 3) },
      { label: "End of week", date: endOfWeek(today, { weekStartsOn: 1 }) },
      { label: "End of month", date: endOfMonth(today) },
    ],
    [today],
  );

  const trigger = (
    <button
      id={id}
      type="button"
      className={cn(
        "inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        value && "border-primary/40 bg-accent/50 text-accent-foreground",
        className,
      )}
    >
      <Flag className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate tabular-nums">{formatDeadlineLabel(value)}</span>
    </button>
  );

  return (
    <AdaptivePicker
      open={open}
      onOpenChange={setOpen}
      title="Set hard deadline"
      description="Rescheduling work dates never moves a deadline."
      trigger={trigger}
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Done
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {shortcuts.map((item) => {
            const active = value !== null && isSameDay(value, item.date);
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(item.date)}
                className={cn(
                  "min-h-11 sm:min-h-9 rounded-md border px-3 text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
                  active
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <TodoWowCalendar
          selected={value ?? undefined}
          onSelect={(date) => onChange(date ?? null)}
        />
      </div>
    </AdaptivePicker>
  );
}

export interface DurationPickerProps {
  id?: string;
  valueMinutes: number;
  onChange: (minutes: number) => void;
  className?: string;
}

/**
 * Duration picker with one-tap presets and rolling Hours/Minutes steppers.
 */
export function DurationPicker({
  id = "duration-picker",
  valueMinutes,
  onChange,
  className,
}: DurationPickerProps) {
  const [open, setOpen] = useState(false);
  const hours = Math.floor(Math.max(0, valueMinutes) / 60);
  const minutes = Math.max(0, valueMinutes) % 60;

  const setParts = (nextHours: number, nextMinutes: number) => {
    const safeHours = Math.max(0, Math.min(23, nextHours));
    const safeMinutes = Math.max(0, Math.min(55, nextMinutes));
    onChange(safeHours * 60 + safeMinutes);
  };

  const trigger = (
    <button
      id={id}
      type="button"
      className={cn(
        "inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        valueMinutes > 0 && "border-primary/40 bg-accent/50 text-accent-foreground",
        className,
      )}
    >
      <Clock className="size-4 shrink-0" aria-hidden="true" />
      {valueMinutes > 0 ? <AnimatedDuration minutes={valueMinutes} /> : <span>Estimate</span>}
    </button>
  );

  return (
    <AdaptivePicker
      open={open}
      onOpenChange={setOpen}
      title="Task duration"
      description="Used for daily capacity and calendar blocks."
      trigger={trigger}
      popoverClassName="w-[310px]"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onChange(0);
              setOpen(false);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Done
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Preset chips */}
        <div className="grid grid-cols-3 gap-2">
          {DURATION_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={valueMinutes === preset}
              onClick={() => onChange(preset)}
              className={cn(
                "min-h-11 sm:min-h-9 rounded-md border px-3 text-xs font-medium tabular-nums transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
                valueMinutes === preset
                  ? "border-primary bg-accent text-accent-foreground"
                  : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
              )}
            >
              {preset < 60
                ? `${preset}m`
                : preset % 60 === 0
                  ? `${preset / 60}h`
                  : `${Math.floor(preset / 60)}h ${preset % 60}m`}
            </button>
          ))}
        </div>

        {/* Interactive steppers with AnimatedNumber */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-sidebar p-3">
          <div className="space-y-2 text-center">
            <span className="text-xs font-medium text-muted-foreground">Hours</span>
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                aria-label="Decrease hours"
                onClick={() => setParts(hours - 1, minutes)}
                className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-transform active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <AnimatedNumber
                value={hours}
                className="min-w-8 font-mono text-xl font-semibold text-foreground"
              />
              <button
                type="button"
                aria-label="Increase hours"
                onClick={() => setParts(hours + 1, minutes)}
                className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-transform active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-2 text-center">
            <span className="text-xs font-medium text-muted-foreground">Minutes</span>
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                aria-label="Decrease minutes"
                onClick={() => {
                  if (minutes === 0 && hours > 0) setParts(hours - 1, 55);
                  else setParts(hours, Math.max(0, minutes - 5));
                }}
                className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-transform active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <AnimatedNumber
                value={minutes}
                format={{ minimumIntegerDigits: 2, useGrouping: false }}
                className="min-w-8 font-mono text-xl font-semibold text-foreground"
              />
              <button
                type="button"
                aria-label="Increase minutes"
                onClick={() => {
                  if (minutes >= 55) setParts(hours + 1, 0);
                  else setParts(hours, minutes + 5);
                }}
                className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-transform active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </AdaptivePicker>
  );
}

export interface ReminderPickerProps {
  id?: string;
  value: ReminderValue;
  onChange: (value: ReminderValue) => void;
  className?: string;
}

/**
 * Relative and custom fixed-time reminder selector.
 */
export function ReminderPicker({
  id = "reminder-picker",
  value,
  onChange,
  className,
}: ReminderPickerProps) {
  const [open, setOpen] = useState(false);
  const [hourCycle, setHourCycle] = useState<12 | 24>(24);
  const reduced = useIconReducedMotion();
  const today = useMemo(() => startOfDay(new Date()), []);

  const trigger = (
    <button
      id={id}
      type="button"
      className={cn(
        "inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-between sm:justify-start gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        value.mode !== "none" && "border-primary/40 bg-accent/50 text-accent-foreground",
        className,
      )}
    >
      <Bell className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate tabular-nums">{formatReminderLabel(value)}</span>
    </button>
  );

  return (
    <AdaptivePicker
      open={open}
      onOpenChange={setOpen}
      title="Reminders"
      description="Relative offsets move with the task. Custom alerts stay fixed."
      trigger={trigger}
      popoverClassName="w-[340px]"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onChange({ mode: "none", customDate: null, customTime: null });
              setOpen(false);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Done
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div role="radiogroup" aria-label="Reminder timing" className="space-y-1">
          {REMINDER_OPTIONS.map((opt) => {
            const active = value.mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  onChange({
                    mode: opt.value,
                    customDate: opt.value === "custom" ? (value.customDate ?? today) : value.customDate,
                    customTime: opt.value === "custom" ? (value.customTime ?? "09:00") : value.customTime,
                  })
                }
                className={cn(
                  "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  active
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-transparent bg-transparent text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span className="text-sm font-medium">{opt.label}</span>
                <span className="text-xs text-muted-foreground">{opt.hint}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {value.mode === "custom" && (
            <motion.div
              key="custom-reminder-editor"
              initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.18, ease: EASE_OUT }}
              className="overflow-hidden space-y-3"
            >
              <TodoWowCalendar
                selected={value.customDate ?? today}
                onSelect={(customDate) =>
                  onChange({ ...value, customDate: customDate ?? today })
                }
              />
              <EmbeddedTimeSelector
                idPrefix={id}
                value={value.customTime}
                hourCycle={hourCycle}
                onChange={(customTime) => onChange({ ...value, customTime })}
                onHourCycleChange={setHourCycle}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AdaptivePicker>
  );
}

/**
 * Utility badge button to quickly clear an optional picker selection inline.
 */
export function ClearChipButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex size-11 sm:size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
    >
      <X className="size-3.5" aria-hidden="true" />
    </button>
  );
}
