"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, History, Lock, Pause, Play, RotateCcw, Timer } from "lucide-react";
import {
  formatClockSeconds,
  type FocusMode,
  type FocusSessionRecord,
  type ShowcaseTask,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { ReactiveIcon, useIconTriggerControl } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ResponsiveDialog } from "./ResponsiveDialog";

export interface FocusTimerStripProps {
  task: ShowcaseTask;
  sessions: FocusSessionRecord[];
  onRecordSession: (session: FocusSessionRecord) => void;
  className?: string;
}

const COUNTDOWN_PRESETS = [
  { minutes: 15, label: "15m" },
  { minutes: 25, label: "25m" },
  { minutes: 45, label: "45m" },
];

/**
 * Optional task focus bar supporting both countdown timer and stopwatch
 * with timestamp-based drift-free ticking and private per-task session history.
 */
export function FocusTimerStrip({
  task,
  sessions,
  onRecordSession,
  className,
}: FocusTimerStripProps) {
  const [mode, setMode] = useState<FocusMode>("countdown");
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [running, setRunning] = useState(false);
  const [accumulatedSeconds, setAccumulatedSeconds] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const playTrigger = useIconTriggerControl();
  const historyTrigger = useIconTriggerControl();

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [running]);

  const elapsedSeconds = useMemo(() => {
    const liveDelta =
      running && startedAtMs !== null
        ? Math.max(0, (nowMs - startedAtMs) / 1000)
        : 0;
    return accumulatedSeconds + liveDelta;
  }, [accumulatedSeconds, running, startedAtMs, nowMs]);

  const plannedSeconds = presetMinutes * 60;
  const displayedSeconds =
    mode === "countdown" ? Math.max(0, plannedSeconds - elapsedSeconds) : elapsedSeconds;

  const taskSessions = useMemo(
    () => sessions.filter((item) => item.taskId === task.id),
    [sessions, task.id],
  );

  const handleToggleRun = () => {
    setSavedNotice(null);
    if (running) {
      if (startedAtMs !== null) {
        const delta = Math.max(0, (Date.now() - startedAtMs) / 1000);
        setAccumulatedSeconds((prev) => prev + delta);
      }
      setStartedAtMs(null);
      setRunning(false);
    } else {
      const stamp = Date.now();
      setStartedAtMs(stamp);
      setNowMs(stamp);
      setRunning(true);
    }
  };

  const handleReset = () => {
    setStartedAtMs(null);
    setRunning(false);
    setAccumulatedSeconds(0);
    setSavedNotice(null);
  };

  const handleFinishSession = () => {
    const total = Math.max(
      1,
      Math.round(
        running && startedAtMs !== null
          ? accumulatedSeconds + (Date.now() - startedAtMs) / 1000
          : accumulatedSeconds,
      ),
    );
    const now = new Date();
    const label = `Today, ${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes(),
    ).padStart(2, "0")}`;

    onRecordSession({
      id: `fs-${Date.now()}`,
      taskId: task.id,
      taskTitle: task.title,
      mode,
      durationSeconds: total,
      plannedSeconds: mode === "countdown" ? plannedSeconds : undefined,
      completedAtIso: now.toISOString(),
      completedLabel: label,
      audience: "private",
    });
    setStartedAtMs(null);
    setRunning(false);
    setAccumulatedSeconds(0);
    setSavedNotice("Saved privately to session history.");
  };

  const switchMode = (nextMode: FocusMode) => {
    if (nextMode === mode) return;
    setStartedAtMs(null);
    setRunning(false);
    setAccumulatedSeconds(0);
    setMode(nextMode);
    setSavedNotice(null);
  };

  return (
    <div className={cn("space-y-4 rounded-xl border border-border bg-card p-4", className)}>
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Timer className="size-4 shrink-0 text-brand-accent" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{task.title}</p>
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              Private session tracking
            </p>
          </div>
        </div>

        <button
          type="button"
          onPointerEnter={historyTrigger.triggerProps.onPointerEnter}
          onFocus={historyTrigger.triggerProps.onFocus}
          onClick={(event) => {
            historyTrigger.triggerProps.onClick(event);
            setHistoryOpen(true);
          }}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        >
          <ReactiveIcon
            icon={History}
            preset="rotate-once"
            triggerCount={historyTrigger.triggerCount}
            className="size-3.5"
          />
          <span className="tabular-nums">History ({taskSessions.length})</span>
        </button>
      </div>

      {/* Mode toggle + countdown presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Focus mode" className="inline-flex gap-1 rounded-lg bg-muted p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "countdown"}
            onClick={() => switchMode("countdown")}
            className={cn(
              "min-h-11 sm:min-h-9 rounded-sm border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              mode === "countdown"
                ? "border-border bg-background text-foreground"
                : "border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
            )}
          >
            Countdown
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "stopwatch"}
            onClick={() => switchMode("stopwatch")}
            className={cn(
              "min-h-11 sm:min-h-9 rounded-sm border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              mode === "stopwatch"
                ? "border-border bg-background text-foreground"
                : "border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
            )}
          >
            Stopwatch
          </button>
        </div>

        {mode === "countdown" && (
          <div role="group" aria-label="Countdown duration" className="flex items-center gap-2">
            {COUNTDOWN_PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                aria-pressed={presetMinutes === preset.minutes}
                disabled={running}
                onClick={() => {
                  setPresetMinutes(preset.minutes);
                  setAccumulatedSeconds(0);
                }}
                className={cn(
                  "min-h-11 min-w-11 sm:min-h-9 rounded-md border px-3 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  presetMinutes === preset.minutes
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main docked strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-sidebar px-3 py-3">
        <div className="flex items-baseline gap-2">
          <span
            aria-live="off"
            data-testid="focus-clock"
            className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground"
          >
            {formatClockSeconds(displayedSeconds)}
          </span>
          <Badge variant={running ? "primary-light" : "secondary"} size="default" radius="full">
            {running ? "Running" : elapsedSeconds > 0 ? "Paused" : "Ready"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onPointerEnter={playTrigger.triggerProps.onPointerEnter}
            onFocus={playTrigger.triggerProps.onFocus}
            onClick={(event) => {
              playTrigger.triggerProps.onClick(event);
              handleToggleRun();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ReactiveIcon
              icon={running ? Pause : Play}
              preset="scale-pop"
              triggerCount={playTrigger.triggerCount}
              className="size-4"
            />
            <span>
              {running
                ? mode === "countdown"
                  ? "Pause timer"
                  : "Pause stopwatch"
                : elapsedSeconds > 0
                  ? mode === "countdown"
                    ? "Resume timer"
                    : "Resume stopwatch"
                  : mode === "countdown"
                    ? "Start timer"
                    : "Start stopwatch"}
            </span>
          </button>

          <button
            type="button"
            disabled={elapsedSeconds < 0.5 && !running}
            onClick={handleFinishSession}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            <span>Save session</span>
          </button>

          <button
            type="button"
            aria-label="Reset timer"
            disabled={elapsedSeconds === 0 && !running}
            onClick={handleReset}
            className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {savedNotice && (
        <p role="status" className="text-xs font-medium text-success">
          {savedNotice}
        </p>
      )}

      {/* Private per-task session history dialog/sheet */}
      <ResponsiveDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Private session history"
        description={`Only you can see focus sessions for ${task.title}.`}
        footer={
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Close
          </button>
        }
      >
        {taskSessions.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            No saved sessions for this task yet. Start the countdown timer or stopwatch and save a session.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-background">
            {taskSessions.map((session) => (
              <li
                key={session.id}
                className="flex min-h-12 items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium capitalize text-foreground">
                    {session.mode}
                  </p>
                  <p className="text-xs text-muted-foreground">{session.completedLabel}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="secondary" size="default" radius="full">
                    Private
                  </Badge>
                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {formatClockSeconds(session.durationSeconds)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </ResponsiveDialog>
    </div>
  );
}
