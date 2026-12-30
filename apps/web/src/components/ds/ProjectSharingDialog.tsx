"use client";

import { useId, useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  Link2,
  Mail,
  Pencil,
  UserMinus,
  Users,
} from "lucide-react";
import type { WorkspaceProjectGrant } from "@todowow/shared";
import type {
  Collaborator,
  ProjectInvitation,
  SharePerson,
  ShareReviewResult,
  ShareRole,
  ShareTextEdit,
} from "@/lib/sharing";
import { ReactiveIcon } from "@/components/icons";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";
import { ResponsiveDialog } from "./ResponsiveDialog";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function formatEditLocation(edit: ShareTextEdit): string {
  const targetLabel =
    edit.target === "project" ? "Project" : edit.target === "section" ? "Section" : "Task";
  return `${targetLabel} ${edit.field}`;
}

function PeopleEmptyArtwork() {
  return (
    <svg viewBox="0 0 80 56" fill="none" className="h-14 w-20" aria-hidden="true">
      <rect x="10" y="10" width="60" height="36" rx="8" className="fill-muted stroke-border" strokeWidth="1.5" />
      <circle cx="34" cy="24" r="6" className="fill-background stroke-brand-accent" strokeWidth="1.5" />
      <path d="M23 39c1.5-5.5 6-8 11-8s9.5 2.5 11 8" className="stroke-brand-accent" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="53" cy="23" r="4" className="stroke-muted-foreground/50" strokeWidth="1.4" strokeDasharray="2.5 2.5" />
      <path d="M47 36c1-3.2 3.2-4.8 6-4.8 2.8 0 5 1.6 6 4.8" className="stroke-muted-foreground/50" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="2.5 2.5" />
    </svg>
  );
}

export interface ProjectSharingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: WorkspaceProjectGrant;
  isOwner: boolean;
  online: boolean;
  hasUnsyncedChanges?: boolean;
  review: ShareReviewResult | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreateLink: (role: ShareRole, confirmation: string) => Promise<{ id: string; url: string }>;
  onRevokeLink: (id: string) => Promise<void>;
  collaborators?: Collaborator[];
  onInvite: (input: { email: string; role: ShareRole; confirmation: string; guest?: boolean }) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onLeave: () => Promise<void>;
}

interface OwnerSharingContentProps {
  project: WorkspaceProjectGrant;
  online: boolean;
  hasUnsyncedChanges: boolean;
  review: ShareReviewResult | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  onCreateLink: ProjectSharingDialogProps["onCreateLink"];
  onRevokeLink: ProjectSharingDialogProps["onRevokeLink"];
  onInvite: ProjectSharingDialogProps["onInvite"];
  onRemove: ProjectSharingDialogProps["onRemove"];
}

