import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceProjectGrant } from "@todowow/shared";
import { ProjectDialog } from "@/components/ds/ProjectDialog";

const PARENT_OPTIONS = [
  { value: "p-ops", label: "Operations" },
  { value: "p-home", label: "Household" },
];

const EXISTING_PROJECT: WorkspaceProjectGrant = {
  projectId: "p-ops",
  grantId: "g-ops",
  name: "Operations",
  kind: "personal",
  ownerId: "u-owner",
  parentId: null,
  description: "Existing notes",
  sortOrder: 0,
  archived: false,
  version: 2,
  openTaskCount: 5,
};

describe("ProjectDialog", () => {
  it("validates project create input and submits with parent project", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "project-create",
          parentOptions: PARENT_OPTIONS,
          onSubmit,
        }}
      />,
    );

    const nameInput = await screen.findByLabelText("Project name");
    const submitButton = screen.getByRole("button", { name: "Create project" });

    await user.click(submitButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a name.");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(nameInput, { target: { value: "Docs https://example.test" } });
    await user.click(submitButton);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Links are not allowed in names. Remove any link text before saving.",
    );
    expect(onSubmit).not.toHaveBeenCalled();

    const tooLong = "a".repeat(121);
    fireEvent.change(nameInput, { target: { value: tooLong } });
    await user.click(submitButton);
    expect(nameInput).toHaveValue(tooLong);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Shorten the name to 120 characters or fewer. Nothing was removed.",
    );
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(nameInput, { target: { value: "  Quarterly Plan  " } });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Personal planning notes" },
    });

    await user.click(screen.getByLabelText("Parent project"));
    await user.click(await screen.findByRole("radio", { name: "Operations" }));

    await user.click(submitButton);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Quarterly Plan",
        parentId: "p-ops",
        description: "Personal planning notes",
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("edits an existing project, excludes itself from parent options, and toggles archive", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "project-edit",
          project: EXISTING_PROJECT,
          parentOptions: PARENT_OPTIONS,
          onSubmit,
        }}
      />,
    );

    expect(await screen.findByLabelText("Project name")).toHaveValue("Operations");
    await user.click(screen.getByLabelText("Parent project"));
    expect(screen.queryByRole("radio", { name: "Operations" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("radio", { name: "Household" }));

    const archiveToggle = screen.getByRole("switch", { name: /Archived/i });
    expect(archiveToggle).toHaveAttribute("aria-checked", "false");
    await user.click(archiveToggle);
    expect(archiveToggle).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Operations",
        parentId: "p-home",
        description: "Existing notes",
        archived: true,
      });
    });
  });

  it("creates a section with valid name and description", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "section-create",
          projectName: "Operations",
          onSubmit,
        }}
      />,
    );

    await user.type(await screen.findByLabelText("Section name"), "Backlog");
    await user.type(screen.getByLabelText("Description"), "Items waiting for triage");
    await user.click(screen.getByRole("button", { name: "Create section" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Backlog",
        description: "Items waiting for triage",
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("creates personal and shared labels with text color choices and audience indicators", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "label-create",
          onSubmit,
        }}
      />,
    );

    expect(await screen.findByText("Only visible to you")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Label visibility" })).not.toBeInTheDocument();

    rerender(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "label-create",
          sharedProjectName: "Synthetic Launch",
          onSubmit,
        }}
      />,
    );

    expect(await screen.findByText("Personal label")).toBeInTheDocument();
    expect(screen.getByText("Shared with Synthetic Launch")).toBeInTheDocument();
    expect(screen.getByText("Visible to project members")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Label name"), "Urgent review");
    await user.click(screen.getByRole("button", { name: "Vermilion" }));
    await user.click(screen.getByRole("radio", { name: /Shared with Synthetic Launch/i }));
    await user.click(screen.getByRole("button", { name: "Create label" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Urgent review",
        color: "vermilion",
        shared: true,
      });
    });
  });

  it("preserves user input and displays error when onSubmit throws", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn().mockRejectedValue(new Error("Project name already exists."));

    render(
      <ProjectDialog
        open
        onOpenChange={onOpenChange}
        mode={{
          kind: "project-create",
          parentOptions: PARENT_OPTIONS,
          onSubmit,
        }}
      />,
    );

    const nameInput = await screen.findByLabelText("Project name");
    const descInput = screen.getByLabelText("Description");

    await user.type(nameInput, "Duplicate Project");
    await user.type(descInput, "Keep this description");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Project name already exists.");
    expect(nameInput).toHaveValue("Duplicate Project");
    expect(descInput).toHaveValue("Keep this description");
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
