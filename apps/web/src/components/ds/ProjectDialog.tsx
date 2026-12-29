"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Lock, Users } from "lucide-react";
import {
  LABEL_COLORS,
  MAX_DESCRIPTION_LENGTH,
  MAX_LABEL_NAME_LENGTH,
  MAX_PROJECT_NAME_LENGTH,
  MAX_SECTION_NAME_LENGTH,
  SHARED_LINK_PATTERN,
  validDescription,
  validPlainName,
  type LabelColor,
  type WorkspaceProjectGrant,
  type WorkspaceSection,
} from "@todowow/shared";
import { ReactiveIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";

type ProjectDialogMode =
  | {
      kind: "project-create";
      parentOptions: Array<{ value: string; label: string }>;
      onSubmit: (input: {
        name: string;
        parentId: string | null;
        description: string;
      }) => void | Promise<void>;
    }
  | {
      kind: "project-edit";
      project: WorkspaceProjectGrant;
      parentOptions: Array<{ value: string; label: string }>;
      onSubmit: (input: {
        name: string;
        parentId: string | null;
        description: string;
        archived: boolean;
      }) => void | Promise<void>;
    }
  | {
      kind: "section-create";
      projectName: string;
      allowLinks?: boolean;
      onSubmit: (input: { name: string; description: string }) => void | Promise<void>;
    }
  | {
      kind: "section-edit";
      section: WorkspaceSection;
      allowLinks?: boolean;
      onSubmit: (input: {
        name: string;
        description: string;
        archived: boolean;
      }) => void | Promise<void>;
    }
  | {
      kind: "label-create";
      sharedProjectName?: string;
      onSubmit: (input: {
        name: string;
        color: LabelColor;
        shared: boolean;
      }) => void | Promise<void>;
    };

export interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: ProjectDialogMode;
  busy?: boolean;
  error?: string;
}

const NO_PARENT_VALUE = "__none__";

const COLOR_META: Record<
  LabelColor,
  { label: string; swatchClass: string; activeClass: string }
> = {
  vermilion: {
    label: "Vermilion",
    swatchClass: "bg-brand-accent",
    activeClass: "border-brand-accent bg-accent text-accent-foreground",
  },
  amber: {
    label: "Amber",
    swatchClass: "bg-warning",
    activeClass: "border-warning bg-warning/15 text-foreground",
  },
  cobalt: {
    label: "Cobalt",
    swatchClass: "bg-priority-3",
    activeClass: "border-priority-3 bg-priority-3/15 text-foreground",
  },
  emerald: {
    label: "Emerald",
    swatchClass: "bg-success",
    activeClass: "border-success bg-success/15 text-foreground",
  },
  violet: {
    label: "Violet",
    swatchClass: "bg-info",
    activeClass: "border-info bg-info/15 text-foreground",
  },
  slate: {
    label: "Slate",
    swatchClass: "bg-priority-4",
    activeClass: "border-priority-4 bg-muted text-foreground",
  },
};

function getDialogCopy(mode: ProjectDialogMode): {
  title: string;
  description: string;
  submitLabel: string;
  nameLabel: string;
  namePlaceholder: string;
  maxNameLength: number;
} {
  switch (mode.kind) {
    case "project-create":
      return {
        title: "New project",
        description: "Personal projects stay visible only to you.",
        submitLabel: "Create project",
        nameLabel: "Project name",
        namePlaceholder: "Project name",
        maxNameLength: MAX_PROJECT_NAME_LENGTH,
      };
    case "project-edit":
      return {
        title: "Edit project",
        description: "Update the project name, parent folder, or archive status.",
        submitLabel: "Save changes",
        nameLabel: "Project name",
        namePlaceholder: "Project name",
        maxNameLength: MAX_PROJECT_NAME_LENGTH,
      };
    case "section-create":
      return {
        title: "New section",
        description: `Add a section to ${mode.projectName}.`,
        submitLabel: "Create section",
        nameLabel: "Section name",
        namePlaceholder: "Section name",
        maxNameLength: MAX_SECTION_NAME_LENGTH,
      };
    case "section-edit":
      return {
        title: "Edit section",
        description: "Update the section name, description, or archive status.",
        submitLabel: "Save changes",
        nameLabel: "Section name",
        namePlaceholder: "Section name",
        maxNameLength: MAX_SECTION_NAME_LENGTH,
      };
    case "label-create":
      return {
        title: "New label",
        description: mode.sharedProjectName
          ? `Choose whether this label is personal or shared with ${mode.sharedProjectName}.`
          : "Personal labels are visible only to you.",
        submitLabel: "Create label",
        nameLabel: "Label name",
        namePlaceholder: "Label name",
        maxNameLength: MAX_LABEL_NAME_LENGTH,
      };
  }
}

