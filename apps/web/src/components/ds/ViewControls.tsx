"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  List,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import {
  formatDurationMinutes,
  type GroupByOption,
  type LayoutView,
  type ShowcaseTask,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedNumber, AnimatedNumberGroup } from "./AnimatedNumber";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";

export interface ViewControlsProps {
  tasks: ShowcaseTask[];
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };

const VIEW_TABS: Array<{ id: LayoutView; label: string; icon: typeof List }> = [
  { id: "list", label: "List", icon: List },
  { id: "board", label: "Board", icon: Columns3 },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "table", label: "Table", icon: Table2 },
];

const GROUP_OPTIONS: Array<{ value: GroupByOption; label: string; hint: string }> = [
  { value: "section", label: "Section", hint: "Deep work, Errands, Waiting" },
  { value: "label", label: "Domain label", hint: "Keep project intact" },
  { value: "priority", label: "Priority", hint: "P1 to P4" },
];

const VIEW_CONTEXTS = [
  { value: "today", label: "Today" },
  { value: "roadmap", label: "Q1 Planning" },
  { value: "ops", label: "Home Server" },
];

const TABLE_OPTIONAL_COLUMNS = [
  { key: "project", label: "Project" },
  { key: "due", label: "Due date" },
  { key: "duration", label: "Estimate" },
  { key: "priority", label: "Priority" },
] as const;

type OptionalColKey = (typeof TABLE_OPTIONAL_COLUMNS)[number]["key"];
type CalendarSpan = "day" | "week" | "month";

const SAMPLE_DATES = [
  "Monday, 28 December 2026",
  "Tuesday, 29 December 2026",
  "Wednesday, 30 December 2026",
  "Thursday, 31 December 2026",
];

/**
 * Shared View Switcher with sliding active indicator, quiet crossfade/slide transitions
 * across List, Board, Calendar, and Table, rolling item counts, unclipped phone Calendar
 * header, one-group-at-a-time phone Board with swipe and direct jump, and compact Table
 * preview opening details in a bottom sheet.
 */
