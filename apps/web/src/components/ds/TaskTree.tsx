"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronRight,
  Clock,
  ExternalLink,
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
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedNumber, AnimatedNumberGroup } from "./AnimatedNumber";
import { EmptyState } from "./EmptyState";
import { ResponsiveDialog } from "./ResponsiveDialog";
import { ParentTrunkStub, TreeConnectorRails } from "./TreeConnectors";

export interface TaskTreeProps {
  tasks: ShowcaseTask[];
  dataState?: ShowcaseDataState;
  privateLinks?: Record<string, string[]>;
  defaultExpandAll?: boolean;
  parentHints?: Record<string, string>;
  onToggleComplete: (taskId: string) => void;
  onMoveTask?: (taskId: string, direction: "up" | "down") => void;
  onStartFocus?: (task: ShowcaseTask) => void;
  onEdit?: (task: ShowcaseTask) => void;
  showProjectName?: boolean;
  onCreateFirstTask?: () => void;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const REORDER_SPRING = { type: "spring" as const, stiffness: 480, damping: 40 };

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
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function getRowPrivateLinks(
  privateLinks: Record<string, string[]> | undefined,
  taskId: string,
): { provided: boolean; urls: string[] } {
  if (!privateLinks || !Object.prototype.hasOwnProperty.call(privateLinks, taskId)) {
    return { provided: false, urls: [] };
  }
  const rawList = privateLinks[taskId];
  if (!Array.isArray(rawList)) {
    return { provided: true, urls: [] };
  }
  const urls: string[] = [];
  for (const raw of rawList) {
    const safe = getSafeHttpUrl(raw);
    if (safe) urls.push(safe);
  }
  return { provided: true, urls };
}

function getRowParentHint(
  parentHints: Record<string, string> | undefined,
  taskId: string,
): string | null {
  if (!parentHints || !Object.prototype.hasOwnProperty.call(parentHints, taskId)) {
    return null;
  }
  const value = parentHints[taskId];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function TaskRowNode({
  task,
  depth,
  baseDepth,
  index,
  siblingCount,
  isLast,
  ancestorHasMore,
  defaultExpandAll,
  expandedIds,
  collapsedIds,
  privateLinks,
  parentHints,
  hasRowActions,
  onToggleExpand,
  onToggleComplete,
  onFocusBranch,
  onOpenActions,
  onStartFocus,
  onEdit,
  showProjectName = false,
}: {
  task: ShowcaseTask;
  depth: number;
  baseDepth: number;
  index: number;
  siblingCount: number;
  isLast: boolean;
  ancestorHasMore: boolean[];
  defaultExpandAll: boolean;
  expandedIds: Set<string>;
  collapsedIds: Set<string>;
  privateLinks?: Record<string, string[]>;
  parentHints?: Record<string, string>;
  hasRowActions: boolean;
  onToggleExpand: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onFocusBranch: (id: string) => void;
  onOpenActions: (task: ShowcaseTask, index: number, siblingCount: number) => void;
  onStartFocus?: (task: ShowcaseTask) => void;
  onEdit?: (task: ShowcaseTask) => void;
  showProjectName?: boolean;
}) {
  const reduced = useIconReducedMotion();
  const hasSubtasks = task.subtasks.length > 0;
  const isExpanded = defaultExpandAll ? !collapsedIds.has(task.id) : expandedIds.has(task.id);
  const subCounts = countSubtasks(task);
  const rowPrivateLinks = getRowPrivateLinks(privateLinks, task.id);
  const parentHint = getRowParentHint(parentHints, task.id);

  return (
    <motion.li
      layout={reduced ? false : "position"}
      transition={reduced ? { duration: 0 } : REORDER_SPRING}
      className={cn(depth === 0 && "border-b border-border/80 last:border-b-0")}
    >
      <div className="relative flex items-stretch pr-1 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40">
        {/* Left connector rails (unbroken vertical trunks and rounded L elbows) */}
        {depth > 0 && (
          <TreeConnectorRails
            ancestorHasMore={ancestorHasMore}
            isLast={isLast}
            elbowHeightClass="h-[30px]"
            slotWidthClass="w-7"
            className="ml-2"
          />
        )}

        {/* Chevron column aligned to child rail width (w-7) with full 44 px phone hit target */}
        <div
          className={cn(
            "relative flex shrink-0 self-stretch justify-center",
            depth === 0 ? "ml-2 w-7" : "w-7",
          )}
        >
          {hasSubtasks ? (
            <>
              <button
                type="button"
                aria-label={isExpanded ? `Collapse subtasks for ${task.title}` : `Expand subtasks for ${task.title}`}
                aria-expanded={isExpanded}
                onClick={() => onToggleExpand(task.id)}
                className="relative z-10 mt-2 inline-flex size-11 shrink-0 -mx-2 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <ChevronRight
                  className={cn(
                    "size-4 transition-transform duration-150 ease-[var(--ease-out)]",
                    isExpanded && "rotate-90",
                  )}
                  aria-hidden="true"
                />
              </button>
              <ParentTrunkStub show={isExpanded} topClass="top-[40px]" />
            </>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}
        </div>

        {/* Row content with quiet internal divider for nested subtasks so rails never break */}
        <div
          className={cn(
            "flex min-w-0 flex-1 items-start gap-1 py-2",
            depth > 0 && "border-t border-border/50",
          )}
        >
          {/* Separate >= 44 px completion circle hit target with calm SVG checkmark draw */}
          <button
            type="button"
            role="checkbox"
            aria-checked={task.completed}
            disabled={task.readOnly}
            aria-label={
              task.readOnly
                ? `${task.title} (${PRIORITY_LABELS[task.priority]}, read only)`
                : `Mark ${task.title} complete (${PRIORITY_LABELS[task.priority]})`
            }
            onClick={() => {
              if (!task.readOnly) onToggleComplete(task.id);
            }}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55"
          >
            <motion.span
              animate={
                reduced
                  ? undefined
                  : { scale: task.completed ? [0.92, 1] : 1 }
              }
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

          {/* Task body */}
          <div className={cn("min-w-0 flex-1 py-2", hasRowActions ? "pr-1" : "pr-2")}>
            <p
              className={cn(
                "text-sm leading-snug font-medium text-foreground whitespace-pre-wrap transition-colors duration-150 [overflow-wrap:anywhere]",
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
                <AnimatedNumberGroup>
                  <span className="inline-flex items-baseline gap-0.5 tabular-nums">
                    <AnimatedNumber value={subCounts.done} />
                    <span>/</span>
                    <AnimatedNumber value={subCounts.total} />
                    <span className="ml-1">subtasks</span>
                  </span>
                </AnimatedNumberGroup>
              )}
              {task.shared && (
                <span className="inline-flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]">
                  <Users className="size-3 shrink-0" aria-hidden="true" />
                  {task.assigneeName ?? task.projectName}
                </span>
              )}
              {!task.shared && showProjectName && task.projectName && (
                <span className="inline-flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]">
                  {task.projectName}
                </span>
              )}
              {parentHint && (
                <span className="inline-flex min-w-0 items-start gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  <FolderTree className="my-[1px] size-3 shrink-0" aria-hidden="true" />
                  <span>{`Subtask of ${parentHint}`}</span>
                </span>
              )}
              {task.hasPrivateLink && !rowPrivateLinks.provided && (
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

            {rowPrivateLinks.urls.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2" aria-label="Private links">
                {rowPrivateLinks.urls.map((url, linkIndex) => (
                  <li key={`${linkIndex}-${url}`} className="min-w-0 max-w-full">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Private link: ${url} (opens in a new tab)`}
                      className="inline-flex min-h-11 max-w-full min-w-0 items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors [overflow-wrap:anywhere] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:min-h-8"
                    >
                      <Lock className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">
                        {url}
                      </span>
                      <ExternalLink
                        className="size-3 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {hasSubtasks && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onFocusBranch(task.id)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-md px-3 text-xs font-medium text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <FolderTree className="size-3.5" aria-hidden="true" />
                  Focus branch
                </button>
                <span className="text-xs tabular-nums text-muted-foreground">
                  Level {baseDepth + depth + 1} of 4
                </span>
              </div>
            )}
          </div>

          {onEdit && (
            <button
              type="button"
              aria-label={task.readOnly ? `View ${task.title}` : `Edit ${task.title}`}
              onClick={() => onEdit(task)}
              className="min-h-11 self-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              {task.readOnly ? "View" : "Edit"}
            </button>
          )}

          {/* Row action menu trigger (non-drag reorder + focus timer) */}
          {hasRowActions && (
            <button
              type="button"
              aria-label={`Actions for ${task.title}`}
              onClick={() => onOpenActions(task, index, siblingCount)}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Expand/collapse nested children with crisp height reveal */}
      <AnimatePresence initial={false}>
        {hasSubtasks && isExpanded && baseDepth + depth < 3 && (
          <motion.ul
            key="subtasks"
            initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            {task.subtasks.map((child, childIndex) => (
              <TaskRowNode
                key={child.id}
                task={child}
                depth={depth + 1}
                baseDepth={baseDepth}
                index={childIndex}
                siblingCount={task.subtasks.length}
                isLast={childIndex === task.subtasks.length - 1}
                ancestorHasMore={depth === 0 ? [] : [...ancestorHasMore, !isLast]}
                defaultExpandAll={defaultExpandAll}
                expandedIds={expandedIds}
                collapsedIds={collapsedIds}
                privateLinks={privateLinks}
                parentHints={parentHints}
                hasRowActions={hasRowActions}
                onToggleExpand={onToggleExpand}
                onToggleComplete={onToggleComplete}
                onFocusBranch={onFocusBranch}
                onOpenActions={onOpenActions}
                onStartFocus={onStartFocus}
                onEdit={onEdit}
                showProjectName={showProjectName}
              />
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/**
 * Todoist-inspired task list with up to 4 collapsible subtask levels,
 * BoardUI-style curved branch connector rails, calm checkmark draw animation,
 * focused branch drill-in, rolling counts, and non-drag reorder controls.
 */
export function TaskTree({
  tasks,
  dataState = "loaded",
  privateLinks,
  defaultExpandAll = false,
  parentHints,
  onToggleComplete,
  onMoveTask,
  onStartFocus,
  onEdit,
  showProjectName = false,
  onCreateFirstTask,
  onRetry,
  retrying = false,
  className,
}: TaskTreeProps) {
  const reduced = useIconReducedMotion();
  const hasRowActions = Boolean(onMoveTask || onStartFocus);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(["t-1", "t-1-1", "t-1-1-1"]),
  );
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [branchDirection, setBranchDirection] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    task: ShowcaseTask;
    index: number;
    siblingCount: number;
  } | null>(null);

  const focusedPath = useMemo(() => {
    if (!focusedTaskId) return null;
    return findTaskPath(tasks, focusedTaskId);
  }, [tasks, focusedTaskId]);

  const baseDepth = focusedPath ? focusedPath.length - 1 : 0;

  const activeList = useMemo(() => {
    if (focusedPath && focusedPath.length > 0) {
      return [focusedPath[focusedPath.length - 1]];
    }
    return tasks;
  }, [focusedPath, tasks]);

  const toggleExpand = (id: string) => {
    if (defaultExpandAll) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleEnterBranch = (id: string) => {
    setBranchDirection(1);
    if (defaultExpandAll) {
      setCollapsedIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } else {
      setExpandedIds((prev) => new Set(prev).add(id));
    }
    setFocusedTaskId(id);
  };

  const handleReturnBranch = (targetId: string | null) => {
    setBranchDirection(-1);
    setFocusedTaskId(targetId);
  };

  const effectiveState =
    dataState === "loading" || dataState === "error"
      ? dataState
      : dataState === "empty" || tasks.length === 0
        ? "empty"
        : "loaded";

  return (
    <div className={cn("space-y-2", className)}>
      <AnimatePresence mode="wait" initial={false}>
        {effectiveState === "loading" && (
          <motion.div
            key="state-loading"
            aria-busy="true"
            aria-label="Loading tasks"
            initial={reduced ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.14, ease: EASE_OUT }}
            className="divide-y divide-border rounded-xl border border-border bg-card"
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
          </motion.div>
        )}

        {effectiveState === "error" && (
          <motion.div
            key="state-error"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
          >
            <EmptyState
              variant="sync-error"
              title="Could not load tasks"
              description="The local store did not return this list. Try again without losing your drafts."
              actionLabel="Try again"
              isRetry
              retrying={retrying}
              errorId="TW-SYNC-104"
              onAction={onRetry ?? (() => {})}
            />
          </motion.div>
        )}

        {effectiveState === "empty" && (
          <motion.div
            key="state-empty"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
          >
            <EmptyState
              variant="inbox-clear"
              title="All clear for today"
              description="No tasks remain in this view. Capture a new task to get started."
              actionLabel="Add first task"
              onAction={onCreateFirstTask}
            />
          </motion.div>
        )}

        {effectiveState === "loaded" && (
          <motion.div
            key={focusedTaskId ? `branch-${focusedTaskId}` : `root-${dataState}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, x: focusedTaskId ? branchDirection * 12 : 0 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: focusedTaskId ? branchDirection * -12 : 0 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-2"
          >
            {focusedPath && (
              <nav
                aria-label="Focused branch path"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-sidebar px-3 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleReturnBranch(null)}
                  className="min-h-11 sm:min-h-8 rounded px-2 font-medium text-brand-accent transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  All tasks
                </button>
                {focusedPath.map((node, i) => (
                  <span key={node.id} className="inline-flex min-w-0 items-center gap-1">
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => handleReturnBranch(node.id)}
                      aria-current={i === focusedPath.length - 1 ? "page" : undefined}
                      className={cn(
                        "min-h-11 sm:min-h-8 max-w-[180px] truncate rounded px-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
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
              {activeList.map((task, index, arr) => (
                <TaskRowNode
                  key={task.id}
                  task={task}
                  depth={0}
                  baseDepth={baseDepth}
                  index={index}
                  siblingCount={arr.length}
                  isLast={index === arr.length - 1}
                  ancestorHasMore={[]}
                  defaultExpandAll={defaultExpandAll}
                  expandedIds={expandedIds}
                  collapsedIds={collapsedIds}
                  privateLinks={privateLinks}
                  parentHints={parentHints}
                  hasRowActions={hasRowActions}
                  onToggleExpand={toggleExpand}
                  onToggleComplete={onToggleComplete}
                  onFocusBranch={handleEnterBranch}
                  onOpenActions={(target, idx, count) =>
                    setActionTarget({ task: target, index: idx, siblingCount: count })
                  }
                  onStartFocus={onStartFocus}
                  onEdit={onEdit}
                  showProjectName={showProjectName}
                />
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      {hasRowActions && (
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
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                    handleEnterBranch(actionTarget.task.id);
                    setActionTarget(null);
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <FolderTree className="size-4 text-muted-foreground" aria-hidden="true" />
                  Open focused branch
                </button>
              )}
              {onMoveTask && !actionTarget.task.readOnly && (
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
      )}
    </div>
  );
}
