"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Columns3,
  CornerDownRight,
  ExternalLink,
  Lock,
  Timer,
  Users,
} from "lucide-react";
import {
  TABLE_COLUMN_KEYS,
  formatDurationMinutes,
  formatRecurrenceSummary,
  formatTimeInViewerZone,
  type Priority,
  type TableColumnKey,
  type WorkspaceTask,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "./AnimatedNumber";
import { EmptyState } from "./EmptyState";
import { ResponsiveDialog } from "./ResponsiveDialog";

export interface TableTaskRow {
  task: WorkspaceTask;
  grantId: string;
  projectName: string;
  sectionName: string | null;
  isShared: boolean;
  depth: number;
  parentTitle: string | null;
  subtaskCount: number;
  completedSubtaskCount: number;
  labelNames: string[];
}

export interface TableTaskGroup {
  key: string;
  label: string;
  rows: TableTaskRow[];
  taskCount: number;
}

export interface TableViewProps {
  groups: TableTaskGroup[];
  showGroupHeaders: boolean;
  selectedColumns: TableColumnKey[];
  onSelectedColumnsChange: (columns: TableColumnKey[]) => void;
  defaultColumns: readonly TableColumnKey[];
  showProjectColumnOption: boolean;
  todayStr: string;
  tomorrowStr: string;
  viewerTz: string;
  activeFocusTaskId?: string | null;
  focusSessionCountByTaskId?: Record<string, number>;
  onToggleComplete: (grantId: string, task: WorkspaceTask) => void;
  onEdit: (grantId: string, task: WorkspaceTask) => void;
  onStartFocus?: (grantId: string, task: WorkspaceTask) => void;
  emptyState?: ReactNode;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

const COLUMN_LABELS: Record<TableColumnKey, string> = {
  project: "Project",
  section: "Section",
  due: "Due date",
  deadline: "Deadline",
  duration: "Estimate",
  priority: "Priority",
  labels: "Labels",
};

const PRIORITY_RING_STYLES: Record<Priority, string> = {
  1: "border-priority-1 text-priority-1",
  2: "border-priority-2 text-priority-2",
  3: "border-priority-3 text-priority-3",
  4: "border-priority-4 text-priority-4",
};

const PRIORITY_DOT_STYLES: Record<Priority, string> = {
  1: "bg-priority-1",
  2: "bg-priority-2",
  3: "bg-priority-3",
  4: "bg-priority-4",
};

const DEPTH_INDENT_CLASSES = ["pl-1", "pl-4", "pl-7", "pl-10"] as const;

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

function formatDueCell(
  task: WorkspaceTask,
  todayStr: string,
  tomorrowStr: string,
  viewerTz: string,
): { text: string; overdue: boolean } | null {
  if (!task.dueDate) return null;
  const baseLabel = formatCivilDateLabel(task.dueDate, todayStr, tomorrowStr);
  const repeat = formatRecurrenceSummary(task.recurrence);
  let text = repeat ? `${baseLabel} · ${repeat}` : baseLabel;
  if (task.dueTime) {
    const timeLabel = task.dueTz
      ? formatTimeInViewerZone(task.dueDate, task.dueTime, task.dueTz, viewerTz).time
      : task.dueTime;
    text = `${text} ${timeLabel}`;
  }
  const overdue = Boolean(task.dueDate < todayStr && !task.completed);
  return { text, overdue };
}

function formatDeadlineCell(
  task: WorkspaceTask,
  todayStr: string,
  tomorrowStr: string,
): string | null {
  if (task.deadlineDate === null) return null;
  if (task.recurrence !== null && task.deadlineDate < todayStr) return null;
  return formatCivilDateLabel(task.deadlineDate, todayStr, tomorrowStr);
}

/**
 * Responsive workspace table view with a pinned Task column, internal horizontal scroll,
 * customizable optional columns, keyboard row navigation, and row detail bottom sheet.
 */
export function TableView({
  groups,
  showGroupHeaders,
  selectedColumns,
  onSelectedColumnsChange,
  defaultColumns,
  showProjectColumnOption,
  todayStr,
  tomorrowStr,
  viewerTz,
  activeFocusTaskId = null,
  focusSessionCountByTaskId,
  onToggleComplete,
  onEdit,
  onStartFocus,
  emptyState,
  className,
}: TableViewProps) {
  const reduced = useIconReducedMotion();
  const tableRef = useRef<HTMLTableElement | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [detailRowKey, setDetailRowKey] = useState<string | null>(null);

  const activeColumns = useMemo(() => {
    const selectedSet = new Set(selectedColumns);
    return TABLE_COLUMN_KEYS.filter((key) => selectedSet.has(key));
  }, [selectedColumns]);

  const pickerColumns = useMemo(
    () =>
      TABLE_COLUMN_KEYS.filter(
        (key) => showProjectColumnOption || key !== "project",
      ),
    [showProjectColumnOption],
  );

  const totalRowCount = useMemo(
    () => groups.reduce((sum, group) => sum + group.rows.length, 0),
    [groups],
  );

  const detailRow = useMemo(() => {
    if (!detailRowKey) return null;
    for (const group of groups) {
      for (const row of group.rows) {
        if (`${row.grantId}:${row.task.id}` === detailRowKey) {
          return row;
        }
      }
    }
    return null;
  }, [groups, detailRowKey]);

  const totalColumnCount = activeColumns.length + 2;

  const toggleColumn = (key: TableColumnKey) => {
    const selectedSet = new Set(selectedColumns);
    if (selectedSet.has(key)) {
      selectedSet.delete(key);
    } else {
      selectedSet.add(key);
    }
    onSelectedColumnsChange(TABLE_COLUMN_KEYS.filter((item) => selectedSet.has(item)));
  };

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLTableRowElement>,
    rowKey: string,
  ) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const table = tableRef.current;
      if (!table) return;
      const rows = Array.from(
        table.querySelectorAll<HTMLTableRowElement>('tr[data-table-task-row="true"]'),
      );
      const currentIndex = rows.indexOf(event.currentTarget);
      if (currentIndex === -1) return;
      const nextIndex =
        event.key === "ArrowDown"
          ? Math.min(rows.length - 1, currentIndex + 1)
          : Math.max(0, currentIndex - 1);
      if (nextIndex !== currentIndex) {
        event.preventDefault();
        rows[nextIndex].focus();
      }
      return;
    }

    if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      setDetailRowKey(rowKey);
    }
  };

  const renderOptionalCell = (column: TableColumnKey, row: TableTaskRow) => {
    const { task } = row;
    switch (column) {
      case "project":
        return (
          <td
            key={column}
            className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              {row.isShared && (
                <Users className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{row.projectName}</span>
            </span>
          </td>
        );
      case "section":
        return (
          <td
            key={column}
            className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground"
          >
            {row.sectionName ?? "-"}
          </td>
        );
      case "due": {
        const due = formatDueCell(task, todayStr, tomorrowStr, viewerTz);
        return (
          <td
            key={column}
            className={cn(
              "whitespace-nowrap px-3 py-2.5 text-xs tabular-nums",
              due?.overdue ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {due ? due.text : "-"}
          </td>
        );
      }
      case "deadline": {
        const deadline = formatDeadlineCell(task, todayStr, tomorrowStr);
        return (
          <td
            key={column}
            className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-muted-foreground"
          >
            {deadline ?? "-"}
          </td>
        );
      }
      case "duration":
        return (
          <td
            key={column}
            className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-muted-foreground"
          >
            {task.durationMinutes !== null && task.durationMinutes > 0
              ? formatDurationMinutes(task.durationMinutes)
              : "-"}
          </td>
        );
      case "priority":
        return (
          <td
            key={column}
            className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  PRIORITY_DOT_STYLES[task.priority],
                )}
              />
              <span>P{task.priority}</span>
            </span>
          </td>
        );
      case "labels":
        if (row.labelNames.length === 0) {
          return (
            <td key={column} className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">
              -
            </td>
          );
        }
        return (
          <td key={column} className="px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {row.labelNames.slice(0, 3).map((labelName) => (
                <Badge
                  key={labelName}
                  variant="secondary"
                  size="default"
                  radius="full"
                  className="font-normal whitespace-nowrap"
                >
                  {labelName}
                </Badge>
              ))}
              {row.labelNames.length > 3 && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  +{row.labelNames.length - 3}
                </span>
              )}
            </div>
          </td>
        );
    }
  };

  if (totalRowCount === 0) {
    return (
      <div className={cn("min-w-0", className)}>
        {emptyState ?? (
          <EmptyState
            variant="project-empty"
            title="No tasks to show"
            description="Add a task or clear your filters to populate this table."
          />
        )}
      </div>
    );
  }

  const detailDue = detailRow
    ? formatDueCell(detailRow.task, todayStr, tomorrowStr, viewerTz)
    : null;
  const detailDeadline = detailRow
    ? formatDeadlineCell(detailRow.task, todayStr, tomorrowStr)
    : null;
  const detailPrivateUrls = detailRow
    ? getSafePrivateUrls(detailRow.task.privateUrls)
    : [];
  const detailFocusCount = detailRow
    ? (focusSessionCountByTaskId?.[detailRow.task.id] ?? 0)
    : 0;

  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      {/* Toolbar */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Task title stays pinned. Select columns or open a row for full details.
        </p>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setColumnsOpen(true)}
          className="min-h-11 gap-1.5 px-3 text-xs sm:min-h-9"
        >
          <Columns3 className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="inline-flex items-baseline gap-0.5 tabular-nums">
            <span>Columns (</span>
            <AnimatedNumber value={activeColumns.length + 1} />
            <span>)</span>
          </span>
        </Button>
      </div>

      {/* Internally scrollable table container */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table
          ref={tableRef}
          className="w-full min-w-full border-collapse text-left text-sm"
        >
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-[210px] border-r border-b border-border bg-muted px-3 py-2.5 font-medium"
              >
                Task
              </th>
              {activeColumns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="whitespace-nowrap border-b border-border px-3 py-2.5 font-medium"
                >
                  {COLUMN_LABELS[column]}
                </th>
              ))}
              <th
                scope="col"
                className="whitespace-nowrap border-b border-border px-3 py-2.5 text-right font-medium"
              >
                Details
              </th>
            </tr>
          </thead>

          {groups.map((group) => (
            <tbody key={group.key} className="divide-y divide-border bg-card">
              {showGroupHeaders && (
                <tr className="bg-sidebar/80">
                  <th
                    colSpan={totalColumnCount}
                    scope="colgroup"
                    className="border-b border-border px-3 py-2 text-left text-xs font-semibold text-foreground"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>{group.label}</span>
                      <span className="tabular-nums font-normal text-muted-foreground">
                        {group.taskCount}
                      </span>
                    </span>
                  </th>
                </tr>
              )}

              {group.rows.map((row) => {
                const { task } = row;
                const rowKey = `${row.grantId}:${task.id}`;
                const clampedDepth = Math.max(0, Math.min(row.depth, 3));
                const isFocusing = activeFocusTaskId === task.id;
                const hasPrivateLinks = Boolean(task.privateUrls && task.privateUrls.length > 0);
                const showParentHint = Boolean(row.parentTitle && row.depth === 0);

                return (
                  <tr
                    key={rowKey}
                    tabIndex={0}
                    data-table-task-row="true"
                    onKeyDown={(event) => handleRowKeyDown(event, rowKey)}
                    className="group transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-sidebar/60"
                  >
                    <td className="sticky left-0 z-10 min-w-[210px] max-w-[300px] border-r border-border/70 bg-card px-2 py-1.5 align-top transition-colors group-focus-visible:bg-sidebar [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-sidebar">
                      <div
                        className={cn(
                          "flex items-start gap-1",
                          DEPTH_INDENT_CLASSES[clampedDepth],
                        )}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.completed}
                          aria-label={`Mark ${task.title} complete (Priority ${task.priority})`}
                          onClick={() => onToggleComplete(row.grantId, task)}
                          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          <motion.span
                            animate={reduced ? undefined : { scale: task.completed ? [0.92, 1] : 1 }}
                            transition={{ duration: 0.16, ease: EASE_OUT }}
                            className={cn(
                              "inline-flex size-5 items-center justify-center rounded-full border-[1.75px] transition-[background-color,border-color] duration-150 ease-[var(--ease-out)]",
                              PRIORITY_RING_STYLES[task.priority],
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

                        <div className="min-w-0 flex-1 pt-2.5 pb-1">
                          <p
                            className={cn(
                              "text-sm leading-snug font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]",
                              task.completed && "text-muted-foreground line-through",
                            )}
                          >
                            {task.title}
                          </p>

                          {(isFocusing || showParentHint || row.subtaskCount > 0 || hasPrivateLinks) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              {isFocusing && (
                                <Badge variant="primary-light" size="default" radius="full">
                                  Focusing
                                </Badge>
                              )}
                              {showParentHint && (
                                <span className="inline-flex items-start gap-1 [overflow-wrap:anywhere]">
                                  <CornerDownRight
                                    className="my-0.5 size-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Subtask of {row.parentTitle}</span>
                                </span>
                              )}
                              {row.subtaskCount > 0 && (
                                <span className="tabular-nums">
                                  {row.completedSubtaskCount}/{row.subtaskCount} subtasks
                                </span>
                              )}
                              {hasPrivateLinks && (
                                <span
                                  className="inline-flex items-center gap-1"
                                  aria-label="Has private link"
                                >
                                  <Lock className="size-3 shrink-0" aria-hidden="true" />
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {activeColumns.map((column) => renderOptionalCell(column, row))}

                    <td className="whitespace-nowrap px-2 py-1.5 text-right align-top">
                      <div className="inline-flex items-center justify-end gap-1 pt-1">
                        <button
                          type="button"
                          aria-label={`Open details for ${task.title}`}
                          onClick={() => setDetailRowKey(rowKey)}
                          className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md px-2.5 text-xs font-medium text-brand-accent transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${task.title}`}
                          onClick={() => onEdit(row.grantId, task)}
                          className="hidden min-h-9 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:inline-flex"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>

      {/* Column picker dialog / bottom sheet */}
      <ResponsiveDialog
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        title="Table columns"
        description="Task title is always shown."
        detent="auto"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onSelectedColumnsChange([...defaultColumns])}
              className="min-h-11 sm:min-h-10"
            >
              Reset defaults
            </Button>
            <Button
              type="button"
              onClick={() => setColumnsOpen(false)}
              className="min-h-11 sm:min-h-10"
            >
              Done
            </Button>
          </>
        }
      >
        <div className="space-y-1">
          {pickerColumns.map((key) => {
            const checked = selectedColumns.includes(key);
            return (
              <button
                key={key}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleColumn(key)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  checked
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span>{COLUMN_LABELS[key]}</span>
                <span className="inline-flex items-center gap-1.5 text-xs">
                  {checked && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                  <span>{checked ? "Shown" : "Hidden"}</span>
                </span>
              </button>
            );
          })}
        </div>
      </ResponsiveDialog>

      {/* Row detail dialog / bottom sheet */}
      <ResponsiveDialog
        open={detailRow !== null}
        onOpenChange={(open) => {
          if (!open) setDetailRowKey(null);
        }}
        title={detailRow?.task.title ?? "Task details"}
        description={detailRow?.projectName}
        detent="auto"
        className="max-w-xl"
        footer={
          detailRow ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDetailRowKey(null)}
                className="min-h-11 sm:min-h-10"
              >
                Close
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onToggleComplete(detailRow.grantId, detailRow.task)}
                className="min-h-11 sm:min-h-10"
              >
                {detailRow.task.completed ? "Reopen" : "Mark complete"}
              </Button>
              {onStartFocus && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const targetGrantId = detailRow.grantId;
                    const targetTask = detailRow.task;
                    setDetailRowKey(null);
                    onStartFocus(targetGrantId, targetTask);
                  }}
                  className="min-h-11 gap-1.5 sm:min-h-10"
                >
                  <Timer className="size-4 shrink-0" aria-hidden="true" />
                  <span>Start focus</span>
                </Button>
              )}
              <Button
                type="button"
                onClick={() => {
                  const targetGrantId = detailRow.grantId;
                  const targetTask = detailRow.task;
                  setDetailRowKey(null);
                  onEdit(targetGrantId, targetTask);
                }}
                className="min-h-11 sm:min-h-10"
              >
                Edit task
              </Button>
            </>
          ) : undefined
        }
      >
        {detailRow && (
          <div className="space-y-4">
            {detailRow.parentTitle && (
              <p className="inline-flex items-start gap-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                <CornerDownRight className="my-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>Subtask of {detailRow.parentTitle}</span>
              </p>
            )}

            {detailRow.task.description && (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
                {detailRow.task.description}
              </p>
            )}

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Project</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-foreground [overflow-wrap:anywhere]">
                  <span>{detailRow.projectName}</span>
                  {detailRow.isShared && (
                    <Badge variant="secondary" size="default" radius="full">
                      Shared
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Section</dt>
                <dd className="mt-1 font-medium text-foreground [overflow-wrap:anywhere]">
                  {detailRow.sectionName ?? "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Priority</dt>
                <dd className="mt-1 inline-flex items-center gap-1.5 font-medium tabular-nums text-foreground">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      PRIORITY_DOT_STYLES[detailRow.task.priority],
                    )}
                  />
                  <span>P{detailRow.task.priority}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Estimate</dt>
                <dd className="mt-1 font-medium tabular-nums text-foreground">
                  {detailRow.task.durationMinutes !== null &&
                  detailRow.task.durationMinutes > 0
                    ? formatDurationMinutes(detailRow.task.durationMinutes)
                    : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Due date</dt>
                <dd
                  className={cn(
                    "mt-1 font-medium tabular-nums",
                    detailDue?.overdue ? "text-destructive" : "text-foreground",
                  )}
                >
                  {detailDue ? detailDue.text : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Deadline</dt>
                <dd className="mt-1 font-medium tabular-nums text-foreground">
                  {detailDeadline ?? "-"}
                </dd>
              </div>
              {detailFocusCount > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Focus sessions</dt>
                  <dd className="mt-1 font-medium tabular-nums text-foreground">
                    {detailFocusCount}
                  </dd>
                </div>
              )}
            </dl>

            {detailRow.labelNames.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Labels</p>
                <div className="flex flex-wrap gap-1.5">
                  {detailRow.labelNames.map((labelName) => (
                    <Badge
                      key={labelName}
                      variant="secondary"
                      size="default"
                      radius="full"
                      className="font-normal"
                    >
                      {labelName}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {detailPrivateUrls.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Private links</p>
                <ul className="flex flex-wrap gap-1.5" aria-label="Private links">
                  {detailPrivateUrls.map((url, idx) => (
                    <li key={`${idx}-${url}`} className="min-w-0 max-w-full">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Private link: ${url} (opens in a new tab)`}
                        className="inline-flex min-h-11 sm:min-h-9 max-w-full min-w-0 items-start gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs font-medium text-foreground transition-colors [overflow-wrap:anywhere] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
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
              </div>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
