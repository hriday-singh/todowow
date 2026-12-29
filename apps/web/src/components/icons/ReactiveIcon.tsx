"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ComponentType,
  type FocusEventHandler,
  type HTMLAttributes,
  type MouseEventHandler,
  type PointerEventHandler,
  type ReactNode,
} from "react";
import { motion, useReducedMotion, type TargetAndTransition } from "motion/react";
import { cn } from "@/lib/utils";
import {
  getIconMotionVariant,
  isSeriousIconName,
  REST_VARIANT,
  type IconMotionPreset,
} from "./presets";

export type IconGlyphComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
  strokeWidth?: number;
}>;

const ReducedMotionOverrideContext = createContext<boolean | undefined>(undefined);

/** Allows the showcase (or tests) to preview reduced motion without changing OS settings. */
export function ReducedMotionPreferenceProvider({
  reduced,
  children,
}: {
  reduced: boolean | undefined;
  children: ReactNode;
}) {
  return (
    <ReducedMotionOverrideContext.Provider value={reduced}>
      {children}
    </ReducedMotionOverrideContext.Provider>
  );
}

export function useIconReducedMotion(override?: boolean): boolean {
  const ctxOverride = useContext(ReducedMotionOverrideContext);
  const osReduced = useReducedMotion() ?? false;
  return override ?? ctxOverride ?? osReduced;
}

export interface IconTriggerContextValue {
  triggerCount: number;
  reducedMotion: boolean;
  trigger: () => void;
}

const IconTriggerContext = createContext<IconTriggerContextValue | null>(null);

export function useIconTrigger(): IconTriggerContextValue | null {
  return useContext(IconTriggerContext);
}

export interface UseIconTriggerControlOptions {
  reducedMotion?: boolean;
  disabled?: boolean;
  onTrigger?: () => void;
}

export interface IconTriggerBindings {
  onPointerEnter: PointerEventHandler<HTMLElement>;
  onFocus: FocusEventHandler<HTMLElement>;
  onClick: MouseEventHandler<HTMLElement>;
}

/**
 * Owns hover (mouse pointer only), keyboard focus, and tap triggers
 * for any nested `<ReactiveIcon>`.
 */
export function useIconTriggerControl({
  reducedMotion: reducedMotionOverride,
  disabled = false,
  onTrigger,
}: UseIconTriggerControlOptions = {}) {
  const reducedMotion = useIconReducedMotion(reducedMotionOverride);
  const [triggerCount, setTriggerCount] = useState(0);

  const trigger = useCallback(() => {
    if (disabled || reducedMotion) return;
    setTriggerCount((count) => count + 1);
    onTrigger?.();
  }, [disabled, reducedMotion, onTrigger]);

  const onPointerEnter = useCallback<PointerEventHandler<HTMLElement>>(
    (event) => {
      if (event.pointerType === "mouse") {
        trigger();
      }
    },
    [trigger],
  );

  const onFocus = useCallback<FocusEventHandler<HTMLElement>>(() => {
    trigger();
  }, [trigger]);

  const onClick = useCallback<MouseEventHandler<HTMLElement>>(() => {
    trigger();
  }, [trigger]);

  return {
    triggerCount,
    reducedMotion,
    trigger,
    triggerProps: {
      onPointerEnter,
      onFocus,
      onClick,
    } satisfies IconTriggerBindings,
  };
}

export function IconTriggerProvider({
  triggerCount,
  reducedMotion: reducedMotionOverride,
  trigger = () => {},
  children,
}: {
  triggerCount: number;
  reducedMotion?: boolean;
  trigger?: () => void;
  children: ReactNode;
}) {
  const reducedMotion = useIconReducedMotion(reducedMotionOverride);
  return (
    <IconTriggerContext.Provider value={{ triggerCount, reducedMotion, trigger }}>
      {children}
    </IconTriggerContext.Provider>
  );
}

export interface IconTriggerProps extends HTMLAttributes<HTMLSpanElement> {
  disabled?: boolean;
  reducedMotion?: boolean;
  onTrigger?: () => void;
  children: ReactNode;
}

