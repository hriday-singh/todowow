import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BoardTaskGroup, WorkspaceTask } from "@todowow/shared";
import { WorkspaceViewBar } from "@/components/ds/WorkspaceViewBar";
import { BoardView, type BoardCardNode } from "@/components/ds/BoardView";
import { CalendarView, type CalendarTaskItem } from "@/components/ds/CalendarView";

function makeWorkspaceTask(overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
  return {
    id: overrides.id ?? "task-1",
    projectId: overrides.projectId ?? "proj-1",
    sectionId: null,
    parentId: null,
    parentVersion: 1,
    sortOrder: 0,
    title: "Synthetic task",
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

function makeBoardNode(
  task: WorkspaceTask,
  children: BoardCardNode[] = [],
  depth = 0,
  overrides: Partial<BoardCardNode> = {},
): BoardCardNode {
  return {
    task,
    grantId: "grant-1",
    projectName: "Personal Plan",
    isShared: false,
    depth,
    children,
    ...overrides,
  };
}

function makeCalendarItem(
  task: WorkspaceTask,
  overrides: Partial<CalendarTaskItem> = {},
): CalendarTaskItem {
  return {
    task,
    grantId: "grant-1",
    projectName: "Personal Plan",
    isShared: false,
    labelNames: [],
    ...overrides,
  };
}

describe("WorkspaceViewBar", () => {
  it("renders List, Board, Calendar, and Table tabs and switches layouts", async () => {
    const user = userEvent.setup();
    const onLayoutChange = vi.fn();

    render(
      <WorkspaceViewBar
        layout="list"
        groupBy="section"
        onLayoutChange={onLayoutChange}
        onGroupByChange={vi.fn()}
      />,
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      "List",
      "Board",
      "Calendar",
      "Table",
    ]);

    await user.click(screen.getByRole("tab", { name: "Board" }));
    expect(onLayoutChange).toHaveBeenCalledWith("board");

    await user.click(screen.getByRole("tab", { name: "Calendar" }));
    expect(onLayoutChange).toHaveBeenCalledWith("calendar");

    await user.click(screen.getByRole("tab", { name: "Table" }));
    expect(onLayoutChange).toHaveBeenCalledWith("table");

    await user.click(screen.getByRole("tab", { name: "List" }));
    expect(onLayoutChange).toHaveBeenCalledWith("list");
  });

  it("opens Display options dialog and selects Domain label or Priority", async () => {
    const user = userEvent.setup();
    const onGroupByChange = vi.fn();

    const { rerender } = render(
      <WorkspaceViewBar
        layout="board"
        groupBy="section"
        onLayoutChange={vi.fn()}
        onGroupByChange={onGroupByChange}
      />,
    );

    expect(screen.getByText("Grouped by section")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Display" }));
    expect(await screen.findByText("Display options")).toBeInTheDocument();
    expect(
      screen.getByText("Group by section, domain label, or priority without moving tasks."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /Domain label/i }));
    expect(onGroupByChange).toHaveBeenCalledWith("label");

    rerender(
      <WorkspaceViewBar
        layout="list"
        groupBy="label"
        onLayoutChange={vi.fn()}
        onGroupByChange={onGroupByChange}
      />,
    );
    expect(screen.getByText("Grouped by label")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Display" }));
    await user.click(await screen.findByRole("radio", { name: /Priority/i }));
    expect(onGroupByChange).toHaveBeenCalledWith("priority");
  });
});

describe("BoardView", () => {
  const todayStr = "2026-12-29";
  const tomorrowStr = "2026-12-30";
  const viewerTz = "UTC";
  const labelNameById = new Map<string, string>([["lbl-1", "Ops"]]);

  const level4 = makeBoardNode(
    makeWorkspaceTask({ id: "t-4", title: "Level four leaf task", parentId: "t-3" }),
    [],
    3,
  );
  const level3 = makeBoardNode(
    makeWorkspaceTask({ id: "t-3", title: "Level three task", parentId: "t-2" }),
    [level4],
    2,
  );
  const level2 = makeBoardNode(
    makeWorkspaceTask({ id: "t-2", title: "Level two task", parentId: "t-1" }),
    [level3],
    1,
  );
  const level1 = makeBoardNode(
    makeWorkspaceTask({
      id: "t-1",
      title: "Level one root task",
      priority: 1,
      labelIds: ["lbl-1"],
      privateUrls: ["https://example.test/spec?v=1", "javascript:alert(1)"],
    }),
    [level2],
    0,
  );
  const secondGroupTask = makeBoardNode(
    makeWorkspaceTask({ id: "t-b", title: "Review checklist", priority: 2 }),
    [],
    0,
  );
  const thirdGroupTask = makeBoardNode(
    makeWorkspaceTask({ id: "t-c", title: "Archive notes", priority: 3 }),
    [],
    0,
  );

  const groups: BoardTaskGroup<BoardCardNode>[] = [
    { key: "section:deep", label: "Deep work", items: [level1], taskCount: 4 },
    { key: "section:review", label: "Review", items: [secondGroupTask], taskCount: 1 },
    { key: "section:archive", label: "Archive", items: [thirdGroupTask], taskCount: 1 },
  ];

  it("renders groups, 4-level expanded subtasks, safe links, collapse/expand, and focused branch return", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <BoardView
        groups={groups}
        activeGroupKey="section:deep"
        onActiveGroupChange={vi.fn()}
        groupBy="section"
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        labelNameById={labelNameById}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const mobileBoard = container.querySelector(".touch-pan-y") as HTMLElement;
    expect(mobileBoard).not.toBeNull();

    // Group heading and 4-level subtree expanded by default
    expect(within(mobileBoard).getByRole("heading", { name: "Deep work" })).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level one root task")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level two task")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level three task")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level four leaf task")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level 1 of 4")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level 2 of 4")).toBeInTheDocument();
    expect(within(mobileBoard).getByText("Level 3 of 4")).toBeInTheDocument();

    // Safe HTTP(S) private link rendered and javascript: link rejected
    const links = within(mobileBoard).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://example.test/spec?v=1");
    expect(document.body.innerHTML.toLowerCase()).not.toContain("javascript:");

    // Collapse and expand root subtasks
    const toggleBtn = within(mobileBoard).getByRole("button", {
      name: "Collapse subtasks for Level one root task",
    });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    await user.click(toggleBtn);
    await waitFor(() => {
      expect(
        within(mobileBoard).getByRole("button", {
          name: "Expand subtasks for Level one root task",
        }),
      ).toHaveAttribute("aria-expanded", "false");
      expect(within(mobileBoard).queryByText("Level four leaf task")).not.toBeInTheDocument();
    });

    await user.click(
      within(mobileBoard).getByRole("button", {
        name: "Expand subtasks for Level one root task",
      }),
    );
    expect(await within(mobileBoard).findByText("Level four leaf task")).toBeInTheDocument();

    // Focus branch drill-in and return via All tasks
    const focusButtons = within(mobileBoard).getAllByRole("button", {
      name: "Focus branch",
    });
    await user.click(focusButtons[1]);

    const breadcrumb = await screen.findByRole("navigation", { name: "Focused branch path" });
    expect(within(breadcrumb).getByRole("button", { name: "All tasks" })).toBeInTheDocument();
    expect(within(breadcrumb).getByText("Level two task")).toBeInTheDocument();
    expect(screen.getByText("Level four leaf task")).toBeInTheDocument();

    await user.click(within(breadcrumb).getByRole("button", { name: "All tasks" }));
    expect(
      screen.queryByRole("navigation", { name: "Focused branch path" }),
    ).not.toBeInTheDocument();
  });

  it("handles direct jump pill selection and horizontal touch swipes", async () => {
    const user = userEvent.setup();
    const onActiveGroupChange = vi.fn();

    const { container, rerender } = render(
      <BoardView
        groups={groups}
        activeGroupKey="section:deep"
        onActiveGroupChange={onActiveGroupChange}
        groupBy="section"
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        labelNameById={labelNameById}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const jumpBar = screen.getByRole("group", { name: "Board groups" });
    await user.click(within(jumpBar).getByRole("button", { name: /Archive/i }));
    expect(onActiveGroupChange).toHaveBeenCalledWith("section:archive");

    // Swipe left from first group advances to second group
    const swipeSurface = container.querySelector(".touch-pan-y") as HTMLElement;
    fireEvent.touchStart(swipeSurface, { touches: [{ clientX: 240, clientY: 120 }] });
    fireEvent.touchEnd(swipeSurface, { changedTouches: [{ clientX: 120, clientY: 124 }] });
    expect(onActiveGroupChange).toHaveBeenCalledWith("section:review");

    // Swipe right from second group returns to first group
    onActiveGroupChange.mockClear();
    rerender(
      <BoardView
        groups={groups}
        activeGroupKey="section:review"
        onActiveGroupChange={onActiveGroupChange}
        groupBy="section"
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        labelNameById={labelNameById}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    fireEvent.touchStart(swipeSurface, { touches: [{ clientX: 80, clientY: 100 }] });
    fireEvent.touchEnd(swipeSurface, { changedTouches: [{ clientX: 220, clientY: 105 }] });
    expect(onActiveGroupChange).toHaveBeenCalledWith("section:deep");
  });

  it("calls onToggleComplete and onEdit with grantId and task", async () => {
    const user = userEvent.setup();
    const onToggleComplete = vi.fn();
    const onEdit = vi.fn();

    const { container } = render(
      <BoardView
        groups={groups}
        activeGroupKey="section:review"
        onActiveGroupChange={vi.fn()}
        groupBy="section"
        todayStr={todayStr}
        tomorrowStr={tomorrowStr}
        viewerTz={viewerTz}
        labelNameById={labelNameById}
        onToggleComplete={onToggleComplete}
        onEdit={onEdit}
      />,
    );

    const mobileBoard = container.querySelector(".touch-pan-y") as HTMLElement;
    await user.click(
      within(mobileBoard).getByRole("checkbox", {
        name: "Mark Review checklist complete (Priority 2)",
      }),
    );
    expect(onToggleComplete).toHaveBeenCalledWith("grant-1", secondGroupTask.task);

    await user.click(
      within(mobileBoard).getByRole("button", { name: "Edit Review checklist" }),
    );
    expect(onEdit).toHaveBeenCalledWith("grant-1", secondGroupTask.task);
  });
});

