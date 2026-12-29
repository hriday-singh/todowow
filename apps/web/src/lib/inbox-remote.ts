import { validPrivateUrls } from "@todowow/shared";
import type { InboxOperation, InboxPage, InboxScope, InboxTask } from "@todowow/shared";
import type { InboxRemote } from "./inbox";

export type InboxRemoteErrorKind = "auth" | "blocked" | "transient" | "invalid";

export class InboxRemoteError extends Error {
  readonly kind: InboxRemoteErrorKind;
  readonly status?: number;

  constructor(
    kind: InboxRemoteErrorKind,
    message: string,
    status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "InboxRemoteError";
    this.kind = kind;
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isInboxScope(value: unknown): value is InboxScope {
  return isRecord(value) && isNonEmptyString(value.ownerId) && isNonEmptyString(value.generation);
}

function isInboxTask(value: unknown): value is InboxTask {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.text === "string" &&
    (value.privateUrls === undefined || validPrivateUrls(value.privateUrls, value.text)) &&
    typeof value.completed === "boolean"
  );
}

function isInboxPage(value: unknown): value is InboxPage {
  return (
    isRecord(value) &&
    Array.isArray(value.tasks) &&
    value.tasks.every(isInboxTask) &&
    (value.cursor === null || typeof value.cursor === "string") &&
    typeof value.more === "boolean"
  );
}

function isReceiptResponse(value: unknown): value is { receipt: string } {
  return isRecord(value) && isNonEmptyString(value.receipt);
}

async function readErrorMessage(response: Response): Promise<string | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  try {
    const body = await response.json();
    if (!isRecord(body)) return null;
    for (const candidate of [body.error, body.message]) {
      if (
        typeof candidate === "string" &&
        candidate.trim().length > 0 &&
        candidate.length <= 200
      ) {
        return candidate;
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function requestJson(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      signal: AbortSignal.timeout(15_000),
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...init.headers,
      },
    });
  } catch (error) {
    throw new InboxRemoteError("transient", "Could not reach the server", undefined, {
      cause: error,
    });
  }

  if (!response.ok) {
    const { status } = response;
    if (status === 401 || status === 403) {
      throw new InboxRemoteError("auth", "Sign in required", status);
    }
    if (status === 409) {
      const detail = await readErrorMessage(response);
      throw new InboxRemoteError(
        "blocked",
        detail ?? "Inbox sync stopped due to a conflict",
        status,
      );
    }
    if (status === 408 || status === 429 || status >= 500) {
      throw new InboxRemoteError("transient", `Server unavailable (${status})`, status);
    }
    const detail = await readErrorMessage(response);
    throw new InboxRemoteError("blocked", detail ?? `Request rejected (${status})`, status);
  }

  try {
    return await response.json();
  } catch (error) {
    throw new InboxRemoteError("invalid", "Server returned an invalid response", response.status, {
      cause: error,
    });
  }
}

export const inboxRemote: InboxRemote = {
  async scope(): Promise<InboxScope> {
    const data = await requestJson("/api/inbox/scope", { method: "GET" });
    if (!isInboxScope(data)) {
      throw new InboxRemoteError("invalid", "Invalid Inbox scope response");
    }
    return { ownerId: data.ownerId, generation: data.generation };
  },

  async apply(scope: InboxScope, operation: InboxOperation): Promise<string> {
    const data = await requestJson("/api/inbox/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, operation }),
    });
    if (!isReceiptResponse(data)) {
      throw new InboxRemoteError("invalid", "Invalid Inbox receipt response");
    }
    return data.receipt;
  },

  async pull(scope: InboxScope, cursor: string | null): Promise<InboxPage> {
    const data = await requestJson("/api/inbox/changes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, cursor }),
    });
    if (!isInboxPage(data)) {
      throw new InboxRemoteError("invalid", "Invalid Inbox changes response");
    }
    return {
      tasks: data.tasks.map((task) => ({
        id: task.id,
        text: task.text,
        completed: task.completed,
        ...(task.privateUrls ? { privateUrls: task.privateUrls } : {}),
      })),
      cursor: data.cursor,
      more: data.more,
    };
  },
};
