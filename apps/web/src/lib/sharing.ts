import type { InboxScope, ProjectScope } from "@todowow/shared";

export type ShareRole = "viewer" | "editor";

export type Collaborator = { email: string; role: ShareRole | "owner" };

export interface ProjectInvitation {
  guest?: boolean;
  id: string;
  role: ShareRole;
  name: string;
  email: string;
}

export interface SharePerson {
  guest?: "requested" | "approved" | "active";
  id: string;
  email: string;
  role: ShareRole;
  pending: boolean;
}

export interface ShareTextEdit {
  target: "project" | "section" | "task";
  id: string;
  field: "title" | "description";
  label: string;
  original: string;
  text: string;
  urls: string[];
  ambiguous: boolean;
}

export interface ShareBlockedItem {
  target: "project" | "section" | "task";
  id: string;
  field: "title" | "description";
  label: string;
  reason: string;
}

export interface InviteLink {
  id: string;
  role: ShareRole;
  expiresAt: string;
}

export interface ShareReviewResult {
  teamProject?: boolean;
  guestsBanned?: boolean;
  inviteLink: InviteLink | null;
  confirmation: string;
  images: number;
  blocked: string;
  blockedItems: ShareBlockedItem[];
  detachedSubprojects: number;
  people: SharePerson[];
  edits: ShareTextEdit[];
  links: string[];
}

export type ShareErrorKind =
  | "offline"
  | "session"
  | "revoked"
  | "forbidden"
  | "conflict"
  | "recipient"
  | "invalid"
  | "blocked";

const ERROR_MESSAGES: Record<ShareErrorKind, string> = {
  offline: "You are offline. Connect to review or change project access.",
  session: "Your session expired. Sign in again to continue.",
  revoked: "Access to this project was revoked.",
  forbidden: "Only the project owner can manage access.",
  conflict: "This project changed while you were reviewing it. Refresh and check again.",
  recipient: "No eligible account was found for that email address.",
  invalid: "Check the entered details and try again.",
  blocked: "The server returned an unexpected response.",
};

export class ShareApiError extends Error {
  readonly kind: ShareErrorKind;
  readonly status: number | null;

  constructor(kind: ShareErrorKind, status: number | null = null, message?: string) {
    super(message ?? ERROR_MESSAGES[kind]);
    this.name = "ShareApiError";
    this.kind = kind;
    this.status = status;
  }
}

const PAGE_SIZE = 50;
const HEX_64 = /^[a-f0-9]{64}$/;
const TARGETS = new Set(["project", "section", "task"]);
const FIELDS = new Set(["title", "description"]);

function isRole(value: unknown): value is ShareRole {
  return value === "viewer" || value === "editor";
}

function validInvitation(row: unknown): row is ProjectInvitation {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<ProjectInvitation>;
  return (
    typeof item.id === "string" &&
    item.id.length > 0 &&
    isRole(item.role) &&
    typeof item.name === "string" &&
    typeof item.email === "string" &&
    (item.guest === undefined || typeof item.guest === "boolean")
  );
}

function validPerson(row: unknown): row is SharePerson {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<SharePerson>;
  return (
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.email === "string" &&
    isRole(item.role) &&
    typeof item.pending === "boolean" &&
    (item.guest === undefined || item.guest === "requested" || item.guest === "approved" || item.guest === "active")
  );
}

function validEdit(row: unknown): row is ShareTextEdit {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<ShareTextEdit>;
  return (
    typeof item.target === "string" &&
    TARGETS.has(item.target) &&
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.field === "string" &&
    FIELDS.has(item.field) &&
    typeof item.label === "string" &&
    typeof item.original === "string" &&
    typeof item.text === "string" &&
    Array.isArray(item.urls) &&
    item.urls.every(url => typeof url === "string") &&
    typeof item.ambiguous === "boolean"
  );
}

function validBlockedItem(row: unknown): row is ShareBlockedItem {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<ShareBlockedItem>;
  return (
    typeof item.target === "string" &&
    TARGETS.has(item.target) &&
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.field === "string" &&
    FIELDS.has(item.field) &&
    typeof item.label === "string" &&
    typeof item.reason === "string"
  );
}