function getNameValidationError(value: string, maxLength: number): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Enter a name.";
  }
  if (SHARED_LINK_PATTERN.test(trimmed)) {
    return "Links are not allowed in names. Remove any link text before saving.";
  }
  if (trimmed.length > maxLength) {
    return `Shorten the name to ${maxLength} characters or fewer. Nothing was removed.`;
  }
  if (!validPlainName(trimmed, maxLength)) {
    return "Remove unsupported characters from the name.";
  }
  return null;
}

function getDescriptionValidationError(value: string, allowLinks: boolean): string | null {
  if (value.length > MAX_DESCRIPTION_LENGTH) {
    return `Shorten the description to ${MAX_DESCRIPTION_LENGTH} characters or fewer. Nothing was removed.`;
  }
  if (!allowLinks && value.length > 0 && SHARED_LINK_PATTERN.test(value)) {
    return "Links stay private. Remove any link text before saving.";
  }
  if (!validDescription(value, allowLinks)) {
    return "Remove unsupported characters from the description.";
  }
  return null;
}

function getFormKey(open: boolean, mode: ProjectDialogMode): string {
  const prefix = open ? "open" : "closed";
  switch (mode.kind) {
    case "project-create":
      return `${prefix}:project-create`;
    case "project-edit":
      return `${prefix}:project-edit:${mode.project.projectId}:${mode.project.version}`;
    case "section-create":
      return `${prefix}:section-create:${mode.projectName}`;
    case "section-edit":
      return `${prefix}:section-edit:${mode.section.id}:${mode.section.version}`;
    case "label-create":
      return `${prefix}:label-create:${mode.sharedProjectName ?? "personal"}`;
  }
}

