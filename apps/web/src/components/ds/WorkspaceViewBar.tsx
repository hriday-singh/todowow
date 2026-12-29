"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { CalendarDays, Columns3, List, SlidersHorizontal, Table2 } from "lucide-react";
import type { GroupByOption, LiveLayoutView } from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ResponsiveDialog } from "./ResponsiveDialog";

export interface WorkspaceViewBarProps {
  layout: LiveLayoutView;
  groupBy: GroupByOption;
  onLayoutChange: (layout: LiveLayoutView) => void;
  onGroupByChange: (groupBy: GroupByOption) => void;
  showGroupBy?: boolean;
  className?: string;
}

const INDICATOR_SPRING = { type: "spring" as const, stiffness: 520, damping: 42 };

const LIVE_VIEW_TABS: Array<{ id: LiveLayoutView; label: string; icon: typeof List }> = [
  { id: "list", label: "List", icon: List },
  { id: "board", label: "Board", icon: Columns3 },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "table", label: "Table", icon: Table2 },
];

const GROUP_OPTIONS: Array<{ value: GroupByOption; label: string; hint: string }> = [
  { value: "section", label: "Section", hint: "Use project sections" },
  { value: "label", label: "Domain label", hint: "Keep tasks in their projects" },
  { value: "priority", label: "Priority", hint: "Priority 1 to Priority 4" },
];

const GROUP_BADGE_LABELS: Record<GroupByOption, string> = {
  section: "Grouped by section",
  label: "Grouped by label",
  priority: "Grouped by priority",
};

/**
 * Live workspace view bar for switching between List, Board, Calendar, and Table layouts
 * and configuring non-destructive grouping via Display options.
 */
export function WorkspaceViewBar({
  layout,
  groupBy,
  onLayoutChange,
  onGroupByChange,
  showGroupBy = true,
  className,
}: WorkspaceViewBarProps) {
  const reduced = useIconReducedMotion();
  const [displayOpen, setDisplayOpen] = useState(false);

  const showGroupBadge = showGroupBy && (groupBy !== "section" || layout === "board");

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-2",
        className,
      )}
    >
      <div
        role="tablist"
        aria-label="View layout"
        className="grid w-full grid-cols-4 gap-1 rounded-lg bg-muted p-1 sm:inline-flex sm:w-auto"
      >
        {LIVE_VIEW_TABS.map((tab) => {
          const Icon = tab.icon;
          const selected = layout === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onLayoutChange(tab.id)}
              className={cn(
                "relative inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-sm px-2.5 sm:px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                selected
                  ? "text-foreground"
                  : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              )}
            >
              {selected && (
                <motion.span
                  layoutId="workspace-layout-pill"
                  transition={reduced ? { duration: 0 } : INDICATOR_SPRING}
                  className="absolute inset-0 rounded-sm border border-border bg-background"
                  aria-hidden="true"
                />
              )}
              <Icon
                className="relative z-10 hidden size-3.5 shrink-0 min-[420px]:block"
                aria-hidden="true"
              />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {showGroupBy && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {showGroupBadge && (
            <Badge
              variant="secondary"
              size="default"
              radius="full"
              className="max-w-full font-normal text-muted-foreground"
            >
              {GROUP_BADGE_LABELS[groupBy]}
            </Badge>
          )}
          <button
            type="button"
            onClick={() => setDisplayOpen(true)}
            className="inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Display</span>
          </button>
        </div>
      )}

      {showGroupBy && (
        <ResponsiveDialog
          open={displayOpen}
          onOpenChange={setDisplayOpen}
          title="Display options"
          description="Group by section, domain label, or priority without moving tasks."
          detent="auto"
          footer={
            <button
              type="button"
              onClick={() => setDisplayOpen(false)}
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-[opacity,transform] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Done
            </button>
          }
        >
          <div role="radiogroup" aria-label="Group tasks by" className="space-y-1">
            {GROUP_OPTIONS.map((opt) => {
              const checked = groupBy === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => {
                    onGroupByChange(opt.value);
                    setDisplayOpen(false);
                  }}
                  className={cn(
                    "flex min-h-11 w-full flex-col justify-center rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    checked
                      ? "bg-accent text-accent-foreground"
                      : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                  )}
                >
                  <span className="text-sm font-medium">{opt.label}</span>
                  <span className="text-xs text-muted-foreground">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </ResponsiveDialog>
      )}
    </div>
  );
}
