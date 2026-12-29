"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn } from "lucide-react";
import { ReactiveIcon, useIconReducedMotion, useIconTriggerControl } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark } from "./BrandMark";

export interface SignInFormProps {
  acceptingInvite?: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

type ErrorTarget = "email" | "password" | "form" | null;

/**
 * Approved-system sign-in form for invite-only email and password access.
 * Keeps field values on failure, guards against duplicate submissions, and
 * surfaces thrown Error messages through an accessible alert region.
 */
export function SignInForm({ onSignIn, acceptingInvite = false }: SignInFormProps) {
  const reduced = useIconReducedMotion();
  const headingId = useId();
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorTarget, setErrorTarget] = useState<ErrorTarget>(null);

  const submittingRef = useRef(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const submitTrigger = useIconTriggerControl({ disabled: submitting });
  const visibilityTrigger = useIconTriggerControl({ disabled: submitting });

  const clearErrorForField = (field: "email" | "password") => {
    if (errorTarget === field || errorTarget === "form") {
      setFormError(null);
      setErrorTarget(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError("Enter your email address.");
      setErrorTarget("email");
      emailInputRef.current?.focus();
      return;
    }

    if (!BASIC_EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError("Enter a valid email address.");
      setErrorTarget("email");
      emailInputRef.current?.focus();
      return;
    }

    if (!password) {
      setFormError("Enter your password.");
      setErrorTarget("password");
      passwordInputRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setErrorTarget(null);

    try {
      await onSignIn(trimmedEmail, password);
      setPassword("");
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : "Could not sign in. Check your email and password and try again.";
      setFormError(message);
      setErrorTarget("form");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const emailInvalid = errorTarget === "email";
  const passwordInvalid = errorTarget === "password";

  return (
    <section
      aria-labelledby={headingId}
      className="w-full max-w-sm rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6"
    >
      <BrandMark />
      <h2
        id={headingId}
        className="mt-4 text-xl font-semibold tracking-tight text-foreground"
      >
        {acceptingInvite ? "Accept invitation" : "Sign in"}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {acceptingInvite ? "Enter your invited email and choose a password of 8 to 128 characters." : "Enter your email and password."}
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate
        aria-busy={submitting || undefined}
        className="mt-5 space-y-4"
      >
        <AnimatePresence initial={false}>
          {formError && (
            <motion.div
              key="sign-in-error"
              id={errorId}
              role="alert"
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive dark:border-destructive/40 dark:bg-destructive/15"
            >
              <ReactiveIcon
                icon={AlertCircle}
                iconName="AlertCircle"
                serious
                className="mt-0.5 size-4 shrink-0"
              />
              <span className="[overflow-wrap:anywhere]">{formError}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-1.5">
          <label
            htmlFor={emailId}
            className="block text-sm font-medium text-foreground"
          >
            Email
          </label>
          <Input
            ref={emailInputRef}
            id={emailId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            readOnly={submitting}
            aria-readonly={submitting || undefined}
            aria-invalid={emailInvalid || undefined}
            aria-describedby={emailInvalid && formError ? errorId : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearErrorForField("email");
            }}
            placeholder="you@example.test"
            className="h-11 px-3"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={passwordId}
            className="block text-sm font-medium text-foreground"
          >
            Password
          </label>
          <div className="relative">
            <Input
              ref={passwordInputRef}
              id={passwordId}
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={acceptingInvite ? "new-password" : "current-password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              readOnly={submitting}
              aria-readonly={submitting || undefined}
              aria-invalid={passwordInvalid || undefined}
              aria-describedby={passwordInvalid && formError ? errorId : undefined}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearErrorForField("password");
              }}
              className="h-11 pr-12 pl-3"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              disabled={submitting}
              onPointerEnter={visibilityTrigger.triggerProps.onPointerEnter}
              onFocus={visibilityTrigger.triggerProps.onFocus}
              onClick={(event) => {
                visibilityTrigger.triggerProps.onClick(event);
                setShowPassword((prev) => !prev);
              }}
              className="absolute inset-y-0 right-0 inline-flex size-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
            >
              <ReactiveIcon
                icon={showPassword ? EyeOff : Eye}
                preset="calm-scale"
                triggerCount={visibilityTrigger.triggerCount}
                className="size-4"
              />
            </button>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          aria-busy={submitting || undefined}
          onPointerEnter={submitTrigger.triggerProps.onPointerEnter}
          onFocus={submitTrigger.triggerProps.onFocus}
          onClick={submitTrigger.triggerProps.onClick}
          className="min-h-11 w-full text-sm font-medium active:scale-[0.98]"
        >
          {submitting ? (
            <>
              <ReactiveIcon
                icon={Loader2}
                preset="spin-sync"
                syncing
                className="size-4"
              />
              <span>{acceptingInvite ? "Creating account" : "Signing in"}</span>
            </>
          ) : (
            <>
              <ReactiveIcon
                icon={LogIn}
                preset="nudge-right"
                triggerCount={submitTrigger.triggerCount}
                className="size-4"
              />
              <span>{acceptingInvite ? "Create account" : "Sign in"}</span>
            </>
          )}
        </Button>
      </form>

      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <ReactiveIcon icon={Lock} iconName="Lock" static wrapperClassName="mt-px" className="size-3.5" />
        <span>Only invited accounts can sign in.</span>
      </p>
    </section>
  );
}
