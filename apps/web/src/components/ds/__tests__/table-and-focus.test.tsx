import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MULTI_PROJECT_TABLE_COLUMNS,
  DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS,
  type ActiveFocusTimerState,
  type FocusSessionRecord,
  type ShowcaseTask,
  type TableColumnKey,
  type WorkspaceTask,
} from "@todowow/shared";
import { FocusTimerStrip } from "@/components/ds/FocusTimerStrip";
import { TableView, type TableTaskGroup, type TableTaskRow } from "@/components/ds/TableView";

function makeWorkspaceTask(overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
  return {
    id: overrides.id ?? "task-1",
    projectId: overrides.projectId ?? "proj-1",
    sectionId: null,
    parentId: null,
    parentVersion: 1,
    sortOrder: 0,
    title: "Synthetic table task",
    titleVersion: 1,
    description: "",
    descriptionVersion: 1,
    priority: 4,
    priorityVersion: 1,
    sectionVersion: 1,
    completed: false,
    completedVersion: 1,
    completedAt: null,
    dueDate: null,
    dueTime: null,
    dueTz: null,
    durationMinutes: null,
    deadlineDate: null,
    recurrence: null,
    occurrenceId: null,
    scheduleVersion: 1,
    durationVersion: 1,
    deadlineVersion: 1,
    reminders: [],
    reminderVersion: 1,
    remindersPaused: false,
    deleted: false,
    labelIds: [],
    ...overrides,
  };
}

function makeTableRow(
  task: WorkspaceTask,
  overrides: Partial<TableTaskRow> = {},
): TableTaskRow {
  return {
    task,
    grantId: "grant-1",
    projectName: "Personal Plan",
    sectionName: null,
    isShared: false,
    depth: 0,
    parentTitle: null,
    subtaskCount: 0,
    completedSubtaskCount: 0,
    labelNames: [],
    ...overrides,
  };
}

const FOCUS_TASK: ShowcaseTask = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Write synthetic architecture note",
  projectId: "22222222-2222-4222-8222-222222222222",
  projectName: "Personal Plan",
  section: "Deep work",
  priority: 2,
  completed: false,
  labels: ["Ops"],
  subtasks: [],
};

