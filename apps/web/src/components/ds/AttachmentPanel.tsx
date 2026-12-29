"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
} from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  Eye,
  Image as ImageIcon,
  ImagePlus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { AttachmentControls, AttachmentItem } from "@/lib/attachment-types";
import { ResponsiveDialog } from "@/components/ds/ResponsiveDialog";
import { ReactiveIcon, useIconTriggerControl } from "@/components/icons";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface AttachmentPanelProps {
  controls: AttachmentControls;
  shared: boolean;
  readOnly?: boolean;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const ALLOWED_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".heic", ".heif"];

const ACCEPT_ATTRIBUTE = [
  ...ALLOWED_EXTENSIONS,
  ...Array.from(ALLOWED_MIME_TYPES),
].join(",");

const MIME_TO_EXTENSION: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

const DOWNLOAD_REVOKE_DELAY_MS = 1000;

interface ThumbnailState {
  status: "loading" | "ready" | "error";
  url?: string;
  error?: string;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) {
    const kb = bytes / 1000;
    return `${kb % 1 === 0 ? kb.toFixed(0) : kb.toFixed(1).replace(/\.0$/, "")} KB`;
  }
  const mb = bytes / 1_000_000;
  return `${mb % 1 === 0 ? mb.toFixed(0) : mb.toFixed(1).replace(/\.0$/, "")} MB`;
}

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "";
  return name.slice(dot).toLowerCase();
}

function getFormatLabel(item: Pick<AttachmentItem, "type" | "name">): string {
  const mime = item.type.toLowerCase();
  if (mime === "image/png") return "PNG";
  if (mime === "image/jpeg") return "JPEG";
  if (mime === "image/webp") return "WebP";
  if (mime === "image/heic" || mime === "image/heif") return "HEIC";

  const ext = getFileExtension(item.name);
  if (ext === ".png") return "PNG";
  if (ext === ".jpg" || ext === ".jpeg") return "JPEG";
  if (ext === ".webp") return "WebP";
  if (ext === ".heic" || ext === ".heif") return "HEIC";
  return "Image";
}

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.toLowerCase().trim();
  if (ALLOWED_MIME_TYPES.has(mime)) return true;
  if (mime === "" || mime === "application/octet-stream") {
    return ALLOWED_EXTENSIONS.includes(getFileExtension(file.name));
  }
  return false;
}

function getFileValidationError(file: File, limit: number): string | null {
  const label = file.name.trim() || "Selected file";
  if (file.size === 0) {
    return `${label} is empty. Choose a PNG, JPEG, WebP, or HEIC image.`;
  }
  if (!isSupportedImageFile(file)) {
    return `${label} is not a supported format. Choose a PNG, JPEG, WebP, or HEIC image.`;
  }
  if (file.size > limit) {
    return `${label} is ${formatFileSize(file.size)}. The limit is ${formatFileSize(limit)}.`;
  }
  return null;
}

