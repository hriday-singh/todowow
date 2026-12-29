"use client";

import { cn } from "@/lib/utils";

export interface TreeConnectorRailsProps {
  /** For each ancestor level (0..depth-2), true keeps its vertical trunk line running down. */
  ancestorHasMore: boolean[];
  /** True when this node is the last child of its immediate parent (draws rounded L elbow). */
  isLast: boolean;
  /** Height from top of the row to the vertical center of the row icon/checkbox. */
  elbowHeightClass?: string;
  /** Width of each rail column (aligned to the parent chevron center). */
  slotWidthClass?: string;
  className?: string;
}

/**
 * BoardUI-style ancestor trunk rails and smooth curved L-shaped branch elbows (`|-` and `|_`).
 * Rendered in a dedicated left rail column so horizontal dividers never break vertical guides.
 */
export function TreeConnectorRails({
  ancestorHasMore,
  isLast,
  elbowHeightClass = "h-[22px]",
  slotWidthClass = "w-7 sm:w-6",
  className,
}: TreeConnectorRailsProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex shrink-0 self-stretch pointer-events-none", className)}
    >
      {ancestorHasMore.map((hasMore, idx) => (
        <span key={idx} className={cn("relative shrink-0 self-stretch", slotWidthClass)}>
          {hasMore && (
            <span className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-input" />
          )}
        </span>
      ))}
      <span className={cn("relative shrink-0 self-stretch", slotWidthClass)}>
        {/* Rounded L elbow connecting from top trunk to this child row */}
        <span
          className={cn(
            "absolute top-0 left-1/2 w-1/2 -translate-x-[0.75px] rounded-bl-[6px] border-b-[1.5px] border-l-[1.5px] border-input",
            elbowHeightClass,
          )}
        />
        {/* Continuing trunk line below when siblings follow */}
        {!isLast && (
          <span className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-input" />
        )}
      </span>
    </span>
  );
}

/**
 * Vertical stub directly beneath an expanded parent chevron so the line flows unbroken
 * from the parent node into its first child row.
 */
export function ParentTrunkStub({
  show,
  topClass = "top-[34px]",
  className,
}: {
  show: boolean;
  topClass?: string;
  className?: string;
}) {
  if (!show) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute bottom-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-input",
        topClass,
        className,
      )}
    />
  );
}
