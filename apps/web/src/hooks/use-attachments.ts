"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InboxScope } from "@todowow/shared";
import {
  DEFAULT_ATTACHMENT_LIMIT,
  type Attachment,
  type AttachmentControls,
  type AttachmentItem,
  type AttachmentTarget,
} from "@/lib/attachment-types";
import {
  AttachmentApiError,
  fetchAttachmentBlob,
  fetchAttachmentList,
  isRetryableAttachmentError,
  makeAttachmentTargetKey,
  normalizeAttachmentMimeType,
  openAttachmentQueue,
  removeRemoteAttachment,
  subscribeAttachmentChanges,
  syncQueuedAttachments,
  uploadQueuedDraftNow,
  type QueuedAttachment,
} from "@/lib/attachments";
import type { LocalWorkspaceProject } from "@/lib/workspace";

const INITIAL_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 30_000;

export interface AttachmentSyncStatus {
  syncing: boolean;
  pendingCount: number;
  error: string | null;
}

interface TargetAttachmentState {
  identity: string | null;
  savedItems: Attachment[];
  queuedItems: QueuedAttachment[];
  nextCursor: string | null;
  limit: number;
  loading: boolean;
  error: string | null;
}

const EMPTY_TARGET_STATE: TargetAttachmentState = {
  identity: null,
  savedItems: [],
  queuedItems: [],
  nextCursor: null,
  limit: DEFAULT_ATTACHMENT_LIMIT,
  loading: false,
  error: null,
};

function makeTargetIdentity(target: AttachmentTarget | null): string | null {
  if (!target) return null;
  return JSON.stringify([
    target.scope.ownerId,
    target.scope.generation,
    target.scope.grantId,
    target.scope.projectId,
    target.taskId,
  ]);
}

function mergeAttachmentItems(
  saved: ReadonlyArray<Attachment>,
  queued: ReadonlyArray<QueuedAttachment>,
): AttachmentItem[] {
  const savedIds = new Set(saved.map(item => item.id));
  const merged: AttachmentItem[] = saved.map(item => ({
    ...item,
    status: "saved",
  }));
  for (const draft of queued) {
    if (savedIds.has(draft.id)) continue;
    merged.push({
      id: draft.id,
      name: draft.name,
      size: draft.size,
      type: draft.type,
      canRemove: true,
      status: draft.status,
      ...(draft.error !== undefined ? { error: draft.error } : {}),
    });
  }
  return merged;
}

function upsertSavedAttachment(
  current: ReadonlyArray<Attachment>,
  incoming: Attachment,
): Attachment[] {
  const index = current.findIndex(item => item.id === incoming.id);
  if (index === -1) return [...current, incoming];
  const next = [...current];
  next[index] = incoming;
  return next;
}

function appendUniqueAttachments(
  current: ReadonlyArray<Attachment>,
  incoming: ReadonlyArray<Attachment>,
): Attachment[] {
  if (incoming.length === 0) return [...current];
  const seen = new Set(current.map(item => item.id));
  const next = [...current];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  return next;
}

function buildGrantSignature(
  projects: ReadonlyArray<Pick<LocalWorkspaceProject, "grantId" | "projectId">>,
): string {
  if (projects.length === 0) return "";
  return projects
    .map(project => `${project.grantId}:${project.projectId}`)
    .sort()
    .join(",");
}

