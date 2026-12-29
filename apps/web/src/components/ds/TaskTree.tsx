"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Flag,
  FolderTree,
  Link2,
  Lock,
  MoreHorizontal,
  Timer,
  Users,
} from "lucide-react";
import {
  formatDurationMinutes,
  type Priority,
  type ShowcaseDataState,
  type ShowcaseTask,
} from "@todowow/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/reui/badge";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";
import { ResponsiveDialog } from "./ResponsiveDialog";

export interface TaskTreeProps {
  tasks: ShowcaseTask[];
  dataState?: ShowcaseDataState;
  onToggleComplete: (taskId: string) => void;
  onMoveTask?: (taskId: string, direction: "up" | "down") => void;
  onStartFocus?: (task: ShowcaseTask) => void;
  onCreateFirstTask?: () => void;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

const PRIORITY_STYLES: Record<Priority, string> = {
  1: "border-priority-1 text-priority-1",
  2: "border-priority-2 text-priority-2",
  3: "border-priority-3 text-priority-3",
  4: "border-priority-4 text-priority-4",
};

const PRIORITY_LABELS: Record<Priority, string> = {
  1: "Priority 1",
  2: "Priority 2",
  3: "Priority 3",
  4: "Priority 4",
};

const DEPTH_PADDING_CLASSES = [
  "",
  "pl-3 sm:pl-4",
  "pl-6 sm:pl-8",
  "pl-9 sm:pl-12",
] as const;

function findTaskPath(
  list: ShowcaseTask[],
  targetId: string,
  trail: ShowcaseTask[] = [],
): ShowcaseTask[] | null {
  for (const item of list) {
    const nextTrail = [...trail, item];
    if (item.id === targetId) return nextTrail;
    if (item.subtasks.length > 0) {
      const found = findTaskPath(item.subtasks, targetId, nextTrail);
      if (found) return found;
    }
  }
  return null;
}

function countSubtasks(task: ShowcaseTask): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const child of task.subtasks) {
    total += 1;
    if (child.completed) done += 1;
  }
  return { done, total };
}