export function IconTrigger({
  disabled = false,
  reducedMotion: reducedMotionOverride,
  onTrigger,
  onPointerEnter,
  onFocus,
  onClick,
  className,
  children,
  ...rest
}: IconTriggerProps) {
  const { triggerCount, reducedMotion, trigger, triggerProps } =
    useIconTriggerControl({
      reducedMotion: reducedMotionOverride,
      disabled,
      onTrigger,
    });

  return (
    <IconTriggerProvider
      triggerCount={triggerCount}
      reducedMotion={reducedMotion}
      trigger={trigger}
    >
      <span
        {...rest}
        className={cn("inline-flex items-center", className)}
        onPointerEnter={(event) => {
          triggerProps.onPointerEnter(event);
          onPointerEnter?.(event);
        }}
        onFocus={(event) => {
          triggerProps.onFocus(event);
          onFocus?.(event);
        }}
        onClick={(event) => {
          triggerProps.onClick(event);
          onClick?.(event);
        }}
      >
        {children}
      </span>
    </IconTriggerProvider>
  );
}

export interface ReactiveIconProps {
  icon: IconGlyphComponent;
  altIcon?: IconGlyphComponent;
  iconName?: string;
  preset?: IconMotionPreset;
  serious?: boolean;
  toggled?: boolean;
  syncing?: boolean;
  /** Keep completely still in dense tables, lists, and body text. */
  static?: boolean;
  triggerCount?: number;
  reducedMotion?: boolean;
  strokeWidth?: number;
  className?: string;
  wrapperClassName?: string;
}

/**
 * Shared reactive icon wrapper modelled on KRi8R OS.
 * Plays one short transform/opacity motion (150 to 300 ms) when the parent control is
 * hovered with a mouse, focused by keyboard, or tapped. Destructive, warning, and
 * security icons stay calm. Only an active syncing state may loop.
 */
export function ReactiveIcon({
  icon: BaseIcon,
  altIcon: AltIcon,
  iconName,
  preset = "calm-scale",
  serious = false,
  toggled = false,
  syncing = false,
  static: isStatic = false,
  triggerCount: explicitTriggerCount,
  reducedMotion: explicitReducedMotion,
  strokeWidth = 1.75,
  className,
  wrapperClassName,
}: ReactiveIconProps) {
  const ctx = useIconTrigger();
  const osReduced = useIconReducedMotion(explicitReducedMotion);
  const resolvedReduced = explicitReducedMotion ?? ctx?.reducedMotion ?? osReduced;
  const externalCount = explicitTriggerCount ?? ctx?.triggerCount ?? 0;

  const [stateFlipCount, setStateFlipCount] = useState(0);
  const [prevToggled, setPrevToggled] = useState(toggled);
  if (prevToggled !== toggled) {
    setPrevToggled(toggled);
    if (!resolvedReduced && !isStatic) {
      setStateFlipCount((count) => count + 1);
    }
  }

  const DisplayIcon = toggled && AltIcon ? AltIcon : BaseIcon;
  const resolvedSerious = serious || isSeriousIconName(iconName);
  const isFlip = preset === "flip-half";
  const pulseKey = externalCount + stateFlipCount;
  const isActiveSync = preset === "spin-sync" && syncing && !isStatic;

  const glyphClassName = cn("size-4 shrink-0", className);

  if (isStatic) {
    return (
      <span
        data-icon-preset={preset}
        data-icon-static="true"
        data-icon-serious={resolvedSerious ? "true" : undefined}
        style={isFlip && toggled ? { transform: "rotate(180deg)" } : undefined}
        className={cn("inline-flex shrink-0 items-center justify-center", wrapperClassName)}
      >
        <DisplayIcon className={glyphClassName} aria-hidden strokeWidth={strokeWidth} />
      </span>
    );
  }

  const animateTarget: TargetAndTransition = resolvedReduced
    ? isFlip
      ? { rotate: toggled ? 180 : 0, transition: { duration: 0 } }
      : { ...REST_VARIANT, transition: { duration: 0 } }
    : isActiveSync
      ? getIconMotionVariant("spin-sync", {
          serious: resolvedSerious,
          toggled,
          syncing: true,
        })
      : pulseKey === 0
        ? isFlip
          ? { rotate: toggled ? 180 : 0 }
          : REST_VARIANT
        : getIconMotionVariant(preset, {
            serious: resolvedSerious,
            toggled,
            syncing: false,
          });

  return (
    <motion.span
      key={resolvedReduced || isFlip || isActiveSync ? "steady" : `pulse-${pulseKey}`}
      data-icon-preset={preset}
      data-icon-serious={resolvedSerious ? "true" : undefined}
      animate={animateTarget}
      className={cn("inline-flex shrink-0 items-center justify-center", wrapperClassName)}
    >
      <DisplayIcon className={glyphClassName} aria-hidden strokeWidth={strokeWidth} />
    </motion.span>
  );
}