export function ViewControls({ tasks, className }: ViewControlsProps) {
  const reduced = useIconReducedMotion();
  const [contextKey, setContextKey] = useState("today");
  const [savedViewByContext, setSavedViewByContext] = useState<Record<string, LayoutView>>({
    today: "board",
    roadmap: "calendar",
    ops: "table",
  });
  const [groupBy, setGroupBy] = useState<GroupByOption>("section");
  const [displayOpen, setDisplayOpen] = useState(false);

  const [calendarSpan, setCalendarSpan] = useState<CalendarSpan>("day");
  const [dateIndex, setDateIndex] = useState(1);
  const [dateDirection, setDateDirection] = useState(1);

  const [activeGroupName, setActiveGroupName] = useState<string>("Deep work");
  const [groupDirection, setGroupDirection] = useState(1);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [selectedCols, setSelectedCols] = useState<OptionalColKey[]>(["due", "duration"]);
  const [detailTask, setDetailTask] = useState<ShowcaseTask | null>(null);
  const [colsOpen, setColsOpen] = useState(false);

  const activeView = savedViewByContext[contextKey] ?? "list";
  const setActiveView = (next: LayoutView) => {
    setSavedViewByContext((prev) => ({ ...prev, [contextKey]: next }));
  };

  const groups = useMemo(() => {
    const map = new Map<string, ShowcaseTask[]>();
    for (const task of tasks) {
      const keys =
        groupBy === "section"
          ? [task.section]
          : groupBy === "priority"
            ? [`Priority ${task.priority}`]
            : task.labels.length > 0
              ? [task.labels[0]]
              : ["No label"];
      for (const key of keys) {
        const current = map.get(key) ?? [];
        current.push(task);
        map.set(key, current);
      }
    }
    return Array.from(map.entries()).map(([name, items]) => ({ name, items }));
  }, [tasks, groupBy]);

  const resolvedGroupIndex = Math.max(
    0,
    groups.findIndex((g) => g.name === activeGroupName),
  );
  const activeGroup = groups[resolvedGroupIndex] ?? groups[0];

  const selectGroup = (name: string) => {
    const nextIdx = groups.findIndex((g) => g.name === name);
    setGroupDirection(nextIdx >= resolvedGroupIndex ? 1 : -1);
    setActiveGroupName(name);
  };

  const changeDate = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SAMPLE_DATES.length - 1, nextIdx));
    setDateDirection(clamped >= dateIndex ? 1 : -1);
    setDateIndex(clamped);
  };

  const handleBoardTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) return;
    swipeStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  };

  const handleBoardTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || groups.length < 2 || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const nextIdx =
      dx < 0
        ? Math.min(groups.length - 1, resolvedGroupIndex + 1)
        : Math.max(0, resolvedGroupIndex - 1);
    selectGroup(groups[nextIdx].name);
  };

  const toggleColumn = (col: OptionalColKey) => {
    setSelectedCols((prev) =>
      prev.includes(col) ? prev.filter((item) => item !== col) : [...prev, col],
    );
  };

  return (
    <div className={cn("space-y-4 rounded-xl border border-border bg-card p-4", className)}>
      {/* Top bar: remembered view context + Display, with full-width view tabs on phone */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start">
          <div className="flex items-center gap-2">
            <div className="w-40">
              <AdaptiveSelect
                id="view-context-select"
                title="Preview view context"
                value={contextKey}
                onChange={setContextKey}
                options={VIEW_CONTEXTS}
              />
            </div>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Remembers layout per view
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDisplayOpen(true)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:hidden"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Display</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="View layout"
            className="grid w-full grid-cols-4 gap-1 rounded-lg bg-muted p-1 sm:inline-flex sm:w-auto"
          >
            {VIEW_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveView(tab.id)}
                  className={cn(
                    "relative inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-2 rounded-sm px-2 sm:px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    selected
                      ? "text-foreground"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {selected && (
                    <motion.span
                      layoutId="view-switcher-pill"
                      transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                      className="absolute inset-0 rounded-sm border border-border bg-background"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 hidden size-3.5 shrink-0 min-[420px]:block" aria-hidden="true" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDisplayOpen(true)}
            className="hidden min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Display</span>
          </button>
        </div>
      </div>

      {/* Animated layout preview surface */}
      <AnimatePresence mode="wait" initial={false}>
        {activeView === "list" && (
          <motion.div
            key={`view-list-${groupBy}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3 rounded-lg border border-border bg-sidebar/50 p-4"
          >
            {groups.map((group) => (
              <div key={group.name} className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                  <span>{group.name}</span>
                  <AnimatedNumber value={group.items.length} className="text-muted-foreground" />
                </div>
                <ul className="divide-y divide-border/70 rounded-lg border border-border bg-card">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 truncate text-foreground">{item.title}</span>
                      {item.dueLabel && (
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {item.dueLabel}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </motion.div>
        )}

        {activeView === "board" && (
          <motion.div
            key={`view-board-${groupBy}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3"
          >
            {/* Direct jump bar with sliding highlight */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {groups.map((group) => {
                const selected = group.name === activeGroup?.name;
                return (
                  <button
                    key={group.name}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectGroup(group.name)}
                    className={cn(
                      "relative inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                      selected
                        ? "border-primary/40 text-accent-foreground"
                        : "bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                    )}
                  >
                    {selected && (
                      <motion.span
                        layoutId="board-group-pill"
                        transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                        className="absolute inset-0 rounded-full border border-primary/50 bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{group.name}</span>
                    <AnimatedNumber
                      value={group.items.length}
                      className="relative z-10 opacity-80"
                    />
                  </button>
                );
              })}
            </div>

            {/* Mobile: one full group with directional slide and horizontal swipe */}
            <div
              onTouchStart={handleBoardTouchStart}
              onTouchEnd={handleBoardTouchEnd}
              className="touch-pan-y md:hidden"
            >
              <AnimatePresence mode="wait" initial={false}>
                {activeGroup && (
                  <motion.div
                    key={activeGroup.name}
                    initial={reduced ? { opacity: 1 } : { opacity: 0, x: groupDirection * 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: groupDirection * -12 }}
                    transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
                    className="space-y-2 rounded-lg border border-border bg-sidebar p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-foreground">{activeGroup.name}</h4>
                      <AnimatedNumberGroup>
                        <span className="inline-flex items-baseline gap-1 text-xs tabular-nums text-muted-foreground">
                          <AnimatedNumber value={resolvedGroupIndex + 1} />
                          <span>of</span>
                          <AnimatedNumber value={groups.length} />
                        </span>
                      </AnimatedNumberGroup>
                    </div>
                    {activeGroup.items.map((item) => (
                      <div
                        key={item.id}
                        className="space-y-2 rounded-lg border border-border bg-card p-3"
                      >
                        <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                          {item.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{item.projectName}</span>
                          {item.dueLabel && <span className="tabular-nums">{item.dueLabel}</span>}
                          {item.durationMinutes ? (
                            <span className="tabular-nums">
                              {formatDurationMinutes(item.durationMinutes)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Desktop: multi-column board */}
            <div className="hidden gap-4 md:grid md:grid-cols-3">
              {groups.map((group) => (
                <div
                  key={group.name}
                  className="space-y-2 rounded-lg border border-border bg-sidebar p-4"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-foreground">{group.name}</h4>
                    <AnimatedNumber value={group.items.length} className="text-xs text-muted-foreground" />
                  </div>
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-2 rounded-lg border border-border bg-card p-3"
                    >
                      <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                        {item.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{item.projectName}</span>
                        {item.deadlineLabel && (
                          <Badge variant="primary-light" size="default" radius="full">
                            Due {item.deadlineLabel}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {activeView === "calendar" && (
          <motion.div
            key="view-calendar"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3 rounded-lg border border-border bg-sidebar/50 p-4"
          >
            {/* Unclipped phone-first Calendar header */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.h4
                    key={SAMPLE_DATES[dateIndex]}
                    initial={reduced ? { opacity: 1 } : { opacity: 0, x: dateDirection * 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: dateDirection * -12 }}
                    transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
                    className="text-base font-semibold tracking-tight text-foreground"
                  >
                    {SAMPLE_DATES[dateIndex]}
                  </motion.h4>
                </AnimatePresence>
                <span className="text-xs text-muted-foreground">Local schedule</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous day"
                    disabled={dateIndex <= 0}
                    onClick={() => changeDate(dateIndex - 1)}
                    className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => changeDate(1)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    aria-label="Next day"
                    disabled={dateIndex >= SAMPLE_DATES.length - 1}
                    onClick={() => changeDate(dateIndex + 1)}
                    className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div role="group" aria-label="Calendar range" className="flex gap-1 rounded-lg bg-muted p-1">
                  {(["day", "week", "month"] as const).map((span) => (
                    <button
                      key={span}
                      type="button"
                      aria-pressed={calendarSpan === span}
                      onClick={() => setCalendarSpan(span)}
                      className={cn(
                        "relative min-h-11 sm:min-h-9 rounded-sm px-3 text-xs font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                        calendarSpan === span
                          ? "text-foreground"
                          : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                      )}
                    >
                      {calendarSpan === span && (
                        <motion.span
                          layoutId="calendar-span-pill"
                          transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                          className="absolute inset-0 rounded-sm border border-border bg-background"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{span}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${dateIndex}-${calendarSpan}`}
                initial={reduced ? { opacity: 1 } : { opacity: 0, x: dateDirection * 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: dateDirection * -12 }}
                transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
                className="divide-y divide-border rounded-lg border border-border bg-card"
              >
                {tasks.slice(0, 3).map((item, idx) => (
                  <div key={item.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                    <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                      {idx === 0 ? "10:00" : idx === 1 ? "14:00" : "16:30"}
                    </span>
                    <div className="min-w-0 flex-1 rounded-md border-l-[3px] border-l-brand-accent bg-accent/40 px-3 py-2">
                      <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {item.durationMinutes ? formatDurationMinutes(item.durationMinutes) : "30m"} · {calendarSpan} view
                      </p>
                    </div>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}

        {activeView === "table" && (
          <motion.div
            key="view-table"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Title stays pinned; extra fields open in a sheet.
              </span>
              <button
                type="button"
                onClick={() => setColsOpen(true)}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <span>Columns (</span>
                <AnimatedNumber value={selectedCols.length + 1} />
                <span>)</span>
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Task</th>
                    {selectedCols.includes("project") && (
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">Project</th>
                    )}
                    {selectedCols.includes("due") && (
                      <th className="px-3 py-2 font-medium whitespace-nowrap">Due</th>
                    )}
                    {selectedCols.includes("duration") && (
                      <th className="hidden px-3 py-2 font-medium whitespace-nowrap min-[440px]:table-cell">
                        Est.
                      </th>
                    )}
                    {selectedCols.includes("priority") && (
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">Priority</th>
                    )}
                    <th className="px-2 py-2 text-right font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {tasks.map((task) => (
                    <tr key={task.id}>
                      <td className="max-w-[190px] px-3 py-2.5 font-medium text-foreground [overflow-wrap:anywhere]">
                        {task.title}
                      </td>
                      {selectedCols.includes("project") && (
                        <td className="hidden px-3 py-2.5 text-xs text-muted-foreground sm:table-cell">
                          {task.projectName}
                        </td>
                      )}
                      {selectedCols.includes("due") && (
                        <td className="px-3 py-2.5 text-xs tabular-nums whitespace-nowrap text-muted-foreground">
                          {task.dueLabel ?? "-"}
                        </td>
                      )}
                      {selectedCols.includes("duration") && (
                        <td className="hidden px-3 py-2.5 text-xs tabular-nums whitespace-nowrap text-muted-foreground min-[440px]:table-cell">
                          {task.durationMinutes ? formatDurationMinutes(task.durationMinutes) : "-"}
                        </td>
                      )}
                      {selectedCols.includes("priority") && (
                        <td className="hidden px-3 py-2.5 text-xs tabular-nums text-muted-foreground sm:table-cell">
                          P{task.priority}
                        </td>
                      )}
                      <td className="px-2 py-1 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailTask(task)}
                          className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-3 text-xs font-medium text-brand-accent transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Display options dialog/sheet */}
      <ResponsiveDialog
        open={displayOpen}
        onOpenChange={setDisplayOpen}
        title="Display options"
        description="Group by domain label without moving tasks between projects."
        footer={
          <button
            type="button"
            onClick={() => setDisplayOpen(false)}
            className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Done
          </button>
        }
      >
        <div role="radiogroup" aria-label="Group tasks by" className="space-y-1">
          {GROUP_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={groupBy === opt.value}
              onClick={() => {
                setGroupBy(opt.value);
                setDisplayOpen(false);
              }}
              className={cn(
                "flex min-h-11 w-full flex-col justify-center rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                groupBy === opt.value
                  ? "bg-accent text-accent-foreground"
                  : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
              )}
            >
              <span className="text-sm font-medium">{opt.label}</span>
              <span className="text-xs text-muted-foreground">{opt.hint}</span>
            </button>
          ))}
        </div>
      </ResponsiveDialog>

      {/* Column picker dialog/sheet */}
      <ResponsiveDialog
        open={colsOpen}
        onOpenChange={setColsOpen}
        title="Table columns"
        description="Task title is always shown."
        footer={
          <button
            type="button"
            onClick={() => setColsOpen(false)}
            className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Done
          </button>
        }
      >
        <div className="space-y-1">
          {TABLE_OPTIONAL_COLUMNS.map((col) => {
            const checked = selectedCols.includes(col.key);
            return (
              <button
                key={col.key}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleColumn(col.key)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-sm font-medium transition-colors",
                  checked
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span>{col.label}</span>
                <span>{checked ? "Shown" : "Hidden"}</span>
              </button>
            );
          })}
        </div>
      </ResponsiveDialog>

      {/* Table row details dialog/sheet */}
      <ResponsiveDialog
        open={detailTask !== null}
        onOpenChange={(open) => {
          if (!open) setDetailTask(null);
        }}
        title={detailTask?.title ?? "Task details"}
        description={detailTask?.projectName}
        footer={
          <button
            type="button"
            onClick={() => setDetailTask(null)}
            className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-foreground"
          >
            Close
          </button>
        }
      >
        {detailTask && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Due date</dt>
              <dd className="mt-1 font-medium tabular-nums text-foreground">
                {detailTask.dueLabel ?? "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Deadline</dt>
              <dd className="mt-1 font-medium tabular-nums text-foreground">
                {detailTask.deadlineLabel ?? "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Estimate</dt>
              <dd className="mt-1 font-medium tabular-nums text-foreground">
                {detailTask.durationMinutes
                  ? formatDurationMinutes(detailTask.durationMinutes)
                  : "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Priority</dt>
              <dd className="mt-1 font-medium tabular-nums text-foreground">
                P{detailTask.priority}
              </dd>
            </div>
          </dl>
        )}
      </ResponsiveDialog>
    </div>
  );
}
