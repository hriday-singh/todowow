import { cn } from "@/lib/utils";

export interface BrandMarkProps {
  className?: string;
  compact?: boolean;
}

/**
 * Plain TodoWow wordmark with a small minimal checkmark mark and no colored tile.
 */
export function BrandMark({ className, compact = false }: BrandMarkProps) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2 select-none", className)}>
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
        className="size-5 shrink-0 text-brand-accent"
      >
        <circle
          cx="10"
          cy="10"
          r="8"
          stroke="currentColor"
          strokeWidth="1.9"
        />
        <path
          d="M6.4 10.3L8.85 12.75L13.8 7.6"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="whitespace-nowrap text-base font-semibold tracking-tight text-foreground">
          TodoWow
        </span>
      )}
    </span>
  );
}
