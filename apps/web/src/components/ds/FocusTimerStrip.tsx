"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  History,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Timer,
  X,
} from "lucide-react";
import {
  FOCUS_COUNTDOWN_PRESETS_MINUTES,
  buildCompletedFocusSession,
  computeFocusDisplaySeconds,
  computeFocusElapsedMs,
  computeFocusProgressRatio,
  formatClockSeconds,
  pauseFocusTimer,
  resetFocusTimer,
  setFocusPresetMinutes,
  startFocusTimer,
  switchFocusMode as switchFocusModeState,
  type ActiveFocusTimerState,
  type FocusMode,
  type FocusSessionRecord,
  type ShowcaseTask,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { ReactiveIcon, useIconReducedMotion, useIconTriggerControl } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedClock, AnimatedNumber } from "./AnimatedNumber";
import { EmptyState } from "./EmptyState";
import { ResponsiveDialog } from "./ResponsiveDialog";

export interface FocusTimerStripProps {
  task: ShowcaseTask;
  sessions: FocusSessionRecord[];
  onRecordSession: (session: FocusSessionRecord) => void;
  timerState?: ActiveFocusTimerState;
  onTimerStateChange?: (next: ActiveFocusTimerState) => void | Promise<void>;
  onClose?: () => void;
  error?: string;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };

const COUNTDOWN_PRESETS = FOCUS_COUNTDOWN_PRESETS_MINUTES.map((minutes) => ({
  minutes,
  label: `${minutes}m`,
}));

function formatCompletedLabel(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return `Today, ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function makeFocusSessionId(nowMs: number): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fs-${nowMs}`;
}

/**
 * Optional task focus bar supporting both countdown timer and stopwatch
 * with rolling NumberFlow digits, sliding mode indicators, GPU countdown progress track,
 * timestamp-based ticking, and private per-task session history.
 */
