import { describe, expect, it } from "vitest";
import {
  addCivilMonths,
  buildTaskTree,
  countSubtreeNodes,
  flattenTaskTreeForTable,
  formatTimeBlockRange,
  getCalendarHours,
  getMonthGridDates,
  getTaskCalendarPlacement,
  getTaskDepth,
  getTaskDescendantIds,
  getTaskSubtreeHeight,
  getValidParentCandidates,
  getWeekDates,
  getWorkspaceViewKey,
  groupRootItemsForBoard,
  validBoardGroupKey,
  validCalendarSpan,
  validGroupByOption,
  validLayoutView,
  validTableColumns,
  validViewKey,
  type WorkspaceLabel,
  type WorkspaceSection,
  type WorkspaceTask,
} from "./index";

function makeTask(overrides: Partial<WorkspaceTask> & { id: string }): WorkspaceTask {
  return {
    projectId: "00000000-0000-4000-8000-000000000001",
    sectionId: null,
    parentId: null,
    parentVersion: 1,
    sortOrder: 0,
    title: overrides.id,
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

describe("task hierarchy helpers", () => {
  it("builds a four-level tree and caps deeper nodes", () => {
    const t1 = makeTask({ id: "t1", title: "Level 1" });
    const t2 = makeTask({ id: "t2", parentId: "t1", title: "Level 2" });
    const t3 = makeTask({ id: "t3", parentId: "t2", title: "Level 3" });
    const t4 = makeTask({ id: "t4", parentId: "t3", title: "Level 4" });
    const t5 = makeTask({ id: "t5", parentId: "t4", title: "Level 5" });

    const roots = buildTaskTree([t1, t2, t3, t4, t5]);
    expect(roots).toHaveLength(1);
    expect(roots[0].depth).toBe(0);
    expect(roots[0].children[0].depth).toBe(1);
    expect(roots[0].children[0].children[0].depth).toBe(2);
    expect(roots[0].children[0].children[0].children[0].depth).toBe(3);
    expect(roots[0].children[0].children[0].children[0].children).toHaveLength(0);
    expect(countSubtreeNodes(roots[0])).toBe(4);
  });

  it("promotes orphaned subtasks with parent title hint when parent is filtered out", () => {
    const parent = makeTask({ id: "p1", title: "Parent task", completed: true });
    const child = makeTask({ id: "c1", parentId: "p1", title: "Open child" });

    const roots = buildTaskTree([child], [parent, child]);
    expect(roots).toHaveLength(1);
    expect(roots[0].task.id).toBe("c1");
    expect(roots[0].depth).toBe(0);
    expect(roots[0].orphanedParentTitle).toBe("Parent task");
  });

  it("handles cycles safely and refuses cross-project nesting", () => {
    const a = makeTask({ id: "a", parentId: "b" });
    const b = makeTask({ id: "b", parentId: "a" });
    const otherProj = makeTask({
      id: "x",
      projectId: "00000000-0000-4000-8000-000000000002",
    });
    const badChild = makeTask({ id: "y", parentId: "x" });

    const roots = buildTaskTree([a, b, otherProj, badChild]);
    expect(roots.map((n) => n.task.id)).toEqual(["a", "b", "x", "y"]);
    expect(getTaskDepth([a, b], "a")).toBe(2);
    expect(getTaskSubtreeHeight([a, b], "a")).toBe(1);
  });

  it("filters valid parent candidates by project, descendants, and depth 4 limit", () => {
    const root = makeTask({ id: "r1" });
    const child = makeTask({ id: "c1", parentId: "r1" });
    const deep1 = makeTask({ id: "d1" });
    const deep2 = makeTask({ id: "d2", parentId: "d1" });
    const deep3 = makeTask({ id: "d3", parentId: "d2" });
    const deep4 = makeTask({ id: "d4", parentId: "d3" });
    const foreign = makeTask({
      id: "f1",
      projectId: "00000000-0000-4000-8000-000000000009",
    });
    const all = [root, child, deep1, deep2, deep3, deep4, foreign];

    expect([...getTaskDescendantIds(all, "r1")].sort()).toEqual(["c1", "r1"]);
    // Moving r1 (subtree height 1) requires candidate depth <= 2 so total height <= 4.
    const candidates = getValidParentCandidates(all, "r1").map((t) => t.id).sort();
    expect(candidates).toEqual(["d1", "d2"]);
  });
});

describe("board grouping helper", () => {
  const projectA = "00000000-0000-4000-8000-000000000001";
  const projectB = "00000000-0000-4000-8000-000000000002";
  const labels = new Map<string, WorkspaceLabel>([
    ["l1", { id: "l1", name: "Ops", color: "cobalt", projectId: null, archived: false }],
    ["l2", { id: "l2", name: "Deep work", color: "amber", projectId: null, archived: false }],
  ]);

  it("groups by label without moving tasks and places multi-label items in each label", () => {
    const t1 = makeTask({ id: "t1", labelIds: ["l1", "l2"] });
    const t2 = makeTask({ id: "t2", labelIds: [] });
    const roots = buildTaskTree([t1, t2]);
    const groups = groupRootItemsForBoard(roots, {
      groupBy: "label",
      labelsById: labels,
      singleProject: true,
    });
    expect(groups.map((g) => g.label)).toEqual(["Deep work", "Ops", "No label"]);
    expect(groups[0].items.map((i) => i.task.id)).toEqual(["t1"]);
    expect(groups[1].items.map((i) => i.task.id)).toEqual(["t1"]);
    expect(groups[2].items.map((i) => i.task.id)).toEqual(["t2"]);
    expect(t1.projectId).toBe(projectA);
  });

  it("groups by priority omitting empty groups and counts nested subtasks", () => {
    const p1 = makeTask({ id: "p1", priority: 1 });
    const p1Child = makeTask({ id: "p1c", parentId: "p1", priority: 4 });
    const p3 = makeTask({ id: "p3", priority: 3 });
    const roots = buildTaskTree([p1, p1Child, p3]);
    const groups = groupRootItemsForBoard(roots, {
      groupBy: "priority",
      labelsById: labels,
      singleProject: true,
    });
    expect(groups.map((g) => g.label)).toEqual(["Priority 1", "Priority 3"]);
    expect(groups[0].taskCount).toBe(2);
    expect(groups[1].taskCount).toBe(1);
  });

  it("keeps empty sections in single-project mode and disambiguates duplicate names across projects", () => {
    const sections: WorkspaceSection[] = [
      { id: "s1", projectId: projectA, name: "Review", description: "", sortOrder: 1, collapsed: false, archived: false, version: 1 },
      { id: "s2", projectId: projectA, name: "Empty", description: "", sortOrder: 2, collapsed: false, archived: false, version: 1 },
      { id: "s3", projectId: projectB, name: "Review", description: "", sortOrder: 1, collapsed: false, archived: false, version: 1 },
    ];
    const single = groupRootItemsForBoard(
      buildTaskTree([makeTask({ id: "t1", sectionId: "s1" })]),
      {
        groupBy: "section",
        sections: sections.filter((s) => s.projectId === projectA),
        labelsById: labels,
        singleProject: true,
      },
    );
    expect(single.map((g) => g.label)).toEqual(["Review", "Empty"]);

    const multi = groupRootItemsForBoard(
      buildTaskTree([
        makeTask({ id: "ta", projectId: projectA, sectionId: "s1" }),
        makeTask({ id: "tb", projectId: projectB, sectionId: "s3" }),
      ]),
      {
        groupBy: "section",
        sections,
        labelsById: labels,
        singleProject: false,
        projectNamesById: new Map([
          [projectA, "Alpha"],
          [projectB, "Beta"],
        ]),
      },
    );
    expect(multi.map((g) => g.label)).toEqual(["Alpha · Review", "Beta · Review"]);
  });
});

describe("calendar and view preference helpers", () => {
  it("resolves fixed-zone times into viewer zone and preserves floating wall times", () => {
    const fixed = makeTask({
      id: "fixed",
      dueDate: "2026-12-29",
      dueTime: "10:00",
      dueTz: "America/New_York",
      durationMinutes: 45,
    });
    const floating = makeTask({
      id: "float",
      dueDate: "2026-12-29",
      dueTime: "10:00",
      dueTz: null,
      durationMinutes: null,
    });
    expect(getTaskCalendarPlacement(fixed, "UTC")).toEqual({
      date: "2026-12-29",
      time: "15:00",
      endTime: "15:45",
      durationMinutes: 45,
      isTimed: true,
    });
    expect(getTaskCalendarPlacement(floating, "Asia/Kolkata")).toEqual({
      date: "2026-12-29",
      time: "10:00",
      endTime: "10:30",
      durationMinutes: null,
      isTimed: true,
    });
    expect(formatTimeBlockRange("23:30", 60)).toBe("23:30 to 23:59");
    expect(formatTimeBlockRange("10:00", 45)).toBe("10:00 to 10:45");
  });

  it("computes week ranges, month grids, anchored month steps, and expanded hours", () => {
    const week = getWeekDates("2026-12-29");
    expect(week).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);

    const grid = getMonthGridDates("2026-12-29");
    expect(grid.length % 7).toBe(0);
    expect(grid[0].date).toBe("2026-11-30");
    expect(grid.filter((cell) => cell.inMonth)).toHaveLength(31);

    expect(addCivilMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addCivilMonths("2027-02-28", -1)).toBe("2027-01-28");

    const hours = getCalendarHours([{ time: "04:30" }, { time: "23:15" }]);
    expect(hours[0]).toBe(4);
    expect(hours[hours.length - 1]).toBe(23);
  });

  it("builds and validates workspace view keys and preference values", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(getWorkspaceViewKey({ kind: "today" })).toBe("today");
    expect(getWorkspaceViewKey({ kind: "project", projectId: id })).toBe(`project:${id}`);
    expect(validViewKey("today")).toBe(true);
    expect(validViewKey(`label:${id}`)).toBe(true);
    expect(validViewKey("project:not-a-uuid")).toBe(false);
    expect(validLayoutView("calendar")).toBe(true);
    expect(validLayoutView("grid")).toBe(false);
    expect(validGroupByOption("label")).toBe(true);
    expect(validCalendarSpan("week")).toBe(true);
    expect(validBoardGroupKey("priority:1")).toBe(true);
    expect(validBoardGroupKey("")).toBe(false);
    expect(validLayoutView("table")).toBe(true);
    expect(validTableColumns(["due", "duration", "priority"])).toBe(true);
    expect(validTableColumns([])).toBe(true);
    expect(validTableColumns(["due", "due"])).toBe(false);
    expect(validTableColumns(["unknown"])).toBe(false);
    expect(validTableColumns("due")).toBe(false);
  });

  it("flattens a four-level task tree for Table view with parent hints and direct subtask counts", () => {
    const parentCompleted = makeTask({ id: "p0", title: "Archived parent", completed: true });
    const l1 = makeTask({ id: "l1", title: "Root", parentId: "p0" });
    const l2a = makeTask({ id: "l2a", title: "Child A", parentId: "l1", completed: true });
    const l2b = makeTask({ id: "l2b", title: "Child B", parentId: "l1" });
    const l3 = makeTask({ id: "l3", title: "Grandchild", parentId: "l2b" });
    const l4 = makeTask({ id: "l4", title: "Leaf", parentId: "l3" });

    const roots = buildTaskTree([l1, l2a, l2b, l3, l4], [parentCompleted, l1, l2a, l2b, l3, l4]);
    const rows = flattenTaskTreeForTable(roots);

    expect(rows.map((row) => ({
      id: row.task.id,
      depth: row.depth,
      parentTitle: row.parentTitle,
      subtaskCount: row.subtaskCount,
      completedSubtaskCount: row.completedSubtaskCount,
    }))).toEqual([
      { id: "l1", depth: 0, parentTitle: "Archived parent", subtaskCount: 2, completedSubtaskCount: 1 },
      { id: "l2a", depth: 1, parentTitle: "Root", subtaskCount: 0, completedSubtaskCount: 0 },
      { id: "l2b", depth: 1, parentTitle: "Root", subtaskCount: 1, completedSubtaskCount: 0 },
      { id: "l3", depth: 2, parentTitle: "Child B", subtaskCount: 1, completedSubtaskCount: 0 },
      { id: "l4", depth: 3, parentTitle: "Grandchild", subtaskCount: 0, completedSubtaskCount: 0 },
    ]);
  });
});
