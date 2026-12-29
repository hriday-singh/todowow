import type { TargetAndTransition } from "motion/react";

export type IconMotionPreset =
  | "nudge-up"
  | "nudge-right"
  | "nudge-left"
  | "nudge-down"
  | "scale-pop"
  | "calm-scale"
  | "rotate-gear"
  | "rotate-once"
  | "spin-sync"
  | "wiggle"
  | "bell-ring"
  | "flip-half";

/**
 * Destructive, warning, and security icons stay calm with zero bounce.
 */
export const SERIOUS_ICON_NAMES: ReadonlySet<string> = new Set([
  "Trash2",
  "AlertTriangle",
  "AlertOctagon",
  "ShieldCheck",
  "ShieldAlert",
  "Lock",
  "LockKeyhole",
  "LogOut",
  "Ban",
]);

export function isSeriousIconName(name?: string): boolean {
  return Boolean(name && SERIOUS_ICON_NAMES.has(name));
}

export const REST_VARIANT: TargetAndTransition = {
  x: 0,
  y: 0,
  rotate: 0,
  scale: 1,
  opacity: 1,
};

export interface IconMotionVariantOptions {
  serious?: boolean;
  toggled?: boolean;
  syncing?: boolean;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

/**
 * One-shot 150 to 300 ms transform/opacity micro-motion presets.
 * Only `spin-sync` loops, and only when `syncing` is true.
 */
export function getIconMotionVariant(
  preset: IconMotionPreset,
  opts: IconMotionVariantOptions = {},
): TargetAndTransition {
  const { serious = false, toggled = false, syncing = false } = opts;

  if (serious) {
    return {
      scale: [1, 0.95, 1],
      transition: { duration: 0.18, ease: EASE_OUT },
    };
  }

  switch (preset) {
    case "nudge-up":
      return { y: [0, -3, 0], transition: { duration: 0.22, ease: EASE_OUT } };
    case "nudge-right":
      return { x: [0, 3, 0], transition: { duration: 0.22, ease: EASE_OUT } };
    case "nudge-left":
      return { x: [0, -3, 0], transition: { duration: 0.22, ease: EASE_OUT } };
    case "nudge-down":
      return { y: [0, 3, 0], transition: { duration: 0.22, ease: EASE_OUT } };
    case "scale-pop":
      return { scale: [1, 1.15, 1], transition: { duration: 0.22, ease: EASE_OUT } };
    case "calm-scale":
      return { scale: [1, 0.95, 1], transition: { duration: 0.18, ease: EASE_OUT } };
    case "rotate-gear":
      return { rotate: [0, 45, 0], transition: { duration: 0.28, ease: EASE_OUT } };
    case "rotate-once":
      return { rotate: [0, 180], transition: { duration: 0.26, ease: EASE_OUT } };
    case "spin-sync":
      return syncing
        ? {
            rotate: [0, 360],
            transition: { duration: 0.9, ease: "linear", repeat: Infinity },
          }
        : { rotate: [0, 360], transition: { duration: 0.28, ease: EASE_OUT } };
    case "wiggle":
      return {
        rotate: [0, -9, 9, -4, 0],
        transition: { duration: 0.26, ease: EASE_OUT },
      };
    case "bell-ring":
      return {
        rotate: [0, -14, 14, -7, 3, 0],
        transition: { duration: 0.3, ease: EASE_OUT },
      };
    case "flip-half":
      return {
        rotate: toggled ? 180 : 0,
        transition: { duration: 0.2, ease: EASE_OUT },
      };
  }
}
