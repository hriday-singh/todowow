"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { format, isSameDay, startOfDay, addDays } from "date-fns";
import {
  AlertCircle,
  Check,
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
import { ReactiveIcon, useIconReducedMotion, useIconTriggerControl } from "@/components/icons";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "./AnimatedNumber";
import { AdaptiveSelect, ResponsiveDialog } from "./ResponsiveDialog";
import {
  DeadlinePicker,
  DurationPicker,
  ReminderPicker,
  ScheduleDateTimePicker,
  type RecurrenceRule,
  type ReminderValue,
  type ScheduleValue,
} from "./SchedulePickers";
import { FLAT_PROJECT_OPTIONS, GLUED_URL_SAMPLE, WISPR_FLOW_SAMPLE } from "./showcase-data";

export interface CreatedTaskDraft {
  titles: string[];
  projectId: string;
  priority: Priority;
  schedule: string;
  dueLabel?: string;
  dueTime?: string;
  recurrence?: RecurrenceRule;
  deadlineLabel?: string;
  reminderMode?: ReminderValue["mode"];
  durationMinutes: number;
  labels: string[];
  sharedUrls: string[];
  privateUrls: string[];
}

export interface QuickAddBarProps {
  onAdd: (draft: CreatedTaskDraft) => void | Promise<void>;
  inbox?: { initialDraft?: string; saveDraft(value: string): Promise<void>; audienceLabel?: string };
  simulateError?: boolean;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

const PRIORITY_OPTIONS = [
  { value: "1", label: "Priority 1", hint: "Urgent" },
  { value: "2", label: "Priority 2", hint: "High" },
  { value: "3", label: "Priority 3", hint: "Medium" },
  { value: "4", label: "Priority 4", hint: "Standard" },
];

const LABEL_CHOICES = ["writing", "ops", "mobile", "team", "errands"];

interface UndoSnapshot {
  kind: "extract" | "split";
  rawText: string;
  previousLinks?: ExtractedLinkCandidate[];
  message: string;
}

interface LocalCapture {
  text: string;
  links: ExtractedLinkCandidate[];
  undo: UndoSnapshot | null;
  split: string[] | null;
  publishAt: number | null;
}

function formatDueFromDate(date: Date | null): string | undefined {
  if (!date) return undefined;
  const today = startOfDay(new Date());
  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, addDays(today, 1))) return "Tomorrow";
  return format(date, "d MMM");
}

/**
 * Single-item capture composer for typed text, pasted text, and Wispr Flow dictation.
 * Never auto-splits on paste or Enter. Uses real non-native Date/Time, Deadline,
 * Duration, and Reminder pickers with quiet disclosures and rolling counts.
 */
