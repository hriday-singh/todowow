"use client";

import { useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { ReactiveIcon, useIconTriggerControl } from "@/components/icons";

export type EmptyStateVariant =
  | "inbox-clear"
  | "no-search-results"
  | "stash-clear"
  | "project-empty"
  | "invitations-empty"
  | "sync-error";

export interface EmptyStateProps {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  /** For errors: keeps the same button mounted with aria-disabled while retrying. */
  isRetry?: boolean;
  retrying?: boolean;
  errorId?: string;
  secondary?: ReactNode;
  className?: string;
}

function EmptyStateArtwork({ variant }: { variant: EmptyStateVariant }) {
  switch (variant) {
    case "inbox-clear":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="14" y="16" width="68" height="44" rx="10" className="fill-muted stroke-border" strokeWidth="1.5" />
          <path d="M14 40h19l5 7h20l5-7h19" className="stroke-border" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="48" cy="24" r="10" className="fill-accent stroke-brand-accent" strokeWidth="1.6" />
          <path d="M43.8 24.2l2.8 2.8 5.6-5.8" className="stroke-brand-accent" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M26 24h8M62 24h8" className="stroke-muted-foreground/40" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "no-search-results":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="14" y="12" width="52" height="46" rx="8" className="fill-muted stroke-border" strokeWidth="1.5" />
          <path d="M24 25h28M24 35h20M24 45h14" className="stroke-muted-foreground/40" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="62" cy="40" r="14" className="fill-background stroke-brand-accent" strokeWidth="1.8" />
          <path d="M72 50l10 10" className="stroke-brand-accent" strokeWidth="2" strokeLinecap="round" />
          <path d="M58 40h8" className="stroke-muted-foreground" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "stash-clear":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="18" y="18" width="60" height="40" rx="9" className="fill-muted stroke-border" strokeWidth="1.5" />
          <path d="M31 38l8-8a6 6 0 018.5 8.5l-2 2M65 34l-8 8a6 6 0 01-8.5-8.5l2-2" className="stroke-brand-accent" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="72" cy="20" r="6" className="fill-accent stroke-brand-accent" strokeWidth="1.4" />
          <path d="M69.5 20l1.8 1.8 3.4-3.6" className="stroke-brand-accent" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "project-empty":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="16" y="14" width="64" height="14" rx="5" className="fill-muted stroke-border" strokeWidth="1.5" />
          <circle cx="25" cy="21" r="2.5" className="fill-brand-accent" />
          <rect x="26" y="34" width="54" height="12" rx="4" className="fill-background stroke-border" strokeWidth="1.4" strokeDasharray="3 3" />
          <rect x="34" y="51" width="46" height="10" rx="4" className="fill-background stroke-border" strokeWidth="1.4" strokeDasharray="3 3" />
        </svg>
      );
    case "invitations-empty":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="14" y="18" width="68" height="40" rx="9" className="fill-muted stroke-border" strokeWidth="1.5" />
          <path d="M17 22l31 21 31-21" className="stroke-brand-accent" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="74" cy="20" r="7" className="fill-accent stroke-brand-accent" strokeWidth="1.5" />
          <path d="M71.5 20l1.8 1.8 3.4-3.6" className="stroke-brand-accent" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "sync-error":
      return (
        <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
          <rect x="16" y="18" width="64" height="38" rx="9" className="fill-muted stroke-border" strokeWidth="1.5" />
          <path d="M36 42c2-7 8-12 16-12 6 0 11 3 13 8" className="stroke-muted-foreground/60" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M32 27l32 24" className="stroke-brand-accent" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="48" cy="48" r="2" className="fill-brand-accent" />
        </svg>
      );
  }
}

export function EmptyState({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  isRetry = false,
  retrying = false,
  errorId,
  secondary,
  className,
}: EmptyStateProps) {
  const { triggerCount, triggerProps } = useIconTriggerControl({ disabled: retrying });
  const [copied, setCopied] = useState(false);

  const handleCopyErrorId = async () => {
    if (!errorId) return;
    try {
      await navigator.clipboard.writeText(errorId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role={variant === "sync-error" ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-8 text-center",
        className,
      )}
    >
      <EmptyStateArtwork variant={variant} />
      <h3 className="mt-3 text-base font-semibold tracking-tight text-foreground">
        {title}
      </h3>
      <p className="mt-1 max-w-[38ch] text-sm font-normal leading-relaxed text-muted-foreground">
        {description}
      </p>
      {errorId && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-1 text-xs font-normal text-muted-foreground">
          <span className="font-mono tabular-nums">{errorId}</span>
          <button
            type="button"
            onClick={handleCopyErrorId}
            className="min-h-11 min-w-11 sm:min-h-9 rounded px-3 font-normal text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            {copied ? "Copied" : "Copy ID"}
          </button>
        </div>
      )}
      {actionLabel && onAction && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            aria-disabled={isRetry && retrying ? true : undefined}
            onPointerEnter={triggerProps.onPointerEnter}
            onFocus={triggerProps.onFocus}
            onClick={(event) => {
              if (isRetry && retrying) return;
              triggerProps.onClick(event);
              onAction();
            }}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-normal text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isRetry && retrying && "opacity-75",
            )}
          >
            {isRetry && (
              <ReactiveIcon
                icon={RotateCcw}
                preset="spin-sync"
                syncing={retrying}
                triggerCount={triggerCount}
                className="size-4"
              />
            )}
            <span>{isRetry && retrying ? "Retrying" : actionLabel}</span>
          </button>
          {secondary}
        </div>
      )}
    </div>
  );
}