function TaskRowNode({
  task,
  depth,
  index,
  siblingCount,
  expandedIds,
  onToggleExpand,
  onToggleComplete,
  onFocusBranch,
  onOpenActions,
  onStartFocus,
}: {
  task: ShowcaseTask;
  depth: number;
  index: number;
  siblingCount: number;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onFocusBranch: (id: string) => void;
  onOpenActions: (task: ShowcaseTask, index: number, siblingCount: number) => void;
  onStartFocus?: (task: ShowcaseTask) => void;
}) {
  const hasSubtasks = task.subtasks.length > 0;
  const isExpanded = expandedIds.has(task.id);
  const subCounts = countSubtasks(task);
  const indentClass = DEPTH_PADDING_CLASSES[Math.min(depth, 3)];

  return (
    <li className="border-b border-border/80 last:border-b-0">
      <div
        className={cn(
          "relative flex items-start gap-1 py-2 pr-1 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40",
          indentClass,
          depth > 0 && "before:absolute before:top-0 before:bottom-0 before:left-2 before:w-px before:bg-border",
        )}
      >
        {/* Separate >= 44 px expand/collapse hit target */}
        {hasSubtasks ? (
          <button
            type="button"
            aria-label={isExpanded ? `Collapse subtasks for ${task.title}` : `Expand subtasks for ${task.title}`}
            aria-expanded={isExpanded}
            onClick={() => onToggleExpand(task.id)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            <ChevronRight
              className={cn(
                "size-4 transition-transform duration-150 ease-[var(--ease-out)]",
                isExpanded && "rotate-90",
              )}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="size-2 shrink-0 sm:size-3" aria-hidden="true" />
        )}

        {/* Separate >= 44 px completion circle hit target */}
        <button
          type="button"
          role="checkbox"
          aria-checked={task.completed}
          aria-label={`Mark ${task.title} complete (${PRIORITY_LABELS[task.priority]})`}
          onClick={() => onToggleComplete(task.id)}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        >
          <span
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-full border-[1.75px] transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] active:scale-90",
              PRIORITY_STYLES[task.priority],
              task.completed && "bg-primary border-primary text-primary-foreground",
            )}
          >
            {task.completed && <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />}
          </span>
        </button>

        {/* Task body */}
        <div className="min-w-0 flex-1 py-2 pr-1">
          <p
            className={cn(
              "text-sm leading-snug font-medium text-foreground [overflow-wrap:anywhere]",
              task.completed && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {task.dueLabel && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 tabular-nums",
                  task.overdue ? "text-destructive" : "text-foreground/80",
                )}
              >
                <Calendar className="size-3 shrink-0" aria-hidden="true" />
                {task.dueLabel}
                {task.dueTime ? ` ${task.dueTime}` : ""}
              </span>
            )}
            {task.deadlineLabel && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-accent px-2 py-0.5 text-xs tabular-nums text-accent-foreground">
                <Flag className="size-3 shrink-0" aria-hidden="true" />
                Deadline {task.deadlineLabel}
              </span>
            )}
            {task.durationMinutes !== undefined && task.durationMinutes > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                {formatDurationMinutes(task.durationMinutes)}
              </span>
            )}
            {hasSubtasks && (
              <span className="tabular-nums">
                {subCounts.done}/{subCounts.total} subtasks
              </span>
            )}
            {task.shared && (
              <span className="inline-flex items-center gap-1">
                <Users className="size-3 shrink-0" aria-hidden="true" />
                {task.assigneeName ?? task.projectName}
              </span>
            )}
            {task.hasPrivateLink && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Lock className="size-3 shrink-0" aria-hidden="true" />
                <Link2 className="size-3 shrink-0" aria-hidden="true" />
                Private link
              </span>
            )}
            {task.labels.slice(0, 3).map((label) => (
              <Badge key={label} variant="secondary" size="default" radius="full" className="font-normal">
                {label}
              </Badge>
            ))}
            {task.labels.length > 3 && (
              <span className="text-xs tabular-nums text-muted-foreground">
                +{task.labels.length - 3}
              </span>
            )}
          </div>

          {hasSubtasks && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onFocusBranch(task.id)}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <FolderTree className="size-3.5" aria-hidden="true" />
                Focus branch
              </button>
              <span className="text-xs text-muted-foreground">
                Level {depth + 1} of 4
              </span>
            </div>
          )}
        </div>

        {/* Row action menu trigger (non-drag reorder + focus timer) */}
        <button
          type="button"
          aria-label={`Actions for ${task.title}`}
          onClick={() => onOpenActions(task, index, siblingCount)}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </div>

      {hasSubtasks && isExpanded && depth < 3 && (
        <ul className="space-y-0">
          {task.subtasks.map((child, childIndex) => (
            <TaskRowNode
              key={child.id}
              task={child}
              depth={depth + 1}
              index={childIndex}
              siblingCount={task.subtasks.length}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onToggleComplete={onToggleComplete}
              onFocusBranch={onFocusBranch}
              onOpenActions={onOpenActions}
              onStartFocus={onStartFocus}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Todoist-inspired task list with up to 4 collapsible subtask levels,
 * 44 px independent expand and complete targets, focused branch navigation,
 * and non-drag reorder controls in the shared ResponsiveDialog.
 */
export function TaskTree({
  tasks,
  dataState = "loaded",
  onToggleComplete,
  onMoveTask,
  onStartFocus,
  onCreateFirstTask,
  onRetry,
  retrying = false,
  className,
}: TaskTreeProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(["t-1", "t-1-1"]),
  );
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    task: ShowcaseTask;
    index: number;
    siblingCount: number;
  } | null>(null);

  const focusedPath = useMemo(() => {
    if (!focusedTaskId) return null;
    return findTaskPath(tasks, focusedTaskId);
  }, [tasks, focusedTaskId]);

  const activeList = useMemo(() => {
    if (focusedPath && focusedPath.length > 0) {
      return [focusedPath[focusedPath.length - 1]];
    }
    return tasks;
  }, [focusedPath, tasks]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (dataState === "loading") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading tasks"
        className={cn("divide-y divide-border rounded-xl border border-border bg-card", className)}
      >
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex min-h-[68px] items-center gap-3 px-4 py-3">
            <Skeleton className="size-5 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="size-6 rounded-md" />
          </div>
        ))}
      </div>
    );
  }

  if (dataState === "error") {
    return (
      <EmptyState
        variant="sync-error"
        title="Could not load tasks"
        description="The local store did not return this list. Try again without losing your drafts."
        actionLabel="Try again"
        isRetry
        retrying={retrying}
        errorId="TW-SYNC-104"
        onAction={onRetry ?? (() => {})}
        className={className}
      />
    );
  }

  if (dataState === "empty" || tasks.length === 0) {
    return (
      <EmptyState
        variant="inbox-clear"
        title="All clear for today"
        description="No tasks remain in this view. Capture a new task to get started."
        actionLabel="Add first task"
        onAction={onCreateFirstTask}
        className={className}
      />
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      {focusedPath && (
        <nav
          aria-label="Focused branch path"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-sidebar px-3 py-1.5 text-xs"
        >
          <button
            type="button"
            onClick={() => setFocusedTaskId(null)}
            className="min-h-8 rounded px-1.5 font-medium text-brand-accent transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            All tasks
          </button>
          {focusedPath.map((node, i) => (
            <span key={node.id} className="inline-flex min-w-0 items-center gap-1">
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setFocusedTaskId(node.id)}
                aria-current={i === focusedPath.length - 1 ? "page" : undefined}
                className={cn(
                  "min-h-8 max-w-[180px] truncate rounded px-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  i === focusedPath.length - 1
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                )}
              >
                {node.title}
              </button>
            </span>
          ))}
        </nav>
      )}

      <ul className="rounded-xl border border-border bg-card">
        {activeList.map((task, index) => (
          <TaskRowNode
            key={task.id}
            task={task}
            depth={0}
            index={index}
            siblingCount={activeList.length}
            expandedIds={expandedIds}
            onToggleExpand={toggleExpand}
            onToggleComplete={onToggleComplete}
            onFocusBranch={(id) => {
              setExpandedIds((prev) => new Set(prev).add(id));
              setFocusedTaskId(id);
            }}
            onOpenActions={(target, idx, count) =>
              setActionTarget({ task: target, index: idx, siblingCount: count })
            }
            onStartFocus={onStartFocus}
          />
        ))}
      </ul>

      <ResponsiveDialog
        open={actionTarget !== null}
        onOpenChange={(open) => {
          if (!open) setActionTarget(null);
        }}
        title={actionTarget?.task.title ?? "Task actions"}
        description={
          actionTarget
            ? `${actionTarget.task.projectName} · ${PRIORITY_LABELS[actionTarget.task.priority]}`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setActionTarget(null)}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Close
          </button>
        }
      >
        {actionTarget && (
          <div className="space-y-1">
            {onStartFocus && (
              <button
                type="button"
                onClick={() => {
                  onStartFocus(actionTarget.task);
                  setActionTarget(null);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Timer className="size-4 text-brand-accent" aria-hidden="true" />
                Start focus session
              </button>
            )}
            {actionTarget.task.subtasks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setExpandedIds((prev) => new Set(prev).add(actionTarget.task.id));
                  setFocusedTaskId(actionTarget.task.id);
                  setActionTarget(null);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <FolderTree className="size-4 text-muted-foreground" aria-hidden="true" />
                Open focused branch
              </button>
            )}
            {onMoveTask && (
              <>
                <button
                  type="button"
                  disabled={actionTarget.index <= 0}
                  onClick={() => {
                    onMoveTask(actionTarget.task.id, "up");
                    setActionTarget(null);
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <ArrowUp className="size-4 text-muted-foreground" aria-hidden="true" />
                  Move up
                </button>
                <button
                  type="button"
                  disabled={actionTarget.index >= actionTarget.siblingCount - 1}
                  onClick={() => {
                    onMoveTask(actionTarget.task.id, "down");
                    setActionTarget(null);
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <ArrowDown className="size-4 text-muted-foreground" aria-hidden="true" />
                  Move down
                </button>
              </>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