function OwnerSharingContent({
  online,
  hasUnsyncedChanges,
  review,
  loading,
  error,
  onRetry,
  onCreateLink,
  onRevokeLink,
  onInvite,
  onRemove,
}: OwnerSharingContentProps) {
  const emailId = useId();
  const emailErrorId = useId();
  const [method, setMethod] = useState("Email");
  const activeMethod = method === "Guest" && (!review?.teamProject || review.guestsBanned) ? "Email" : method;
  const byLink = activeMethod === "Invite link";
  const guest = activeMethod === "Guest";
  const [created, setCreated] = useState<{ id: string; url: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [confirmedHash, setConfirmedHash] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const showingLink = byLink && created !== null && created.id === review?.inviteLink?.id;
  const editsConfirmed = Boolean(review && review.edits.length > 0 && confirmedHash === review.confirmation);
  const needsLinkConfirmation = Boolean(review && review.edits.length > 0);
  const isBlocked = Boolean(review && review.blockedItems.length > 0);
  const actionsDisabled = !online || hasUnsyncedChanges || loading || inviting || removingId !== null;

  const validateEmail = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return "Enter an email address.";
    if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
      return "Enter a valid email address.";
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (showingLink || !review || actionsDisabled || isBlocked || (needsLinkConfirmation && !editsConfirmed)) {
      return;
    }
    const validationError = byLink ? null : validateEmail(email);
    setEmailError(validationError);
    setSubmitError(null);
    if (validationError) return;

    setInviting(true);
    try {
      if (byLink) {
        setCopyStatus("");
        setCreated(await onCreateLink(role, review.confirmation));
        return;
      }
      await onInvite({
        email: email.trim(),
        ...(guest ? { guest: true } : {}),
        role,
        confirmation: review.confirmation,
      });
      setEmail("");
      setEmailError(null);
      setSubmitError(null);
    } catch (caught) {
      setSubmitError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not send this invitation. Try again.",
      );
    } finally {
      setInviting(false);
    }
  };

  const handleConfirmRemove = async (person: SharePerson) => {
    if (!online || removingId !== null) return;
    setRemovingId(person.id);
    setRemoveError(null);
    try {
      await onRemove(person.id);
      setConfirmRemoveId(null);
    } catch (caught) {
      setRemoveError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not remove access. Try again.",
      );
    } finally {
      setRemovingId(null);
    }
  };

  const canSubmit =
    Boolean(review) &&
    !actionsDisabled &&
    !isBlocked &&
    (!needsLinkConfirmation || editsConfirmed);

  return (
    <div className="space-y-4">
      {!online && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            wrapperClassName="mt-0.5 shrink-0"
            className="size-4 text-warning"
          />
          <p className="min-w-0 flex-1">
            You are offline. Reconnect before reviewing links or changing project access.
          </p>
        </div>
      )}

      {hasUnsyncedChanges && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            wrapperClassName="mt-0.5 shrink-0"
            className="size-4 text-warning"
          />
          <p className="min-w-0 flex-1">
            Wait for local edits in this project to finish syncing before changing access.
          </p>
        </div>
      )}

      {loading && review === null && (
        <div role="status" aria-label="Loading sharing review" className="space-y-3">
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      )}

      {!loading && error && review === null && (
        <EmptyState
          variant="sync-error"
          title="Could not load sharing details"
          description={error}
          actionLabel={onRetry ? "Try again" : undefined}
          isRetry={Boolean(onRetry)}
          retrying={loading}
          onAction={onRetry}
        />
      )}

      {review !== null && (
        <div className={cn("space-y-4 transition-opacity duration-150", loading && "opacity-70")}>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
            >
              <ReactiveIcon
                icon={AlertCircle}
                iconName="AlertCircle"
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-4"
              />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-foreground">
            <ReactiveIcon
              icon={Lock}
              iconName="Lock"
              serious
              static
              wrapperClassName="mt-0.5 shrink-0"
              className="size-4 text-muted-foreground"
            />
            <p className="min-w-0 flex-1">
              This project only. Links, labels, Focus history, and Stash stay private.
            </p>
          </div>

          {review.detachedSubprojects > 0 && (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-accent/60 px-3 py-2.5 text-xs leading-relaxed text-foreground"
            >
              <ReactiveIcon
                icon={AlertTriangle}
                iconName="AlertTriangle"
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-4 text-warning"
              />
              <p className="min-w-0 flex-1">
                {review.detachedSubprojects === 1
                  ? "1 sub-project stays private at the top level."
                  : `${review.detachedSubprojects} sub-projects stay private at the top level.`}
              </p>
            </div>
          )}

          {review.images > 0 && (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
            >
              <ReactiveIcon
                icon={AlertTriangle}
                iconName="AlertTriangle"
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-4 text-warning"
              />
              <p className="min-w-0 flex-1">
                {review.images === 1 ? "1 image:" : `${review.images} images:`} originals keep
                location and camera details. Previews strip them.
              </p>
            </div>
          )}

          {isBlocked && (
            <section
              role="alert"
              aria-label="Items blocking sharing"
              className="space-y-2 rounded-xl border border-destructive/35 bg-destructive/10 p-3.5"
            >
              <div className="flex items-start gap-2">
                <ReactiveIcon
                  icon={AlertCircle}
                  iconName="AlertCircle"
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-4 text-destructive"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-destructive">
                    Resolve these items before sharing
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-destructive">
                    Invitations are paused until each listed item is edited to remove unsupported
                    links or text.
                  </p>
                </div>
              </div>
              <ul className="space-y-2">
                {review.blockedItems.map(item => (
                  <li
                    key={`${item.target}:${item.id}:${item.field}`}
                    className="rounded-lg border border-destructive/25 bg-background px-3 py-2 text-xs"
                  >
                    <p className="font-medium text-foreground [overflow-wrap:anywhere]">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">{item.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {review.edits.length > 0 && (
            <section
              aria-label="Detected link review"
              className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Review links before sharing
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {review.edits.length === 1
                      ? "1 link moves to your private list on invite."
                      : `${review.edits.length} links move to your private list on invite.`}
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5">
                {review.edits.map(edit => (
                  <li
                    key={`${edit.target}:${edit.id}:${edit.field}`}
                    className="space-y-2 rounded-lg border border-border bg-background p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground [overflow-wrap:anywhere]">
                        {edit.label}
                      </span>
                      <Badge variant="outline" size="sm">
                        {formatEditLocation(edit)}
                      </Badge>
                      {edit.ambiguous && (
                        <Badge variant="warning-light" size="sm" radius="full">
                          Check word boundary
                        </Badge>
                      )}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="min-w-0 rounded-md border border-border bg-muted/40 p-2">
                        <p className="font-medium text-muted-foreground">Current text</p>
                        <p className="mt-1 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
                          {edit.original}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-md border border-border bg-card p-2">
                        <p className="font-medium text-muted-foreground">Shared text after move</p>
                        <p className="mt-1 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
                          {edit.text}
                        </p>
                      </div>
                    </div>

                    {edit.urls.length > 0 && (
                      <div className="space-y-1">
                        <p className="inline-flex items-start gap-1 text-xs leading-4 font-medium text-muted-foreground">
                          <ReactiveIcon
                            icon={Lock}
                            iconName="Lock"
                            serious
                            static
                            wrapperClassName="my-0.5 shrink-0"
                            className="size-3"
                          />
                          <span>Moved to private links</span>
                        </p>
                        <ul className="space-y-1">
                          {edit.urls.map(url => (
                            <li
                              key={url}
                              className="rounded border border-border bg-muted/30 px-2 py-1 font-mono text-[11px] text-foreground [overflow-wrap:anywhere]"
                            >
                              {url}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                role="checkbox"
                aria-checked={editsConfirmed}
                disabled={actionsDisabled || isBlocked}
                onClick={() =>
                  setConfirmedHash(editsConfirmed ? null : review.confirmation)
                }
                className={cn(
                  "flex min-h-11 w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                  editsConfirmed
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "my-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded border",
                    editsConfirmed
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background",
                  )}
                >
                  {editsConfirmed && <Check className="size-3" />}
                </span>
                <span>Confirm moving these links to private links.</span>
              </button>
            </section>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3 rounded-xl border border-border bg-card p-3.5">
            <h3 className="flex items-start gap-1.5 text-sm leading-5 font-semibold text-foreground">
              <Mail className="my-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{guest ? "Request guest access" : review.teamProject ? "Invite a team member" : "Invite an existing account"}</span>
            </h3>

            <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Invitation method">
              {["Email", ...(review.teamProject && !review.guestsBanned ? ["Guest"] : []), "Invite link"].map(option => (
                <Button type="button" key={option} variant={activeMethod === option ? "outline" : "ghost"}
                  className="min-h-11 flex-1 px-1 sm:min-h-9" aria-pressed={activeMethod === option} disabled={inviting}
                  onClick={() => {
                    if (activeMethod === option) return;
                    setMethod(option);
                    setRole(option === "Email" ? "editor" : "viewer");
                    setSubmitError(null);
                  }}>
                  {option === "Invite link" && !review.teamProject && <ReactiveIcon icon={Link2} iconName="Link2" className="size-4" />}
                  {option}
                </Button>
              ))}
            </div>
            {guest && <p className="text-sm text-muted-foreground">A team admin must approve before the guest can accept. Access covers this project only.</p>}
            {review.guestsBanned && <p className="text-sm text-muted-foreground">This team blocks guest invitations.</p>}

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
              >
                <ReactiveIcon
                  icon={AlertCircle}
                  iconName="AlertCircle"
                  serious
                  static
                  wrapperClassName="mt-0.5 shrink-0"
                  className="size-4"
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{submitError}</span>
              </div>
            )}

            {byLink ? (
              <div className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                <p>{review.teamProject ? "Only current team members can use this link for seven days." : "Anyone with a TodoWow account can use this link for seven days."}</p>
                {review.inviteLink && (
                  <div className="space-y-2 border-y border-border py-3">
                    <p className="font-medium text-foreground">
                      {review.inviteLink.role === "viewer" ? "Viewer" : "Editor"} link expires {new Date(review.inviteLink.expiresAt).toLocaleString()}
                    </p>
                    {showingLink && (
                      <>
                        <Textarea readOnly aria-label="Project invitation link" value={created.url}
                          spellCheck={false} onFocus={event => event.target.select()}
                          className="resize-none break-all font-mono" />
                        <Button type="button" className="min-h-11 w-full sm:w-auto"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(created.url);
                              setCopyStatus("Link copied.");
                            } catch {
                              setCopyStatus("Select the link above and copy it manually.");
                            }
                          }}>Copy link</Button>
                        <p role="status">{copyStatus || "Copy the link before closing this window."}</p>
                      </>
                    )}
                    <p>{showingLink ? "Revoking the link keeps current members." : "Replacing or revoking the link keeps current members."}</p>
                    <Button type="button" variant="outline" className="min-h-11 w-full text-destructive sm:w-auto"
                      disabled={!online || inviting || loading || removingId !== null}
                      onClick={async () => {
                        if (!review.inviteLink) return;
                        setRemovingId(review.inviteLink.id);
                        setSubmitError(null);
                        try {
                          await onRevokeLink(review.inviteLink.id);
                          setCreated(null);
                        } catch (error) {
                          setSubmitError(error instanceof Error ? error.message : "Could not revoke the link.");
                        } finally {
                          setRemovingId(null);
                        }
                      }}>Revoke link</Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor={emailId} className="block text-sm font-medium text-foreground">
                  Email address
                </label>
                <Input
                  id={emailId}
                  type="email"
                  autoComplete="off"
                  value={email}
                  readOnly={inviting}
                  aria-invalid={Boolean(emailError) || undefined}
                  aria-describedby={emailError ? emailErrorId : undefined}
                  onBlur={() => {
                    if (email.trim().length > 0) setEmailError(validateEmail(email));
                  }}
                  onChange={event => {
                    setEmail(event.target.value);
                    if (emailError) setEmailError(null);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="person@example.test"
                  className="min-h-11 bg-background"
                />
                {emailError && (
                  <p id={emailErrorId} role="alert" className="text-xs text-destructive">
                    {emailError}
                  </p>
                )}
              </div>
            )}
            {!showingLink && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-foreground">Access level</span>
                  <div role="radiogroup" aria-label="Invitation access level" className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={role === "editor"}
                      disabled={inviting}
                      onClick={() => setRole("editor")}
                      className={cn(
                        "flex min-h-11 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                        role === "editor"
                          ? "border-primary bg-accent text-accent-foreground"
                          : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                      )}
                    >
                      <Pencil className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">Editor</span>
                        <span className="block text-xs text-muted-foreground">
                          Edit tasks and images.
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={role === "viewer"}
                      disabled={inviting}
                      onClick={() => setRole("viewer")}
                      className={cn(
                        "flex min-h-11 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
                        role === "viewer"
                          ? "border-primary bg-accent text-accent-foreground"
                          : "border-border bg-background text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                      )}
                    >
                      <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">Viewer</span>
                        <span className="block text-xs text-muted-foreground">
                          Read tasks and download originals.
                        </span>
                      </span>
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={!canSubmit}
                  aria-busy={inviting || undefined}
                  className="min-h-11 w-full sm:w-auto"
                >
                  {inviting && (
                    <ReactiveIcon icon={Loader2} preset="spin-sync" syncing className="size-4" />
                  )}
                  <span>{byLink
                    ? inviting ? "Creating link" : review.inviteLink ? "Replace link" : "Create link"
                    : guest ? inviting ? "Requesting approval" : "Request approval"
                    : inviting ? "Sending invitation" : "Send invitation"}</span>
                </Button>
              </>
            )}
          </form>

          <section aria-label="People with access" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-start gap-1.5 text-sm leading-5 font-semibold text-foreground">
                <Users className="my-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>People with access</span>
              </h3>
              <span className="text-xs tabular-nums text-muted-foreground">
                {review.people.length}
              </span>
            </div>

            {removeError && (
              <p role="alert" className="text-xs text-destructive [overflow-wrap:anywhere]">
                {removeError}
              </p>
            )}

            {review.people.length === 0 ? (
              <div
                role="status"
                className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center"
              >
                <PeopleEmptyArtwork />
                <p className="mt-2 text-sm font-semibold text-foreground">Only you have access</p>
                <p className="mt-1 max-w-[36ch] text-xs leading-relaxed text-muted-foreground">
                  Send an invitation above to add a Viewer or Editor to this project.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {review.people.map(person => {
                  const isConfirming = confirmRemoveId === person.id;
                  const isRemoving = removingId === person.id;
                  return (
                    <li
                      key={person.id}
                      className="space-y-2.5 rounded-lg border border-border bg-card px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                            {person.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary" size="sm" radius="full">
                              {person.role === "viewer" ? "Viewer" : "Editor"}
                            </Badge>
                            <Badge variant={person.pending ? "warning-light" : "outline"} size="sm" radius="full">
                              {person.guest === "requested" ? "Awaiting admin" : person.pending ? "Pending" : "Active"}
                            </Badge>
                            {person.guest && <Badge variant="outline" size="sm" radius="full">Guest</Badge>}
                          </div>
                        </div>

                        {!isConfirming && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!online || removingId !== null}
                            onClick={() => {
                              setRemoveError(null);
                              setConfirmRemoveId(person.id);
                            }}
                            className="min-h-11 gap-1.5 px-3 text-xs sm:min-h-9"
                          >
                            <ReactiveIcon
                              icon={UserMinus}
                              iconName="UserMinus"
                              serious
                              static
                              className="size-3.5"
                            />
                            <span>{person.pending ? "Cancel invitation" : "Remove"}</span>
                          </Button>
                        )}
                      </div>

                      {isConfirming && (
                        <div
                          role="alert"
                          className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive"
                        >
                          <p>
                            {person.pending
                              ? `Cancel the pending invitation for ${person.email}?`
                              : `Remove ${person.email} from this project? Their local copy and unsent edits will clear when they reconnect.`}
                          </p>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={!online || isRemoving}
                              aria-busy={isRemoving || undefined}
                              onClick={() => void handleConfirmRemove(person)}
                              className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                            >
                              {isRemoving
                                ? "Removing"
                                : person.pending
                                  ? "Confirm cancel"
                                  : "Confirm remove"}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isRemoving}
                              onClick={() => setConfirmRemoveId(null)}
                              className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {review.links.length > 0 && (
            <section aria-label="Project private links" className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-start gap-1.5 text-sm leading-5 font-medium text-foreground">
                  <ReactiveIcon
                    icon={Lock}
                    iconName="Lock"
                    serious
                    static
                    wrapperClassName="my-0.5 shrink-0"
                    className="size-4 text-muted-foreground"
                  />
                  <span>Private project links</span>
                </h3>
                <span className="text-xs text-muted-foreground">Private to you</span>
              </div>
              <ul className="space-y-1.5">
                {review.links.filter(isSafeExternalUrl).map(url => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 w-full items-start gap-2 rounded-lg border border-border bg-background px-3 py-[11px] text-xs leading-5 text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <ExternalLink className="my-[3px] size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 font-mono underline underline-offset-2 [overflow-wrap:anywhere]">
                        {url}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function CollaboratorAccessContent({
  collaborators, loading, loadError,
  project,
  online,
  onLeave,
}: {
  collaborators?: Collaborator[];
  loading: boolean;
  loadError: string | null;
  project: WorkspaceProjectGrant;
  online: boolean;
  onLeave: () => Promise<void>;
}) {
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isViewer = project.role === "viewer";

  const handleLeave = async () => {
    if (!online || leaving) return;
    setLeaving(true);
    setError(null);
    try {
      await onLeave();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not leave this project. Try again.",
      );
      setLeaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {!online && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <ReactiveIcon
            icon={AlertTriangle}
            iconName="AlertTriangle"
            serious
            static
            wrapperClassName="mt-0.5 shrink-0"
            className="size-4 text-warning"
          />
          <p className="min-w-0 flex-1">
            You are offline. Reconnect before leaving this project.
          </p>
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isViewer ? "outline" : "secondary"} radius="full">
            {isViewer ? "Viewer (read only)" : "Editor"}
          </Badge>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {isViewer
            ? "You can read tasks and download original images. Only the project owner can manage access."
            : "You can edit tasks, sections, and images in this project. Only the project owner can manage access."}
        </p>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive [overflow-wrap:anywhere]">
          {error}
        </p>
      )}

      {online && loading && <Skeleton className="h-12" />}
      {online && loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {online && collaborators && collaborators.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Project collaborators</h3>
          {collaborators.map(person => (
            <div key={person.email} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere]">{person.email}</span>
              <span className="capitalize text-muted-foreground">{person.role}</span>
            </div>
          ))}
        </section>
      )}
      {confirmingLeave ? (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5"
        >
          <p className="text-sm leading-relaxed text-destructive">
            Leave {project.name}? Your cached data and unsent changes for this project will be
            cleared. Other projects will stay intact.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="destructive"
              disabled={!online || leaving}
              aria-busy={leaving || undefined}
              onClick={() => void handleLeave()}
              className="min-h-11 w-full sm:w-auto"
            >
              {leaving ? "Leaving" : "Confirm leave"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={leaving}
              onClick={() => setConfirmingLeave(false)}
              className="min-h-11 w-full sm:w-auto"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="destructive"
          disabled={!online}
          onClick={() => setConfirmingLeave(true)}
          className="min-h-11 w-full sm:w-auto"
        >
          Leave project
        </Button>
      )}
    </div>
  );
}

/**
 * Owner sharing dialog and collaborator access panel using `ResponsiveDialog`.
 */
export function ProjectSharingDialog({
  open,
  onOpenChange,
  project,
  isOwner,
  collaborators,
  online,
  hasUnsyncedChanges = false,
  review,
  loading = false,
  error = null,
  onRetry,
  onCreateLink,
  onRevokeLink,
  onInvite,
  onRemove,
  onLeave,
}: ProjectSharingDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isOwner ? "Share project" : "Project access"}
      description={project.name}
      detent="auto"
      className="max-w-xl"
      footer={
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          className="min-h-11 w-full sm:min-h-10 sm:w-auto"
        >
          Close
        </Button>
      }
    >
      {isOwner ? (
        <OwnerSharingContent
          key={`${open ? "open" : "closed"}:${project.grantId}`}
          project={project}
          online={online}
          hasUnsyncedChanges={hasUnsyncedChanges}
          review={review}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onCreateLink={onCreateLink}
          onRevokeLink={onRevokeLink}
          onInvite={onInvite}
          onRemove={onRemove}
        />
      ) : (
        <CollaboratorAccessContent
          collaborators={collaborators} loading={loading} loadError={error}
          key={`${open ? "open" : "closed"}:${project.grantId}`}
          project={project}
          online={online}
          onLeave={onLeave}
        />
      )}
    </ResponsiveDialog>
  );
}

export interface InvitationsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  online: boolean;
  invitations: ProjectInvitation[] | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  autoAccept: boolean;
  onAutoAccept: (enabled: boolean) => Promise<void>;
  onRespond: (id: string, action: "accept" | "decline") => Promise<void>;
}

/**
 * Manual project invitations inbox dialog using `ResponsiveDialog`.
 */
function InvitationsDialogBody({
  online,
  invitations,
  loading,
  error,
  onRetry,
  autoAccept,
  onAutoAccept,
  onRespond,
}: Omit<InvitationsDialogProps, "open" | "onOpenChange">) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleAction = async (id: string, action: "accept" | "decline") => {
    if (!online || busyId !== null) return;
    setBusyId(id);
    setActionError(null);
    try {
      await onRespond(id, action);
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message.trim().length > 0
          ? caught.message
          : "Could not update this invitation. Try again.",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
        {!online && (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
          >
            <ReactiveIcon
              icon={AlertTriangle}
              iconName="AlertTriangle"
              serious
              static
              wrapperClassName="mt-0.5 shrink-0"
              className="size-4 text-warning"
            />
            <p className="min-w-0 flex-1">
              You are offline. Reconnect before accepting or declining invitations.
            </p>
          </div>
        )}

        {error && invitations !== null && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
          >
            <span className="inline-flex min-w-0 flex-1 items-start gap-2 [overflow-wrap:anywhere]">
              <ReactiveIcon
                icon={AlertCircle}
                iconName="AlertCircle"
                serious
                static
                wrapperClassName="mt-0.5 shrink-0"
                className="size-4"
              />
              <span>{error}</span>
            </span>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={loading || undefined}
                onClick={() => {
                  if (!loading) onRetry();
                }}
                className="min-h-11 shrink-0 px-3 text-xs sm:min-h-8"
              >
                {loading ? "Retrying" : "Try again"}
              </Button>
            )}
          </div>
        )}

        {invitations !== null && (
          <Button type="button" role="switch" aria-checked={autoAccept} variant="outline"
            className="min-h-11 h-auto w-full justify-between gap-3 whitespace-normal py-2 text-left"
            disabled={!online || busyId !== null || loading}
            onClick={async () => {
              setBusyId("preference");
              setActionError(null);
              try {
                await onAutoAccept(!autoAccept);
              } catch (error) {
                setActionError(error instanceof Error ? error.message : "Could not save your preference.");
              } finally {
                setBusyId(null);
              }
            }}>
            Auto-accept direct invites from teammates
            <span aria-hidden className={cn("rounded-full px-2 py-1 text-xs", autoAccept ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {autoAccept ? "On" : "Off"}
            </span>
          </Button>
        )}
        {actionError && (
          <p role="alert" className="text-xs text-destructive [overflow-wrap:anywhere]">
            {actionError}
          </p>
        )}

        {loading && invitations === null && (
          <div role="status" aria-label="Loading invitations" className="space-y-2.5">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        )}

        {!loading && error && invitations === null && (
          <EmptyState
            variant="sync-error"
            title="Could not load invitations"
            description={error}
            actionLabel={onRetry ? "Try again" : undefined}
            isRetry={Boolean(onRetry)}
            retrying={loading}
            onAction={onRetry}
          />
        )}

        {invitations !== null && invitations.length === 0 && (
          <EmptyState
            variant="invitations-empty"
            title="No pending invitations"
            description="When someone shares a project with your email address, it will appear here."
          />
        )}

        {invitations !== null && invitations.length > 0 && (
          <ul className="space-y-2.5">
            {invitations.map(invite => {
              const isBusy = busyId === invite.id;
              const isViewer = invite.role === "viewer";
              return (
                <li
                  key={invite.id}
                  className="space-y-3 rounded-xl border border-border bg-card p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                        {invite.name}
                      </p>
                      <Badge variant={isViewer ? "outline" : "secondary"} radius="full">
                        {invite.guest && "Guest · "}{isViewer ? "Viewer" : "Editor"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      Shared by {invite.email}
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {isViewer
                        ? "Read tasks and download original images."
                        : "Edit tasks, sections, and images in this project."}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
                    <Button
                      type="button"
                      disabled={!online || busyId !== null}
                      aria-busy={isBusy || undefined}
                      onClick={() => void handleAction(invite.id, "accept")}
                      className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                    >
                      {isBusy ? "Saving" : "Accept"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!online || busyId !== null}
                      onClick={() => void handleAction(invite.id, "decline")}
                      className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                    >
                      Decline
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
  );
}

/**
 * Manual project invitations inbox dialog using `ResponsiveDialog`.
 */
export function InvitationsDialog({
  open,
  onOpenChange,
  online,
  invitations,
  loading = false,
  error = null,
  onRetry,
  autoAccept,
  onAutoAccept,
  onRespond,
}: InvitationsDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Project invitations"
      description="Accept an invitation to add the project to your workspace, or decline it."
      detent="auto"
      className="max-w-lg"
      footer={
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          className="min-h-11 w-full sm:min-h-10 sm:w-auto"
        >
          Close
        </Button>
      }
    >
      <InvitationsDialogBody
        key={open ? "open" : "closed"}
        online={online}
        invitations={invitations}
        loading={loading}
        error={error}
        onRetry={onRetry}
        autoAccept={autoAccept}
        onAutoAccept={onAutoAccept}
        onRespond={onRespond}
      />
    </ResponsiveDialog>
  );
}

export function JoinProjectDialog({ preview, error, busy, onJoin, onClose, onRetry }: {
  preview: { name: string; role: ShareRole } | null;
  error: string | null;
  busy: boolean;
  onJoin: () => void;
  onClose: () => void;
  onRetry?: () => void;
}) {
  return (
    <ResponsiveDialog open onOpenChange={open => { if (!open) onClose(); }}
      title="Project invitation" className="max-w-md" nonDismissible={busy}
      footer={
        <>
          <Button variant="outline" className="min-h-11 w-full sm:w-auto" disabled={busy} onClick={onClose}>
            {preview ? "Cancel" : "Close"}
          </Button>
          {preview && (
            <Button className="min-h-11 w-full sm:w-auto" disabled={busy} onClick={onJoin}>
              {busy ? "Joining" : "Join project"}
            </Button>
          )}
        </>
      }>
      {error ? (
        <EmptyState variant="sync-error" title="Could not open invitation" description={error}
          actionLabel={onRetry ? "Try again" : undefined} onAction={onRetry} />
      ) : preview ? (
        <div className="space-y-2">
          <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{preview.name}</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {preview.role === "viewer"
              ? "As a Viewer, you can read tasks and download original images."
              : "As an Editor, you can edit tasks and sections, upload images and download originals."}
          </p>
        </div>
      ) : (
        <div role="status" aria-label="Checking invitation"><Skeleton className="h-20 rounded-lg" /></div>
      )}
    </ResponsiveDialog>
  );
}
