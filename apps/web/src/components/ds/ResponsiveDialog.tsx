"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  animate,
  motion,
  useDragControls,
  useMotionValue,
} from "motion/react";
import { Check, ChevronDown, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";

export interface ResponsiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  trigger?: ReactNode;
  children?: ReactNode;
  /**
   * Place cancel first and primary second. Desktop renders a right-aligned row;
   * phones stack full-width with primary on top (flex-col-reverse).
   */
  footer?: ReactNode;
  mode?: "auto" | "sheet" | "dialog";
  nonDismissible?: boolean;
  detent?: "auto" | "full" | "content";
  className?: string;
  titleClassName?: string;
}

const HALF_RATIO = 0.5;
const TALL_RATIO = 0.6;
const FULL_RATIO = 0.88;
const DRAWER_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

/**
 * Shared dialog (desktop) and bottom sheet (phone), modelled on KRi8R OS.
 * Desktop uses a centered opaque modal with reserved close-button space (`pr-12`).
 * Phone (< 768 px) uses an opaque bottom sheet with grab handle, 44 px close button,
 * 1:1 drag dismissal, detent sizing, Back button handling, and safe-area padding.
 */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
  footer,
  mode = "auto",
  nonDismissible = false,
  detent = "auto",
  className,
  titleClassName,
}: ResponsiveDialogProps) {
  const isMobile = useIsMobile();
  const asSheet = mode === "sheet" || (mode === "auto" && isMobile);
  const reduce = useIconReducedMotion();
  const sheetId = useId();
  const dragControls = useDragControls();
  const y = useMotionValue(0);
  const height = useMotionValue<number | "auto">("auto");
  const [full, setFull] = useState(false);
  const [tall, setTall] = useState(false);
  const expandable = asSheet && detent === "auto" && tall;

  const panelRefObj = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const bodyTouchRef = useRef<{
    y: number;
    time: number;
    atTop: boolean;
    ignore: boolean;
  } | null>(null);
  const pushedRef = useRef(false);
  const closingFromPopRef = useRef(false);
  const pendingBackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const nonDismissibleRef = useRef(nonDismissible);

  useLayoutEffect(() => {
    onOpenChangeRef.current = onOpenChange;
    nonDismissibleRef.current = nonDismissible;
  }, [onOpenChange, nonDismissible]);

  useEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) {
      triggerRef.current = document.activeElement;
    }
  }, [open]);

  const blurActiveInput = useCallback(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (
      panelRefObj.current?.contains(active) ||
      active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT"
    ) {
      active.blur();
    }
  }, []);

  const closeWithRestore = useCallback(
    (next: boolean) => {
      if (nonDismissibleRef.current && !next) return;
      if (!next) blurActiveInput();
      onOpenChangeRef.current(next);
      if (!next) {
        requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      }
    },
    [blurActiveInput],
  );

  // Mobile Back button closes the sheet before leaving the route.
  useEffect(() => {
    if (!asSheet || !open) return;
    if (pendingBackRef.current) {
      clearTimeout(pendingBackRef.current);
      pendingBackRef.current = null;
    }

    const currentState = window.history.state as Record<string, unknown> | null;
    if (!pushedRef.current && currentState?.dsSheet !== sheetId) {
      window.history.pushState({ ...(currentState ?? {}), dsSheet: sheetId }, "");
      pushedRef.current = true;
    } else if (currentState?.dsSheet === sheetId) {
      pushedRef.current = true;
    }

    const handlePopState = (event: PopStateEvent) => {
      if (!pushedRef.current) return;
      const nextState = event.state as { dsSheet?: string } | null;
      if (nextState?.dsSheet === sheetId) return;
      if (nonDismissibleRef.current) {
        window.history.pushState({ ...(nextState ?? {}), dsSheet: sheetId }, "");
        return;
      }
      pushedRef.current = false;
      closingFromPopRef.current = true;
      blurActiveInput();
      onOpenChangeRef.current(false);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      blurActiveInput();
      if (closingFromPopRef.current) {
        closingFromPopRef.current = false;
        return;
      }
      if (pushedRef.current) {
        pendingBackRef.current = setTimeout(() => {
          pendingBackRef.current = null;
          if (!pushedRef.current) return;
          const activeState = window.history.state as { dsSheet?: string } | null;
          if (activeState?.dsSheet === sheetId) {
            pushedRef.current = false;
            window.history.back();
          }
        }, 0);
      }
    };
  }, [asSheet, open, sheetId, blurActiveInput]);

  useLayoutEffect(() => {
    if (open) y.set(0);
  }, [open, y]);

  const setPanelNode = useCallback(
    (node: HTMLDivElement | null) => {
      panelRefObj.current = node;
      setFull(false);
      if (!node) {
        height.set("auto");
        setTall(false);
        return;
      }
      const isTall =
        asSheet && detent === "auto" && node.offsetHeight > window.innerHeight * TALL_RATIO;
      setTall(isTall);
      if (isTall) {
        height.set(window.innerHeight * HALF_RATIO);
      }
    },
    [asSheet, detent, height],
  );

  const growTo = useCallback(
    (toFull: boolean) => {
      setFull(toFull);
      const target = window.innerHeight * (toFull ? FULL_RATIO : HALF_RATIO);
      if (reduce) {
        height.set(target);
      } else {
        animate(height, target, { type: "spring", stiffness: 420, damping: 42 });
      }
    },
    [height, reduce],
  );

  const handleBodyTouchStart = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      if (!asSheet || nonDismissible || event.touches.length !== 1) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const ignore = Boolean(
        target?.closest('input[type="range"], [role="slider"], textarea, [data-no-sheet-swipe]'),
      );
      bodyTouchRef.current = {
        y: event.touches[0].clientY,
        time: Date.now(),
        atTop: (bodyRef.current?.scrollTop ?? 0) <= 2,
        ignore,
      };
    },
    [asSheet, nonDismissible],
  );

  const handleBodyTouchMove = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      const start = bodyTouchRef.current;
      if (!start || start.ignore || event.touches.length !== 1) return;
      const dy = event.touches[0].clientY - start.y;
      if (dy <= 0) return;
      if (!start.atTop || (bodyRef.current?.scrollTop ?? 0) > 2) return;
      y.set(Math.min(dy * 0.5, 160));
    },
    [y],
  );

  const handleBodyTouchEnd = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      const start = bodyTouchRef.current;
      bodyTouchRef.current = null;
      if (!start || start.ignore || event.changedTouches.length !== 1) return;
      const dy = event.changedTouches[0].clientY - start.y;
      const dt = Math.max(16, Date.now() - start.time);
      const velocity = dy / dt;
      const panelHeight = panelRefObj.current?.offsetHeight ?? 400;
      const dismissSwipe = dy > Math.min(80, panelHeight * 0.2) || (dy > 40 && velocity > 0.4);

      if (start.atTop && dismissSwipe) {
        if (expandable && full && dy < panelHeight * 0.55 && velocity <= 0.5) {
          y.set(0);
          growTo(false);
          return;
        }
        if (!reduce) {
          animate(y, panelHeight, { type: "tween", duration: 0.18, ease: DRAWER_EASE });
        }
        closeWithRestore(false);
        return;
      }
      if (y.get() > 0) {
        animate(y, 0, { type: "spring", stiffness: 520, damping: 42 });
      }
    },
    [closeWithRestore, expandable, full, growTo, reduce, y],
  );

  const renderedTrigger = trigger ? (
    <DialogPrimitive.Trigger render={<span className="inline-flex" />}>
      {trigger}
    </DialogPrimitive.Trigger>
  ) : null;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => closeWithRestore(next)}
      disablePointerDismissal={nonDismissible}
    >
      {renderedTrigger}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-slot="responsive-dialog-backdrop"
          className={cn(
            "fixed inset-0 z-50 bg-black/35 dark:bg-black/70 supports-backdrop-filter:backdrop-blur-[2px]",
            !reduce && "transition-opacity duration-200 ease-[var(--ease-out)] data-starting-style:opacity-0 data-ending-style:opacity-0",
          )}
        />
        {!asSheet ? (
          <DialogPrimitive.Popup
            data-slot="responsive-dialog-desktop"
            data-mode="dialog"
            ref={setPanelNode}
            className={cn(
              "fixed top-1/2 left-1/2 z-50 flex max-h-[88dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              !reduce &&
                "transition-[transform,opacity] duration-200 ease-[var(--ease-out)] data-starting-style:scale-[0.96] data-starting-style:opacity-0 data-ending-style:scale-[0.96] data-ending-style:opacity-0",
              className,
            )}
          >
            <div className={cn("relative shrink-0 px-5 pt-5 pb-3", !nonDismissible && "pr-14")}>
              <DialogPrimitive.Title
                className={cn("text-lg font-semibold leading-snug tracking-tight text-foreground", titleClassName)}
              >
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              )}
              {!nonDismissible && (
                <DialogPrimitive.Close
                  aria-label="Close"
                  className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="size-4" aria-hidden="true" />
                </DialogPrimitive.Close>
              )}
            </div>
            <div className="ds-fade-y min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-1">
              {children}
            </div>
            {footer && (
              <div className="mx-5 flex shrink-0 flex-col-reverse gap-2 border-t border-border py-3.5 sm:flex-row sm:justify-end">
                {footer}
              </div>
            )}
          </DialogPrimitive.Popup>
        ) : (
          <DialogPrimitive.Popup
            data-slot="responsive-dialog-sheet"
            data-mode="sheet"
            className="fixed inset-x-0 bottom-0 z-50 flex justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-events-none"
          >
            <motion.div
              ref={setPanelNode}
              initial={reduce ? false : { y: "100%" }}
              animate={{ y: 0 }}
              exit={reduce ? undefined : { y: "100%" }}
              transition={reduce ? { duration: 0 } : { duration: 0.28, ease: DRAWER_EASE }}
              drag={reduce || nonDismissible ? false : "y"}
              dragControls={dragControls}
              dragListener={false}
              style={expandable ? { y, height } : { y }}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: expandable && !full ? 0.25 : 0.08, bottom: 1 }}
              dragTransition={{ bounceStiffness: 600, bounceDamping: 40 }}
              onDragEnd={(_, info) => {
                const panelHeight = panelRefObj.current?.offsetHeight ?? 400;
                if (expandable && !full && (info.offset.y < -40 || info.velocity.y < -400)) {
                  growTo(true);
                  return;
                }
                if (
                  expandable &&
                  full &&
                  (info.offset.y > 60 || info.velocity.y > 400) &&
                  info.offset.y < panelHeight * 0.6
                ) {
                  growTo(false);
                  return;
                }
                const past = info.offset.y > Math.max(72, panelHeight / 4) || info.velocity.y > 450;
                if (past) {
                  animate(y, panelHeight, { type: "tween", duration: 0.18, ease: DRAWER_EASE });
                  closeWithRestore(false);
                }
              }}
              className={cn(
                "pointer-events-auto flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-2xl border-t border-border bg-card text-card-foreground shadow-2xl",
                detent === "full" && "h-[88dvh]",
                className,
              )}
            >
              {/* Handle and title drag zone */}
              <div
                onPointerDown={(event) => dragControls.start(event)}
                className="relative shrink-0 cursor-grab touch-none px-5 pt-2 pb-3 active:cursor-grabbing"
              >
                <span
                  aria-hidden="true"
                  className="mx-auto mb-3 block h-1.5 w-10 rounded-full bg-border"
                />
                <div className={cn("space-y-1", !nonDismissible && "pr-12")}>
                  <DialogPrimitive.Title
                    className={cn("text-lg font-semibold leading-snug tracking-tight text-foreground", titleClassName)}
                  >
                    {title}
                  </DialogPrimitive.Title>
                  {description && (
                    <DialogPrimitive.Description className="text-sm text-muted-foreground">
                      {description}
                    </DialogPrimitive.Description>
                  )}
                </div>
                {!nonDismissible && (
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="absolute top-3 right-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </DialogPrimitive.Close>
                )}
              </div>
              <div
                ref={bodyRef}
                onTouchStart={handleBodyTouchStart}
                onTouchMove={handleBodyTouchMove}
                onTouchEnd={handleBodyTouchEnd}
                onScrollCapture={
                  expandable && !full
                    ? (event) => {
                        if (event.target instanceof HTMLElement && event.target.scrollTop > 4) {
                          growTo(true);
                        }
                      }
                    : undefined
                }
                className="ds-fade-y min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-1"
              >
                {children}
              </div>
              {footer ? (
                <div className="ds-safe-bottom flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-card px-5 pt-3 [&>*]:min-h-11 [&>*]:w-full">
                  {footer}
                </div>
              ) : (
                <div className="h-[env(safe-area-inset-bottom,0px)] shrink-0" />
              )}
            </motion.div>
          </DialogPrimitive.Popup>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export interface AdaptiveSelectOption {
  value: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface AdaptiveSelectProps {
  id: string;
  title: string;
  value: string;
  onChange: (value: string) => void;
  options: AdaptiveSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

/**
 * Replaces native `<select>`. Desktop renders a Base UI Popover listbox;
 * phones open a `ResponsiveDialog` bottom sheet with 44 px radio rows.
 */
export function AdaptiveSelect({
  id,
  title,
  value,
  onChange,
  options,
  placeholder = "Choose option",
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: AdaptiveSelectProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const current = options.find((opt) => opt.value === value);

  const triggerInner = (
    <>
      <span className="flex min-w-0 items-center gap-2 truncate">
        {current?.icon}
        <span className={cn("truncate", !current && "text-muted-foreground")}>
          {current ? current.label : placeholder}
        </span>
      </span>
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  );

  const optionList = (
    <div role="radiogroup" aria-label={title} className="space-y-0.5">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={opt.disabled}
            onClick={() => {
              onChange(opt.value);
              setOpen(false);
            }}
            className={cn(
              "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50",
              selected
                ? "bg-accent font-medium text-accent-foreground"
                : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
            )}
          >
            {opt.icon && <span className="shrink-0">{opt.icon}</span>}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{opt.label}</span>
              {opt.hint && (
                <span className="text-xs font-normal text-muted-foreground">
                  {opt.hint}
                </span>
              )}
            </span>
            {selected && <Check className="size-4 shrink-0 text-brand-accent" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );

  if (isMobile) {
    return (
      <>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? title}
          onClick={() => setOpen(true)}
          className={cn(
            "inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
            className,
          )}
        >
          {triggerInner}
        </button>
        <ResponsiveDialog open={open} onOpenChange={setOpen} mode="sheet" title={title}>
          {optionList}
        </ResponsiveDialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel ?? title}
        className={cn(
          "inline-flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
          className,
        )}
      >
        {triggerInner}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1.5">
        {optionList}
      </PopoverContent>
    </Popover>
  );
}
