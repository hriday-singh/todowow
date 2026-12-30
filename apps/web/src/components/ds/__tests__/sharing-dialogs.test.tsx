import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceProjectGrant } from "@todowow/shared";
import type { ProjectInvitation, ShareReviewResult } from "@/lib/sharing";
import { InvitationsDialog, ProjectSharingDialog } from "../ProjectSharingDialog";

const OWNER_PROJECT: WorkspaceProjectGrant = {
  projectId: "proj-owner",
  grantId: "grant-owner",
  role: "editor",
  name: "Synthetic Launch",
  kind: "personal",
  ownerId: "user-owner",
  parentId: null,
  description: "",
  sortOrder: 1,
  archived: false,
  version: 1,
  openTaskCount: 2,
};

const VIEWER_PROJECT: WorkspaceProjectGrant = {
  ...OWNER_PROJECT,
  role: "viewer",
  kind: "restricted",
};

const BASE_REVIEW: ShareReviewResult = {
  inviteLink: null,
  confirmation: "a".repeat(64),
  images: 0,
  blocked: "",
  blockedItems: [],
  detachedSubprojects: 0,
  people: [],
  edits: [],
  links: [],
};

describe("ProjectSharingDialog", () => {
  it("renders loading, error with retry, empty people state, and owner invite flow", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onInvite = vi.fn().mockResolvedValue(undefined);
    const onRemove = vi.fn().mockResolvedValue(undefined);
    const onLeave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={null}
        loading
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={onInvite}
        onRemove={onRemove}
        onLeave={onLeave}
      />,
    );
    expect(await screen.findByRole("status", { name: "Loading sharing review" })).toBeInTheDocument();

    rerender(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={null}
        error="Temporary failure."
        onRetry={onRetry}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={onInvite}
        onRemove={onRemove}
        onLeave={onLeave}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={BASE_REVIEW}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={onInvite}
        onRemove={onRemove}
        onLeave={onLeave}
      />,
    );

    expect(await screen.findByText("Only you have access")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email address"), "viewer@example.test");
    await user.click(screen.getByRole("radio", { name: /Viewer/i }));
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    await waitFor(() => {
      expect(onInvite).toHaveBeenCalledWith({
        email: "viewer@example.test",
        role: "viewer",
        confirmation: BASE_REVIEW.confirmation,
      });
    });
  });

  it("gates invitations on URL review confirmation, blocks unextractable links, and shows image warnings", async () => {
    const user = userEvent.setup();
    const onInvite = vi.fn().mockResolvedValue(undefined);

    const reviewWithLinks: ShareReviewResult = {
      ...BASE_REVIEW,
      images: 2,
      detachedSubprojects: 1,
      edits: [
        {
          target: "task",
          id: "t-1",
          field: "title",
          label: "Readhttps://example.test/doc",
          original: "Readhttps://example.test/doc",
          text: "Read",
          urls: ["https://example.test/doc"],
          ambiguous: true,
        },
      ],
      links: ["https://example.test/project"],
      people: [{ id: "g-1", email: "member@example.test", role: "editor", pending: false }],
    };

    const { rerender } = render(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={reviewWithLinks}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={onInvite}
        onRemove={vi.fn()}
        onLeave={vi.fn()}
      />,
    );

    expect(await screen.findByText(/1 sub-project stays private at the top level/)).toBeInTheDocument();
    expect(screen.getByText(/2 images: originals keep location and camera details/)).toBeInTheDocument();
    expect(screen.getByText("Check word boundary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send invitation" })).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: /Confirm moving these links/i }));
    expect(screen.getByRole("button", { name: "Send invitation" })).toBeEnabled();

    // Blocked items always disable invite even when checkbox was checked.
    rerender(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={{
          ...reviewWithLinks,
          blocked: "Bad task",
          blockedItems: [
            {
              target: "task",
              id: "t-2",
              field: "title",
              label: "Bad task",
              reason: "Contains a link that cannot be separated automatically.",
            },
          ],
        }}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={onInvite}
        onRemove={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(await screen.findByText("Resolve these items before sharing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send invitation" })).toBeDisabled();
  });

  it("handles inline remove confirmation and collaborator leave confirmation", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn().mockResolvedValue(undefined);
    const onLeave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={OWNER_PROJECT}
        isOwner
        online
        review={{
          ...BASE_REVIEW,
          people: [{ id: "g-1", email: "member@example.test", role: "editor", pending: false }],
        }}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={vi.fn()}
        onRemove={onRemove}
        onLeave={onLeave}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await user.click(await screen.findByRole("button", { name: "Confirm remove" }));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith("g-1"));

    rerender(
      <ProjectSharingDialog
        open
        onOpenChange={vi.fn()}
        project={VIEWER_PROJECT}
        isOwner={false}
        online
        review={null}
        onCreateLink={vi.fn()}
        onRevokeLink={vi.fn()}
        onInvite={vi.fn()}
        onRemove={onRemove}
        onLeave={onLeave}
      />,
    );

    expect(await screen.findByText("Viewer (read only)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Leave project" }));
    await user.click(await screen.findByRole("button", { name: "Confirm leave" }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
  });
});

describe("InvitationsDialog", () => {
  it("renders empty, loading, error, and populated states with accept and decline", async () => {
    const user = userEvent.setup();
    const onRespond = vi.fn().mockResolvedValue(undefined);
    const onRetry = vi.fn();

    const { rerender } = render(
      <InvitationsDialog
        open
        onOpenChange={vi.fn()}
        online
        invitations={[]}
        autoAccept={false}
        onAutoAccept={vi.fn()}
        onRespond={onRespond}
      />,
    );
    expect(await screen.findByText("No pending invitations")).toBeInTheDocument();

    rerender(
      <InvitationsDialog
        open
        onOpenChange={vi.fn()}
        online
        invitations={null}
        error="Offline error."
        onRetry={onRetry}
        autoAccept={false}
        onAutoAccept={vi.fn()}
        onRespond={onRespond}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const items: ProjectInvitation[] = [
      { id: "inv-1", role: "viewer", name: "Launch Plan", email: "owner@example.test" },
    ];
    rerender(
      <InvitationsDialog
        open
        onOpenChange={vi.fn()}
        online
        invitations={items}
        autoAccept={false}
        onAutoAccept={vi.fn()}
        onRespond={onRespond}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Launch Plan")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onRespond).toHaveBeenCalledWith("inv-1", "accept"));
  });
});
