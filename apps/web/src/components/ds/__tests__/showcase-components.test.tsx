import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  FocusTimerStrip,
  QuickAddBar,
  ResponsiveDialog,
  TaskTree,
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

    // Explicit opt-in split
    await user.click(screen.getByRole("button", { name: /Split into 4 tasks/i }));
    expect(screen.getByText("4 draft tasks ready to save")).toBeInTheDocument();

    // Undo restores original multiline text
    await user.click(screen.getByRole("button", { name: /Undo split/i }));
    expect(screen.getByLabelText("Task capture")).toHaveValue(textarea.value);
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

describe("TaskTree", () => {
  it("expands four subtask levels and opens focused branch with breadcrumb back", async () => {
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

    // Expand level 3 to reveal level 4
    await user.click(
      screen.getByRole("button", {
        name: /Expand subtasks for Verify backup restore drill dates/i,
      }),
    );
    expect(screen.getByText("Confirm off-host copy checksum")).toBeInTheDocument();

    // Focus branch on level 1
    const focusButtons = screen.getAllByRole("button", { name: "Focus branch" });
    await user.click(focusButtons[0]);
    expect(screen.getByRole("navigation", { name: "Focused branch path" })).toBeInTheDocument();

    // Return via breadcrumb
    await user.click(screen.getByRole("button", { name: "All tasks" }));
    expect(screen.getByText("Order replacement backup drive cable")).toBeInTheDocument();
  });
});

describe("FocusTimerStrip", () => {
  it("switches between countdown and stopwatch and saves private session history", async () => {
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
