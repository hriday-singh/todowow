import type { FocusMode } from "./types";

export const MAX_FOCUS_DURATION_SECONDS = 86_400;
export const FOCUS_COUNTDOWN_PRESETS_MINUTES = [15, 25, 45] as const;

export interface WorkspaceFocusSession {
  id: string;
  taskId: string | null;
  projectId: string | null;
  mode: FocusMode;
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
  plannedSeconds: number | null;
}

export interface ActiveFocusTimerState {
  taskId: string;
  projectId: string;
  grantId: string;
  mode: FocusMode;
  presetMinutes: number;
  plannedSeconds: number | null;
  running: boolean;
  accumulatedMs: number;
  startedAtMs: number | null;
  sessionStartedAtIso: string | null;
  updatedAtMs: number;
}

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const UUID_V4_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function validFocusMode(value: unknown): value is FocusMode {
  return value === "countdown" || value === "stopwatch";
}

export function validIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_UTC_PATTERN.test(value)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

export function validFocusDurationSeconds(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= MAX_FOCUS_DURATION_SECONDS
  );
}

export function validWorkspaceFocusSession(value: unknown): value is WorkspaceFocusSession {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !UUID_V4_PATTERN.test(value.id)) return false;
  if (value.taskId !== null && (typeof value.taskId !== "string" || !UUID_V4_PATTERN.test(value.taskId))) {
    return false;
  }
  if (
    value.projectId !== null &&
    (typeof value.projectId !== "string" || !UUID_V4_PATTERN.test(value.projectId))
  ) {
    return false;
  }
  if (value.taskId !== null && value.projectId === null) return false;
  if (!validFocusMode(value.mode)) return false;
  if (!validIsoTimestamp(value.startedAt) || !validIsoTimestamp(value.completedAt)) return false;
  if (Date.parse(value.startedAt) > Date.parse(value.completedAt)) return false;
  if (!validFocusDurationSeconds(value.durationSeconds)) return false;
  if (value.mode === "countdown") {
    if (!validFocusDurationSeconds(value.plannedSeconds)) return false;
  } else if (value.plannedSeconds !== null) {
    return false;
  }
  return true;
}

export function validActiveFocusTimerState(value: unknown): value is ActiveFocusTimerState {
  if (!isRecord(value)) return false;
  if (typeof value.taskId !== "string" || value.taskId.length === 0) return false;
  if (typeof value.projectId !== "string" || value.projectId.length === 0) return false;
  if (typeof value.grantId !== "string" || value.grantId.length === 0) return false;
  if (!validFocusMode(value.mode)) return false;
  if (
    typeof value.presetMinutes !== "number" ||
    !Number.isSafeInteger(value.presetMinutes) ||
    value.presetMinutes < 1 ||
    value.presetMinutes * 60 > MAX_FOCUS_DURATION_SECONDS
  ) {
    return false;
  }
  if (value.mode === "countdown") {
    if (!validFocusDurationSeconds(value.plannedSeconds)) return false;
  } else if (value.plannedSeconds !== null) {
    return false;
  }
  if (typeof value.running !== "boolean") return false;
  if (!isNonNegativeFinite(value.accumulatedMs)) return false;
  if (value.running) {
    if (!isNonNegativeFinite(value.startedAtMs)) return false;
  } else if (value.startedAtMs !== null) {
    return false;
  }
  if (value.sessionStartedAtIso !== null && !validIsoTimestamp(value.sessionStartedAtIso)) {
    return false;
  }
  if (!isNonNegativeFinite(value.updatedAtMs)) return false;
  return true;
}

export function createIdleFocusTimerState(
  target: { taskId: string; projectId: string; grantId: string },
  nowMs: number,
  opts?: { mode?: FocusMode; presetMinutes?: number },
): ActiveFocusTimerState {
  const mode: FocusMode = opts?.mode ?? "countdown";
  const rawPreset = opts?.presetMinutes ?? 25;
  const presetMinutes = Math.max(
    1,
    Math.min(Math.floor(MAX_FOCUS_DURATION_SECONDS / 60), Math.round(rawPreset)),
  );
  return {
    taskId: target.taskId,
    projectId: target.projectId,
    grantId: target.grantId,
    mode,
    presetMinutes,
    plannedSeconds: mode === "countdown" ? presetMinutes * 60 : null,
    running: false,
    accumulatedMs: 0,
    startedAtMs: null,
    sessionStartedAtIso: null,
    updatedAtMs: Math.max(0, nowMs),
  };
}

export function computeFocusElapsedMs(state: ActiveFocusTimerState, nowMs: number): number {
  const base = Math.max(0, state.accumulatedMs);
  if (!state.running || state.startedAtMs === null) return base;
  const delta = Math.max(0, nowMs - state.startedAtMs);
  return base + delta;
}

