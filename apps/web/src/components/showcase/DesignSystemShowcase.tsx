"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  Bell,
  Lock,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import {
  formatDurationMinutes,
  type FocusSessionRecord,
  type ShowcaseDataState,
  type ShowcaseTask,
} from "@todowow/shared";
import {
  AdaptiveSelect,
  BrandMark,
  EmptyState,
  FocusTimerStrip,
  ProjectTree,
  QuickAddBar,
  ResponsiveDialog,
  TaskTree,
  ViewControls,
  type CreatedTaskDraft,
} from "@/components/ds";
import {
  IconTrigger,
  ReactiveIcon,
  ReducedMotionPreferenceProvider,
} from "@/components/icons";
import { Badge } from "@/components/reui/badge";
import { cn } from "@/lib/utils";
import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_SHOWCASE_TASKS,
  OVERFLOW_SHOWCASE_TASKS,
  SAMPLE_PROJECTS,
} from "@/components/ds/showcase-data";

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
  const [shortDialogOpen, setShortDialogOpen] = useState(false);
  const [tallDialogOpen, setTallDialogOpen] = useState(false);
  const [demoSelectValue, setDemoSelectValue] = useState("label");
  const [syncingDemo, setSyncingDemo] = useState(false);

  const visibleTasks = dataState === "overflow" ? OVERFLOW_SHOWCASE_TASKS : tasks;
  const focusTask = useMemo(
    () => tasks.find((item) => item.id === focusTaskId) ?? tasks[0],
    [tasks, focusTaskId],
  );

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
      dueLabel:
        draft.schedule === "none"
          ? undefined
          : draft.schedule === "today-14"
            ? "Today"
            : draft.schedule === "tomorrow"
              ? "Tomorrow"
              : draft.schedule === "next-week"
                ? "Monday"
                : "Today",
      dueTime:
        draft.schedule === "today-14"
          ? "14:00"
          : draft.schedule === "tomorrow"
            ? "09:30"
            : undefined,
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
                {DATA_STATES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={dataState === item.value}
                    onClick={() => setDataState(item.value)}
                    className={cn(
                      "min-h-8 rounded-sm border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                      dataState === item.value
                        ? "border-border bg-background text-foreground"
                        : "border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={reducedPreview}
                onClick={() => setReducedPreview((v) => !v)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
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
                className="inline-flex size-11 sm:size-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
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

          {/* 01 · Brand colors & type */}
          <section aria-labelledby="sec-tokens" className="space-y-4">
            <h2 id="sec-tokens" className="text-lg font-semibold tracking-tight text-foreground">
              Brand colors and type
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
              <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Inter · UI and tabular numbers</p>
                <p className="text-base font-medium text-foreground">
                  Complete backup restore rehearsal before Friday
                </p>
                <p className="text-sm tabular-nums text-muted-foreground">
                  29 Dec 2026 · 01:25:40 · 4h 30m planned · 12/15 tasks
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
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
                    <span key={p.label} className="inline-flex items-center gap-1.5 text-xs text-foreground">
                      <span className={cn("inline-block size-4 rounded-full border-2", p.className)} aria-hidden="true" />
                      {p.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 02 · Component 1: Task Tree & Project Tree */}
          <section aria-labelledby="sec-trees" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="sec-trees" className="text-lg font-semibold tracking-tight text-foreground">
                1. Task row, four-level subtasks and project tree
              </h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatDurationMinutes(plannedStats.minutes)} planned · {plannedStats.unestimated} unestimated
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-[224px_minmax(0,1fr)]">
              <ProjectTree
                nodes={SAMPLE_PROJECTS}
                selectedId={selectedProjectId}
                onSelect={setSelectedProjectId}
              />
              <TaskTree
                tasks={visibleTasks}
                dataState={dataState}
                retrying={retrying}
                onRetry={handleRetry}
                onToggleComplete={(id) => setTasks((prev) => toggleTaskCompleted(prev, id))}
                onMoveTask={(id, dir) => setTasks((prev) => moveTaskInList(prev, id, dir))}
                onStartFocus={(task) => setFocusTaskId(task.id)}
                onCreateFirstTask={() => document.getElementById("quick-add-input")?.focus()}
              />
            </div>
          </section>

          {/* 03 · Component 2: Quick Add Bar */}
          <section aria-labelledby="sec-capture" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sec-capture" className="text-lg font-semibold tracking-tight text-foreground">
                2. Quick add and private URL extraction
              </h2>
              <button
                type="button"
                aria-pressed={simulateCaptureError}
                onClick={() => setSimulateCaptureError((v) => !v)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  simulateCaptureError
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {simulateCaptureError ? "Error simulation: ON" : "Simulate save error"}
              </button>
            </div>
            <QuickAddBar onAdd={handleAddTask} simulateError={simulateCaptureError} />
          </section>

          {/* 04 · Component 3: Shared Responsive Dialog & Phone Bottom Sheet */}
          <section aria-labelledby="sec-dialog" className="space-y-4">
            <h2 id="sec-dialog" className="text-lg font-semibold tracking-tight text-foreground">
              3. Shared responsive dialog and phone bottom sheet
            </h2>
            <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="space-y-1.5">
                <label htmlFor="demo-adaptive-select" className="text-xs font-medium text-muted-foreground">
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
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Open dialog / sheet
              </button>

              <button
                type="button"
                onClick={() => setTallDialogOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortDialogOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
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
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setTallDialogOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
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

            <div className="rounded-xl border border-border bg-card p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-foreground">
                  Reactive icon controls
                </h3>
                <button
                  type="button"
                  aria-pressed={syncingDemo}
                  onClick={() => setSyncingDemo((v) => !v)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground"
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
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Bell} preset="bell-ring" />
                    Reminders
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Settings} preset="rotate-gear" />
                    Settings
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Sparkles} preset="wiggle" />
                    Highlights
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 text-sm font-medium text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={Trash2} iconName="Trash2" serious />
                    Delete (calm)
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ReactiveIcon icon={AlertTriangle} iconName="AlertTriangle" serious />
                    Warning (calm)
                  </button>
                </IconTrigger>

                <IconTrigger>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
        </main>
      </div>
    </ReducedMotionPreferenceProvider>
  );
}
