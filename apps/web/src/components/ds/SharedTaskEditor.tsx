"use client";

import { useId, type FormEvent, type KeyboardEvent } from "react";
import { AlertCircle, AlertTriangle, Loader2, Lock, Users } from "lucide-react";
import { MAX_SHARED_TITLE_LENGTH, SHARED_LINK_PATTERN, validSharedTitle } from "@todowow/shared";
import { ReactiveIcon } from "@/components/icons";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface SharedTaskEditorProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel?: () => void;
  currentTitle?: string;
  busy: boolean;
  error?: string;
}

export function SharedTaskEditor({
  value,
  onChange,
  onSave,
  onCancel,
  currentTitle,
  busy,
  error,
}: SharedTaskEditorProps) {
  const inputId = useId();
  const audienceId = useId();
  const counterId = useId();
  const linkErrorId = useId();
  const lengthErrorId = useId();
  const charsErrorId = useId();
  const requestErrorId = useId();

  const isConflict = currentTitle !== undefined;
  const isEditing = onCancel !== undefined;

  const hasLink = SHARED_LINK_PATTERN.test(value);
  const isTooLong = value.length > MAX_SHARED_TITLE_LENGTH;
  const isValid = validSharedTitle(value);
  const hasUnsupportedChars = value.trim().length > 0 && !hasLink && !isTooLong && !isValid;
  const hasValidationError = hasLink || isTooLong || hasUnsupportedChars;
  const canSave = !busy && isValid;

  const fieldLabel = isConflict || isEditing ? "Task title" : "New task";
  const saveLabel = isConflict ? "Use my version" : isEditing ? "Save changes" : "Add task";
  const cancelLabel = isConflict ? "Keep server version" : "Cancel";

  const describedBy = [
    audienceId,
    counterId,
    hasLink ? linkErrorId : null,
    isTooLong ? lengthErrorId : null,
    hasUnsupportedChars ? charsErrorId : null,
    error ? requestErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;
    onSave();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape" && !isConflict && onCancel && !busy) {
      event.preventDefault();
      onCancel();
      return;
    }

    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSave) {
        onSave();
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={busy || undefined}
      className="min-w-0 w-full space-y-3 rounded-xl border border-border bg-card p-3 text-card-foreground sm:p-4"
    >
      {isConflict && (
        <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              className="size-4 text-warning"
            />
            <Badge variant="warning-light" size="default" radius="full">
              Version conflict
            </Badge>
            <span className="text-xs text-foreground">
              Choose which title to keep.
            </span>
          </div>
          <div className="min-w-0 rounded-md border border-border bg-background px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">Current server title</p>
            <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
              {currentTitle}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          id={requestErrorId}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive dark:border-destructive/40 dark:bg-destructive/15"
        >
          <ReactiveIcon
            icon={AlertCircle}
            iconName="AlertCircle"
            serious
            static
            wrapperClassName="mt-0.5"
            className="size-4"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
        </div>
      )}

      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <label htmlFor={inputId} className="text-sm font-medium text-foreground">
            {fieldLabel}
          </label>
          {isConflict && (
            <span className="text-xs font-medium text-muted-foreground">Your version</span>
          )}
        </div>

        <Textarea
          id={inputId}
          value={value}
          rows={isConflict ? 2 : 1}
          readOnly={busy}
          aria-readonly={busy || undefined}
          aria-invalid={hasValidationError || Boolean(error) || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Write a shared task title"
          className="min-h-11 max-h-48 resize-y overflow-y-auto bg-background px-3 py-2.5 leading-relaxed [overflow-wrap:anywhere] dark:bg-background"
        />

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <p id={audienceId} className="inline-flex items-start gap-2 text-muted-foreground">
            <ReactiveIcon icon={Users} static wrapperClassName="mt-px" className="size-3.5" />
            <span>Visible to project members</span>
          </p>
          <span
            id={counterId}
            className={cn(
              "tabular-nums",
              isTooLong ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {value.length} / {MAX_SHARED_TITLE_LENGTH}
          </span>
        </div>
      </div>

      {hasLink && (
        <div
          id={linkErrorId}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-brand-accent/30 bg-accent px-3 py-2 text-xs leading-relaxed text-accent-foreground"
        >
          <ReactiveIcon
            icon={Lock}
            iconName="Lock"
            serious
            static
            wrapperClassName="mt-0.5"
            className="size-3.5"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            Links stay private. Remove any link text before saving.
          </span>
        </div>
      )}

      {isTooLong && (
        <p
          id={lengthErrorId}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive dark:border-destructive/40 dark:bg-destructive/15"
        >
          <ReactiveIcon
            icon={AlertCircle}
            iconName="AlertCircle"
            serious
            static
            wrapperClassName="mt-0.5"
            className="size-3.5"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            Shorten the title to {MAX_SHARED_TITLE_LENGTH} characters or fewer. Nothing was removed.
          </span>
        </p>
      )}

      {hasUnsupportedChars && (
        <p
          id={charsErrorId}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive dark:border-destructive/40 dark:bg-destructive/15"
        >
          <ReactiveIcon
            icon={AlertCircle}
            iconName="AlertCircle"
            serious
            static
            wrapperClassName="mt-0.5"
            className="size-3.5"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            Remove unsupported characters before saving.
          </span>
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:justify-start">
        <Button
          type="submit"
          disabled={!canSave}
          aria-busy={busy || undefined}
          className="min-h-11 w-full px-4 sm:w-auto md:min-h-9"
        >
          {busy && (
            <ReactiveIcon icon={Loader2} preset="spin-sync" syncing className="size-4" />
          )}
          <span>{busy ? "Saving" : saveLabel}</span>
        </Button>

        {onCancel && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
            className="min-h-11 w-full px-4 sm:w-auto md:min-h-9"
          >
            {cancelLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
