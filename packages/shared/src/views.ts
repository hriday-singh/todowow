import { addCivilDays, formatTimeInViewerZone, validCivilDate, validWallTime } from "./schedule";
import type { GroupByOption } from "./types";
import {
  MAX_TASK_DEPTH,
  type WorkspaceLabel,
  type WorkspaceSection,
  type WorkspaceTask,
} from "./workspace";

export interface TaskTreeNode<T extends WorkspaceTask = WorkspaceTask> {
  task: T;
  depth: number;
  children: TaskTreeNode<T>[];
  orphanedParentTitle?: string;
}

export interface FlattenedTableTask<T extends WorkspaceTask = WorkspaceTask> {
  task: T;
  depth: number;
  parentTitle: string | null;
  subtaskCount: number;
  completedSubtaskCount: number;
}

export interface BoardTaskGroup<T> {
  key: string;
  label: string;
  items: T[];
  taskCount: number;
}

export interface CalendarPlacement {
  date: string;
  time: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  isTimed: boolean;
}

export type WorkspaceViewTarget =
  | { kind: "today" }
  | { kind: "upcoming" }
  | { kind: "inbox" }
  | { kind: "project"; projectId: string }
  | { kind: "label"; labelId: string };

const DEFAULT_BLOCK_MINUTES = 30;
const DEFAULT_START_HOUR = 6;
const DEFAULT_END_HOUR = 22;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseCivilParts(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function civilDayOfWeek(date: string): number {
  const { year, month, day } = parseCivilParts(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function addMinutesClampedToDay(startTime: string, minutes: number): string {
  const [hour, minute] = startTime.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, Math.max(0, hour * 60 + minute + minutes));
  const endHour = Math.floor(total / 60);
  const endMinute = total % 60;
  return `${pad2(endHour)}:${pad2(endMinute)}`;
}

function createsCycle(
  byId: Map<string, WorkspaceTask>,
  taskId: string,
  candidateParentId: string,
): boolean {
  let cursor: string | null = candidateParentId;
  const seen = new Set<string>([taskId]);
  while (cursor !== null) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const parent = byId.get(cursor);
    cursor = parent ? parent.parentId : null;
  }
  return false;
}

export function buildTaskTree<T extends WorkspaceTask>(
  tasks: T[],
  allReferenceTasks?: T[],
): TaskTreeNode<T>[] {
  const visibleById = new Map<string, T>();
  const refById = new Map<string, T>();
  const indexById = new Map<string, number>();

  for (const ref of allReferenceTasks ?? []) {
    refById.set(ref.id, ref);
  }
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    visibleById.set(task.id, task);
    indexById.set(task.id, i);
    if (!refById.has(task.id)) refById.set(task.id, task);
  }

  const childrenByParent = new Map<string, T[]>();
  const roots: T[] = [];

  for (const task of tasks) {
    const parentId = task.parentId;
    if (
      parentId !== null &&
      visibleById.has(parentId) &&
      !createsCycle(visibleById, task.id, parentId)
    ) {
      const parentTask = visibleById.get(parentId)!;
      if (parentTask.projectId === task.projectId) {
        const list = childrenByParent.get(parentId);
        if (list) list.push(task);
        else childrenByParent.set(parentId, [task]);
        continue;
      }
    }
    roots.push(task);
  }

  const sortSiblings = (list: T[]): T[] =>
    [...list].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
    });

  const buildNode = (task: T, depth: number, pathIds: Set<string>): TaskTreeNode<T> => {
    const node: TaskTreeNode<T> = {
      task,
      depth,
      children: [],
    };
    if (depth === 0 && task.parentId !== null && !visibleById.has(task.parentId)) {
      const refParent = refById.get(task.parentId);
      if (refParent && !refParent.deleted) {
        node.orphanedParentTitle = refParent.title;
      }
    }
    if (depth >= MAX_TASK_DEPTH - 1) return node;
    const rawChildren = childrenByParent.get(task.id);
    if (!rawChildren || rawChildren.length === 0) return node;
    const sorted = sortSiblings(rawChildren);
    for (const child of sorted) {
      if (pathIds.has(child.id)) continue;
      const nextPath = new Set(pathIds);
      nextPath.add(child.id);
      node.children.push(buildNode(child, depth + 1, nextPath));
    }
    return node;
  };

  return sortSiblings(roots).map((root) => buildNode(root, 0, new Set([root.id])));
}

export function countSubtreeNodes(node: TaskTreeNode): number {
  let count = 1;
  for (const child of node.children) {
    count += countSubtreeNodes(child);
  }
  return count;
}

