"use client";

import { useMemo, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  CornerDownRight,
  ExternalLink,
  Flag,
  FolderTree,
  Lock,
  Timer,
  Users,
} from "lucide-react";
import {
  formatDurationMinutes,
  formatRecurrenceSummary,
  formatTimeInViewerZone,
  type BoardTaskGroup,
  type GroupByOption,
  type Priority,
  type WorkspaceTask,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedNumber, AnimatedNumberGroup } from "./AnimatedNumber";
import { EmptyState } from "./EmptyState";
import { TreeConnectorRails } from "./TreeConnectors";

export interface BoardCardNode {
  task: WorkspaceTask;
  grantId: string;
  projectName: string;
  isShared: boolean;
  depth: number;
  children: BoardCardNode[];
  orphanedParentTitle?: string;
}

export interface BoardViewProps {
  groups: BoardTaskGroup<BoardCardNode>[];
  activeGroupKey: string | null;
  onActiveGroupChange: (key: string) => void;
  groupBy: GroupByOption;
  showProjectName?: boolean;
  todayStr: string;
  tomorrowStr: string;
  viewerTz: string;
  labelNameById: Map<string, string>;
  onToggleComplete: (grantId: string, task: WorkspaceTask) => void;
  onEdit: (grantId: string, task: WorkspaceTask) => void;
  onStartFocus?: (grantId: string, task: WorkspaceTask) => void;
  emptyState?: ReactNode;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };

const PRIORITY_STYLES: Record<Priority, string> = {
  1: "border-priority-1 text-priority-1",
  2: "border-priority-2 text-priority-2",
  3: "border-priority-3 text-priority-3",
  4: "border-priority-4 text-priority-4",
};

