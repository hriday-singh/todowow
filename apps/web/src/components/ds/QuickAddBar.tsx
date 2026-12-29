"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  Clock,
  Flag,
  Folder,
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  Scissors,
  Tag,
  Undo2,
  Users,
} from "lucide-react";
import {
  extractUrlsFromText,
  splitLinesIntoDraftItems,
  type ExtractedLinkCandidate,
  type Priority,
} from "@todowow/shared";
import { Badge } from "@/components/reui/badge";
import { ReactiveIcon, useIconTriggerControl } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";
import { FLAT_PROJECT_OPTIONS, GLUED_URL_SAMPLE, WISPR_FLOW_SAMPLE } from "./showcase-data";

export interface CreatedTaskDraft {
  titles: string[];
  projectId: string;
  priority: Priority;
  schedule: string;
  durationMinutes: number;
  labels: string[];
  sharedUrls: string[];
  privateUrls: string[];
}

export interface QuickAddBarProps {
  onAdd: (draft: CreatedTaskDraft) => void | Promise<void>;
  simulateError?: boolean;
  className?: string;
}

const PRIORITY_OPTIONS = [
  { value: "1", label: "Priority 1", hint: "Urgent" },
  { value: "2", label: "Priority 2", hint: "High" },
  { value: "3", label: "Priority 3", hint: "Medium" },
  { value: "4", label: "Priority 4", hint: "Standard" },
];

const SCHEDULE_OPTIONS = [
  { value: "none", label: "No date" },
  { value: "today", label: "Today" },
  { value: "today-14", label: "Today 14:00" },
  { value: "tomorrow", label: "Tomorrow 09:30" },
  { value: "next-week", label: "Next Monday" },
];

const DURATION_OPTIONS = [
  { value: "0", label: "No estimate" },
  { value: "15", label: "15 min" },
  { value: "30", label: "30 min" },
  { value: "45", label: "45 min" },
  { value: "60", label: "1 hour" },
  { value: "90", label: "1h 30m" },
];

const LABEL_CHOICES = ["writing", "ops", "mobile", "team", "errands"];

interface UndoSnapshot {
  kind: "extract" | "split";
  rawText: string;
  message: string;
}

/**
 * Single-item capture composer for typed text, pasted text, and Wispr Flow dictation.
 * Never auto-splits on paste or Enter. Automatically extracts URLs (including glued URLs)
 * into a private candidate strip with explicit sharing and local Undo.
 */