function ProjectDialogForm({
  onOpenChange,
  mode,
  externalBusy,
  externalError,
}: {
  onOpenChange: (open: boolean) => void;
  mode: ProjectDialogMode;
  externalBusy: boolean;
  externalError?: string;
}) {
  const formId = useId();
  const nameId = useId();
  const nameCounterId = useId();
  const nameErrorId = useId();
  const parentId = useId();
  const descId = useId();
  const descCounterId = useId();
  const descErrorId = useId();

  const copy = getDialogCopy(mode);

  const initialName =
    mode.kind === "project-edit"
      ? mode.project.name
      : mode.kind === "section-edit"
        ? mode.section.name
        : "";
  const initialDescription =
    mode.kind === "project-edit"
      ? mode.project.description
      : mode.kind === "section-edit"
        ? mode.section.description
        : "";
  const initialParentValue =
    mode.kind === "project-edit" && mode.project.parentId
      ? mode.project.parentId
      : NO_PARENT_VALUE;
  const initialArchived =
    mode.kind === "project-edit"
      ? mode.project.archived
      : mode.kind === "section-edit"
        ? mode.section.archived
        : false;

  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [parentValue, setParentValue] = useState(initialParentValue);
  const [archived, setArchived] = useState(initialArchived);
  const [color, setColor] = useState<LabelColor>("cobalt");
  const [shared, setShared] = useState(false);

  const [nameError, setNameError] = useState<string | null>(null);
  const [descError, setDescError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isBusy = externalBusy || submitting;
  const isProjectMode = mode.kind === "project-create" || mode.kind === "project-edit";
  const showParentSelector =
    mode.kind === "project-create" ||
    (mode.kind === "project-edit" && mode.project.kind === "personal");
  const isEditMode = mode.kind === "project-edit" || mode.kind === "section-edit";
  const hasDescriptionField = mode.kind !== "label-create";

  const allowDescriptionLinks =
    mode.kind === "project-create"
      ? true
      : mode.kind === "project-edit"
        ? mode.project.kind === "inbox" || mode.project.kind === "personal"
        : mode.kind === "section-create" || mode.kind === "section-edit"
          ? Boolean(mode.allowLinks)
          : false;

  const parentSelectOptions = isProjectMode
    ? [
        { value: NO_PARENT_VALUE, label: "No parent" },
        ...mode.parentOptions.filter((option) =>
          mode.kind === "project-edit" ? option.value !== mode.project.projectId : true,
        ),
      ]
    : [];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) return;

    const nextNameError = getNameValidationError(name, copy.maxNameLength);
    const nextDescError = hasDescriptionField
      ? getDescriptionValidationError(description, allowDescriptionLinks)
      : null;

    setNameError(nextNameError);
    setDescError(nextDescError);
    setSubmitError(null);

    if (nextNameError || nextDescError) {
      return;
    }

    const trimmedName = name.trim();
    const resolvedParentId =
      showParentSelector && parentValue !== NO_PARENT_VALUE ? parentValue : null;

    setSubmitting(true);
    try {
      switch (mode.kind) {
        case "project-create":
          await mode.onSubmit({
            name: trimmedName,
            parentId: resolvedParentId,
            description,
          });
          break;
        case "project-edit":
          await mode.onSubmit({
            name: trimmedName,
            parentId: resolvedParentId,
            description,
            archived,
          });
          break;
        case "section-create":
          await mode.onSubmit({
            name: trimmedName,
            description,
          });
          break;
        case "section-edit":
          await mode.onSubmit({
            name: trimmedName,
            description,
            archived,
          });
          break;
        case "label-create":
          await mode.onSubmit({
            name: trimmedName,
            color,
            shared: Boolean(mode.sharedProjectName) && shared,
          });
          break;
      }
      onOpenChange(false);
    } catch (caught) {
      setSubmitError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not save changes. Your input is still here.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = submitError ?? externalError;

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!isBusy || next) onOpenChange(next);
      }}
      title={copy.title}
      description={copy.description}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
            className="min-h-11 sm:min-h-10"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={isBusy}
            aria-busy={isBusy || undefined}
            className="min-h-11 sm:min-h-10"
          >
            {isBusy && (
              <ReactiveIcon icon={Loader2} preset="spin-sync" syncing className="size-4" />
            )}
            <span>{isBusy ? "Saving" : copy.submitLabel}</span>
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {displayedError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive dark:border-destructive/40 dark:bg-destructive/15"
          >
            <ReactiveIcon
              icon={AlertCircle}
              iconName="AlertCircle"
              serious
              static
              wrapperClassName="mt-0.5 shrink-0"
              className="size-4"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">{displayedError}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor={nameId} className="text-sm font-medium text-foreground">
              {copy.nameLabel}
            </label>
            <span
              id={nameCounterId}
              className={cn(
                "text-xs tabular-nums",
                name.trim().length > copy.maxNameLength
                  ? "font-medium text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {name.trim().length} / {copy.maxNameLength}
            </span>
          </div>
          <Input
            id={nameId}
            value={name}
            readOnly={isBusy}
            aria-readonly={isBusy || undefined}
            aria-invalid={Boolean(nameError) || undefined}
            aria-describedby={[nameCounterId, nameError ? nameErrorId : null].filter(Boolean).join(" ")}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setNameError(null);
              if (submitError) setSubmitError(null);
            }}
            placeholder={copy.namePlaceholder}
            className="min-h-11 bg-background"
          />
          {nameError && (
            <p
              id={nameErrorId}
              role="alert"
              className="flex items-start gap-1.5 text-xs leading-relaxed text-destructive"
            >
              <ReactiveIcon
                icon={SHARED_LINK_PATTERN.test(name.trim()) ? Lock : AlertCircle}
                iconName={SHARED_LINK_PATTERN.test(name.trim()) ? "Lock" : "AlertCircle"}
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-3.5"
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">{nameError}</span>
            </p>
          )}
        </div>

        {showParentSelector && (
          <div className="space-y-1.5">
            <label htmlFor={parentId} className="block text-sm font-medium text-foreground">
              Parent project
            </label>
            <AdaptiveSelect
              id={parentId}
              title="Parent project"
              value={parentValue}
              onChange={setParentValue}
              options={parentSelectOptions}
              disabled={isBusy}
            />
          </div>
        )}

        {hasDescriptionField && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor={descId} className="text-sm font-medium text-foreground">
                Description
              </label>
              <span
                id={descCounterId}
                className={cn(
                  "text-xs tabular-nums",
                  description.length > MAX_DESCRIPTION_LENGTH
                    ? "font-medium text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {description.length} / {MAX_DESCRIPTION_LENGTH}
              </span>
            </div>
            <Textarea
              id={descId}
              value={description}
              rows={3}
              readOnly={isBusy}
              aria-readonly={isBusy || undefined}
              aria-invalid={Boolean(descError) || undefined}
              aria-describedby={[descCounterId, descError ? descErrorId : null].filter(Boolean).join(" ")}
              onChange={(event) => {
                setDescription(event.target.value);
                if (descError) setDescError(null);
                if (submitError) setSubmitError(null);
              }}
              placeholder="Optional description"
              className="min-h-20 max-h-56 resize-y overflow-y-auto bg-background px-3 py-2.5 leading-relaxed [overflow-wrap:anywhere] dark:bg-background"
            />
            {descError && (
              <p
                id={descErrorId}
                role="alert"
                className="flex items-start gap-1.5 text-xs leading-relaxed text-destructive"
              >
                <ReactiveIcon
                  icon={
                    !allowDescriptionLinks && SHARED_LINK_PATTERN.test(description)
                      ? Lock
                      : AlertCircle
                  }
                  iconName={
                    !allowDescriptionLinks && SHARED_LINK_PATTERN.test(description)
                      ? "Lock"
                      : "AlertCircle"
                  }
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-3.5"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{descError}</span>
              </p>
            )}
          </div>
        )}

        {mode.kind === "label-create" && (
          <>
            <div className="space-y-2">
              <span className="block text-sm font-medium text-foreground">Label color</span>
              <div role="group" aria-label="Label color" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {LABEL_COLORS.map((item) => {
                  const meta = COLOR_META[item];
                  const active = color === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={active}
                      disabled={isBusy}
                      onClick={() => setColor(item)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
                        active
                          ? meta.activeClass
                          : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("size-3 shrink-0 rounded-full", meta.swatchClass)}
                      />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode.sharedProjectName ? (
              <div className="space-y-2">
                <span className="block text-sm font-medium text-foreground">Visibility</span>
                <div role="radiogroup" aria-label="Label visibility" className="space-y-2">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!shared}
                    disabled={isBusy}
                    onClick={() => setShared(false)}
                    className={cn(
                      "flex min-h-11 w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                      !shared
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                    )}
                  >
                    <ReactiveIcon
                      icon={Lock}
                      iconName="Lock"
                      serious
                      static
                      wrapperClassName="mt-0.5 shrink-0"
                      className="size-4"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">Personal label</span>
                      <span className="block text-xs text-muted-foreground">
                        Only visible to you
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={shared}
                    disabled={isBusy}
                    onClick={() => setShared(true)}
                    className={cn(
                      "flex min-h-11 w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                      shared
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                    )}
                  >
                    <ReactiveIcon
                      icon={Users}
                      static
                      wrapperClassName="mt-0.5 shrink-0"
                      className="size-4"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium [overflow-wrap:anywhere]">
                        Shared with {mode.sharedProjectName}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Visible to project members
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                <ReactiveIcon icon={Lock} iconName="Lock" serious static className="size-3.5" />
                <span>Only visible to you</span>
              </div>
            )}
          </>
        )}

        {isEditMode && (
          <button
            type="button"
            role="switch"
            aria-checked={archived}
            disabled={isBusy}
            onClick={() => setArchived((prev) => !prev)}
            className={cn(
              "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
              archived
                ? "border-warning/50 bg-warning/10 text-foreground"
                : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
            )}
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">Archived</span>
              <span className="block text-xs text-muted-foreground">
                Archived items stay hidden from active lists.
              </span>
            </span>
            <span className="shrink-0 text-xs font-semibold">{archived ? "On" : "Off"}</span>
          </button>
        )}
      </form>
    </ResponsiveDialog>
  );
}

/**
 * Controlled create/edit dialog for projects, sections, and labels.
 * Uses `ResponsiveDialog` (modal on desktop, bottom sheet on phones).
 */
export function ProjectDialog({
  open,
  onOpenChange,
  mode,
  busy = false,
  error,
}: ProjectDialogProps) {
  if (!open) return null;

  return (
    <ProjectDialogForm
      key={getFormKey(open, mode)}
      onOpenChange={onOpenChange}
      mode={mode}
      externalBusy={busy}
      externalError={error}
    />
  );
}