function normalizePastedFile(file: File): File {
  const trimmed = file.name.trim();
  if (trimmed.length > 0 && trimmed !== "blob") return file;
  const ext = MIME_TO_EXTENSION[file.type.toLowerCase()] ?? "png";
  try {
    return new File([file], `pasted-image.${ext}`, {
      type: file.type || "image/png",
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  }
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error.trim();
  }
  return fallback;
}

function AttachmentEmptyArtwork() {
  return (
    <svg viewBox="0 0 96 72" fill="none" className="h-18 w-24" aria-hidden="true">
      <rect
        x="16"
        y="16"
        width="56"
        height="40"
        rx="8"
        className="fill-muted stroke-border"
        strokeWidth="1.5"
      />
      <rect
        x="24"
        y="22"
        width="56"
        height="40"
        rx="8"
        className="fill-background stroke-border"
        strokeWidth="1.5"
      />
      <circle cx="38" cy="34" r="4.5" className="fill-accent stroke-brand-accent" strokeWidth="1.5" />
      <path
        d="M28 54l14-14 9 9 8-8 17 13"
        className="stroke-muted-foreground/60"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="74" cy="20" r="8" className="fill-accent stroke-brand-accent" strokeWidth="1.6" />
      <path
        d="M74 16.5v7M70.5 20h7"
        className="stroke-brand-accent"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface AttachmentCardProps {
  item: AttachmentItem;
  thumbnail: ThumbnailState | undefined;
  retrying: boolean;
  downloading: boolean;
  onRetryUpload: (id: string) => void;
  onRetryPreview: (id: string) => void;
  onOpenPreview: (item: AttachmentItem) => void;
  onDownload: (item: AttachmentItem) => void;
  onRequestRemove: (item: AttachmentItem) => void;
}

function AttachmentCard({
  item,
  thumbnail,
  retrying,
  downloading,
  onRetryUpload,
  onRetryPreview,
  onOpenPreview,
  onDownload,
  onRequestRemove,
}: AttachmentCardProps) {
  const previewTrigger = useIconTriggerControl();
  const downloadTrigger = useIconTriggerControl({ disabled: downloading });
  const retryTrigger = useIconTriggerControl({ disabled: retrying });
  const removeTrigger = useIconTriggerControl();
  const formatLabel = getFormatLabel(item);
  const sizeLabel = formatFileSize(item.size);
  const isSaved = item.status === "saved";
  const isPending = item.status === "pending";
  const isFailed = item.status === "failed";

  return (
    <li
      data-slot="attachment-item"
      data-status={item.status}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-start"
    >
      {/* Thumbnail or status frame */}
      <div className="shrink-0">
        {isSaved ? (
          <Button
            variant="ghost"
            type="button"
            onClick={() => onOpenPreview(item)}
            aria-label={`Preview ${item.name}`}
            className="group relative flex h-24 p-0 w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:border-brand-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-16 sm:w-20"
          >
            {thumbnail?.status === "ready" && thumbnail.url ? (
              // Object URL previews come from local blobs and cannot use next/image optimization.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbnail.url}
                alt={item.name}
                className="h-full w-full object-cover"
              />
            ) : thumbnail?.status === "error" ? (
              <div className="flex flex-col items-center gap-1 px-2 text-center">
                <ReactiveIcon
                  icon={AlertTriangle}
                  iconName="AlertTriangle"
                  serious
                  static
                  className="size-4 text-warning"
                />
                <span className="text-[11px] leading-tight text-muted-foreground">
                  No preview
                </span>
              </div>
            ) : (
              <Skeleton className="h-full w-full rounded-none" aria-label={`Loading preview for ${item.name}`} />
            )}
          </Button>
        ) : (
          <div
            aria-hidden="true"
            className={cn(
              "flex h-16 w-20 items-center justify-center rounded-lg border",
              isFailed
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-border bg-muted text-muted-foreground",
            )}
          >
            <ReactiveIcon
              icon={isFailed ? AlertTriangle : Clock}
              iconName={isFailed ? "AlertTriangle" : "Clock"}
              serious={isFailed}
              static
              className="size-5"
            />
          </div>
        )}
      </div>

      {/* Metadata and actions */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-medium leading-snug text-foreground [overflow-wrap:anywhere]">
              {item.name}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
              <span>{formatLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{sizeLabel}</span>
              {isPending && (
                <Badge variant="outline" size="sm">
                  Queued
                </Badge>
              )}
              {isFailed && (
                <Badge variant="destructive" size="sm">
                  Failed
                </Badge>
              )}
            </div>
          </div>
        </div>

        {isPending && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Queued locally. Uploads automatically when back online.
          </p>
        )}

        {isFailed && (
          <p role="alert" className="text-xs leading-relaxed text-destructive [overflow-wrap:anywhere]">
            {item.error?.trim() || "Upload failed. Try again."}
          </p>
        )}

        {isSaved && thumbnail?.status === "error" && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="[overflow-wrap:anywhere]">
              {thumbnail.error || "Preview could not load."}
            </span>
            <Button
              variant="link"
              type="button"
              onClick={() => onRetryPreview(item.id)}
              className="min-h-11 px-2 text-xs sm:min-h-7"
            >
              Retry preview
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {isSaved && (
            <>
              <Button
                variant="outline"
                type="button"
                {...previewTrigger.triggerProps}
                onClick={(event) => {
                  previewTrigger.triggerProps.onClick(event);
                  onOpenPreview(item);
                }}
                aria-label={`Open preview for ${item.name}`}
                className="min-h-11 px-3 text-xs sm:min-h-9"
              >
                <ReactiveIcon
                  icon={Eye}
                  preset="scale-pop"
                  triggerCount={previewTrigger.triggerCount}
                  className="size-3.5"
                />
                <span>Preview</span>
              </Button>

              <Button
                variant="outline"
                type="button"
                disabled={downloading}
                aria-busy={downloading || undefined}
                {...downloadTrigger.triggerProps}
                onClick={(event) => {
                  downloadTrigger.triggerProps.onClick(event);
                  onDownload(item);
                }}
                aria-label={`Download original ${item.name}`}
                className="min-h-11 px-3 text-xs sm:min-h-9"
              >
                <ReactiveIcon
                  icon={Download}
                  preset="nudge-down"
                  triggerCount={downloadTrigger.triggerCount}
                  className="size-3.5"
                />
                <span>{downloading ? "Downloading" : "Download"}</span>
              </Button>
            </>
          )}

          {isFailed && (
            <Button
              variant="outline"
              type="button"
              disabled={retrying}
              aria-busy={retrying || undefined}
              {...retryTrigger.triggerProps}
              onClick={(event) => {
                retryTrigger.triggerProps.onClick(event);
                onRetryUpload(item.id);
              }}
              aria-label={`Retry upload for ${item.name}`}
              className="min-h-11 px-3 text-xs sm:min-h-9"
            >
              <ReactiveIcon
                icon={RotateCcw}
                preset="spin-sync"
                syncing={retrying}
                triggerCount={retryTrigger.triggerCount}
                className="size-3.5"
              />
              <span>{retrying ? "Retrying" : "Retry"}</span>
            </Button>
          )}

          {item.canRemove && (
            <Button
              variant="ghost"
              type="button"
              {...removeTrigger.triggerProps}
              onClick={(event) => {
                removeTrigger.triggerProps.onClick(event);
                onRequestRemove(item);
              }}
              aria-label={`Remove ${item.name}`}
              className="min-h-11 px-3 text-xs text-destructive sm:min-h-9"
            >
              <ReactiveIcon
                icon={Trash2}
                iconName="Trash2"
                serious
                triggerCount={removeTrigger.triggerCount}
                className="size-3.5"
              />
              <span>Remove</span>
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Screenshot attachment panel for tasks and projects.
 * Supports accessible file choosing and clipboard image paste, displays size and
 * format validation errors, warns and asks confirmation before sharing originals,
 * handles queued/failed/retry states, manages preview/download object URLs safely,
 * and uses ResponsiveDialog for previews and confirmations.
 */
export function AttachmentPanel({ controls, shared, readOnly = false }: AttachmentPanelProps) {
  const { items, loading, limit, error: controlError, loadMore } = controls;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const readRef = useRef(controls.read);
  const addRef = useRef(controls.add);
  const retryRef = useRef(controls.retry);
  const removeRef = useRef(controls.remove);
  const loadMoreRef = useRef(controls.loadMore);
  const mountedRef = useRef(true);

  const thumbUrlsRef = useRef<Map<string, string>>(new Map());
  const thumbRequestSeqRef = useRef<Map<string, number>>(new Map());
  const downloadTimersRef = useRef<Map<ReturnType<typeof setTimeout>, string>>(new Map());

  const [thumbnails, setThumbnails] = useState<Record<string, ThumbnailState>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(() => new Set());
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(() => new Set());
  const [loadingMore, setLoadingMore] = useState(false);

  // Pending files awaiting explicit metadata confirmation before upload on shared targets.
  const [pendingShareFiles, setPendingShareFiles] = useState<File[] | null>(null);
  const [pendingShareWarnings, setPendingShareWarnings] = useState<string[]>([]);
  const [confirmingShare, setConfirmingShare] = useState(false);

  // Preview dialog state
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<ThumbnailState>({ status: "loading" });
  const [previewReloadCount, setPreviewReloadCount] = useState(0);

  // Remove confirmation dialog state
  const [removeTarget, setRemoveTarget] = useState<AttachmentItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const attachTrigger = useIconTriggerControl({ disabled: uploading });
  const emptyAttachTrigger = useIconTriggerControl({ disabled: uploading });
  const previewDownloadTrigger = useIconTriggerControl();

  useLayoutEffect(() => {
    readRef.current = controls.read;
    addRef.current = controls.add;
    retryRef.current = controls.retry;
    removeRef.current = controls.remove;
    loadMoreRef.current = controls.loadMore;
  });

  // Track mount status and revoke all object URLs and pending download timers on unmount.
  useEffect(() => {
    mountedRef.current = true;
    const thumbUrls = thumbUrlsRef.current;
    const thumbSeqs = thumbRequestSeqRef.current;
    const downloadTimers = downloadTimersRef.current;
    return () => {
      mountedRef.current = false;
      for (const url of thumbUrls.values()) {
        URL.revokeObjectURL(url);
      }
      thumbUrls.clear();
      thumbSeqs.clear();
      for (const [timer, url] of downloadTimers.entries()) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      downloadTimers.clear();
    };
  }, []);

  const previewItem = useMemo(
    () =>
      previewItemId
        ? items.find((item) => item.id === previewItemId && item.status === "saved") ?? null
        : null,
    [items, previewItemId],
  );
  const activePreviewId = previewItem?.id ?? null;

  const activeRemoveTarget = useMemo(
    () =>
      removeTarget && items.some((item) => item.id === removeTarget.id)
        ? removeTarget
        : null,
    [items, removeTarget],
  );

  // Keep saved item IDs stable so we only fetch thumbnails when membership/status changes.
  const savedItemIdsKey = useMemo(
    () =>
      items
        .filter((item) => item.status === "saved")
        .map((item) => item.id)
        .join("|"),
    [items],
  );

  const startThumbnailFetch = useCallback((id: string) => {
    const nextSeq = (thumbRequestSeqRef.current.get(id) ?? 0) + 1;
    thumbRequestSeqRef.current.set(id, nextSeq);

    readRef.current(id, true).then(
      (blob) => {
        if (!mountedRef.current || thumbRequestSeqRef.current.get(id) !== nextSeq) {
          return;
        }
        const prevUrl = thumbUrlsRef.current.get(id);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
        }
        const nextUrl = URL.createObjectURL(blob);
        thumbUrlsRef.current.set(id, nextUrl);
        setThumbnails((prev) => ({
          ...prev,
          [id]: { status: "ready", url: nextUrl },
        }));
      },
      (err: unknown) => {
        if (!mountedRef.current || thumbRequestSeqRef.current.get(id) !== nextSeq) {
          return;
        }
        setThumbnails((prev) => ({
          ...prev,
          [id]: {
            status: "error",
            error: extractErrorMessage(err, "Preview could not load."),
          },
        }));
      },
    );
  }, []);

  const handleRetryPreview = useCallback(
    (id: string) => {
      setThumbnails((prev) => ({
        ...prev,
        [id]: { status: "loading" },
      }));
      startThumbnailFetch(id);
    },
    [startThumbnailFetch],
  );

  // Load previews for saved items and revoke URLs for items that are no longer saved/present.
  useEffect(() => {
    const savedIds = savedItemIdsKey ? savedItemIdsKey.split("|") : [];
    const savedSet = new Set(savedIds);

    for (const [id, url] of Array.from(thumbUrlsRef.current.entries())) {
      if (!savedSet.has(id)) {
        URL.revokeObjectURL(url);
        thumbUrlsRef.current.delete(id);
        thumbRequestSeqRef.current.delete(id);
      }
    }

    for (const id of savedIds) {
      if (!thumbRequestSeqRef.current.has(id)) {
        startThumbnailFetch(id);
      }
    }
  }, [savedItemIdsKey, startThumbnailFetch]);

  // Dedicated object URL lifecycle for the preview dialog so closing always revokes its URL.
  useEffect(() => {
    if (!activePreviewId) return;

    let cancelled = false;
    let modalUrl: string | null = null;

    readRef.current(activePreviewId, true).then(
      (blob) => {
        if (cancelled) return;
        modalUrl = URL.createObjectURL(blob);
        setPreviewState({ status: "ready", url: modalUrl });
      },
      (err: unknown) => {
        if (cancelled) return;
        setPreviewState({
          status: "error",
          error: extractErrorMessage(err, "Preview could not load."),
        });
      },
    );

    return () => {
      cancelled = true;
      if (modalUrl) {
        URL.revokeObjectURL(modalUrl);
      }
    };
  }, [activePreviewId, previewReloadCount]);

  const runUploads = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    const errors: string[] = [];
    try {
      for (const file of files) {
        try {
          await addRef.current(file);
        } catch (err) {
          errors.push(
            extractErrorMessage(err, `Could not attach ${file.name || "selected image"}.`),
          );
        }
      }
    } finally {
      if (mountedRef.current) {
        setUploading(false);
        if (errors.length > 0) {
          setLocalError(errors.join(" "));
        }
      }
    }
  }, []);

  const handleIncomingFiles = useCallback(
    async (rawFiles: File[]) => {
      if (rawFiles.length === 0) return;
      setLocalError(null);

      const validFiles: File[] = [];
      const validationErrors: string[] = [];

      for (const file of rawFiles) {
        const message = getFileValidationError(file, limit);
        if (message) {
          validationErrors.push(message);
        } else {
          validFiles.push(file);
        }
      }

      if (validationErrors.length > 0) {
        setLocalError(validationErrors.join(" "));
      }

      if (validFiles.length === 0) return;

      if (shared) {
        setPendingShareWarnings(validationErrors);
        setPendingShareFiles(validFiles);
        return;
      }

      await runUploads(validFiles);
    },
    [limit, shared, runUploads],
  );

  const handleOpenPicker = useCallback(() => {
    if (uploading || readOnly) return;
    fileInputRef.current?.click();
  }, [uploading, readOnly]);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      if (readOnly) {
        event.target.value = "";
        return;
      }
      const files = event.target.files ? Array.from(event.target.files) : [];
      // Reset so choosing the same file again still triggers change.
      event.target.value = "";
      void handleIncomingFiles(files);
    },
    [handleIncomingFiles, readOnly],
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      if (readOnly) return;
      const files: File[] = [];
      const clipboardItems = event.clipboardData?.items;
      if (clipboardItems && clipboardItems.length > 0) {
        for (const entry of Array.from(clipboardItems)) {
          if (entry.kind === "file") {
            const file = entry.getAsFile();
            if (file) files.push(normalizePastedFile(file));
          }
        }
      }
      if (files.length === 0 && event.clipboardData?.files?.length) {
        for (const file of Array.from(event.clipboardData.files)) {
          files.push(normalizePastedFile(file));
        }
      }
      if (files.length === 0) return;
      event.preventDefault();
      void handleIncomingFiles(files);
    },
    [handleIncomingFiles, readOnly],
  );

  const handleConfirmShare = useCallback(async () => {
    if (!pendingShareFiles || confirmingShare) return;
    const filesToUpload = pendingShareFiles;
    setConfirmingShare(true);
    try {
      await runUploads(filesToUpload);
    } finally {
      if (mountedRef.current) {
        setConfirmingShare(false);
        setPendingShareFiles(null);
        setPendingShareWarnings([]);
      }
    }
  }, [pendingShareFiles, confirmingShare, runUploads]);

  const handleRetryUpload = useCallback(async (id: string) => {
    setLocalError(null);
    setRetryingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      await retryRef.current(id);
    } catch (err) {
      if (mountedRef.current) {
        setLocalError(extractErrorMessage(err, "Could not retry this upload. Try again."));
      }
    } finally {
      if (mountedRef.current) {
        setRetryingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    }
  }, []);

  const handleDownload = useCallback(async (item: AttachmentItem) => {
    if (downloadingIds.has(item.id)) return;
    setLocalError(null);
    setDownloadingIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
    try {
      const blob = await readRef.current(item.id, false);
      if (!mountedRef.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = item.name || "attachment";
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      const timer = setTimeout(() => {
        downloadTimersRef.current.delete(timer);
        URL.revokeObjectURL(url);
      }, DOWNLOAD_REVOKE_DELAY_MS);
      downloadTimersRef.current.set(timer, url);
    } catch (err) {
      if (mountedRef.current) {
        setLocalError(extractErrorMessage(err, `Could not download ${item.name}.`));
      }
    } finally {
      if (mountedRef.current) {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    }
  }, [downloadingIds]);

  const handleConfirmRemove = useCallback(async () => {
    if (!activeRemoveTarget || removing) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeRef.current(activeRemoveTarget.id);
      if (mountedRef.current) {
        if (previewItemId === activeRemoveTarget.id) {
          setPreviewItemId(null);
        }
        setRemoveTarget(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setRemoveError(
          extractErrorMessage(err, `Could not remove ${activeRemoveTarget.name}. Try again.`),
        );
      }
    } finally {
      if (mountedRef.current) {
        setRemoving(false);
      }
    }
  }, [activeRemoveTarget, removing, previewItemId]);

  const handleLoadMore = useCallback(async () => {
    if (!loadMoreRef.current || loadingMore) return;
    setLocalError(null);
    setLoadingMore(true);
    try {
      await loadMoreRef.current();
    } catch (err) {
      if (mountedRef.current) {
        setLocalError(extractErrorMessage(err, "Could not load more images. Try again."));
      }
    } finally {
      if (mountedRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loadingMore]);

  const combinedError = localError || controlError;
  const formattedLimit = formatFileSize(limit);
  const showEmpty = !loading && items.length === 0;
  const showLoadingSkeleton = loading && items.length === 0;
  const pendingCount = items.filter((item) => item.status === "pending").length;
  const failedCount = items.filter((item) => item.status === "failed").length;

  return (
    <section
      aria-label="Image attachments"
      data-slot="attachment-panel"
      onPaste={handlePaste}
      tabIndex={0}
      className="relative min-w-0 space-y-3 rounded-xl border border-border bg-background p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {/* Hidden file input triggered exclusively by branded buttons */}
      {!readOnly && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          onChange={handleFileChange}
          tabIndex={-1}
          aria-hidden="true"
          data-testid="attachment-file-input"
          className="sr-only"
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex items-start gap-1.5 text-sm font-semibold text-foreground">
            <ReactiveIcon icon={ImageIcon} static wrapperClassName="mt-0.5" className="size-4 text-muted-foreground" />
            <span>Images</span>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {items.length} attached · up to {formattedLimit} each
          </span>
          {pendingCount > 0 && (
            <Badge variant="outline" size="sm" className="tabular-nums">
              {pendingCount} queued
            </Badge>
          )}
          {failedCount > 0 && (
            <Badge variant="destructive" size="sm" className="tabular-nums">
              {failedCount} failed
            </Badge>
          )}
        </div>

        {!showEmpty && !readOnly && (
          <Button
            variant="outline"
            type="button"
            disabled={uploading}
            aria-busy={uploading || undefined}
            {...attachTrigger.triggerProps}
            onClick={(event) => {
              attachTrigger.triggerProps.onClick(event);
              handleOpenPicker();
            }}
            className="min-h-11 px-3 text-xs sm:min-h-9"
          >
            <ReactiveIcon
              icon={ImagePlus}
              preset="scale-pop"
              triggerCount={attachTrigger.triggerCount}
              className="size-3.5"
            />
            <span>{uploading ? "Attaching" : "Attach image"}</span>
          </Button>
        )}
      </div>

      {/* Persistent metadata warning on shared targets */}
      {shared && !readOnly && (
        <div
          role="note"
          data-slot="attachment-metadata-warning"
          className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-accent/60 px-3 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            className="mt-0.5 size-4 text-warning"
          />
          <p className="min-w-0 flex-1">
            Previews remove photo metadata. Original files stay available for download and may
            include location and camera details. You will be asked to confirm before sharing an
            original.
          </p>
        </div>
      )}

      {/* Inline validation or server error */}
      {combinedError && (
        <div
          role="alert"
          data-slot="attachment-error"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive"
        >
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            className="mt-0.5 size-4 text-destructive"
          />
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{combinedError}</div>
          {localError && (
            <Button
              variant="link"
              type="button"
              onClick={() => setLocalError(null)}
              aria-label="Dismiss error"
              className="min-h-11 px-2 text-xs text-destructive sm:min-h-8"
            >
              Dismiss
            </Button>
          )}
        </div>
      )}

      {/* Loading state */}
      {showLoadingSkeleton && (
        <div role="status" aria-label="Loading attached images" className="space-y-2.5">
          <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
            <Skeleton className="h-16 w-20 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2 pt-1">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
            <Skeleton className="h-16 w-20 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2 pt-1">
              <Skeleton className="h-4 w-36 max-w-full" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        </div>
      )}

      {/* Empty state */}
      {showEmpty && (
        <div
          role="status"
          data-slot="attachment-empty"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-7 text-center"
        >
          <AttachmentEmptyArtwork />
          <h3 className="mt-3 text-base font-semibold tracking-tight text-foreground">
            No images attached
          </h3>
          <p className="mt-1 max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
            {readOnly ? (
              "Nothing attached."
            ) : (
              <>
                Paste a screenshot here or choose a PNG, JPEG, WebP, or HEIC file up to{" "}
                <span className="whitespace-nowrap tabular-nums">{formattedLimit}</span>.
              </>
            )}
          </p>
          {!readOnly && (
            <Button
              variant="outline"
              type="button"
              disabled={uploading}
              aria-busy={uploading || undefined}
              {...emptyAttachTrigger.triggerProps}
              onClick={(event) => {
                emptyAttachTrigger.triggerProps.onClick(event);
                handleOpenPicker();
              }}
              className="mt-4 min-h-11 gap-2 px-4"
            >
              <ReactiveIcon
                icon={ImagePlus}
                preset="scale-pop"
                triggerCount={emptyAttachTrigger.triggerCount}
                className="size-4"
              />
              <span>{uploading ? "Attaching" : "Attach image"}</span>
            </Button>
          )}
        </div>
      )}

      {/* Attachment list */}
      {!showEmpty && !showLoadingSkeleton && (
        <>
          <ul className="space-y-2.5" aria-label="Attached images list">
            {items.map((item) => (
              <AttachmentCard
                key={item.id}
                item={readOnly ? { ...item, canRemove: false } : item}
                thumbnail={thumbnails[item.id]}
                retrying={retryingIds.has(item.id)}
                downloading={downloadingIds.has(item.id)}
                onRetryUpload={(id) => void handleRetryUpload(id)}
                onRetryPreview={handleRetryPreview}
                onOpenPreview={(target) => {
                  setPreviewState({ status: "loading" });
                  setPreviewItemId(target.id);
                }}
                onDownload={(target) => void handleDownload(target)}
                onRequestRemove={(target) => {
                  setRemoveError(null);
                  setRemoveTarget(target);
                }}
              />
            ))}
          </ul>

          {!readOnly && (
            <p className="text-xs text-muted-foreground">
              Paste an image while this section is focused, or use Attach image.
            </p>
          )}

          {loadMore && (
            <div className="pt-1">
              <Button
                variant="outline"
                type="button"
                disabled={loadingMore}
                aria-busy={loadingMore || undefined}
                onClick={() => void handleLoadMore()}
                className="min-h-11 w-full px-4 text-xs sm:min-h-9"
              >
                {loadingMore ? "Loading more" : "Load more images"}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Shared original metadata confirmation dialog / phone bottom sheet */}
      <ResponsiveDialog
        open={pendingShareFiles !== null}
        onOpenChange={(next) => {
          if (!next && !confirmingShare) {
            setPendingShareFiles(null);
            setPendingShareWarnings([]);
          }
        }}
        title={
          pendingShareFiles && pendingShareFiles.length > 1
            ? "Share original images?"
            : "Share original image?"
        }
        description="This item is shared with project members. Previews remove photo metadata, but original files remain available for download and may include location and camera details."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              disabled={confirmingShare}
              onClick={() => {
                setPendingShareFiles(null);
                setPendingShareWarnings([]);
              }}
              className="min-h-11 px-4 sm:min-h-9"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={confirmingShare}
              aria-busy={confirmingShare || undefined}
              onClick={() => void handleConfirmShare()}
              className="min-h-11 px-4 sm:min-h-9"
            >
              {confirmingShare
                ? "Uploading"
                : pendingShareFiles && pendingShareFiles.length > 1
                  ? "Share originals"
                  : "Share original"}
            </Button>
          </>
        }
      >
        {pendingShareFiles && (
          <div className="space-y-3">
            {pendingShareWarnings.length > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
              >
                <ReactiveIcon
                  icon={AlertTriangle}
                  iconName="AlertTriangle"
                  serious
                  static
                  className="mt-0.5 size-4 text-destructive"
                />
                <span className="[overflow-wrap:anywhere]">
                  {pendingShareWarnings.join(" ")}
                </span>
              </div>
            )}
            <div className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-accent/60 p-3 text-xs leading-relaxed text-foreground">
              <ReactiveIcon
                icon={AlertTriangle}
                iconName="AlertTriangle"
                serious
                static
                className="mt-0.5 size-4 text-warning"
              />
              <p>
                Confirm that you want project members to be able to download the original file.
              </p>
            </div>
            <ul className="space-y-2">
              {pendingShareFiles.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs"
                >
                  <span className="min-w-0 flex-1 font-medium text-foreground [overflow-wrap:anywhere]">
                    {file.name || "Pasted image"}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatFileSize(file.size)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </ResponsiveDialog>

      {/* Preview dialog / phone bottom sheet */}
      <ResponsiveDialog
        open={previewItem !== null}
        onOpenChange={(next) => {
          if (!next) setPreviewItemId(null);
        }}
        title={previewItem?.name ?? "Image preview"}
        titleClassName="[overflow-wrap:anywhere]"
        description={
          previewItem
            ? `${getFormatLabel(previewItem)} · ${formatFileSize(previewItem.size)} · Preview has photo metadata removed.`
            : undefined
        }
        detent="full"
        className="sm:max-w-2xl"
        footer={
          previewItem ? (
            <>
              <Button
                variant="outline"
                type="button"
                onClick={() => setPreviewItemId(null)}
                className="min-h-11 px-4 sm:min-h-9"
              >
                Close preview
              </Button>
              <Button
                type="button"
                disabled={downloadingIds.has(previewItem.id)}
                aria-busy={downloadingIds.has(previewItem.id) || undefined}
                {...previewDownloadTrigger.triggerProps}
                onClick={(event) => {
                  previewDownloadTrigger.triggerProps.onClick(event);
                  void handleDownload(previewItem);
                }}
                className="min-h-11 gap-2 px-4 sm:min-h-9"
              >
                <ReactiveIcon
                  icon={Download}
                  preset="nudge-down"
                  triggerCount={previewDownloadTrigger.triggerCount}
                  className="size-4"
                />
                <span>
                  {downloadingIds.has(previewItem.id) ? "Downloading" : "Download original"}
                </span>
              </Button>
            </>
          ) : undefined
        }
      >
        {previewItem && (
          <div className="space-y-3">
            {previewState.status === "loading" && (
              <Skeleton
                className="h-64 w-full rounded-lg"
                aria-label="Loading full image preview"
              />
            )}

            {previewState.status === "error" && (
              <div
                role="alert"
                className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-8 text-center"
              >
                <ReactiveIcon
                  icon={AlertTriangle}
                  iconName="AlertTriangle"
                  serious
                  static
                  className="size-6 text-destructive"
                />
                <p className="max-w-[38ch] text-sm text-destructive [overflow-wrap:anywhere]">
                  {previewState.error || "Preview could not load."}
                </p>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => {
                    setPreviewState({ status: "loading" });
                    setPreviewReloadCount((count) => count + 1);
                  }}
                  className="min-h-11 px-4 sm:min-h-9"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>Retry preview</span>
                </Button>
              </div>
            )}

            {previewState.status === "ready" && previewState.url && (
              <div className="flex items-center justify-center overflow-hidden rounded-lg border border-border bg-muted p-2">
                {/* Object URL previews come from local blobs and cannot use next/image optimization. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewState.url}
                  alt={previewItem.name}
                  className="max-h-[58dvh] w-auto max-w-full rounded object-contain"
                />
              </div>
            )}

            {shared && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Original downloads may include location and camera details.
              </p>
            )}
          </div>
        )}
      </ResponsiveDialog>

      {/* Removal confirmation dialog / phone bottom sheet */}
      <ResponsiveDialog
        open={activeRemoveTarget !== null}
        onOpenChange={(next) => {
          if (!next && !removing) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
        title="Remove image?"
        description={
          activeRemoveTarget
            ? shared
              ? `Remove ${activeRemoveTarget.name} from this shared item. Project members will no longer see it.`
              : `Remove ${activeRemoveTarget.name}. This cannot be undone.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              disabled={removing}
              onClick={() => {
                setRemoveTarget(null);
                setRemoveError(null);
              }}
              className="min-h-11 px-4 sm:min-h-9"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              type="button"
              disabled={removing}
              aria-busy={removing || undefined}
              onClick={() => void handleConfirmRemove()}
              className="min-h-11 gap-2 px-4 sm:min-h-9"
            >
              <ReactiveIcon
                icon={Trash2}
                iconName="Trash2"
                serious
                static
                className="size-4"
              />
              <span>{removing ? "Removing" : "Remove image"}</span>
            </Button>
          </>
        }
      >
        {removeError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive"
          >
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              className="mt-0.5 size-4 text-destructive"
            />
            <span className="[overflow-wrap:anywhere]">{removeError}</span>
          </div>
        )}
      </ResponsiveDialog>
    </section>
  );
}