export function QuickAddBar({ onAdd, simulateError = false, className }: QuickAddBarProps) {
  const [text, setText] = useState("");
  const [projectId, setProjectId] = useState("q1-plan");
  const [priority, setPriority] = useState<Priority>(4);
  const [schedule, setSchedule] = useState("today");
  const [duration, setDuration] = useState("30");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [extractedCandidates, setExtractedCandidates] = useState<ExtractedLinkCandidate[]>([]);
  const [pendingSplitItems, setPendingSplitItems] = useState<string[] | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [editingUrlValue, setEditingUrlValue] = useState("");
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const addTrigger = useIconTriggerControl({ disabled: submitting });
  const activeProject = useMemo(
    () => FLAT_PROJECT_OPTIONS.find((item) => item.value === projectId) ?? FLAT_PROJECT_OPTIONS[0],
    [projectId],
  );
  const hasMultipleLines = useMemo(
    () => splitLinesIntoDraftItems(text).length > 1 && pendingSplitItems === null,
    [text, pendingSplitItems],
  );
  const detectedUrls = useMemo(() => extractUrlsFromText(text).candidates, [text]);

  const applyExtraction = (rawInput: string) => {
    const result = extractUrlsFromText(rawInput);
    if (result.candidates.length === 0) return;
    setUndoSnapshot({
      kind: "extract",
      rawText: rawInput,
      message: `${result.candidates.length} link${result.candidates.length === 1 ? "" : "s"} moved to private links.`,
    });
    setText(result.cleanedText);
    setExtractedCandidates((prev) => [...prev, ...result.candidates]);
    setErrorMessage(null);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text/plain");
    if (!pasted) return;
    const result = extractUrlsFromText(pasted);
    if (result.candidates.length === 0) {
      // Keep multiline paste completely intact as a single task item.
      return;
    }
    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart ?? text.length;
    const end = target.selectionEnd ?? text.length;
    const fullBefore = text.slice(0, start) + pasted + text.slice(end);
    const mergedText = text.slice(0, start) + result.cleanedText + text.slice(end);
    setUndoSnapshot({
      kind: "extract",
      rawText: fullBefore,
      message: `${result.candidates.length} link${result.candidates.length === 1 ? "" : "s"} extracted privately.`,
    });
    setText(mergedText);
    setExtractedCandidates((prev) => [...prev, ...result.candidates]);
    setErrorMessage(null);
  };

  const handleExplicitSplit = () => {
    const parts = splitLinesIntoDraftItems(text);
    if (parts.length <= 1) return;
    setUndoSnapshot({
      kind: "split",
      rawText: text,
      message: `Prepared ${parts.length} separate tasks from one capture.`,
    });
    setPendingSplitItems(parts);
    setErrorMessage(null);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    setText(undoSnapshot.rawText);
    if (undoSnapshot.kind === "extract") {
      setExtractedCandidates([]);
    } else {
      setPendingSplitItems(null);
    }
    setUndoSnapshot(null);
    setSavedFeedback("Restored original text locally.");
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const toggleCandidateAudience = (id: string) => {
    if (!activeProject.shared) return;
    setExtractedCandidates((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, audience: item.audience === "private" ? "shared" : "private" }
          : item,
      ),
    );
  };

  const saveEditedUrl = () => {
    if (!editingCandidateId) return;
    const trimmed = editingUrlValue.trim();
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      return;
    }
    setExtractedCandidates((prev) =>
      prev.map((item) =>
        item.id === editingCandidateId
          ? { ...item, url: trimmed, ambiguousBoundary: false }
          : item,
      ),
    );
    setEditingCandidateId(null);
    setEditingUrlValue("");
  };

  const toggleLabel = (label: string) => {
    setSelectedLabels((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const handleSubmit = async () => {
    const titles = pendingSplitItems ?? (text.trim() ? [text.trim()] : []);
    if (titles.length === 0) {
      setErrorMessage("Enter a task title before saving.");
      textareaRef.current?.focus();
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    setSavedFeedback(null);

    try {
      await new Promise((resolve) => setTimeout(resolve, 260));
      if (simulateError) {
        throw new Error("Could not save right now. Your text is still here.");
      }
      const sharedUrls = extractedCandidates
        .filter((c) => activeProject.shared && c.audience === "shared")
        .map((c) => c.url);
      const privateUrls = extractedCandidates
        .filter((c) => !activeProject.shared || c.audience === "private")
        .map((c) => c.url);

      await onAdd({
        titles,
        projectId,
        priority,
        schedule,
        durationMinutes: Number(duration) || 0,
        labels: selectedLabels,
        sharedUrls,
        privateUrls,
      });

      setText("");
      setPendingSplitItems(null);
      setExtractedCandidates([]);
      setUndoSnapshot(null);
      setSelectedLabels([]);
      setSavedFeedback(
        titles.length === 1
          ? `Saved 1 task to ${activeProject.label}.`
          : `Saved ${titles.length} tasks to ${activeProject.label}.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not save right now. Your text is still here.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      {errorMessage && (
        <div
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {pendingSplitItems ? (
        <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground tabular-nums">
              {pendingSplitItems.length} draft tasks ready to save
            </p>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
              Undo split
            </button>
          </div>
          <ul className="space-y-1.5">
            {pendingSplitItems.map((item, idx) => (
              <li
                key={`${idx}-${item}`}
                className="flex items-start gap-2 rounded-md border border-border/80 bg-background px-2.5 py-2 text-sm text-foreground [overflow-wrap:anywhere]"
              >
                <span className="text-xs tabular-nums text-muted-foreground mt-0.5">{idx + 1}.</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <label htmlFor="quick-add-input" className="sr-only">
            Task capture
          </label>
          <textarea
            ref={textareaRef}
            id="quick-add-input"
            value={text}
            rows={3}
            enterKeyHint="done"
            onPaste={handlePaste}
            onChange={(event) => {
              setText(event.target.value);
              if (errorMessage) setErrorMessage(null);
              if (savedFeedback) setSavedFeedback(null);
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Capture a task, multiline Wispr Flow note, or link"
            className="w-full resize-none rounded-lg border border-transparent bg-transparent px-1 py-1 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-border focus:bg-muted/20 focus:outline-none sm:text-sm"
          />
        </div>
      )}

      {/* Explicit opt-in split or URL extraction controls */}
      {(hasMultipleLines || detectedUrls.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {hasMultipleLines && (
            <button
              type="button"
              onClick={handleExplicitSplit}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <Scissors className="size-3.5" aria-hidden="true" />
              Split into {splitLinesIntoDraftItems(text).length} tasks
            </button>
          )}
          {detectedUrls.length > 0 && (
            <button
              type="button"
              onClick={() => applyExtraction(text)}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-accent/60 px-3 text-xs font-medium text-accent-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              Extract {detectedUrls.length} link{detectedUrls.length === 1 ? "" : "s"} privately
            </button>
          )}
        </div>
      )}

      {/* Private URL candidates */}
      {extractedCandidates.length > 0 && (
        <div className="mt-3 space-y-2 rounded-lg border border-border bg-sidebar p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Lock className="size-3.5 text-brand-accent" aria-hidden="true" />
              Extracted links (private until shared)
            </span>
            {undoSnapshot?.kind === "extract" && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-md px-3 text-xs font-medium text-brand-accent transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                Undo
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {extractedCandidates.map((candidate) => (
              <li
                key={candidate.id}
                className="flex flex-col gap-2 rounded-md border border-border bg-background p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-mono text-xs text-foreground [overflow-wrap:anywhere]">
                    {candidate.url}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        activeProject.shared && candidate.audience === "shared"
                          ? "primary-light"
                          : "secondary"
                      }
                      size="default"
                      radius="full"
                    >
                      {activeProject.shared && candidate.audience === "shared" ? (
                        <>
                          <Globe className="size-3" aria-hidden="true" />
                          Shared on task
                        </>
                      ) : (
                        <>
                          <Lock className="size-3" aria-hidden="true" />
                          Private to you
                        </>
                      )}
                    </Badge>
                    {candidate.ambiguousBoundary && (
                      <Badge variant="warning-light" size="default" radius="full">
                        Check boundary
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCandidateId(candidate.id);
                      setEditingUrlValue(candidate.url);
                    }}
                    className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    Edit URL
                  </button>
                  {activeProject.shared && (
                    <button
                      type="button"
                      onClick={() => toggleCandidateAudience(candidate.id)}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      {candidate.audience === "private" ? (
                        <>
                          <Users className="size-3.5" aria-hidden="true" />
                          Share on task
                        </>
                      ) : (
                        <>
                          <Lock className="size-3.5" aria-hidden="true" />
                          Make private
                        </>
                      )}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Non-native metadata controls */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="col-span-2 sm:w-44">
          <AdaptiveSelect
            id="quick-add-project"
            title="Choose project"
            value={projectId}
            onChange={setProjectId}
            options={FLAT_PROJECT_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
              hint: opt.hint,
              icon: <Folder className="size-4 text-muted-foreground" aria-hidden="true" />,
            }))}
          />
        </div>
        <div className="sm:w-36">
          <AdaptiveSelect
            id="quick-add-schedule"
            title="Choose schedule"
            value={schedule}
            onChange={setSchedule}
            options={SCHEDULE_OPTIONS.map((opt) => ({
              ...opt,
              icon: <Calendar className="size-4 text-muted-foreground" aria-hidden="true" />,
            }))}
          />
        </div>
        <div className="sm:w-36">
          <AdaptiveSelect
            id="quick-add-duration"
            title="Estimated duration"
            value={duration}
            onChange={setDuration}
            options={DURATION_OPTIONS.map((opt) => ({
              ...opt,
              icon: <Clock className="size-4 text-muted-foreground" aria-hidden="true" />,
            }))}
          />
        </div>
        <div className="sm:w-40">
          <AdaptiveSelect
            id="quick-add-priority"
            title="Choose priority"
            value={String(priority)}
            onChange={(val) => setPriority(Number(val) as Priority)}
            options={PRIORITY_OPTIONS.map((opt) => ({
              ...opt,
              icon: <Flag className="size-4 text-muted-foreground" aria-hidden="true" />,
            }))}
          />
        </div>
        <button
          type="button"
          onClick={() => setLabelsOpen(true)}
          className="inline-flex min-h-11 sm:min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Tag className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="tabular-nums">
            {selectedLabels.length > 0 ? `${selectedLabels.length} labels` : "Labels"}
          </span>
        </button>
      </div>

      {/* Footer: samples + width-stable submit */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPendingSplitItems(null);
              setExtractedCandidates([]);
              setUndoSnapshot(null);
              setText(WISPR_FLOW_SAMPLE);
              setSavedFeedback(null);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-muted/50 px-3 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            Load dictation sample
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingSplitItems(null);
              setExtractedCandidates([]);
              setText(GLUED_URL_SAMPLE);
              applyExtraction(GLUED_URL_SAMPLE);
              setSavedFeedback(null);
            }}
            className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-muted/50 px-3 text-xs font-medium text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            Load glued URL sample
          </button>
        </div>

        <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
          {savedFeedback && (
            <span role="status" className="text-xs font-medium text-success">
              {savedFeedback}
            </span>
          )}
          {undoSnapshot && extractedCandidates.length === 0 && !pendingSplitItems && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 px-3 text-xs font-medium text-brand-accent"
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
              Undo
            </button>
          )}
          <button
            type="button"
            aria-disabled={submitting ? true : undefined}
            onPointerEnter={addTrigger.triggerProps.onPointerEnter}
            onFocus={addTrigger.triggerProps.onFocus}
            onClick={(event) => {
              addTrigger.triggerProps.onClick(event);
              void handleSubmit();
            }}
            className="inline-flex min-h-11 min-w-[126px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.98] sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Saving</span>
              </>
            ) : (
              <>
                <ReactiveIcon icon={Plus} preset="scale-pop" triggerCount={addTrigger.triggerCount} />
                <span>{pendingSplitItems ? `Add ${pendingSplitItems.length} tasks` : "Add task"}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Labels picker dialog / bottom sheet */}
      <ResponsiveDialog
        open={labelsOpen}
        onOpenChange={setLabelsOpen}
        title="Select labels"
        description="Domain labels stay independent from projects."
        footer={
          <button
            type="button"
            onClick={() => setLabelsOpen(false)}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Done
          </button>
        }
      >
        <div className="space-y-1">
          {LABEL_CHOICES.map((label) => {
            const active = selectedLabels.includes(label);
            return (
              <button
                key={label}
                type="button"
                role="checkbox"
                aria-checked={active}
                onClick={() => toggleLabel(label)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  active
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span>{label}</span>
                {active && <Check className="size-4 text-brand-accent" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </ResponsiveDialog>

      {/* Ambiguous URL editor */}
      <ResponsiveDialog
        open={editingCandidateId !== null}
        onOpenChange={(open) => {
          if (!open) setEditingCandidateId(null);
        }}
        title="Edit extracted link"
        description="Fix the boundary before publishing to a shared task."
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingCandidateId(null)}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveEditedUrl}
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Save link
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <label htmlFor="edit-url-field" className="text-sm font-medium text-foreground">
            URL
          </label>
          <input
            id="edit-url-field"
            type="url"
            value={editingUrlValue}
            onChange={(event) => setEditingUrlValue(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          />
        </div>
      </ResponsiveDialog>
    </div>
  );
}
