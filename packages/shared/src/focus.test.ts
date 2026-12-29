import { describe, expect, it } from "vitest";
import {
  buildCompletedFocusSession,
  computeFocusDisplaySeconds,
  computeFocusElapsedMs,
  computeFocusProgressRatio,
  createIdleFocusTimerState,
  MAX_FOCUS_DURATION_SECONDS,
  pauseFocusTimer,
  resetFocusTimer,
  setFocusPresetMinutes,
  startFocusTimer,
  switchFocusMode,
  validActiveFocusTimerState,
  validFocusDurationSeconds,
  validFocusMode,
  validIsoTimestamp,
  validWorkspaceFocusSession,
} from "./focus";

const TASK_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const GRANT_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_ID = "44444444-4444-4444-8444-444444444444";

describe("focus timestamp engine", () => {
  it("tracks countdown elapsed time across reload and offline gaps without drift", () => {
    const t0 = Date.parse("2026-12-29T10:00:00.000Z");
    const idle = createIdleFocusTimerState(
      { taskId: TASK_ID, projectId: PROJECT_ID, grantId: GRANT_ID },
      t0,
      { mode: "countdown", presetMinutes: 25 },
    );

    expect(computeFocusElapsedMs(idle, t0)).toBe(0);
    expect(computeFocusDisplaySeconds(idle, t0)).toBe(1500);
    expect(computeFocusProgressRatio(idle, t0)).toBe(0);

    const running = startFocusTimer(idle, t0);
    const tAfterGap = t0 + 125_000;
    expect(computeFocusElapsedMs(running, tAfterGap)).toBe(125_000);
    expect(computeFocusDisplaySeconds(running, tAfterGap)).toBe(1375);
    expect(computeFocusProgressRatio(running, tAfterGap)).toBeCloseTo(125 / 1500, 6);

    // Pause freezes accumulated time regardless of later wall clock reads.
    const paused = pauseFocusTimer(running, tAfterGap);
    expect(paused.running).toBe(false);
    expect(paused.startedAtMs).toBeNull();
    expect(paused.accumulatedMs).toBe(125_000);
    expect(computeFocusElapsedMs(paused, tAfterGap + 600_000)).toBe(125_000);
    expect(computeFocusDisplaySeconds(paused, tAfterGap + 600_000)).toBe(1375);

    // Resume continues from frozen elapsed duration.
    const resumed = startFocusTimer(paused, tAfterGap + 600_000);
    expect(resumed.sessionStartedAtIso).toBe(running.sessionStartedAtIso);
    expect(computeFocusElapsedMs(resumed, tAfterGap + 630_000)).toBe(155_000);

    // Progress clamps at 1 and display clamps at 0 after planned duration ends.
    expect(computeFocusDisplaySeconds(resumed, tAfterGap + 3_000_000)).toBe(0);
    expect(computeFocusProgressRatio(resumed, tAfterGap + 3_000_000)).toBe(1);
  });

  it("handles stopwatch timing, mode switches, preset changes, and reset", () => {
    const t0 = Date.parse("2026-12-29T12:00:00.000Z");
    const idle = createIdleFocusTimerState(
      { taskId: TASK_ID, projectId: PROJECT_ID, grantId: GRANT_ID },
      t0,
    );
    const running = startFocusTimer(idle, t0);
    const sw = switchFocusMode(running, "stopwatch", t0 + 10_000);
    expect(sw.mode).toBe("stopwatch");
    expect(sw.plannedSeconds).toBeNull();
    expect(sw.running).toBe(false);
    expect(sw.accumulatedMs).toBe(0);
    expect(sw.sessionStartedAtIso).toBeNull();

    const swRunning = startFocusTimer(sw, t0 + 15_000);
    expect(computeFocusDisplaySeconds(swRunning, t0 + 60_000)).toBe(45);
    expect(computeFocusProgressRatio(swRunning, t0 + 60_000)).toBe(0);

    const reset = resetFocusTimer(swRunning, t0 + 65_000);
    expect(reset.running).toBe(false);
    expect(reset.accumulatedMs).toBe(0);
    expect(reset.sessionStartedAtIso).toBeNull();

    const countdownAgain = switchFocusMode(reset, "countdown", t0 + 70_000);
    const updatedPreset = setFocusPresetMinutes(countdownAgain, 45, t0 + 71_000);
    expect(updatedPreset.presetMinutes).toBe(45);
    expect(updatedPreset.plannedSeconds).toBe(2700);
  });

  it("clamps clock rollbacks and session durations cleanly", () => {
    const t0 = Date.parse("2026-12-29T15:00:00.000Z");
    const running = startFocusTimer(
      createIdleFocusTimerState(
        { taskId: TASK_ID, projectId: PROJECT_ID, grantId: GRANT_ID },
        t0,
        { mode: "countdown", presetMinutes: 15 },
      ),
      t0,
    );

    // Wall clock moves backward before startedAtMs.
    expect(computeFocusElapsedMs(running, t0 - 5_000)).toBe(0);
    const rollbackSession = buildCompletedFocusSession(running, t0 - 5_000, SESSION_ID);
    expect(rollbackSession.durationSeconds).toBe(1);
    expect(Date.parse(rollbackSession.startedAt) <= Date.parse(rollbackSession.completedAt)).toBe(true);
    expect(rollbackSession.plannedSeconds).toBe(900);
    expect(validWorkspaceFocusSession(rollbackSession)).toBe(true);

    // Excessively long offline gap clamps durationSeconds to MAX_FOCUS_DURATION_SECONDS.
    const longSession = buildCompletedFocusSession(
      running,
      t0 + (MAX_FOCUS_DURATION_SECONDS + 500) * 1000,
      SESSION_ID,
    );
    expect(longSession.durationSeconds).toBe(MAX_FOCUS_DURATION_SECONDS);
    expect(validWorkspaceFocusSession(longSession)).toBe(true);
  });

  it("validates focus modes, timestamps, durations, sessions, and active timer state", () => {
    expect(validFocusMode("countdown")).toBe(true);
    expect(validFocusMode("stopwatch")).toBe(true);
    expect(validFocusMode("pomodoro")).toBe(false);

    expect(validIsoTimestamp("2026-12-29T10:00:00.000Z")).toBe(true);
    expect(validIsoTimestamp("2026-12-29T10:00:00Z")).toBe(true);
    expect(validIsoTimestamp("2026-12-29")).toBe(false);
    expect(validIsoTimestamp("2026-12-29T10:00:00+05:30")).toBe(false);

    expect(validFocusDurationSeconds(1)).toBe(true);
    expect(validFocusDurationSeconds(MAX_FOCUS_DURATION_SECONDS)).toBe(true);
    expect(validFocusDurationSeconds(0)).toBe(false);
    expect(validFocusDurationSeconds(MAX_FOCUS_DURATION_SECONDS + 1)).toBe(false);
    expect(validFocusDurationSeconds(12.5)).toBe(false);

    const validUnlinked: unknown = {
      id: SESSION_ID,
      taskId: null,
      projectId: null,
      mode: "stopwatch",
      startedAt: "2026-12-29T10:00:00.000Z",
      completedAt: "2026-12-29T10:05:00.000Z",
      durationSeconds: 300,
      plannedSeconds: null,
    };
    expect(validWorkspaceFocusSession(validUnlinked)).toBe(true);

    expect(
      validWorkspaceFocusSession({
        ...(validUnlinked as Record<string, unknown>),
        taskId: TASK_ID,
        projectId: null,
      }),
    ).toBe(false);

    expect(
      validWorkspaceFocusSession({
        ...(validUnlinked as Record<string, unknown>),
        mode: "countdown",
        plannedSeconds: null,
      }),
    ).toBe(false);

    const state = startFocusTimer(
      createIdleFocusTimerState(
        { taskId: TASK_ID, projectId: PROJECT_ID, grantId: GRANT_ID },
        1_000,
      ),
      1_000,
    );
    expect(validActiveFocusTimerState(state)).toBe(true);
    expect(validActiveFocusTimerState({ ...state, startedAtMs: null })).toBe(false);
    expect(validActiveFocusTimerState({ ...state, running: false })).toBe(false);
    expect(validActiveFocusTimerState({ ...state, mode: "stopwatch", plannedSeconds: 1500 })).toBe(false);
  });
});
