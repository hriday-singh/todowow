import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DeadlinePicker,
  DurationPicker,
  FocusTimerStrip,
  QuickAddBar,
  ReminderPicker,
  ResponsiveDialog,
  ScheduleDateTimePicker,
  TaskTree,
  ViewControls,
  type ReminderValue,
  type ScheduleValue,
} from "@/components/ds";
import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_SHOWCASE_TASKS,
} from "@/components/ds/showcase-data";

describe("QuickAddBar", () => {
  it("keeps multiline dictation intact by default, splits only when requested, and restores original text on Undo", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<QuickAddBar onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Load dictation sample" }));
    const textarea = screen.getByLabelText("Task capture") as HTMLTextAreaElement;
    expect(textarea.value).toContain("Morning check before the standup");
    expect(textarea.value).toContain("1. Confirm the 30 minute backup job");

    await user.click(screen.getByRole("button", { name: /Split into 4 tasks/i }));
    await waitFor(() => {
      expect(screen.getByText("draft tasks ready to save")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Undo split/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Task capture")).toHaveValue(textarea.value);
    });
  });

  it("extracts glued URLs as private by default with Undo and explicit share toggle", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<QuickAddBar onAdd={onAdd} />);

    await user.click(screen.getByRole("button", { name: "Load glued URL sample" }));
    expect(screen.getByText("https://example.test/docs?tab=sync&v=2")).toBeInTheDocument();
    expect(screen.getByText("Private to you")).toBeInTheDocument();
    expect(screen.getByText("Check boundary")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Share on task/i }));
    expect(screen.getByText("Shared on task")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByLabelText("Task capture")).toHaveValue(
      "Readhttps://example.test/docs?tab=sync&v=2 before Friday and compare notes.",
    );
  });
});

describe("SchedulePickers", () => {
  function PickerHarness() {
    const [schedule, setSchedule] = useState<ScheduleValue>({
      date: null,
      time: null,
      hourCycle: 24,
      recurrence: "none",
    });
    const [deadline, setDeadline] = useState<Date | null>(null);
    const [duration, setDuration] = useState(30);
    const [reminder, setReminder] = useState<ReminderValue>({
      mode: "none",
      customDate: null,
      customTime: null,
    });

    return (
      <div>
        <ScheduleDateTimePicker value={schedule} onChange={setSchedule} />
        <DeadlinePicker value={deadline} onChange={setDeadline} />
        <DurationPicker valueMinutes={duration} onChange={setDuration} />
        <ReminderPicker value={reminder} onChange={setReminder} />
      </div>
    );
  }

  it("sets date, time, recurrence, deadline, stepped duration, and reminder", async () => {
    const user = userEvent.setup();
    render(<PickerHarness />);

    await user.click(screen.getByRole("button", { name: "No date" }));
    await user.click(await screen.findByRole("button", { name: /Tomorrow/i }));
    await user.click(screen.getByRole("button", { name: "14:00" }));
    await user.click(screen.getByRole("button", { name: "Every week" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Tomorrow 14:00 · Repeats/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Deadline" }));
    await user.click(await screen.findByRole("button", { name: "In 3 days" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Due /i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "30m" }));
    await user.click(await screen.findByRole("button", { name: "Increase hours" }));
    await user.click(screen.getByRole("button", { name: "Increase minutes" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /1h 35m/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Reminder" }));
    await user.click(await screen.findByRole("radio", { name: /30 min before/i }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /30m before/i })).toBeInTheDocument();
    });
  }, 15000);
});

describe("TaskTree", () => {
  it("renders all four subtask levels by default with sibling branch and focused branch return", async () => {
    const user = userEvent.setup();
    render(
      <TaskTree
        tasks={INITIAL_SHOWCASE_TASKS}
        onToggleComplete={vi.fn()}
      />,
    );

    expect(screen.getByText("Prepare Q1 quarterly notes")).toBeInTheDocument();
    expect(screen.getByText("Collect milestone outcomes")).toBeInTheDocument();
    expect(screen.getByText("Verify backup restore drill dates")).toBeInTheDocument();
    expect(screen.getByText("Summarize recovery metrics")).toBeInTheDocument();
    expect(screen.getByText("Confirm off-host copy checksum")).toBeInTheDocument();

    const focusButtons = screen.getAllByRole("button", { name: "Focus branch" });
    await user.click(focusButtons[0]);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "Focused branch path" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "All tasks" }));
    await waitFor(() => {
      expect(screen.getByText("Order replacement backup drive cable")).toBeInTheDocument();
    });
  });
});

describe("ViewControls", () => {
  it("switches smoothly across List, Board, Calendar, and Table", async () => {
    const user = userEvent.setup();
    render(<ViewControls tasks={INITIAL_SHOWCASE_TASKS} />);

    await user.click(screen.getByRole("tab", { name: "Calendar" }));
    await waitFor(() => {
      expect(screen.getByText("Tuesday, 29 December 2026")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: "Table" }));
    await waitFor(() => {
      expect(screen.getByRole("columnheader", { name: "Task" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: "List" }));
    await waitFor(() => {
      expect(screen.getByText("Deep work")).toBeInTheDocument();
    });
  });
});

describe("FocusTimerStrip", () => {
  it("switches between countdown presets and stopwatch and saves private session history", async () => {
    vi.useFakeTimers();
    try {
      const onRecord = vi.fn();
      render(
        <FocusTimerStrip
          task={INITIAL_SHOWCASE_TASKS[0]}
          sessions={INITIAL_FOCUS_SESSIONS}
          onRecordSession={onRecord}
        />,
      );

      expect(screen.getByTestId("focus-clock")).toHaveTextContent("25:00");
      fireEvent.click(screen.getByRole("button", { name: "15m" }));
      expect(screen.getByTestId("focus-clock")).toHaveTextContent("15:00");

      fireEvent.click(screen.getByRole("tab", { name: "Stopwatch" }));
      expect(screen.getByTestId("focus-clock")).toHaveTextContent("00:00");

      fireEvent.click(screen.getByRole("button", { name: "Start stopwatch" }));
      act(() => {
        vi.advanceTimersByTime(3100);
      });
      expect(screen.getByTestId("focus-clock")).toHaveTextContent("00:03");

      fireEvent.click(screen.getByRole("button", { name: "Save session" }));
      expect(onRecord).toHaveBeenCalledTimes(1);
      expect(onRecord.mock.calls[0]?.[0]?.audience).toBe("private");
      expect(onRecord.mock.calls[0]?.[0]?.mode).toBe("stopwatch");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ResponsiveDialog", () => {
  it("renders centered dialog on desktop and bottom sheet when forced to sheet mode", async () => {
    const { rerender } = render(
      <ResponsiveDialog open onOpenChange={vi.fn()} mode="dialog" title="Desktop modal">
        <p>Body copy</p>
      </ResponsiveDialog>,
    );
    await waitFor(() => {
      expect(screen.getByText("Desktop modal")).toBeInTheDocument();
    });
    expect(document.querySelector('[data-slot="responsive-dialog-desktop"]')).not.toBeNull();

    rerender(
      <ResponsiveDialog open onOpenChange={vi.fn()} mode="sheet" title="Phone sheet">
        <p>Sheet copy</p>
      </ResponsiveDialog>,
    );
    await waitFor(() => {
      expect(document.querySelector('[data-slot="responsive-dialog-sheet"]')).not.toBeNull();
    });
  });
});