export async function postSharing(body: object, resource: "sharing" | "teams" = "sharing"): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/workspace/" + resource, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      credentials: "same-origin",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ShareApiError("offline");
  }

  if (response.status === 401) throw new ShareApiError("session", 401);
  if (resource === "teams" && response.status === 403) throw new Error("You do not have permission to do that.");
  if (resource === "teams" && response.status === 409) {
    const result = await response.json().catch(() => null);
    if (result?.error === "lastAdmin") throw new Error("The app owner must appoint another admin first.");
    if (result?.error === "ownsProjects") throw new Error("Transfer all owned projects before leaving or removing this member.");
    throw new Error("This invitation or team has changed. Reopen Teams and try again.");
  }
  if (response.status === 403) {
    let payload: { error?: unknown } | null = null;
    try {
      payload = (await response.json()) as { error?: unknown };
    } catch {
      payload = null;
    }
    if (payload?.error === "revoked") {
      throw new ShareApiError("revoked", 403);
    }
    throw new ShareApiError("forbidden", 403);
  }
  if (response.status === 409) throw new ShareApiError("conflict", 409);
  if (response.status === 422) throw new ShareApiError("recipient", 422);
  if (response.status === 400) throw new ShareApiError("invalid", 400);
  if (response.status === 429 || response.status >= 500 || !response.ok) {
    throw new ShareApiError("offline", response.status);
  }

  try {
    return await response.json();
  } catch {
    throw new ShareApiError("blocked", response.status);
  }
}

export async function fetchInvitations(scope: InboxScope) {
  const items: ProjectInvitation[] = [];
  let offset = 0;
  for (;;) {
    const raw = (await postSharing({ scope, action: "invitations", offset })) as {
      autoAccept?: boolean;
      items?: unknown;
      more?: unknown;
    };
    if (
      !raw ||
      typeof raw !== "object" ||
      typeof raw.autoAccept !== "boolean" ||
      !Array.isArray(raw.items) ||
      !raw.items.every(validInvitation) ||
      typeof raw.more !== "boolean" ||
      (raw.more && raw.items.length === 0)
    ) {
      throw new ShareApiError("blocked");
    }
    items.push(...raw.items);
    if (!raw.more) return { items, autoAccept: raw.autoAccept };
    offset += PAGE_SIZE;
  }
}

export async function respondToInvitation(
  scope: InboxScope,
  id: string,
  action: "accept" | "decline",
): Promise<void> {
  const raw = (await postSharing({ scope, action, id })) as { ok?: unknown };
  if (!raw || typeof raw !== "object" || raw.ok !== true) {
    throw new ShareApiError("blocked");
  }
}

export async function fetchShareReview(scope: ProjectScope): Promise<ShareReviewResult> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let offset = 0;
    let confirmation: string | null = null;
    let images = 0;
    let blocked = "";
    let detachedSubprojects = 0;
    const people: SharePerson[] = [];
    const edits: ShareTextEdit[] = [];
    const blockedItems: ShareBlockedItem[] = [];
    const links: string[] = [];
    let restarted = false;

    for (;;) {
      const raw = (await postSharing({ scope, action: "review", offset })) as {
        teamProject?: boolean;
        guestsBanned?: boolean;
        inviteLink?: InviteLink | null;
        confirmation?: unknown;
        images?: unknown;
        blocked?: unknown;
        blockedItems?: unknown;
        detachedSubprojects?: unknown;
        people?: unknown;
        edits?: unknown;
        links?: unknown;
        more?: unknown;
      };
      if (
        !raw ||
        typeof raw !== "object" ||
        (raw.inviteLink !== null && (!raw.inviteLink ||
          typeof raw.inviteLink.id !== "string" || !isRole(raw.inviteLink.role) ||
          typeof raw.inviteLink.expiresAt !== "string" || !Number.isFinite(Date.parse(raw.inviteLink.expiresAt)))) ||
        typeof raw.confirmation !== "string" ||
        !HEX_64.test(raw.confirmation) ||
        typeof raw.images !== "number" ||
        !Number.isSafeInteger(raw.images) ||
        raw.images < 0 ||
        typeof raw.blocked !== "string" ||
        !Array.isArray(raw.blockedItems) ||
        !raw.blockedItems.every(validBlockedItem) ||
        typeof raw.detachedSubprojects !== "number" ||
        !Number.isSafeInteger(raw.detachedSubprojects) ||
        raw.detachedSubprojects < 0 ||
        !Array.isArray(raw.people) ||
        !raw.people.every(validPerson) ||
        !Array.isArray(raw.edits) ||
        !raw.edits.every(validEdit) ||
        !Array.isArray(raw.links) ||
        !raw.links.every(url => typeof url === "string") ||
        typeof raw.more !== "boolean"
      ) {
        throw new ShareApiError("blocked");
      }

      if (confirmation === null) {
        confirmation = raw.confirmation;
        images = raw.images;
        blocked = raw.blocked;
        detachedSubprojects = raw.detachedSubprojects;
      } else if (confirmation !== raw.confirmation) {
        restarted = true;
        break;
      }

      people.push(...raw.people);
      edits.push(...raw.edits);
      blockedItems.push(...raw.blockedItems);
      links.push(...raw.links);

      if (!raw.more) {
        return {
          teamProject: raw.teamProject === true,
          guestsBanned: raw.guestsBanned === true,
          inviteLink: raw.inviteLink,
          confirmation,
          images,
          blocked,
          blockedItems,
          detachedSubprojects,
          people,
          edits,
          links,
        };
      }

      if (
        raw.people.length === 0 &&
        raw.edits.length === 0 &&
        raw.blockedItems.length === 0 &&
        raw.links.length === 0
      ) {
        throw new ShareApiError("blocked");
      }
      offset += PAGE_SIZE;
    }

    if (!restarted) break;
  }

  throw new ShareApiError("conflict");
}