export function flattenTaskTreeForTable<T extends WorkspaceTask>(
  roots: TaskTreeNode<T>[],
): FlattenedTableTask<T>[] {
  const rows: FlattenedTableTask<T>[] = [];
  const walk = (node: TaskTreeNode<T>, directParentTitle: string | null) => {
    const completedSubtaskCount = node.children.filter((child) => child.task.completed).length;
    const parentTitle = directParentTitle ?? node.orphanedParentTitle ?? null;
    rows.push({
      task: node.task,
      depth: Math.min(node.depth, MAX_TASK_DEPTH - 1),
      parentTitle,
      subtaskCount: node.children.length,
      completedSubtaskCount,
    });
    for (const child of node.children) {
      walk(child, node.task.title);
    }
  };
  for (const root of roots) {
    walk(root, null);
  }
  return rows;
}

export function getTaskDepth(tasks: WorkspaceTask[], taskId: string): number {
  const byId = new Map<string, WorkspaceTask>();
  for (const task of tasks) {
    if (!task.deleted) byId.set(task.id, task);
  }
  const start = byId.get(taskId);
  if (!start) return 1;
  let depth = 1;
  let cursor = start.parentId;
  const seen = new Set<string>([taskId]);
  while (cursor !== null && !seen.has(cursor)) {
    const parent = byId.get(cursor);
    if (!parent || parent.projectId !== start.projectId) break;
    seen.add(cursor);
    depth += 1;
    cursor = parent.parentId;
  }
  return Math.min(depth, MAX_TASK_DEPTH);
}

export function getTaskSubtreeHeight(tasks: WorkspaceTask[], taskId: string): number {
  const childrenByParent = new Map<string, string[]>();
  const target = tasks.find((task) => task.id === taskId && !task.deleted);
  if (!target) return 0;

  for (const task of tasks) {
    if (task.deleted || task.projectId !== target.projectId || task.parentId === null) continue;
    const list = childrenByParent.get(task.parentId);
    if (list) list.push(task.id);
    else childrenByParent.set(task.parentId, [task.id]);
  }

  const measure = (id: string, visited: Set<string>): number => {
    const children = childrenByParent.get(id);
    if (!children || children.length === 0) return 0;
    let maxChild = 0;
    for (const childId of children) {
      if (visited.has(childId)) continue;
      const nextVisited = new Set(visited);
      nextVisited.add(childId);
      const childHeight = 1 + measure(childId, nextVisited);
      if (childHeight > maxChild) maxChild = childHeight;
    }
    return maxChild;
  };

  return measure(taskId, new Set([taskId]));
}