export function useAttachments(target: AttachmentTarget | null, waiting = false): AttachmentControls {
  const ownerId = target?.scope.ownerId ?? "";
  const generation = target?.scope.generation ?? "";
  const grantId = target?.scope.grantId ?? "";
  const projectId = target?.scope.projectId ?? "";
  const taskId = target?.taskId ?? null;
  const targetIdentity = makeTargetIdentity(target);

  const stableTarget = useMemo<AttachmentTarget | null>(() => {
    if (!targetIdentity || !ownerId || !generation || !grantId || !projectId) {
      return null;
    }
    return {
      scope: { ownerId, generation, grantId, projectId },
      taskId,
    };
  }, [targetIdentity, ownerId, generation, grantId, projectId, taskId]);

  const targetKey = useMemo(
    () => (stableTarget ? makeAttachmentTargetKey(stableTarget) : null),
    [stableTarget],
  );

  const [state, setState] = useState<TargetAttachmentState>(EMPTY_TARGET_STATE);

  const currentState = useMemo<TargetAttachmentState>(() => {
    if (state.identity === targetIdentity) return state;
    return {
      ...EMPTY_TARGET_STATE,
      identity: targetIdentity,
      loading: targetIdentity !== null,
    };
  }, [state, targetIdentity]);

  const { savedItems, queuedItems, nextCursor, limit, loading, error } = currentState;

  const targetRef = useRef<AttachmentTarget | null>(stableTarget);
  const identityRef = useRef<string | null>(targetIdentity);
  const limitRef = useRef<number>(limit);
  const cursorRef = useRef<string | null>(nextCursor);
  const savedRef = useRef<Attachment[]>(savedItems);
  const queuedRef = useRef<QueuedAttachment[]>(queuedItems);
  const loadingMoreRef = useRef<boolean>(false);

  const updateForIdentity = useCallback(
    (expectedIdentity: string, updater: (prev: TargetAttachmentState) => TargetAttachmentState) => {
      setState(prev => {
        if (identityRef.current !== expectedIdentity) return prev;
        const base =
          prev.identity === expectedIdentity
            ? prev
            : { ...EMPTY_TARGET_STATE, identity: expectedIdentity };
        return updater(base);
      });
    },
    [],
  );

  useEffect(() => {
    targetRef.current = stableTarget;
    identityRef.current = targetIdentity;
  }, [stableTarget, targetIdentity]);

  useEffect(() => {
    limitRef.current = limit;
  }, [limit]);

  useEffect(() => {
    cursorRef.current = nextCursor;
  }, [nextCursor]);

  useEffect(() => {
    savedRef.current = savedItems;
  }, [savedItems]);

  useEffect(() => {
    queuedRef.current = queuedItems;
  }, [queuedItems]);

  const loadLocalQueue = useCallback(
    async (activeTarget: AttachmentTarget, expectedIdentity: string) => {
      try {
        const queue = await openAttachmentQueue({
          ownerId: activeTarget.scope.ownerId,
          generation: activeTarget.scope.generation,
        });
        try {
          const items = await queue.listForTarget(activeTarget);
          updateForIdentity(expectedIdentity, prev => ({ ...prev, queuedItems: items }));
        } finally {
          queue.close();
        }
      } catch {
        // Keep current queue state if local storage is temporarily unavailable.
      }
    },
    [updateForIdentity],
  );

  useEffect(() => {
    let active = true;
    const activeIdentity = targetIdentity;
    const activeTarget = stableTarget;
    loadingMoreRef.current = false;

    if (!activeTarget || !activeIdentity || !targetKey) {
      return;
    }

    const inboxScope: InboxScope = {
      ownerId: activeTarget.scope.ownerId,
      generation: activeTarget.scope.generation,
    };

    const loadInitial = async () => {
      await loadLocalQueue(activeTarget, activeIdentity);
      if (!active || identityRef.current !== activeIdentity) return;

      if (waiting || (typeof navigator !== "undefined" && !navigator.onLine)) {
        updateForIdentity(activeIdentity, prev => ({ ...prev, loading: false }));
        return;
      }

      try {
        const page = await fetchAttachmentList(activeTarget, null);
        if (!active || identityRef.current !== activeIdentity) return;
        updateForIdentity(activeIdentity, prev => ({
          ...prev,
          savedItems: page.items,
          nextCursor: page.after,
          limit: page.limit,
          error: null,
          loading: false,
        }));
      } catch (err) {
        if (!active || identityRef.current !== activeIdentity) return;
        const apiError =
          err instanceof AttachmentApiError ? err : new AttachmentApiError("offline");
        if (apiError.kind === "revoked") {
          const queue = await openAttachmentQueue(inboxScope).catch(() => null);
          if (queue) {
            try {
              await queue.purgeGrantPair(
                activeTarget.scope.grantId,
                activeTarget.scope.projectId,
              );
            } finally {
              queue.close();
            }
          }
          updateForIdentity(activeIdentity, () => ({
            ...EMPTY_TARGET_STATE,
            identity: activeIdentity,
            loading: false,
            error: apiError.message,
          }));
          return;
        }
        updateForIdentity(activeIdentity, prev => ({
          ...prev,
          loading: false,
          error: apiError.message,
        }));
      }
    };

    void loadInitial();
    window.addEventListener("online", loadInitial);

    const unsubscribe = subscribeAttachmentChanges(inboxScope, event => {
      if (!active || identityRef.current !== activeIdentity) return;
      if (event.type === "revoked") {
        if (event.grantIds?.includes(activeTarget.scope.grantId)) {
          updateForIdentity(activeIdentity, () => ({
            ...EMPTY_TARGET_STATE,
            identity: activeIdentity,
            loading: false,
            error: new AttachmentApiError("revoked").message,
          }));
        }
        return;
      }
      if (event.targetKey && event.targetKey !== targetKey) return;
      if (event.type === "uploaded" && event.attachment) {
        const uploaded = event.attachment;
        updateForIdentity(activeIdentity, prev => ({
          ...prev,
          savedItems: upsertSavedAttachment(prev.savedItems, uploaded),
          error: null,
        }));
      }
      void loadLocalQueue(activeTarget, activeIdentity);
    });

    return () => {
      active = false;
      window.removeEventListener("online", loadInitial);
      unsubscribe();
    };
  }, [stableTarget, targetIdentity, targetKey, loadLocalQueue, updateForIdentity, waiting]);

  const add = useCallback(
    async (file: File): Promise<void> => {
      const activeTarget = targetRef.current;
      const expectedIdentity = identityRef.current;
      if (!activeTarget || !expectedIdentity) {
        const err = new AttachmentApiError("invalid", null, "Select a task or project first.");
        throw err;
      }

      if (file.size <= 0) {
        const err = new AttachmentApiError("invalid", null, "This file is empty.");
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: err.message }));
        throw err;
      }

      if (file.size > limitRef.current) {
        const err = new AttachmentApiError(
          "too_large",
          413,
          `This file is larger than the ${limitRef.current.toLocaleString("en-US")} byte limit.`,
        );
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: err.message }));
        throw err;
      }

      const mimeType = normalizeAttachmentMimeType(file);
      if (!mimeType) {
        const err = new AttachmentApiError("unsupported", 415);
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: err.message }));
        throw err;
      }

      const id = crypto.randomUUID();
      const inboxScope: InboxScope = {
        ownerId: activeTarget.scope.ownerId,
        generation: activeTarget.scope.generation,
      };

      const queue = await openAttachmentQueue(inboxScope);
      let draft: QueuedAttachment;
      try {
        draft = await queue.enqueue(activeTarget, file, { id, type: mimeType });
      } finally {
        queue.close();
      }

      updateForIdentity(expectedIdentity, prev => ({
        ...prev,
        queuedItems: [...prev.queuedItems.filter(item => item.id !== draft.id), draft],
        error: null,
      }));

      if (waiting) return;
      const outcome = await uploadQueuedDraftNow(activeTarget, draft.id);
      if (identityRef.current !== expectedIdentity) return;

      if (outcome.attachment) {
        const saved = outcome.attachment;
        updateForIdentity(expectedIdentity, prev => ({
          ...prev,
          savedItems: upsertSavedAttachment(prev.savedItems, saved),
          queuedItems: prev.queuedItems.filter(item => item.id !== draft.id),
          error: null,
        }));
        return;
      }

      if (outcome.error) {
        if (outcome.error.kind === "revoked") {
          updateForIdentity(expectedIdentity, () => ({
            ...EMPTY_TARGET_STATE,
            identity: expectedIdentity,
            loading: false,
            error: outcome.error!.message,
          }));
        } else {
          await loadLocalQueue(activeTarget, expectedIdentity);
          updateForIdentity(expectedIdentity, prev => ({
            ...prev,
            error: outcome.error!.message,
          }));
        }
      }
    },
    [loadLocalQueue, updateForIdentity, waiting],
  );

  const retry = useCallback(
    async (id: string): Promise<void> => {
      const activeTarget = targetRef.current;
      const expectedIdentity = identityRef.current;
      if (!activeTarget || !expectedIdentity) return;

      const inboxScope: InboxScope = {
        ownerId: activeTarget.scope.ownerId,
        generation: activeTarget.scope.generation,
      };

      updateForIdentity(expectedIdentity, prev => ({ ...prev, error: null }));
      const result = await syncQueuedAttachments(inboxScope, {
        onlyIds: [id],
        active: () => identityRef.current === expectedIdentity,
      });

      if (identityRef.current !== expectedIdentity) return;

      if (result.error?.kind === "revoked") {
        updateForIdentity(expectedIdentity, () => ({
          ...EMPTY_TARGET_STATE,
          identity: expectedIdentity,
          loading: false,
          error: result.error!.message,
        }));
        return;
      }

      await loadLocalQueue(activeTarget, expectedIdentity);
      if (identityRef.current !== expectedIdentity) return;

      if (result.error) {
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: result.error!.message }));
      } else if (result.uploaded > 0) {
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: null }));
      }
    },
    [loadLocalQueue, updateForIdentity],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const activeTarget = targetRef.current;
      const expectedIdentity = identityRef.current;
      if (!activeTarget || !expectedIdentity) return;

      const inboxScope: InboxScope = {
        ownerId: activeTarget.scope.ownerId,
        generation: activeTarget.scope.generation,
      };
      const isQueued = queuedRef.current.some(item => item.id === id);
      const isSaved = savedRef.current.some(item => item.id === id);

      if (isQueued) {
        const queue = await openAttachmentQueue(inboxScope);
        try {
          await queue.remove(id);
        } finally {
          queue.close();
        }
        updateForIdentity(expectedIdentity, prev => ({
          ...prev,
          queuedItems: prev.queuedItems.filter(item => item.id !== id),
          error: null,
        }));
        if (!isSaved) return;
      }

      try {
        await removeRemoteAttachment(activeTarget, id);
        updateForIdentity(expectedIdentity, prev => ({
          ...prev,
          savedItems: prev.savedItems.filter(item => item.id !== id),
          error: null,
        }));
      } catch (err) {
        const apiError =
          err instanceof AttachmentApiError ? err : new AttachmentApiError("offline");
        if (identityRef.current === expectedIdentity) {
          if (apiError.kind === "revoked") {
            const queue = await openAttachmentQueue(inboxScope).catch(() => null);
            if (queue) {
              try {
                await queue.purgeGrantPair(
                  activeTarget.scope.grantId,
                  activeTarget.scope.projectId,
                );
              } finally {
                queue.close();
              }
            }
            updateForIdentity(expectedIdentity, () => ({
              ...EMPTY_TARGET_STATE,
              identity: expectedIdentity,
              loading: false,
              error: apiError.message,
            }));
          } else if (apiError.kind === "not_found") {
            updateForIdentity(expectedIdentity, prev => ({
              ...prev,
              savedItems: prev.savedItems.filter(item => item.id !== id),
              error: apiError.message,
            }));
          } else {
            updateForIdentity(expectedIdentity, prev => ({
              ...prev,
              error: apiError.message,
            }));
          }
        }
        throw apiError;
      }
    },
    [updateForIdentity],
  );

  const read = useCallback(
    async (id: string, preview: boolean): Promise<Blob> => {
      const activeTarget = targetRef.current;
      const expectedIdentity = identityRef.current;
      if (!activeTarget || !expectedIdentity) {
        throw new AttachmentApiError("invalid");
      }

      const inboxScope: InboxScope = {
        ownerId: activeTarget.scope.ownerId,
        generation: activeTarget.scope.generation,
      };

      // Prefer local queued file bytes for unsent or failed drafts.
      const queue = await openAttachmentQueue(inboxScope).catch(() => null);
      if (queue) {
        try {
          const localDraft = await queue.get(id);
          if (
            localDraft &&
            localDraft.grantId === activeTarget.scope.grantId &&
            localDraft.projectId === activeTarget.scope.projectId &&
            localDraft.taskId === activeTarget.taskId
          ) {
            return localDraft.blob;
          }
        } finally {
          queue.close();
        }
      }

      try {
        return await fetchAttachmentBlob(activeTarget, id, preview);
      } catch (err) {
        const apiError =
          err instanceof AttachmentApiError ? err : new AttachmentApiError("offline");
        if (identityRef.current === expectedIdentity) {
          if (apiError.kind === "revoked") {
            const purgeQueue = await openAttachmentQueue(inboxScope).catch(() => null);
            if (purgeQueue) {
              try {
                await purgeQueue.purgeGrantPair(
                  activeTarget.scope.grantId,
                  activeTarget.scope.projectId,
                );
              } finally {
                purgeQueue.close();
              }
            }
            updateForIdentity(expectedIdentity, () => ({
              ...EMPTY_TARGET_STATE,
              identity: expectedIdentity,
              loading: false,
              error: apiError.message,
            }));
          } else {
            updateForIdentity(expectedIdentity, prev => ({
              ...prev,
              error: apiError.message,
            }));
          }
        }
        throw apiError;
      }
    },
    [updateForIdentity],
  );

  const loadMoreImpl = useCallback(async (): Promise<void> => {
    const activeTarget = targetRef.current;
    const expectedIdentity = identityRef.current;
    const cursor = cursorRef.current;
    if (!activeTarget || !expectedIdentity || cursor === null || loadingMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    try {
      const page = await fetchAttachmentList(activeTarget, cursor);
      updateForIdentity(expectedIdentity, prev => ({
        ...prev,
        savedItems: appendUniqueAttachments(prev.savedItems, page.items),
        nextCursor: page.after,
        limit: page.limit,
        error: null,
      }));
    } catch (err) {
      const apiError =
        err instanceof AttachmentApiError ? err : new AttachmentApiError("offline");
      if (apiError.kind === "revoked") {
        updateForIdentity(expectedIdentity, () => ({
          ...EMPTY_TARGET_STATE,
          identity: expectedIdentity,
          loading: false,
          error: apiError.message,
        }));
      } else {
        updateForIdentity(expectedIdentity, prev => ({ ...prev, error: apiError.message }));
      }
    } finally {
      loadingMoreRef.current = false;
    }
  }, [updateForIdentity]);

  const items = useMemo(
    () => mergeAttachmentItems(savedItems, queuedItems),
    [savedItems, queuedItems],
  );

  return {
    items,
    loading,
    limit,
    error,
    add,
    retry,
    remove,
    read,
    loadMore: nextCursor !== null ? loadMoreImpl : undefined,
  };
}