export function computeFocusDisplaySeconds(state: ActiveFocusTimerState, nowMs: number): number {
  const elapsedSeconds = computeFocusElapsedMs(state, nowMs) / 1000;
  if (state.mode === "countdown") {
    const planned = state.plannedSeconds ?? state.presetMinutes * 60;
    return Math.max(0, planned - elapsedSeconds);
  }
  return elapsedSeconds;
}

export function computeFocusProgressRatio(state: ActiveFocusTimerState, nowMs: number): number {
  if (state.mode !== "countdown") return 0;
  const planned = state.plannedSeconds ?? state.presetMinutes * 60;
  if (planned <= 0) return 0;
  const elapsedSeconds = computeFocusElapsedMs(state, nowMs) / 1000;
  return Math.min(1, Math.max(0, elapsedSeconds / planned));
}

export function startFocusTimer(
  state: ActiveFocusTimerState,
  nowMs: number,
): ActiveFocusTimerState {
  if (state.running) return state;
  const safeNow = Math.max(0, nowMs);
  return {
    ...state,
    running: true,
    startedAtMs: safeNow,
    sessionStartedAtIso: state.sessionStartedAtIso ?? new Date(safeNow).toISOString(),
    updatedAtMs: safeNow,
  };
}

export function pauseFocusTimer(
  state: ActiveFocusTimerState,
  nowMs: number,
): ActiveFocusTimerState {
  if (!state.running) return state;
  const safeNow = Math.max(0, nowMs);
  return {
    ...state,
    running: false,
    accumulatedMs: computeFocusElapsedMs(state, safeNow),
    startedAtMs: null,
    updatedAtMs: safeNow,
  };
}

export function resetFocusTimer(
  state: ActiveFocusTimerState,
  nowMs: number,
): ActiveFocusTimerState {
  return {
    ...state,
    running: false,
    accumulatedMs: 0,
    startedAtMs: null,
    sessionStartedAtIso: null,
    updatedAtMs: Math.max(0, nowMs),
  };
}

export function switchFocusMode(
  state: ActiveFocusTimerState,
  nextMode: FocusMode,
  nowMs: number,
): ActiveFocusTimerState {
  if (state.mode === nextMode) return state;
  return {
    ...state,
    mode: nextMode,
    plannedSeconds: nextMode === "countdown" ? state.presetMinutes * 60 : null,
    running: false,
    accumulatedMs: 0,
    startedAtMs: null,
    sessionStartedAtIso: null,
    updatedAtMs: Math.max(0, nowMs),
  };
}

export function setFocusPresetMinutes(
  state: ActiveFocusTimerState,
  presetMinutes: number,
  nowMs: number,
): ActiveFocusTimerState {
  const clamped = Math.max(
    1,
    Math.min(Math.floor(MAX_FOCUS_DURATION_SECONDS / 60), Math.round(presetMinutes)),
  );
  return {
    ...state,
    presetMinutes: clamped,
    plannedSeconds: state.mode === "countdown" ? clamped * 60 : null,
    running: false,
    accumulatedMs: 0,
    startedAtMs: null,
    sessionStartedAtIso: null,
    updatedAtMs: Math.max(0, nowMs),
  };
}

export function buildCompletedFocusSession(
  state: ActiveFocusTimerState,
  nowMs: number,
  sessionId: string,
): WorkspaceFocusSession {
  const safeNow = Math.max(0, nowMs);
  const elapsedSeconds = Math.round(computeFocusElapsedMs(state, safeNow) / 1000);
  const durationSeconds = Math.max(1, Math.min(MAX_FOCUS_DURATION_SECONDS, elapsedSeconds));
  const fallbackStartedAtMs = Math.max(0, safeNow - durationSeconds * 1000);

  let completedAtMs = safeNow;
  let startedAtMs =
    state.sessionStartedAtIso && validIsoTimestamp(state.sessionStartedAtIso)
      ? Date.parse(state.sessionStartedAtIso)
      : fallbackStartedAtMs;

  if (startedAtMs > completedAtMs) {
    completedAtMs = startedAtMs;
  }

  return {
    id: sessionId,
    taskId: state.taskId,
    projectId: state.projectId,
    mode: state.mode,
    startedAt: new Date(startedAtMs).toISOString(),
    completedAt: new Date(completedAtMs).toISOString(),
    durationSeconds,
    plannedSeconds:
      state.mode === "countdown"
        ? Math.max(
            1,
            Math.min(MAX_FOCUS_DURATION_SECONDS, state.plannedSeconds ?? state.presetMinutes * 60),
          )
        : null,
  };
}