export function getTaskDescendantIds(tasks: WorkspaceTask[], taskId: string): Set<string> {
  const result = new Set<string>([taskId]);
  const target = tasks.find((task) => task.id === taskId && !task.deleted);
  if (!target) return result;

  const childrenByParent = new Map<string, string[]>();
  for (const task of tasks) {
    if (task.deleted || task.projectId !== target.projectId || task.parentId === null) continue;
    const list = childrenByParent.get(task.parentId);
    if (list) list.push(task.id);
    else childrenByParent.set(task.parentId, [task.id]);
  }

  const queue = [taskId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenByParent.get(current);
    if (!children) continue;
    for (const childId of children) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

export function getValidParentCandidates(
  tasks: WorkspaceTask[],
  taskId: string,
): WorkspaceTask[] {
  const target = tasks.find((task) => task.id === taskId && !task.deleted);
  if (!target) return [];
  const excluded = getTaskDescendantIds(tasks, taskId);
  const subtreeHeight = getTaskSubtreeHeight(tasks, taskId);

  return tasks.filter((candidate) => {
    if (candidate.deleted) return false;
    if (candidate.projectId !== target.projectId) return false;
    if (excluded.has(candidate.id)) return false;
    const candidateDepth = getTaskDepth(tasks, candidate.id);
    return candidateDepth + 1 + subtreeHeight <= MAX_TASK_DEPTH;
  });
}

function countTreeItemNodes(item: { children: unknown[] }): number {
  let count = 1;
  for (const child of item.children) {
    if (child && typeof child === "object" && "children" in child && Array.isArray((child as { children: unknown[] }).children)) {
      count += countTreeItemNodes(child as { children: unknown[] });
    } else {
      count += 1;
    }
  }
  return count;
}

export function groupRootItemsForBoard<T extends { task: WorkspaceTask; children: unknown[] }>(
  roots: T[],
  opts: {
    groupBy: GroupByOption;
    sections?: WorkspaceSection[];
    labelsById: Map<string, WorkspaceLabel>;
    singleProject: boolean;
    projectNamesById?: Map<string, string>;
  },
): BoardTaskGroup<T>[] {
  if (opts.groupBy === "priority") {
    const buckets = new Map<number, T[]>();
    for (const item of roots) {
      const list = buckets.get(item.task.priority);
      if (list) list.push(item);
      else buckets.set(item.task.priority, [item]);
    }
    const groups: BoardTaskGroup<T>[] = [];
    for (const priority of [1, 2, 3, 4] as const) {
      const items = buckets.get(priority);
      if (!items || items.length === 0) continue;
      groups.push({
        key: `priority:${priority}`,
        label: `Priority ${priority}`,
        items,
        taskCount: items.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
      });
    }
    return groups;
  }

  if (opts.groupBy === "label") {
    const buckets = new Map<string, { label: string; items: T[] }>();
    const unlabelled: T[] = [];

    for (const item of roots) {
      const visibleLabels = item.task.labelIds
        .map((id) => opts.labelsById.get(id))
        .filter((label): label is WorkspaceLabel => Boolean(label && !label.archived));
      if (visibleLabels.length === 0) {
        unlabelled.push(item);
        continue;
      }
      const seen = new Set<string>();
      for (const label of visibleLabels) {
        if (seen.has(label.id)) continue;
        seen.add(label.id);
        const existing = buckets.get(label.id);
        if (existing) existing.items.push(item);
        else buckets.set(label.id, { label: label.name, items: [item] });
      }
    }

    const groups: BoardTaskGroup<T>[] = Array.from(buckets.entries())
      .sort(([, a], [, b]) => a.label.localeCompare(b.label))
      .map(([id, entry]) => ({
        key: `label:${id}`,
        label: entry.label,
        items: entry.items,
        taskCount: entry.items.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
      }));

    if (unlabelled.length > 0) {
      groups.push({
        key: "label:none",
        label: "No label",
        items: unlabelled,
        taskCount: unlabelled.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
      });
    }
    return groups;
  }

  // Section grouping
  const activeSections = [...(opts.sections ?? [])]
    .filter((section) => !section.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  if (opts.singleProject) {
    const activeById = new Map(activeSections.map((section) => [section.id, section]));
    const bySection = new Map<string, T[]>();
    const unsectioned: T[] = [];
    for (const item of roots) {
      const sectionId = item.task.sectionId;
      if (sectionId && activeById.has(sectionId)) {
        const list = bySection.get(sectionId);
        if (list) list.push(item);
        else bySection.set(sectionId, [item]);
      } else {
        unsectioned.push(item);
      }
    }
    const groups: BoardTaskGroup<T>[] = [];
    if (unsectioned.length > 0 || activeSections.length === 0) {
      groups.push({
        key: "section:none",
        label: "No section",
        items: unsectioned,
        taskCount: unsectioned.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
      });
    }
    for (const section of activeSections) {
      const items = bySection.get(section.id) ?? [];
      groups.push({
        key: `section:${section.id}`,
        label: section.name,
        items,
        taskCount: items.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
      });
    }
    return groups;
  }

  // Multi-project section grouping: disambiguate duplicate section names across projects.
  const sectionById = new Map(activeSections.map((section) => [section.id, section]));
  const nameProjects = new Map<string, Set<string>>();
  for (const section of activeSections) {
    const normalized = section.name.toLowerCase();
    const set = nameProjects.get(normalized);
    if (set) set.add(section.projectId);
    else nameProjects.set(normalized, new Set([section.projectId]));
  }

  const buckets = new Map<string, { label: string; items: T[]; order: number }>();
  const unsectioned: T[] = [];
  for (const item of roots) {
    const section = item.task.sectionId ? sectionById.get(item.task.sectionId) : undefined;
    if (!section) {
      unsectioned.push(item);
      continue;
    }
    const duplicateAcrossProjects = (nameProjects.get(section.name.toLowerCase())?.size ?? 0) > 1;
    const projectName = opts.projectNamesById?.get(section.projectId);
    const label =
      duplicateAcrossProjects && projectName ? `${projectName} · ${section.name}` : section.name;
    const key = duplicateAcrossProjects
      ? `section:${section.id}`
      : `section:${section.name.toLowerCase()}`;
    const existing = buckets.get(key);
    if (existing) existing.items.push(item);
    else buckets.set(key, { label, items: [item], order: section.sortOrder });
  }

  const groups: BoardTaskGroup<T>[] = [];
  if (unsectioned.length > 0) {
    groups.push({
      key: "section:none",
      label: "No section",
      items: unsectioned,
      taskCount: unsectioned.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
    });
  }
  const sortedBuckets = Array.from(buckets.entries()).sort(([, a], [, b]) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.label.localeCompare(b.label);
  });
  for (const [key, entry] of sortedBuckets) {
    groups.push({
      key,
      label: entry.label,
      items: entry.items,
      taskCount: entry.items.reduce((sum, item) => sum + countTreeItemNodes(item), 0),
    });
  }
  return groups;
}

export function getTaskCalendarPlacement(
  task: WorkspaceTask,
  viewerTz: string,
): CalendarPlacement | null {
  if (!task.dueDate || !validCivilDate(task.dueDate)) return null;
  if (!task.dueTime || !validWallTime(task.dueTime)) {
    return {
      date: task.dueDate,
      time: null,
      endTime: null,
      durationMinutes: task.durationMinutes,
      isTimed: false,
    };
  }
  const resolved = task.dueTz
    ? formatTimeInViewerZone(task.dueDate, task.dueTime, task.dueTz, viewerTz)
    : { date: task.dueDate, time: task.dueTime };
  const spanMinutes =
    task.durationMinutes !== null && task.durationMinutes > 0
      ? task.durationMinutes
      : DEFAULT_BLOCK_MINUTES;
  return {
    date: resolved.date,
    time: resolved.time,
    endTime: addMinutesClampedToDay(resolved.time, spanMinutes),
    durationMinutes: task.durationMinutes,
    isTimed: true,
  };
}

export function formatTimeBlockRange(startTime: string, durationMinutes: number | null): string {
  const spanMinutes =
    durationMinutes !== null && durationMinutes > 0 ? durationMinutes : DEFAULT_BLOCK_MINUTES;
  const endTime = addMinutesClampedToDay(startTime, spanMinutes);
  return `${startTime} to ${endTime}`;
}

export function getWeekDates(anchorDate: string): string[] {
  if (!validCivilDate(anchorDate)) throw new Error(`Invalid civil date: ${anchorDate}`);
  const dow = civilDayOfWeek(anchorDate);
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addCivilDays(anchorDate, mondayOffset);
  return Array.from({ length: 7 }, (_, i) => addCivilDays(monday, i));
}

export function getMonthGridDates(
  anchorDate: string,
): Array<{ date: string; inMonth: boolean }> {
  if (!validCivilDate(anchorDate)) throw new Error(`Invalid civil date: ${anchorDate}`);
  const { year, month } = parseCivilParts(anchorDate);
  const firstOfMonth = `${String(year).padStart(4, "0")}-${pad2(month)}-01`;
  const lastDay = daysInMonth(year, month);
  const dow = civilDayOfWeek(firstOfMonth);
  const leading = dow === 0 ? 6 : dow - 1;
  const totalCells = Math.ceil((leading + lastDay) / 7) * 7;
  const startDate = addCivilDays(firstOfMonth, -leading);
  const targetPrefix = `${String(year).padStart(4, "0")}-${pad2(month)}`;

  return Array.from({ length: totalCells }, (_, i) => {
    const date = addCivilDays(startDate, i);
    return { date, inMonth: date.startsWith(targetPrefix) };
  });
}

export function addCivilMonths(anchorDate: string, deltaMonths: number): string {
  if (!validCivilDate(anchorDate)) throw new Error(`Invalid civil date: ${anchorDate}`);
  const { year, month, day } = parseCivilParts(anchorDate);
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return `${String(nextYear).padStart(4, "0")}-${pad2(nextMonth)}-${pad2(clampedDay)}`;
}

export function getCalendarHours(placements: Array<{ time: string | null }>): number[] {
  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;
  for (const placement of placements) {
    if (!placement.time || !validWallTime(placement.time)) continue;
    const hour = Number(placement.time.slice(0, 2));
    if (hour < startHour) startHour = hour;
    if (hour > endHour) endHour = hour;
  }
  const hours: number[] = [];
  for (let h = startHour; h <= endHour; h += 1) {
    hours.push(h);
  }
  return hours;
}

export function getWorkspaceViewKey(view: WorkspaceViewTarget): string {
  switch (view.kind) {
    case "today":
      return "today";
    case "upcoming":
      return "upcoming";
    case "inbox":
      return "inbox";
    case "project":
      return `project:${view.projectId}`;
    case "label":
      return `label:${view.labelId}`;
  }
}
