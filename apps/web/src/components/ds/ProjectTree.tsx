"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, Folder, Hash, Inbox, Lock, Users } from "lucide-react";
import type { ProjectTreeNode } from "@todowow/shared";
import { cn } from "@/lib/utils";
import { ReactiveIcon, useIconReducedMotion } from "@/components/icons";
import { AnimatedNumber } from "./AnimatedNumber";
import { ParentTrunkStub, TreeConnectorRails } from "./TreeConnectors";

export interface ProjectTreeProps {
  nodes: ProjectTreeNode[];
  selectedId: string;
  onSelect: (projectId: string) => void;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

function ProjectRow({
  node,
  depth,
  isLast,
  ancestorHasMore,
  selectedId,
  expandedIds,
  onToggleExpand,
  onSelect,
}: {
  node: ProjectTreeNode;
  depth: number;
  isLast: boolean;
  ancestorHasMore: boolean[];
  selectedId: string;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const reduced = useIconReducedMotion();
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
    <li
      role="treeitem"
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-selected={isSelected}
      className="relative"
    >
      <div className="flex items-stretch">
        {depth > 0 && (
          <TreeConnectorRails
            ancestorHasMore={ancestorHasMore}
            isLast={isLast}
            elbowHeightClass="h-[22px]"
            slotWidthClass="w-11 sm:w-7"
          />
        )}

        <div
          className={cn(
            "relative flex min-h-11 min-w-0 flex-1 items-center rounded-lg pr-2 transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
            isSelected
              ? "bg-accent text-accent-foreground"
              : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
          )}
        >
          {hasChildren ? (
            <div className="relative flex w-11 sm:w-7 shrink-0 self-stretch items-center justify-center">
              <button
                type="button"
                aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                aria-expanded={isExpanded}
                onClick={() => onToggleExpand(node.id)}
                className="relative z-10 inline-flex size-11 sm:size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <ChevronRight
                  className={cn(
                    "size-4 transition-transform duration-150 ease-[var(--ease-out)]",
                    isExpanded && "rotate-90",
                  )}
                  aria-hidden="true"
                />
              </button>
              <ParentTrunkStub show={isExpanded} topClass="top-[32px]" />
            </div>
          ) : (
            <span className="inline-flex w-11 sm:w-7 shrink-0 items-center justify-center" aria-hidden="true">
              <span className="size-1.5 rounded-full bg-input" />
            </span>
          )}

          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg py-2 pr-1 pl-1 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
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
              <AnimatedNumber
                value={node.taskCount}
                className="min-w-4 text-right text-xs text-muted-foreground"
              />
            </span>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {hasChildren && isExpanded && (
          <motion.ul
            key="children"
            role="group"
            initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            {node.children?.map((child, idx, arr) => (
              <ProjectRow
                key={child.id}
                node={child}
                depth={depth + 1}
                isLast={idx === arr.length - 1}
                ancestorHasMore={depth === 0 ? [] : [...ancestorHasMore, !isLast]}
                selectedId={selectedId}
                expandedIds={expandedIds}
                onToggleExpand={onToggleExpand}
                onSelect={onSelect}
              />
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </li>
  );
}

/**
 * Collapsible project hierarchy with BoardUI-style curved branch connectors,
 * rolling live task counts, and 44 px phone tap targets.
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
        {nodes.map((node, idx, arr) => (
          <ProjectRow
            key={node.id}
            node={node}
            depth={0}
            isLast={idx === arr.length - 1}
            ancestorHasMore={[]}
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