const GROUP_BY_NOUN: Record<GroupByOption, string> = {
  section: "section",
  label: "label",
  priority: "priority",
};

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function getSafeHttpUrl(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function getSafePrivateUrls(rawUrls: string[] | undefined): string[] {
  if (!Array.isArray(rawUrls)) return [];
  const safe: string[] = [];
  for (const raw of rawUrls) {
    const url = getSafeHttpUrl(raw);
    if (url) safe.push(url);
  }
  return safe;
}

function civilDateToLocalNoon(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

function formatCivilDateLabel(
  dateStr: string,
  todayStr: string,
  tomorrowStr: string,
): string {
  if (dateStr === todayStr) return "Today";
  if (dateStr === tomorrowStr) return "Tomorrow";
  const date = civilDateToLocalNoon(dateStr);
  const sameYear = dateStr.slice(0, 4) === todayStr.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

function countDirectChildren(node: BoardCardNode): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const child of node.children) {
    total += 1;
    if (child.task.completed) done += 1;
  }
  return { done, total };
}

function findNodePathInList(
  nodes: BoardCardNode[],
  targetId: string,
  trail: BoardCardNode[] = [],
): BoardCardNode[] | null {
  for (const node of nodes) {
    const nextTrail = [...trail, node];
    if (node.task.id === targetId) return nextTrail;
    if (node.children.length > 0) {
      const found = findNodePathInList(node.children, targetId, nextTrail);
      if (found) return found;
    }
  }
  return null;
}

function findNodePathInGroups(
  groups: BoardTaskGroup<BoardCardNode>[],
  targetId: string,
): BoardCardNode[] | null {
  for (const group of groups) {
    const found = findNodePathInList(group.items, targetId);
    if (found) return found;
  }
  return null;
}

function BoardCardItem({
  node,
  visualDepth,
  isLast,
  ancestorHasMore,
  collapsedIds,
  showProjectName,
  todayStr,
  tomorrowStr,
  viewerTz,
  labelNameById,
  onToggleCollapse,
  onFocusBranch,
  onToggleComplete,
  onEdit,
  onStartFocus,
}: {
  node: BoardCardNode;
  visualDepth: number;
  isLast: boolean;
  ancestorHasMore: boolean[];
  collapsedIds: Set<string>;
  showProjectName: boolean;
  todayStr: string;
  tomorrowStr: string;
  viewerTz: string;
  labelNameById: Map<string, string>;
  onToggleCollapse: (taskId: string) => void;
  onFocusBranch: (taskId: string) => void;
  onToggleComplete: (grantId: string, task: WorkspaceTask) => void;
  onEdit: (grantId: string, task: WorkspaceTask) => void;
  onStartFocus?: (grantId: string, task: WorkspaceTask) => void;
}) {
  const reduced = useIconReducedMotion();
  const { task } = node;
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsedIds.has(task.id);
  const subCounts = countDirectChildren(node);
  const privateUrls = getSafePrivateUrls(task.privateUrls);
  const levelNumber = Math.min(node.depth + 1, 4);

  const visibleLabels = task.labelIds
    .map((id) => labelNameById.get(id))
    .filter((name): name is string => Boolean(name));

  let dueLabel: string | null = null;
  let dueTime: string | null = null;
  if (task.dueDate) {
    const baseLabel = formatCivilDateLabel(task.dueDate, todayStr, tomorrowStr);
    const repeat = formatRecurrenceSummary(task.recurrence);
    dueLabel = repeat ? `${baseLabel} · ${repeat}` : baseLabel;
    if (task.dueTime) {
      dueTime = task.dueTz
        ? formatTimeInViewerZone(task.dueDate, task.dueTime, task.dueTz, viewerTz).time
        : task.dueTime;
    }
  }
  const overdue = Boolean(task.dueDate && task.dueDate < todayStr && !task.completed);
  const showDeadline =
    task.deadlineDate !== null &&
    !(task.recurrence !== null && task.deadlineDate < todayStr);

  const isRootCard = visualDepth === 0;

  return (
    <div
      className={cn(
        isRootCard
          ? "rounded-lg border border-border bg-card p-3"
          : "relative flex items-stretch",
      )}
    >
      {!isRootCard && (
        <TreeConnectorRails
          ancestorHasMore={ancestorHasMore}
          isLast={isLast}
          elbowHeightClass="h-[22px]"
          slotWidthClass="w-5"
          className="ml-1"
        />
      )}

      <div className={cn("min-w-0 flex-1", !isRootCard && "pt-2")}>
        <div className="flex items-start gap-1">
          <button
            type="button"
            role="checkbox"
            aria-checked={task.completed}
            aria-label={`Mark ${task.title} complete (Priority ${task.priority})`}
            onClick={() => onToggleComplete(node.grantId, task)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            <motion.span
              animate={reduced ? undefined : { scale: task.completed ? [0.92, 1] : 1 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className={cn(
                "inline-flex size-5 items-center justify-center rounded-full border-[1.75px] transition-[background-color,border-color] duration-150 ease-[var(--ease-out)]",
                PRIORITY_STYLES[task.priority],
                task.completed && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <AnimatePresence initial={false}>
                {task.completed && (
                  <svg
                    key="check"
                    viewBox="0 0 14 14"
                    fill="none"
                    className="size-3"
                    aria-hidden="true"
                  >
                    <motion.path
                      d="M3 7.2L5.8 10L11 4.2"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      exit={reduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
                      transition={{ duration: reduced ? 0 : 0.18, ease: EASE_OUT }}
                    />
                  </svg>
                )}
              </AnimatePresence>
            </motion.span>
          </button>

          <div className="min-w-0 flex-1 pt-2.5">
            <p
              className={cn(
                "text-sm leading-snug font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                task.completed && "text-muted-foreground line-through",
              )}
            >
              {task.title}
            </p>

            {node.orphanedParentTitle && (
              <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                <CornerDownRight className="my-0.5 size-3 shrink-0" aria-hidden="true" />
                <span>Subtask of {node.orphanedParentTitle}</span>
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
              {dueLabel && (
                <span
                  className={cn(
                    "inline-flex items-start gap-1 tabular-nums",
                    overdue ? "text-destructive" : "text-foreground/80",
                  )}
                >
                  <Calendar className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  <span>
                    {dueLabel}
                    {dueTime ? ` ${dueTime}` : ""}
                  </span>
                </span>
              )}

              {showDeadline && task.deadlineDate && (
                <span className="inline-flex items-start gap-1 rounded-sm bg-accent px-2 py-0.5 text-xs tabular-nums text-accent-foreground">
                  <Flag className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  <span>
                    Deadline {formatCivilDateLabel(task.deadlineDate, todayStr, tomorrowStr)}
                  </span>
                </span>
              )}

              {task.durationMinutes !== null && task.durationMinutes > 0 && (
                <span className="inline-flex items-start gap-1 tabular-nums">
                  <Clock className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  <span>{formatDurationMinutes(task.durationMinutes)}</span>
                </span>
              )}

              {showProjectName && (
                <span className="inline-flex min-w-0 items-start gap-1 [overflow-wrap:anywhere]">
                  {node.isShared && (
                    <Users className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{node.projectName}</span>
                </span>
              )}

              {!showProjectName && node.isShared && (
                <span className="inline-flex items-start gap-1">
                  <Users className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  <span>Shared</span>
                </span>
              )}

              {visibleLabels.slice(0, 3).map((name) => (
                <Badge
                  key={name}
                  variant="secondary"
                  size="default"
                  radius="full"
                  className="font-normal"
                >
                  {name}
                </Badge>
              ))}
              {visibleLabels.length > 3 && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  +{visibleLabels.length - 3}
                </span>
              )}
            </div>

            {privateUrls.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Private links">
                {privateUrls.map((url, idx) => (
                  <li key={`${idx}-${url}`} className="min-w-0 max-w-full">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Private link: ${url} (opens in a new tab)`}
                      className="inline-flex min-h-11 sm:min-h-8 max-w-full min-w-0 items-start gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors [overflow-wrap:anywhere] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <Lock
                        className="my-0.5 size-3 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">
                        {url}
                      </span>
                      <ExternalLink
                        className="my-0.5 size-3 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {hasChildren && (
                <div className="relative inline-flex items-center">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} subtasks for ${task.title}`}
                    onClick={() => onToggleCollapse(task.id)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    <ChevronRight
                      className={cn(
                        "size-3.5 shrink-0 transition-transform duration-150 ease-[var(--ease-out)]",
                        !isCollapsed && "rotate-90",
                      )}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {subCounts.done}/{subCounts.total} subtasks
                    </span>
                  </button>
                </div>
              )}

              {hasChildren && (
                <button
                  type="button"
                  onClick={() => onFocusBranch(task.id)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <FolderTree className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Focus branch</span>
                </button>
              )}

              {hasChildren && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  Level {levelNumber} of 4
                </span>
              )}

              <div className="ml-auto flex items-center gap-1">
                {onStartFocus && (
                  <button
                    type="button"
                    aria-label={`Start focus for ${task.title}`}
                    onClick={() => onStartFocus(node.grantId, task)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    <Timer className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Focus</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Edit ${task.title}`}
                  onClick={() => onEdit(node.grantId, task)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  Edit
                </button>
              </div>
            </div>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {hasChildren && !isCollapsed && node.depth < 3 && (
            <motion.div
              key="subtasks"
              initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="relative overflow-hidden"
            >
              {node.children.map((child, childIndex) => (
                <BoardCardItem
                  key={child.task.id}
                  node={child}
                  visualDepth={visualDepth + 1}
                  isLast={childIndex === node.children.length - 1}
                  ancestorHasMore={
                    visualDepth === 0 ? [] : [...ancestorHasMore, !isLast]
                  }
                  collapsedIds={collapsedIds}
                  showProjectName={showProjectName}
                  todayStr={todayStr}
                  tomorrowStr={tomorrowStr}
                  viewerTz={viewerTz}
                  labelNameById={labelNameById}
                  onToggleCollapse={onToggleCollapse}
                  onFocusBranch={onFocusBranch}
                  onToggleComplete={onToggleComplete}
                  onEdit={onEdit}
                  onStartFocus={onStartFocus}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Responsive board view with direct jump bar, one-group-at-a-time phone swipe navigation,
 * desktop horizontal multi-column layout, 4-level collapsible subtasks, and focused branch drill-in.
 */
export function BoardView({
  groups,
  activeGroupKey,
  onActiveGroupChange,
  groupBy,
  showProjectName = false,
  todayStr,
  tomorrowStr,
  viewerTz,
  labelNameById,
  onToggleComplete,
  onEdit,
  onStartFocus,
  emptyState,
  className,
}: BoardViewProps) {
  const reduced = useIconReducedMotion();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [focusedBranchId, setFocusedBranchId] = useState<string | null>(null);
  const [groupDirection, setGroupDirection] = useState(1);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const resolvedGroupIndex = useMemo(() => {
    if (groups.length === 0) return -1;
    const found = groups.findIndex((group) => group.key === activeGroupKey);
    return found >= 0 ? found : 0;
  }, [groups, activeGroupKey]);

  const activeGroup = resolvedGroupIndex >= 0 ? groups[resolvedGroupIndex] : null;

  const focusedPath = useMemo(() => {
    if (!focusedBranchId) return null;
    return findNodePathInGroups(groups, focusedBranchId);
  }, [groups, focusedBranchId]);

  const toggleCollapse = (taskId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleFocusBranch = (taskId: string) => {
    setCollapsedIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
    setFocusedBranchId(taskId);
  };

  const selectGroupAtIndex = (nextIndex: number) => {
    if (groups.length === 0) return;
    const clamped = Math.max(0, Math.min(groups.length - 1, nextIndex));
    setGroupDirection(clamped >= resolvedGroupIndex ? 1 : -1);
    onActiveGroupChange(groups[clamped].key);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) return;
    swipeStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || groups.length < 2 || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const nextIndex =
      dx < 0
        ? Math.min(groups.length - 1, resolvedGroupIndex + 1)
        : Math.max(0, resolvedGroupIndex - 1);
    if (nextIndex !== resolvedGroupIndex) {
      selectGroupAtIndex(nextIndex);
    }
  };

  if (groups.length === 0) {
    return (
      <div className={cn("min-w-0", className)}>
        {emptyState ?? (
          <EmptyState
            variant="project-empty"
            title="No board groups yet"
            description="Add a task or switch your grouping option to display columns."
          />
        )}
      </div>
    );
  }

  if (focusedPath && focusedPath.length > 0) {
    const focusedNode = focusedPath[focusedPath.length - 1];
    return (
      <div className={cn("min-w-0 space-y-3", className)}>
        <nav
          aria-label="Focused branch path"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-sidebar px-3 py-1.5 text-xs"
        >
          <button
            type="button"
            onClick={() => setFocusedBranchId(null)}
            className="min-h-11 sm:min-h-8 rounded px-2 font-medium text-brand-accent transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            All tasks
          </button>
          {focusedPath.map((node, index) => (
            <span key={node.task.id} className="inline-flex min-w-0 items-center gap-1">
              <ChevronRight
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <button
                type="button"
                aria-current={index === focusedPath.length - 1 ? "page" : undefined}
                onClick={() => setFocusedBranchId(node.task.id)}
                className={cn(
                  "min-h-11 sm:min-h-8 max-w-[180px] truncate rounded px-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  index === focusedPath.length - 1
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {node.task.title}
              </button>
            </span>
          ))}
        </nav>

        <div className="min-w-0">
          <BoardCardItem
            node={focusedNode}
            visualDepth={0}
            isLast
            ancestorHasMore={[]}
            collapsedIds={collapsedIds}
            showProjectName={showProjectName}
            todayStr={todayStr}
            tomorrowStr={tomorrowStr}
            viewerTz={viewerTz}
            labelNameById={labelNameById}
            onToggleCollapse={toggleCollapse}
            onFocusBranch={handleFocusBranch}
            onToggleComplete={onToggleComplete}
            onEdit={onEdit}
            onStartFocus={onStartFocus}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      {/* Direct jump bar */}
      <div
        role="group"
        aria-label="Board groups"
        className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1"
      >
        {groups.map((group, idx) => {
          const selected = idx === resolvedGroupIndex;
          return (
            <button
              key={group.key}
              type="button"
              aria-pressed={selected}
              onClick={() => selectGroupAtIndex(idx)}
              className={cn(
                "relative inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                selected
                  ? "border-primary/40 text-accent-foreground"
                  : "bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              )}
            >
              {selected && (
                <motion.span
                  layoutId="board-view-group-pill"
                  transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                  className="absolute inset-0 rounded-full border border-primary/50 bg-accent"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 whitespace-nowrap">{group.label}</span>
              <AnimatedNumber
                value={group.taskCount}
                className="relative z-10 opacity-80"
              />
            </button>
          );
        })}
      </div>

      {/* Phone: one group at a time with Previous/Next and horizontal touch swipe */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="touch-pan-y md:hidden"
      >
        <AnimatePresence mode="wait" initial={false}>
          {activeGroup && (
            <motion.section
              key={activeGroup.key}
              aria-label={activeGroup.label}
              initial={reduced ? { opacity: 1 } : { opacity: 0, x: groupDirection * 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: groupDirection * -12 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="space-y-3 rounded-xl border border-border bg-sidebar p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-foreground">
                    {activeGroup.label}
                  </h3>
                  <AnimatedNumberGroup>
                    <p className="inline-flex items-baseline gap-1 text-xs tabular-nums text-muted-foreground">
                      <AnimatedNumber value={resolvedGroupIndex + 1} />
                      <span>of</span>
                      <AnimatedNumber value={groups.length} />
                    </p>
                  </AnimatedNumberGroup>
                </div>

                {groups.length > 1 && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Previous group"
                      disabled={resolvedGroupIndex <= 0}
                      onClick={() => selectGroupAtIndex(resolvedGroupIndex - 1)}
                      className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors active:scale-[0.95] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <ChevronLeft className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next group"
                      disabled={resolvedGroupIndex >= groups.length - 1}
                      onClick={() => selectGroupAtIndex(resolvedGroupIndex + 1)}
                      className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors active:scale-[0.95] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {activeGroup.items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-card px-3 py-5 text-center text-xs text-muted-foreground">
                  No tasks in this {GROUP_BY_NOUN[groupBy]}.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeGroup.items.map((item) => (
                    <BoardCardItem
                      key={item.task.id}
                      node={item}
                      visualDepth={0}
                      isLast
                      ancestorHasMore={[]}
                      collapsedIds={collapsedIds}
                      showProjectName={showProjectName}
                      todayStr={todayStr}
                      tomorrowStr={tomorrowStr}
                      viewerTz={viewerTz}
                      labelNameById={labelNameById}
                      onToggleCollapse={toggleCollapse}
                      onFocusBranch={handleFocusBranch}
                      onToggleComplete={onToggleComplete}
                      onEdit={onEdit}
                      onStartFocus={onStartFocus}
                    />
                  ))}
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop: multi-column horizontal board */}
      <div className="hidden min-w-0 items-start gap-4 overflow-x-auto pb-2 md:flex">
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={group.label}
            className={cn(
              "space-y-2.5 rounded-xl border border-border bg-sidebar p-3",
              groups.length <= 3 ? "min-w-[260px] flex-1" : "w-80 shrink-0",
            )}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
                {group.label}
              </h3>
              <AnimatedNumber
                value={group.taskCount}
                className="shrink-0 text-xs text-muted-foreground"
              />
            </div>

            {group.items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-card px-3 py-5 text-center text-xs text-muted-foreground">
                No tasks in this {GROUP_BY_NOUN[groupBy]}.
              </p>
            ) : (
              <div className="space-y-2">
                {group.items.map((item) => (
                  <BoardCardItem
                    key={item.task.id}
                    node={item}
                    visualDepth={0}
                    isLast
                    ancestorHasMore={[]}
                    collapsedIds={collapsedIds}
                    showProjectName={showProjectName}
                    todayStr={todayStr}
                    tomorrowStr={tomorrowStr}
                    viewerTz={viewerTz}
                    labelNameById={labelNameById}
                    onToggleCollapse={toggleCollapse}
                    onFocusBranch={handleFocusBranch}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEdit}
                    onStartFocus={onStartFocus}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