describe("TableView", () => {
  const todayStr = "2026-12-29";
  const tomorrowStr = "2026-12-30";
  const viewerTz = "UTC";

  const firstTask = makeWorkspaceTask({
    id: "t-1",
    title: "Review quarterly sync spec",
    description: "Check offline notes before Friday.",
    priority: 1,
    dueDate: "2026-12-28",
    dueTime: "10:00",
    dueTz: "UTC",
    deadlineDate: "2026-12-31",
    durationMinutes: 45,
    privateUrls: ["https://example.test/spec?v=1", "javascript:alert(1)"],
  });

  const secondTask = makeWorkspaceTask({
    id: "t-2",
    title: "Empty fields row",
    priority: 4,
    parentId: "t-1",
  });

  const groups: TableTaskGroup[] = [
    {
      key: "group-main",
      label: "Deep work",
      taskCount: 2,
      rows: [
        makeTableRow(firstTask, {
          sectionName: "Planning",
          isShared: true,
          subtaskCount: 1,
          completedSubtaskCount: 0,
          labelNames: ["Ops", "Sync", "Docs", "Extra"],
        }),
        makeTableRow(secondTask, {
          depth: 0,
          parentTitle: "Review quarterly sync spec",
        }),
      ],
    },
  ];

  it("renders pinned Task header, empty ASCII hyphen cells, group headers, and safe links in the detail sheet", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onStartFocus = vi.fn();
    const onToggleComplete = vi.fn();

    render(
      <TableView
        groups={groups}
        showGroupHeaders
        selectedColumns={["section", "due", "deadline", "duration", "priority", "labels"]}
        onSelectedColumnsChange={vi.fn()}
        defaultColumns={DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS}
        showProjectColumnOption
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        activeFocusTaskId="t-1"
        focusSessionCountByTaskId={{ "t-1": 2 }}
        onToggleComplete={onToggleComplete}
        onEdit={onEdit}
        onStartFocus={onStartFocus}
      />,
    );

    const taskHeader = screen.getByRole("columnheader", { name: "Task" });
    expect(taskHeader).toHaveClass("sticky", "left-0");
    expect(screen.getByText("Deep work")).toBeInTheDocument();
    expect(screen.getByText("Focusing")).toBeInTheDocument();
    expect(screen.getByText("Subtask of Review quarterly sync spec")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();

    // Empty row renders plain ASCII "-" cells for section, due, deadline, duration, labels
    const rows = document.querySelectorAll('tr[data-table-task-row="true"]');
    expect(rows).toHaveLength(2);
    const secondRowCells = within(rows[1] as HTMLElement).getAllByRole("cell");
    const cellTexts = secondRowCells.map((cell) => cell.textContent?.trim());
    expect(cellTexts.filter((text) => text === "-")).toHaveLength(5);

    // Open detail sheet for first row
    await user.click(screen.getByRole("button", { name: "Open details for Review quarterly sync spec" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Check offline notes before Friday.")).toBeInTheDocument();
    expect(within(dialog).getByText("Shared")).toBeInTheDocument();
    expect(within(dialog).getByText("2")).toBeInTheDocument();

    // Safe HTTP(S) link rendered and javascript: link rejected
    const links = within(dialog).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://example.test/spec?v=1");
    expect(document.body.innerHTML.toLowerCase()).not.toContain("javascript:");

    // Complete action inside detail sheet
    await user.click(within(dialog).getByRole("button", { name: "Mark complete" }));
    expect(onToggleComplete).toHaveBeenCalledWith("grant-1", firstTask);

    // Start focus closes sheet and fires callback
    await user.click(within(dialog).getByRole("button", { name: "Start focus" }));
    expect(onStartFocus).toHaveBeenCalledWith("grant-1", firstTask);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Reopen and verify Edit task action
    await user.click(screen.getByRole("button", { name: "Open details for Review quarterly sync spec" }));
    const reopened = await screen.findByRole("dialog");
    await user.click(within(reopened).getByRole("button", { name: "Edit task" }));
    expect(onEdit).toHaveBeenCalledWith("grant-1", firstTask);
  });

  it("toggles optional columns, hides project option when disabled, and resets defaults", async () => {
    const user = userEvent.setup();
    const onSelectedColumnsChange = vi.fn();

    function ControlledTable() {
      const [cols, setCols] = useState<TableColumnKey[]>([...DEFAULT_SINGLE_PROJECT_TABLE_COLUMNS]);
      return (
        <TableView
          groups={groups}
          showGroupHeaders={false}
          selectedColumns={cols}
          onSelectedColumnsChange={(next) => {
            setCols(next);
            onSelectedColumnsChange(next);
          }}
          defaultColumns={DEFAULT_MULTI_PROJECT_TABLE_COLUMNS}
          showProjectColumnOption={false}
          todayStr={todayStr}
          tomorrowStr={tomorrowStr}
          viewerTz={viewerTz}
          onToggleComplete={vi.fn()}
          onEdit={vi.fn()}
        />
      );
    }

    render(<ControlledTable />);

    expect(screen.queryByRole("columnheader", { name: "Deadline" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Labels" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Columns \(/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("checkbox", { name: /Project/i })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("checkbox", { name: /Deadline/i }));
    expect(onSelectedColumnsChange).toHaveBeenLastCalledWith([
      "due",
      "deadline",
      "duration",
      "priority",
      "labels",
    ]);

    await user.click(within(dialog).getByRole("checkbox", { name: /Labels/i }));
    expect(onSelectedColumnsChange).toHaveBeenLastCalledWith([
      "due",
      "deadline",
      "duration",
      "priority",
    ]);

    await user.click(within(dialog).getByRole("button", { name: "Reset defaults" }));
    expect(onSelectedColumnsChange).toHaveBeenLastCalledWith([
      ...DEFAULT_MULTI_PROJECT_TABLE_COLUMNS,
    ]);

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("columnheader", { name: "Project" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Deadline" })).not.toBeInTheDocument();
  });

  it("supports ArrowDown, ArrowUp, and Enter keyboard navigation on task rows", async () => {
    render(
      <TableView
        groups={groups}
        showGroupHeaders={false}
        selectedColumns={["due"]}
        onSelectedColumnsChange={vi.fn()}
        defaultColumns={["due"]}
        showProjectColumnOption
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const rows = Array.from(
      document.querySelectorAll<HTMLTableRowElement>('tr[data-table-task-row="true"]'),
    );
    expect(rows).toHaveLength(2);

    rows[0].focus();
    expect(document.activeElement).toBe(rows[0]);

    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);

    fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[0]);

    fireEvent.keyDown(rows[0], { key: "Enter" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Check offline notes before Friday.")).toBeInTheDocument();
  });
});

describe("FocusTimerStrip (controlled)", () => {
  it("resumes running state from persisted startedAtMs, ticks accurately, and emits state changes", () => {
    vi.useFakeTimers();
    try {
      const baseNow = Date.parse("2026-12-29T12:00:00.000Z");
      vi.setSystemTime(baseNow);

      const onTimerStateChange = vi.fn();
      const onRecordSession = vi.fn();
      const onClose = vi.fn();

      const persistedState: ActiveFocusTimerState = {
        taskId: FOCUS_TASK.id,
        projectId: FOCUS_TASK.projectId,
        grantId: "grant-1",
        mode: "countdown",
        presetMinutes: 25,
        plannedSeconds: 1500,
        running: true,
        accumulatedMs: 0,
        startedAtMs: baseNow - 120_000,
        sessionStartedAtIso: new Date(baseNow - 120_000).toISOString(),
        updatedAtMs: baseNow - 120_000,
      };

      render(
        <FocusTimerStrip
          task={FOCUS_TASK}
          sessions={[] as FocusSessionRecord[]}
          timerState={persistedState}
          onTimerStateChange={onTimerStateChange}
          onRecordSession={onRecordSession}
          onClose={onClose}
          error="Could not sync focus session."
        />,
      );

      // Immediately shows 23:00 instead of resetting to 25:00
      expect(screen.getByTestId("focus-clock")).toHaveTextContent("23:00");
      expect(screen.getByRole("alert")).toHaveTextContent("Could not sync focus session.");

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId("focus-clock")).toHaveTextContent("22:55");

      // Pause
      fireEvent.click(screen.getByRole("button", { name: "Pause timer" }));
      expect(onTimerStateChange).toHaveBeenCalledTimes(1);
      const paused = onTimerStateChange.mock.calls[0][0] as ActiveFocusTimerState;
      expect(paused.running).toBe(false);
      expect(paused.startedAtMs).toBeNull();
      expect(paused.accumulatedMs).toBeGreaterThanOrEqual(125_000);

      // Switch to stopwatch
      fireEvent.click(screen.getByRole("tab", { name: "Stopwatch" }));
      const switched = onTimerStateChange.mock.calls[1][0] as ActiveFocusTimerState;
      expect(switched.mode).toBe("stopwatch");
      expect(switched.plannedSeconds).toBeNull();

      // Save session records and resets
      fireEvent.click(screen.getByRole("button", { name: "Save session" }));
      expect(onRecordSession).toHaveBeenCalledTimes(1);
      expect(onRecordSession.mock.calls[0][0].audience).toBe("private");
      expect(onRecordSession.mock.calls[0][0].durationSeconds).toBe(125);
      const resetAfterSave = onTimerStateChange.mock.calls[2][0] as ActiveFocusTimerState;
      expect(resetAfterSave.running).toBe(false);
      expect(resetAfterSave.accumulatedMs).toBe(0);

      // Reset button
      fireEvent.click(screen.getByRole("button", { name: "Reset timer" }));
      const resetExplicit = onTimerStateChange.mock.calls[3][0] as ActiveFocusTimerState;
      expect(resetExplicit.running).toBe(false);
      expect(resetExplicit.accumulatedMs).toBe(0);

      // Close button
      fireEvent.click(screen.getByRole("button", { name: "Close focus timer" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles preset change, resume, and empty session history EmptyState", async () => {
    const user = userEvent.setup();
    const onTimerStateChange = vi.fn();

    const pausedState: ActiveFocusTimerState = {
      taskId: FOCUS_TASK.id,
      projectId: FOCUS_TASK.projectId,
      grantId: "grant-1",
      mode: "countdown",
      presetMinutes: 25,
      plannedSeconds: 1500,
      running: false,
      accumulatedMs: 0,
      startedAtMs: null,
      sessionStartedAtIso: null,
      updatedAtMs: 1_700_000_000_000,
    };

    render(
      <FocusTimerStrip
        task={FOCUS_TASK}
        sessions={[]}
        timerState={pausedState}
        onTimerStateChange={onTimerStateChange}
        onRecordSession={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "45m" }));
    expect(onTimerStateChange).toHaveBeenCalledTimes(1);
    expect((onTimerStateChange.mock.calls[0][0] as ActiveFocusTimerState).presetMinutes).toBe(45);

    await user.click(screen.getByRole("button", { name: "Start timer" }));
    expect(onTimerStateChange).toHaveBeenCalledTimes(2);
    expect((onTimerStateChange.mock.calls[1][0] as ActiveFocusTimerState).running).toBe(true);

    await user.click(screen.getByRole("button", { name: /History \(/i }));
    expect(await screen.findByText("No saved sessions yet")).toBeInTheDocument();
    expect(
      screen.getByText("Start the countdown timer or stopwatch and save a session."),
    ).toBeInTheDocument();
  });
});