export function QuickAddBar({ onAdd, inbox, simulateError = false, className }: QuickAddBarProps) {
  const reduced = useIconReducedMotion();
  const [initial] = useState<LocalCapture | null>(() => inbox?.initialDraft ? JSON.parse(inbox.initialDraft) : null);
  const [text, setText] = useState(initial?.text ?? "");
  const [publishAt, setPublishAt] = useState(initial?.publishAt ?? null);
  const [projectId, setProjectId] = useState(inbox ? "inbox" : "q1-plan");
  const [priority, setPriority] = useState<Priority>(4);
  const [schedule, setSchedule] = useState<ScheduleValue>(() => ({
    date: startOfDay(new Date()),
    time: null,
    hourCycle: 24,
    recurrence: "none",
  }));
  const [deadline, setDeadline] = useState<Date | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [reminder, setReminder] = useState<ReminderValue>({
    mode: "none",
    customDate: null,
    customTime: null,
  });
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [extractedCandidates, setExtractedCandidates] = useState<ExtractedLinkCandidate[]>(initial?.links ?? []);
  const [pendingSplitItems, setPendingSplitItems] = useState<string[] | null>(initial?.split ?? null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(initial?.undo ?? null);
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
  const splitCandidates = useMemo(() => splitLinesIntoDraftItems(text), [text]);
  const hasMultipleLines = splitCandidates.length > 1 && pendingSplitItems === null;
  const detectedUrls = useMemo(() => extractUrlsFromText(text).candidates, [text]);

  const canSplit = hasMultipleLines && (!inbox || (!detectedUrls.length && !extractedCandidates.length));
  const lastDraft = useRef(inbox?.initialDraft ?? "");
  const saveDraft = inbox?.saveDraft;
  useEffect(() => {
    if (!saveDraft) return;
    const draft: LocalCapture = {
      text, links: extractedCandidates, undo: undoSnapshot, split: pendingSplitItems, publishAt,
    };
    const serialized = text || extractedCandidates.length ? JSON.stringify(draft) : "";
    if (lastDraft.current === serialized) return;
    lastDraft.current = serialized;
    void saveDraft(serialized).catch(() => {
      setErrorMessage("Draft not saved on this device. Copy your changes before leaving or reloading.");
    });
  }, [text, extractedCandidates, undoSnapshot, pendingSplitItems, publishAt, saveDraft]);

  const applyExtraction = (rawInput: string) => {
    const result = extractUrlsFromText(rawInput);
    if (result.candidates.length === 0) return;
    setUndoSnapshot({
      kind: "extract",
      previousLinks: extractedCandidates,
      rawText: rawInput,
      message: `${result.candidates.length} link${result.candidates.length === 1 ? "" : "s"} moved to private links.`,
    });
    setText(result.cleanedText);
    setExtractedCandidates((prev) => [...prev, ...result.candidates.map(link => ({ ...link, id: crypto.randomUUID() }))]);
    setErrorMessage(null);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text/plain");
    if (!pasted) return;
    const result = extractUrlsFromText(pasted);
    if (result.candidates.length === 0) {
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
      previousLinks: extractedCandidates,
      rawText: fullBefore,
      message: `${result.candidates.length} link${result.candidates.length === 1 ? "" : "s"} extracted privately.`,
    });
    setText(mergedText);
    setExtractedCandidates((prev) => [...prev, ...result.candidates.map(link => ({ ...link, id: crypto.randomUUID() }))]);
    setErrorMessage(null);
  };

  const handleExplicitSplit = () => {
    if (splitCandidates.length <= 1) return;
    setUndoSnapshot({
      kind: "split",
      rawText: text,
      message: `Prepared ${splitCandidates.length} separate tasks from one capture.`,
    });
    setPendingSplitItems(splitCandidates);
    setErrorMessage(null);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    setPublishAt(null);
    setText(undoSnapshot.rawText);
    if (undoSnapshot.kind === "extract") {
      setExtractedCandidates(undoSnapshot.previousLinks ?? []);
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
    if (!/^https?:\/\//i.test(trimmed) || !URL.canParse(trimmed) || /\s/.test(trimmed)) {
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
    if (inbox && pendingSplitItems && !publishAt) {
      setPublishAt(Date.now() + 10_000);
      return;
    }
    const titles = pendingSplitItems ?? (text.trim() ? [inbox ? text : text.trim()] : []);
    if (inbox && !titles.length && extractedCandidates.length) {
      titles.push(new URL(extractedCandidates[0].url).hostname);
    }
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
      if (!inbox) await new Promise((resolve) => setTimeout(resolve, 240));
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
        schedule: schedule.date ? format(schedule.date, "yyyy-MM-dd") : "none",
        dueLabel: formatDueFromDate(schedule.date),
        dueTime: schedule.time ?? undefined,
        recurrence: schedule.recurrence,
        deadlineLabel: deadline ? format(deadline, "d MMM") : undefined,
        reminderMode: reminder.mode,
        durationMinutes,
        labels: selectedLabels,
        sharedUrls,
        privateUrls,
      });

      lastDraft.current = "";
      setText("");
      setPendingSplitItems(null);
      setExtractedCandidates([]);
      setUndoSnapshot(null);
      setSelectedLabels([]);
      setSavedFeedback(
        inbox ? "Saved on this device." : titles.length === 1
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
      setPublishAt(null);
      setSubmitting(false);
    }
  };

  // Keep the original on this device during Undo. Only publish the batch after the window closes.
  const publishSplit = useEffectEvent(() => {
    if (publishAt && pendingSplitItems) void handleSubmit();
  });
  useEffect(() => {
    if (!publishAt) return;
    const timer = setTimeout(() => publishSplit(), Math.max(0, publishAt - Date.now()));
    return () => clearTimeout(timer);
  }, [publishAt]);

  return (
    <fieldset disabled={submitting} className={cn("min-w-0 rounded-xl border border-border bg-card p-4", className)}>
      <AnimatePresence initial={false}>
        {errorMessage && (
          <motion.div
            key="error-banner"
            role="alert"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={false}>
        {pendingSplitItems ? (
          <motion.div
            key="split-preview"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-2 rounded-lg border border-border bg-muted/40 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-baseline gap-1 text-xs font-medium text-foreground tabular-nums">
                <AnimatedNumber value={pendingSplitItems.length} />
                <span>{publishAt ? "tasks queued. Undo within 10 seconds." : "draft tasks ready to save"}</span>
              </p>
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                Undo split
              </button>
            </div>
            <ul className="space-y-2">
              {pendingSplitItems.map((item, idx) => (
                <li
                  key={`${idx}-${item}`}
                  className="flex items-start gap-2 rounded-md border border-border/80 bg-background px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]"
                >
                  <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">{idx + 1}.</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <motion.div
            key="text-editor"
            initial={reduced ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.14 }}
          >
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
                if (undoSnapshot) setUndoSnapshot(null);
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
              className="w-full resize-none rounded-lg border border-transparent bg-transparent px-1 py-1 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-border focus:bg-muted/20 focus-visible:outline-2 focus-visible:outline-ring sm:text-sm"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Explicit opt-in split or URL extraction controls */}
      <AnimatePresence initial={false}>
        {(canSplit || detectedUrls.length > 0) && (
          <motion.div
            key="capture-hints"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="mt-2 flex flex-wrap items-center gap-2"
          >
            {canSplit && (
              <button
                type="button"
                onClick={handleExplicitSplit}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 text-xs font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Scissors className="size-3.5" aria-hidden="true" />
                <span className="inline-flex items-baseline">
                  <span>Split into</span>{" "}
                  <AnimatedNumber value={splitCandidates.length} className="mx-1" />{" "}
                  <span>tasks</span>
                </span>
              </button>
            )}
            {detectedUrls.length > 0 && (
              <button
                type="button"
                onClick={() => applyExtraction(text)}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 rounded-lg border border-border bg-accent/60 px-3 text-xs font-medium text-accent-foreground transition-[background-color,transform] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <Link2 className="size-3.5" aria-hidden="true" />
                <span className="inline-flex items-baseline">
                  <span>Extract</span>{" "}
                  <AnimatedNumber value={detectedUrls.length} className="mx-1" />{" "}
                  <span>{detectedUrls.length === 1 ? "link" : "links"} privately</span>
                </span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Private URL candidates */}
      <AnimatePresence initial={false}>
        {extractedCandidates.length > 0 && (
          <motion.div
            key="url-strip"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
            className="mt-3 space-y-2 rounded-lg border border-border bg-sidebar p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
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
                  className="flex flex-col gap-2 rounded-md border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-2">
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-native metadata pickers */}
      {!inbox && (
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
        <ScheduleDateTimePicker
          id="quick-add-schedule"
          value={schedule}
          onChange={setSchedule}
        />
        <DeadlinePicker
          id="quick-add-deadline"
          value={deadline}
          onChange={setDeadline}
        />
        <DurationPicker
          id="quick-add-duration"
          valueMinutes={durationMinutes}
          onChange={setDurationMinutes}
        />
        <ReminderPicker
          id="quick-add-reminder"
          value={reminder}
          onChange={setReminder}
        />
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
          className="col-span-2 inline-flex min-h-11 sm:col-span-1 sm:min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Tag className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="inline-flex items-baseline gap-1 tabular-nums">
            {selectedLabels.length > 0 ? (
              <>
                <AnimatedNumber value={selectedLabels.length} />
                <span>{selectedLabels.length === 1 ? "label" : "labels"}</span>
              </>
            ) : (
              "Labels"
            )}
          </span>
        </button>
      </div>
      )}

      {/* Footer: samples + width-stable submit */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {inbox ? <span className="text-xs text-muted-foreground">{inbox.audienceLabel ?? "Private Inbox"}</span> : (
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
            className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-muted/50 px-3 text-xs font-medium text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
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
            className="inline-flex min-h-11 sm:min-h-9 items-center rounded-md border border-border bg-muted/50 px-3 text-xs font-medium text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
          >
            Load glued URL sample
          </button>
        </div>)}

        <div className="flex w-full flex-col items-center justify-end gap-3 sm:w-auto sm:flex-row">
          <AnimatePresence initial={false}>
            {savedFeedback && (
              <motion.span
                key="saved-status"
                role="status"
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.16, ease: EASE_OUT }}
                className="text-xs font-medium text-success"
              >
                {savedFeedback}
              </motion.span>
            )}
          </AnimatePresence>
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
            disabled={!!publishAt}
            aria-disabled={submitting ? true : undefined}
            onPointerEnter={addTrigger.triggerProps.onPointerEnter}
            onFocus={addTrigger.triggerProps.onFocus}
            onClick={(event) => {
              addTrigger.triggerProps.onClick(event);
              void handleSubmit();
            }}
            className="inline-flex min-h-11 min-w-[132px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Saving</span>
              </>
            ) : (
              <>
                <ReactiveIcon icon={Plus} preset="scale-pop" triggerCount={addTrigger.triggerCount} />
                {publishAt ? "Queued" : pendingSplitItems ? (
                  <span className="inline-flex items-baseline">
                    <span>Add</span>{" "}
                    <AnimatedNumber value={pendingSplitItems.length} className="mx-1" />{" "}
                    <span>tasks</span>
                  </span>
                ) : (
                  <span>Add task</span>
                )}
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
            className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
        description={inbox ? "Keep the full address, including any query parameters." : "Fix the boundary before publishing to a shared task."}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingCandidateId(null)}
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!/^https?:\/\//i.test(editingUrlValue.trim()) || !URL.canParse(editingUrlValue.trim()) || /\s/.test(editingUrlValue.trim())}
              onClick={saveEditedUrl}
              className="inline-flex min-h-11 sm:min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
    </fieldset>
  );
}
