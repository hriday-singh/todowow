"use client";

import { useState } from "react";
import { ChevronRight, Folder, Hash, Inbox, Lock, Users } from "lucide-react";
import type { ProjectTreeNode } from "@todowow/shared";
import { cn } from "@/lib/utils";
import { ReactiveIcon } from "@/components/icons";

export interface ProjectTreeProps {
  nodes: ProjectTreeNode[];
  selectedId: string;
  onSelect: (projectId: string) => void;
  className?: string;
}

function ProjectRow({
  node,
  depth,
  selectedId,
  expandedIds,
  onToggleExpand,
  onSelect,
}: {
  node: ProjectTreeNode;
  depth: number;
  selectedId: string;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const isExpanded = expandedIds.has(node.id);
  const isSelected = selectedId === node.id;

  const NodeIcon =
    node.id === "inbox"
      ? Inbox
      : node.kind === "folder"
        ? Folder
        : Hash;

  return (
    <li role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-selected={isSelected}>
      <div
        style={{ paddingLeft: `${Math.min(depth, 3) * 12}px` }}
        className={cn(
          "flex min-h-11 items-center gap-1 rounded-lg pr-2 transition-colors",
          isSelected
            ? "bg-accent text-accent-foreground"
            : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
        )}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
            aria-expanded={isExpanded}
            onClick={() => onToggleExpand(node.id)}
            className="inline-flex size-11 sm:size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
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
          <span className="inline-flex size-11 sm:size-8 shrink-0 items-center justify-center" aria-hidden="true">
            <span className="size-1.5 rounded-full bg-border" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect(node.id)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg py-2 pr-1 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
        >
          <span className="flex min-w-0 items-center gap-2">
            <ReactiveIcon
              icon={NodeIcon}
              static
              className={cn(
                "size-4 shrink-0",
                isSelected ? "text-brand-accent" : "text-muted-foreground",
              )}
            />
            <span className={cn("truncate text-sm", isSelected ? "font-semibold" : "font-medium")}>
              {node.name}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {node.visibility === "restricted" && (
              <span title="Restricted access" className="text-muted-foreground">
                <Lock className="size-3.5" aria-label="Restricted" />
              </span>
            )}
            {node.visibility === "team" && (
              <span title="Team visible" className="text-muted-foreground">
                <Users className="size-3.5" aria-label="Team visible" />
              </span>
            )}
            <span className="min-w-5 text-right text-xs tabular-nums text-muted-foreground">
              {node.taskCount}
            </span>
          </span>
        </button>
      </div>
      {hasChildren && isExpanded && (
        <ul role="group" className="mt-0.5 space-y-0.5">
          {node.children?.map((child) => (
            <ProjectRow
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Collapsible project hierarchy with 44 px tap targets and clear personal,
 * restricted, and team-visible indicators.
 */
export function ProjectTree({ nodes, selectedId, onSelect, className }: ProjectTreeProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(["personal-ops", "team-folder"]),
  );

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <nav aria-label="Projects" className={cn("rounded-xl border border-border bg-sidebar p-2", className)}>
      <ul role="tree" className="space-y-0.5">
        {nodes.map((node) => (
          <ProjectRow
            key={node.id}
            node={node}
            depth={0}
            selectedId={selectedId}
            expandedIds={expandedIds}
            onToggleExpand={toggleExpand}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </nav>
  );
}