describe("CalendarView", () => {
  const todayStr = "2026-12-29";
  const viewerTz = "UTC";

  const timedTask = makeWorkspaceTask({
    id: "cal-timed",
    title: "Architecture review",
    dueDate: "2026-12-29",
    dueTime: "10:00",
    dueTz: "UTC",
    durationMinutes: 45,
  });

  const allDayTask = makeWorkspaceTask({
    id: "cal-allday",
    title: "Renew domain registration",
    deadlineDate: "2027-01-02",
    dueDate: "2026-12-29",
    dueTime: null,
    durationMinutes: 20,
  });

  const unscheduledTask = makeWorkspaceTask({
    id: "cal-unsched",
    title: "Prepare quarterly report",
    dueDate: null,
    dueTime: null,
    durationMinutes: 60,
    deadlineDate: "2026-12-31",
  });

  it("switches between Day, Week, and Month spans and renders timed and all-day tasks", async () => {
    const user = userEvent.setup();
    const onSpanChange = vi.fn();

    render(
      <CalendarView
        items={[makeCalendarItem(timedTask), makeCalendarItem(allDayTask)]}
        unscheduledItems={[makeCalendarItem(unscheduledTask)]}
        span="day"
        onSpanChange={onSpanChange}
        anchorDate={todayStr}
        onAnchorDateChange={vi.fn()}
        todayStr={todayStr}
        viewerTz={viewerTz}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
        onTimeBlock={vi.fn()}
      />,
    );

    expect(screen.getByText("10:00 to 10:45")).toBeInTheDocument();
    expect(screen.getByText("Architecture review")).toBeInTheDocument();
    expect(screen.getByText("Renew domain registration")).toBeInTheDocument();
    expect(screen.getByText("Deadline Jan 2, 2027")).toBeInTheDocument();
    expect(screen.getByText("Deadline Dec 31")).toBeInTheDocument();

    const rangeGroup = screen.getByRole("group", { name: "Calendar range" });
    await user.click(within(rangeGroup).getByRole("button", { name: "week" }));
    expect(onSpanChange).toHaveBeenCalledWith("week");

    await user.click(within(rangeGroup).getByRole("button", { name: "month" }));
    expect(onSpanChange).toHaveBeenCalledWith("month");

    await user.click(within(rangeGroup).getByRole("button", { name: "day" }));
    expect(onSpanChange).toHaveBeenCalledWith("day");
  });

  it("opens Time-block dialog from unscheduled tray, preserves deadline notice, and submits schedule", async () => {
    const user = userEvent.setup();
    const onTimeBlock = vi.fn().mockResolvedValue(undefined);

    render(
      <CalendarView
        items={[makeCalendarItem(timedTask)]}
        unscheduledItems={[makeCalendarItem(unscheduledTask)]}
        span="day"
        onSpanChange={vi.fn()}
        anchorDate={todayStr}
        onAnchorDateChange={vi.fn()}
        todayStr={todayStr}
        viewerTz={viewerTz}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
        onTimeBlock={onTimeBlock}
      />,
    );

    const tray = screen.getByRole("region", { name: "Unscheduled tasks" });
    expect(within(tray).getByText("Prepare quarterly report")).toBeInTheDocument();

    await user.click(within(tray).getByRole("button", { name: "Time-block" }));

    expect(await screen.findByText("Time-block task")).toBeInTheDocument();
    expect(
      screen.getByText("Existing deadline (2026-12-31) stays unchanged."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "14:00" }));
    await user.click(screen.getByRole("button", { name: "Save time block" }));

    await waitFor(() => {
      expect(onTimeBlock).toHaveBeenCalledWith("grant-1", unscheduledTask, {
        dueDate: "2026-12-29",
        dueTime: "14:00",
        durationMinutes: 60,
      });
    });
  });

  it("supports quick-create block mode with validation and submits onQuickCreateBlock", async () => {
    const user = userEvent.setup();
    const onQuickCreateBlock = vi.fn().mockResolvedValue(undefined);

    render(
      <CalendarView
        items={[makeCalendarItem(timedTask)]}
        unscheduledItems={[]}
        span="day"
        onSpanChange={vi.fn()}
        anchorDate={todayStr}
        onAnchorDateChange={vi.fn()}
        todayStr={todayStr}
        viewerTz={viewerTz}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
        onTimeBlock={vi.fn()}
        onQuickCreateBlock={onQuickCreateBlock}
      />,
    );

    const slotTriggers = screen.getAllByRole("button", {
      name: "Time-block at 11:00 on 2026-12-29",
    });
    await user.click(slotTriggers[0]);

    await user.click(await screen.findByRole("button", { name: "Create new task" }));

    // Blank title shows validation error
    await user.click(screen.getByRole("button", { name: "Save time block" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a task title.");
    expect(onQuickCreateBlock).not.toHaveBeenCalled();

    // Link text is blocked
    const titleInput = screen.getByLabelText("Task title");
    fireEvent.change(titleInput, { target: { value: "Read https://example.test" } });
    await user.click(screen.getByRole("button", { name: "Save time block" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Remove link text from the title before saving.",
    );
    expect(onQuickCreateBlock).not.toHaveBeenCalled();

    // Valid title submits
    fireEvent.change(titleInput, { target: { value: "Focus writing session" } });
    await user.click(screen.getByRole("button", { name: "13:00" }));
    await user.click(screen.getByRole("button", { name: "Save time block" }));

    await waitFor(() => {
      expect(onQuickCreateBlock).toHaveBeenCalledWith({
        title: "Focus writing session",
        dueDate: "2026-12-29",
        dueTime: "13:00",
        durationMinutes: 45,
      });
    });
  });
});