export function useAttachmentSync(
  scope: InboxScope,
  projects: LocalWorkspaceProject[],
): AttachmentSyncStatus {
  const { ownerId, generation } = scope;
  const grantSignature = useMemo(() => buildGrantSignature(projects.filter(project =>
    !project.creating && !project.pending.some(op => op.kind === "task.create")
  )), [projects]);

  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const projectsRef = useRef<LocalWorkspaceProject[]>(projects);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  const triggerSyncRef = useRef<((resetBackoff?: boolean) => void) | null>(null);

  useEffect(() => {
    if (!ownerId || !generation) return;

    const stableScope: InboxScope = { ownerId, generation };
    let closed = false;
    let running = false;
    let queued = false;
    let delay = INITIAL_RETRY_DELAY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const runSync = async (resetBackoff = false) => {
      if (resetBackoff) {
        delay = INITIAL_RETRY_DELAY_MS;
      }
      clearTimer();
      if (closed) return;

      // Never discard queued drafts while workspace projects are still empty during startup.
      const currentProjects = projectsRef.current;
      if (currentProjects.length === 0) {
        return;
      }

      if (running) {
        queued = true;
        return;
      }

      running = true;
      queued = false;
      setSyncing(true);

      let shouldRetry = false;
      try {
        const result = await syncQueuedAttachments(stableScope, {
          projects: currentProjects,
          active: () => !closed,
        });
        if (closed) return;
        setPendingCount(result.pending);
        if (result.error) {
          setError(result.error.message);
          if (result.pending > 0 && isRetryableAttachmentError(result.error.kind)) {
            shouldRetry = true;
          }
        } else if (result.purged > 0) {
          delay = INITIAL_RETRY_DELAY_MS;
          setError(new AttachmentApiError("revoked").message);
        } else {
          delay = INITIAL_RETRY_DELAY_MS;
          setError(null);
        }
      } catch (err) {
        if (closed) return;
        const apiError =
          err instanceof AttachmentApiError ? err : new AttachmentApiError("offline");
        setError(apiError.message);
        if (isRetryableAttachmentError(apiError.kind)) {
          shouldRetry = true;
        }
      } finally {
        running = false;
        if (!closed) {
          setSyncing(false);
        }
      }

      if (closed) return;

      if (queued) {
        void runSync(false);
        return;
      }

      if (
        shouldRetry &&
        (typeof document === "undefined" || !document.hidden) &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        const wait = delay;
        delay = Math.min(delay * 2, MAX_RETRY_DELAY_MS);
        timer = setTimeout(() => {
          void runSync(false);
        }, wait);
      }
    };

    triggerSyncRef.current = (resetBackoff = false) => {
      void runSync(resetBackoff);
    };

    const resume = () => {
      clearTimer();
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }
      if (typeof document === "undefined" || !document.hidden) {
        void runSync(true);
      }
    };

    const unsubscribe = subscribeAttachmentChanges(stableScope, event => {
      if (closed) return;
      if (event.type === "revoked") {
        setError(new AttachmentApiError("revoked").message);
      }
      if (event.type === "changed" || event.type === "uploaded") {
        void openAttachmentQueue(stableScope)
          .then(async queue => {
            try {
              const all = await queue.getAll();
              if (closed) return;
              const pending = all.filter(item => item.status === "pending").length;
              setPendingCount(pending);
              if (
                event.type === "changed" &&
                pending > 0 &&
                !running &&
                timer === undefined &&
                projectsRef.current.length > 0 &&
                (typeof document === "undefined" || !document.hidden) &&
                (typeof navigator === "undefined" || navigator.onLine)
              ) {
                const wait = delay;
                delay = Math.min(delay * 2, MAX_RETRY_DELAY_MS);
                timer = setTimeout(() => {
                  timer = undefined;
                  void runSync(false);
                }, wait);
              }
            } finally {
              queue.close();
            }
          })
          .catch(() => {});
      }
    });

    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);

    if (projectsRef.current.length > 0) {
      void runSync(true);
    }

    return () => {
      closed = true;
      triggerSyncRef.current = null;
      clearTimer();
      unsubscribe();
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ownerId, generation]);

  useEffect(() => {
    if (!ownerId || !generation) return;
    if (!grantSignature) return;
    // Never purge from the local projects list because it may be partial or stale;
    // trigger an authoritative server grant check instead.
    triggerSyncRef.current?.(true);
  }, [ownerId, generation, grantSignature]);

  return { syncing, pendingCount, error };
}
