"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import NumberFlow, { NumberFlowGroup, type Format } from "@number-flow/react";
import { useIconReducedMotion } from "@/components/icons";
import { cn } from "@/lib/utils";

const EMPTY_SUBSCRIBE = () => () => {};

function getSupportsNumberFlow(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof customElements !== "undefined" &&
    typeof Element !== "undefined" &&
    typeof Element.prototype.animate === "function"
  );
}

function useCanAnimateNumbers(): boolean {
  return useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    getSupportsNumberFlow,
    () => false,
  );
}

const TRANSFORM_TIMING: EffectTiming = {
  duration: 280,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
};

const SPIN_TIMING: EffectTiming = {
  duration: 280,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
};

const OPACITY_TIMING: EffectTiming = {
  duration: 180,
  easing: "ease-out",
};

function formatFallback(
  value: number,
  format?: Format,
  prefix?: string,
  suffix?: string,
): string {
  const formatted = new Intl.NumberFormat("en-US", format).format(value);
  return `${prefix ?? ""}${formatted}${suffix ?? ""}`;
}

export function AnimatedNumberGroup({ children }: { children: ReactNode }) {
  const canAnimate = useCanAnimateNumbers();
  if (!canAnimate) return <>{children}</>;
  return <NumberFlowGroup>{children}</NumberFlowGroup>;
}

export interface AnimatedNumberProps {
  value: number;
  format?: Format;
  prefix?: string;
  suffix?: string;
  trend?: -1 | 0 | 1 | ((oldValue: number, value: number) => number);
  className?: string;
}

/**
 * Shared rolling-number wrapper around `@number-flow/react`.
 * Honors OS `prefers-reduced-motion` and the showcase reduced-motion override,
 * with a crisp 280 ms ease-out curve and a clean SSR/jsdom fallback.
 */
export function AnimatedNumber({
  value,
  format,
  prefix,
  suffix,
  trend,
  className,
}: AnimatedNumberProps) {
  const canAnimate = useCanAnimateNumbers();
  const reducedMotion = useIconReducedMotion();

  if (!canAnimate) {
    return (
      <span className={cn("tabular-nums", className)}>
        {formatFallback(value, format, prefix, suffix)}
      </span>
    );
  }

  return (
    <NumberFlow
      value={value}
      format={format}
      prefix={prefix}
      suffix={suffix}
      trend={trend}
      animated={!reducedMotion}
      respectMotionPreference
      transformTiming={TRANSFORM_TIMING}
      spinTiming={SPIN_TIMING}
      opacityTiming={OPACITY_TIMING}
      className={cn("tabular-nums", className)}
    />
  );
}

export interface AnimatedClockProps {
  totalSeconds: number;
  className?: string;
}

/**
 * Rolling MM:SS or HH:MM:SS clock built on `AnimatedNumberGroup`.
 */
export function AnimatedClock({ totalSeconds, className }: AnimatedClockProps) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const twoDigits: Format = {
    minimumIntegerDigits: 2,
    useGrouping: false,
  };

  return (
    <AnimatedNumberGroup>
      <span className={cn("inline-flex items-baseline tabular-nums", className)}>
        {hours > 0 && (
          <>
            <AnimatedNumber value={hours} format={twoDigits} />
            <span aria-hidden="true">:</span>
          </>
        )}
        <AnimatedNumber value={minutes} format={twoDigits} />
        <span aria-hidden="true">:</span>
        <AnimatedNumber value={seconds} format={twoDigits} />
      </span>
    </AnimatedNumberGroup>
  );
}

export interface AnimatedDurationProps {
  minutes: number;
  className?: string;
}

/**
 * Rolling compact duration label (for example `3h 30m`, `45m`, or `0m`).
 */
export function AnimatedDuration({ minutes, className }: AnimatedDurationProps) {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;

  return (
    <AnimatedNumberGroup>
      <span className={cn("inline whitespace-nowrap tabular-nums", className)}>
        {hours > 0 && (
          <>
            <AnimatedNumber value={hours} />h
          </>
        )}
        {hours > 0 && rest > 0 && " "}
        {(rest > 0 || hours === 0) && (
          <>
            <AnimatedNumber value={rest} />m
          </>
        )}
      </span>
    </AnimatedNumberGroup>
  );
}