export async function fetchCollaborators(scope: ProjectScope) {
  const people: Collaborator[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await postSharing({ scope, action: "collaborators", offset }) as { items: Collaborator[]; more: boolean };
    if (!Array.isArray(page?.items) || !page.items.every(person => typeof person?.email === "string" &&
        (person.role === "owner" || isRole(person.role))) || typeof page.more !== "boolean" ||
        (page.more && page.items.length !== PAGE_SIZE)) throw new ShareApiError("blocked");
    people.push(...page.items);
    if (!page.more) return people;
  }
}

export async function sendProjectInvitation(
  scope: ProjectScope,
  input: { email: string; role: ShareRole; confirmation: string; guest?: boolean },
): Promise<void> {
  const raw = (await postSharing({
    scope,
    action: input.guest ? "requestGuest" : "invite",
    email: input.email.trim(),
    role: input.role,
    confirmation: input.confirmation,
  })) as { ok?: unknown };
  if (!raw || typeof raw !== "object" || raw.ok !== true) {
    throw new ShareApiError("blocked");
  }
}

export async function removeProjectAccess(scope: ProjectScope, id: string): Promise<void> {
  const raw = (await postSharing({ scope, action: "remove", id })) as { ok?: unknown };
  if (!raw || typeof raw !== "object" || raw.ok !== true) {
    throw new ShareApiError("blocked");
  }
}

export async function leaveSharedProject(scope: ProjectScope): Promise<void> {
  const raw = (await postSharing({ scope, action: "leave" })) as { ok?: unknown };
  if (!raw || typeof raw !== "object" || raw.ok !== true) {
    throw new ShareApiError("blocked");
  }
}

export async function createInviteLink(scope: ProjectScope, role: ShareRole, confirmation: string) {
  const raw = await postSharing({ scope, action: "createLink", role, confirmation }) as {
    id?: unknown; token?: unknown;
  };
  if (!raw || typeof raw.id !== "string" || typeof raw.token !== "string" || !HEX_64.test(raw.token)) {
    throw new ShareApiError("blocked");
  }
  return { id: raw.id, url: location.origin + "/#projectInvite=" + raw.token };
}

export async function previewInviteLink(scope: InboxScope, token: string) {
  const raw = await postSharing({ scope, action: "previewLink", token }) as {
    name?: unknown; role?: unknown;
  };
  if (!raw || typeof raw.name !== "string" || !isRole(raw.role)) throw new ShareApiError("blocked");
  return { name: raw.name, role: raw.role };
}

export async function updateInvitation(input:
  | { scope: ProjectScope; action: "revokeLink"; id: string }
  | { scope: InboxScope; action: "joinLink"; token: string }
  | { scope: InboxScope; action: "setAutoAccept"; enabled: boolean }
) {
  const raw = await postSharing(input) as { ok?: boolean };
  if (raw?.ok !== true) throw new ShareApiError("blocked");
}
