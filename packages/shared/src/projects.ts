import { validInboxText, type InboxScope } from "./inbox";

export interface ProjectGrant {
  projectId: string;
  grantId: string;
  name: string;
}

export interface ProjectScope extends InboxScope {
  projectId: string;
  grantId: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  version: number;
  completed: boolean;
}

export type ProjectOperation = { id: string; taskId: string } & (
  | { kind: "create"; title: string }
  | { kind: "rename"; title: string; baseVersion: number }
  | { kind: "complete" }
);

export interface ProjectReceipt {
  receipt: string;
  outcome: "applied" | "conflict";
}

export const MAX_SHARED_TITLE_LENGTH = 4096;
export const SHARED_LINK_PATTERN = /(?:https?:|www\.|mailto:|[a-z][a-z0-9+.-]*:\/\/)/i;

// Link publication needs a separate audience choice. Keep link-bearing input in a local draft.
export function validSharedTitle(value: unknown): value is string {
  return validInboxText(value) && value.length <= MAX_SHARED_TITLE_LENGTH && !SHARED_LINK_PATTERN.test(value);
}