export function FocusTimerStrip({
  task,
  sessions,
  onRecordSession,
  timerState,
  onTimerStateChange,
  onClose,
  error,
  className,
}: FocusTimerStripProps) {
  const reduced = useIconReducedMotion();
  const isControlled = timerState !== undefined;
  const [localMode, setLocalMode] = useState<FocusMode>("countdown");
  const [localPresetMinutes, setLocalPresetMinutes] = useState(25);
  const [localRunning, setLocalRunning] = useState(false);
  const [accumulatedSeconds, setAccumulatedSeconds] = useState(0);
  const [localStartedAtMs, setLocalStartedAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const playTrigger = useIconTriggerControl();
  const historyTrigger = useIconTriggerControl();

  const mode = isControlled ? timerState.mode : localMode;
  const presetMinutes = isControlled ? timerState.presetMinutes : localPresetMinutes;
  const running = isControlled ? timerState.running : localRunning;

  useEffect(() => {
    if (!running) return;
    const syncNow = () => setNowMs(Date.now());
    const interval = window.setInterval(syncNow, 250);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [running]);

  const elapsedSeconds = useMemo(() => {
    if (isControlled) {
      return computeFocusElapsedMs(timerState, nowMs) / 1000;
    }
    const liveDelta =
      localRunning && localStartedAtMs !== null
        ? Math.max(0, (nowMs - localStartedAtMs) / 1000)
        : 0;
    return accumulatedSeconds + liveDelta;
  }, [isControlled, timerState, nowMs, localRunning, localStartedAtMs, accumulatedSeconds]);

  const plannedSeconds = isControlled
    ? (timerState.plannedSeconds ?? timerState.presetMinutes * 60)
    : localPresetMinutes * 60;

  const displayedSeconds = isControlled
    ? computeFocusDisplaySeconds(timerState, nowMs)
    : localMode === "countdown"
      ? Math.max(0, plannedSeconds - elapsedSeconds)
      : elapsedSeconds;

  const progressRatio = isControlled
    ? computeFocusProgressRatio(timerState, nowMs)
    : localMode === "countdown" && plannedSeconds > 0
      ? Math.min(1, Math.max(0, elapsedSeconds / plannedSeconds))
      : 0;

  const taskSessions = useMemo(
    () => sessions.filter((item) => item.taskId === task.id),
    [sessions, task.id],
  );

  const handleToggleRun = () => {
    setSavedNotice(null);
    const now = Date.now();
    setNowMs(now);
    if (isControlled) {
      const nextState = timerState.running
        ? pauseFocusTimer(timerState, now)
        : startFocusTimer(timerState, now);
      void onTimerStateChange?.(nextState);
      return;
    }
    if (localRunning) {
      if (localStartedAtMs !== null) {
        const delta = Math.max(0, (now - localStartedAtMs) / 1000);
        setAccumulatedSeconds((prev) => prev + delta);
      }
      setLocalStartedAtMs(null);
      setLocalRunning(false);
    } else {
      setLocalStartedAtMs(now);
      setLocalRunning(true);
    }
  };

  const handleReset = () => {
    const now = Date.now();
    setNowMs(now);
    setSavedNotice(null);
    if (isControlled) {
      void onTimerStateChange?.(resetFocusTimer(timerState, now));
      return;
    }
    setLocalStartedAtMs(null);
    setLocalRunning(false);
    setAccumulatedSeconds(0);
  };

  const handleFinishSession = () => {
    const now = Date.now();
    setNowMs(now);
    if (isControlled) {
      const completed = buildCompletedFocusSession(
        timerState,
        now,
        makeFocusSessionId(now),
      );
      onRecordSession({
        id: completed.id,
        taskId: completed.taskId ?? task.id,
        taskTitle: task.title,
        mode: completed.mode,
        durationSeconds: completed.durationSeconds,
        ...(completed.plannedSeconds !== null
          ? { plannedSeconds: completed.plannedSeconds }
          : {}),
        completedAtIso: completed.completedAt,
        completedLabel: formatCompletedLabel(completed.completedAt),
        audience: "private",
      });
      void onTimerStateChange?.(resetFocusTimer(timerState, now));
      setSavedNotice("Saved privately to session history.");
      return;
    }

    const total = Math.max(
      1,
      Math.round(
        localRunning && localStartedAtMs !== null
          ? accumulatedSeconds + (now - localStartedAtMs) / 1000
          : accumulatedSeconds,
      ),
    );
    const nowDate = new Date(now);
    onRecordSession({
      id: makeFocusSessionId(now),
      taskId: task.id,
      taskTitle: task.title,
      mode: localMode,
      durationSeconds: total,
      plannedSeconds: localMode === "countdown" ? plannedSeconds : undefined,
      completedAtIso: nowDate.toISOString(),
      completedLabel: formatCompletedLabel(nowDate),
      audience: "private",
    });
    setLocalStartedAtMs(null);
    setLocalRunning(false);
    setAccumulatedSeconds(0);
    setSavedNotice("Saved privately to session history.");
  };

  const handleSwitchMode = (nextMode: FocusMode, now: number) => {
    if (nextMode === mode) return;
    setNowMs(now);
    setSavedNotice(null);
    if (isControlled) {
      void onTimerStateChange?.(switchFocusModeState(timerState, nextMode, now));
      return;
    }
    setLocalStartedAtMs(null);
    setLocalRunning(false);
    setAccumulatedSeconds(0);
    setLocalMode(nextMode);
  };

  const handlePresetChange = (minutes: number, now: number) => {
    setNowMs(now);
    setSavedNotice(null);
    if (isControlled) {
      void onTimerStateChange?.(setFocusPresetMinutes(timerState, minutes, now));
      return;
    }
    setLocalPresetMinutes(minutes);
    setAccumulatedSeconds(0);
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerEnter={historyTrigger.triggerProps.onPointerEnter}
            onFocus={historyTrigger.triggerProps.onFocus}
            onClick={(event) => {
              historyTrigger.triggerProps.onClick(event);
              setHistoryOpen(true);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            <ReactiveIcon
              icon={History}
              preset="rotate-once"
              triggerCount={historyTrigger.triggerCount}
              className="size-3.5"
            />
            <span className="inline-flex items-baseline gap-0.5 tabular-nums">
              <span>History (</span>
              <AnimatedNumber value={taskSessions.length} />
              <span>)</span>
            </span>
          </button>

          {onClose && (
            <button
              type="button"
              aria-label="Close focus timer"
              onClick={onClose}
              className="inline-flex size-11 sm:size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Mode toggle + countdown presets with sliding indicators */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Focus mode" className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {(["countdown", "stopwatch"] as const).map((tabMode) => {
            const selected = mode === tabMode;
            return (
              <button
                key={tabMode}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSwitchMode(tabMode, Date.now())}
                className={cn(
                  "relative min-h-11 sm:min-h-9 rounded-sm px-3 text-xs font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  selected
                    ? "text-foreground"
                    : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {selected && (
                  <motion.span
                    layoutId="focus-mode-pill"
                    transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                    className="absolute inset-0 rounded-sm border border-border bg-background"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {tabMode === "countdown" ? "Countdown" : "Stopwatch"}
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {mode === "countdown" && (
            <motion.div
              key="countdown-presets"
              role="group"
              aria-label="Countdown duration"
              initial={reduced ? { opacity: 1 } : { opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: 8 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="flex items-center gap-2"
            >
              {COUNTDOWN_PRESETS.map((preset) => {
                const selected = presetMinutes === preset.minutes;
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    aria-pressed={selected}
                    disabled={running}
                    onClick={() => handlePresetChange(preset.minutes, Date.now())}
                    className={cn(
                      "relative min-h-11 min-w-11 sm:min-h-9 rounded-md border border-border px-3 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                      selected
                        ? "border-primary/40 text-accent-foreground"
                        : "bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                    )}
                  >
                    {selected && (
                      <motion.span
                        layoutId="focus-preset-pill"
                        transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                        className="absolute inset-0 rounded-md border border-primary/50 bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{preset.label}</span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main docked strip with slim GPU progress track */}
      <div className="overflow-hidden rounded-md border border-border bg-sidebar">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span aria-live="off" data-testid="focus-clock">
              <AnimatedClock
                totalSeconds={displayedSeconds}
                className="font-mono text-2xl font-semibold tracking-tight text-foreground"
              />
            </span>
            <Badge variant={running ? "primary-light" : "secondary"} size="default" radius="full">
              {running && (
                <motion.span
                  aria-hidden="true"
                  animate={reduced ? undefined : { opacity: [1, 0.35, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                  className="size-1.5 rounded-full bg-brand-accent"
                />
              )}
              <span>{running ? "Running" : elapsedSeconds > 0 ? "Paused" : "Ready"}</span>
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
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              <span>Save session</span>
            </button>

            <button
              type="button"
              aria-label="Reset timer"
              disabled={elapsedSeconds === 0 && !running}
              onClick={handleReset}
              className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Pure GPU scaleX progress bar for countdown mode */}
        {mode === "countdown" && (
          <div className="h-1 w-full bg-border/60" aria-hidden="true">
            <motion.div
              className="h-full w-full origin-left bg-brand-accent"
              initial={false}
              animate={{ scaleX: progressRatio }}
              transition={{ duration: reduced ? 0 : 0.25, ease: "linear" }}
            />
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive dark:border-destructive/40 dark:bg-destructive/15"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
        </div>
      )}

      <AnimatePresence initial={false}>
        {savedNotice && (
          <motion.p
            key="focus-saved"
            role="status"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="text-xs font-medium text-success"
          >
            {savedNotice}
          </motion.p>
        )}
      </AnimatePresence>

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
            className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Close
          </button>
        }
      >
        {taskSessions.length === 0 ? (
          <EmptyState
            variant="inbox-clear"
            title="No saved sessions yet"
            description="Start the countdown timer or stopwatch and save a session."
            className="py-4"
          />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-background">
            <AnimatePresence initial={false}>
              {taskSessions.map((session) => (
                <motion.li
                  key={session.id}
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
                  className="flex min-h-12 items-center justify-between gap-3 px-3 py-2"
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
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </ResponsiveDialog>
    </div>
  );
}
