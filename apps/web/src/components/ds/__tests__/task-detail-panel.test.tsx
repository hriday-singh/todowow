import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  type WorkspaceConflictDraft,
  type WorkspaceLabel,
  type WorkspaceProjectGrant,
  type WorkspaceSection,
  type WorkspaceTask,
} from "@todowow/shared";
import { TaskDetailPanel } from "@/components/ds/TaskDetailPanel";

const INBOX_PROJECT: WorkspaceProjectGrant = {
  projectId: "p-inbox",
  grantId: "g-inbox",
  name: "Inbox",
  kind: "inbox",
  ownerId: "u-owner",
  parentId: null,
  description: "",
  sortOrder: 0,
  archived: false,
  version: 1,
  openTaskCount: 2,
};

const PERSONAL_PROJECT: WorkspaceProjectGrant = {
  projectId: "p-personal",
  grantId: "g-personal",
  name: "Personal Ops",
  kind: "personal",
  ownerId: "u-owner",
  parentId: null,
  description: "",
  sortOrder: 1,
  archived: false,
  version: 1,
  openTaskCount: 1,
};

const SHARED_PROJECT: WorkspaceProjectGrant = {
  projectId: "p-shared",
  grantId: "g-shared",
  name: "Shared Launch",
  kind: "restricted",
  ownerId: "u-owner",
  parentId: null,
  description: "",
  sortOrder: 2,
  archived: false,
  version: 1,
  openTaskCount: 3,
};

const ALL_PROJECTS: WorkspaceProjectGrant[] = [
  INBOX_PROJECT,
  PERSONAL_PROJECT,
  SHARED_PROJECT,
];

const INBOX_SECTIONS: WorkspaceSection[] = [
  {
    id: "sec-1",
    projectId: "p-inbox",
    name: "Morning",
    description: "",
    sortOrder: 0,
    collapsed: false,
    archived: false,
    version: 1,
  },
  {
    id: "sec-2",
    projectId: "p-inbox",
    name: "Afternoon",
    description: "",
    sortOrder: 1,
    collapsed: false,
    archived: false,
    version: 1,
  },
];

const PERSONAL_LABELS: WorkspaceLabel[] = [
  { id: "lbl-p1", name: "Focus", color: "cobalt", projectId: null, archived: false },
  { id: "lbl-p2", name: "Errands", color: "amber", projectId: null, archived: false },
];

const SHARED_LABELS: WorkspaceLabel[] = [
  { id: "lbl-s1", name: "Blocker", color: "vermilion", projectId: "p-shared", archived: false },
];

function makeTask(overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
  return {
    id: "t-1",
    projectId: "p-inbox",
    sectionId: "sec-1",
    parentId: null,
    sortOrder: 0,
    title: "Draft synthetic quarterly note",
    titleVersion: 1,
    description: "Review checklist items",
    descriptionVersion: 1,
    priority: 3,
    priorityVersion: 1,
    sectionVersion: 1,
    completed: false,
    completedVersion: 1,
    completedAt: null,
    deleted: false,
    labelIds: ["lbl-p1"],
    ...overrides,
  };
}

function makeHandlers() {
  return {
    onOpenChange: vi.fn(),
    onSaveDetails: vi.fn(),
    onToggleComplete: vi.fn(),
    onSetLabels: vi.fn(),
    onMoveProject: vi.fn(),
    onDelete: vi.fn(),
    onQuickCreateLabel: vi.fn(),
    onResolveConflict: vi.fn(),
  };
}

describe("TaskDetailPanel", () => {
  it("saves edited title, description, priority, and section patch", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    render(
      <TaskDetailPanel
        open
        task={makeTask()}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    const saveButton = await screen.findByRole("button", { name: "Save changes" });
    expect(saveButton).toBeDisabled();

    const titleInput = screen.getByLabelText("Title");
    const descInput = screen.getByLabelText("Description");

    fireEvent.change(titleInput, { target: { value: "  Updated synthetic title  " } });
    fireEvent.change(descInput, { target: { value: "Updated synthetic notes" } });

    const p1Button = screen.getByRole("button", { name: /Priority 1/i });
    expect(p1Button).toHaveTextContent("P1");
    expect(p1Button).toHaveAttribute("aria-pressed", "false");
    await user.click(p1Button);
    expect(p1Button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Priority 3/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByLabelText("Section"));
    await user.click(await screen.findByRole("radio", { name: "Afternoon" }));

    expect(saveButton).toBeEnabled();
    await user.click(saveButton);

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        title: "Updated synthetic title",
        description: "Updated synthetic notes",
        priority: 1,
        sectionId: "sec-2",
      });
    });
  });

  it("blocks links and over-limit descriptions on shared projects without truncating", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    render(
      <TaskDetailPanel
        open
        task={makeTask({ projectId: "p-shared", sectionId: null })}
        project={SHARED_PROJECT}
        projects={ALL_PROJECTS}
        sections={[]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect((await screen.findAllByText("Visible to project members")).length).toBeGreaterThanOrEqual(
      2,
    );

    const titleInput = screen.getByLabelText("Title");
    const descInput = screen.getByLabelText("Description");
    const saveButton = screen.getByRole("button", { name: "Save changes" });

    fireEvent.change(titleInput, { target: { value: "Check https://example.test/spec" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Links stay private. Remove any link text before saving.",
    );
    expect(saveButton).toBeDisabled();

    fireEvent.change(titleInput, { target: { value: "Clean shared title" } });
    fireEvent.change(descInput, { target: { value: "See www.example.test/notes" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Links stay private. Remove any link text before saving.",
    );
    expect(saveButton).toBeDisabled();

    const overLimit = "x".repeat(16_385);
    fireEvent.change(descInput, { target: { value: overLimit } });
    expect(descInput).toHaveValue(overLimit);
    expect(descInput).not.toHaveAttribute("maxlength");
    expect(screen.getByText("16385 / 16384")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    fireEvent.change(descInput, { target: { value: "Clean shared description" } });
    expect(saveButton).toBeEnabled();
    await user.click(saveButton);
    expect(handlers.onSaveDetails).toHaveBeenCalledWith({
      title: "Clean shared title",
      description: "Clean shared description",
    });
  });

  it("splits personal and shared labels and supports quick-creating labels", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={makeTask()}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Personal labels")).toBeInTheDocument();
    expect(screen.getByText("Only visible to you")).toBeInTheDocument();
    expect(screen.queryByText("Shared project labels")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Focus" }));
    expect(handlers.onSetLabels).toHaveBeenCalledWith([], ["lbl-p1"]);

    await user.click(screen.getByRole("button", { name: "Errands" }));
    expect(handlers.onSetLabels).toHaveBeenCalledWith(["lbl-p2"], []);

    rerender(
      <TaskDetailPanel
        open
        task={makeTask({ projectId: "p-shared", sectionId: null })}
        project={SHARED_PROJECT}
        projects={ALL_PROJECTS}
        sections={[]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Shared project labels")).toBeInTheDocument();
    const sharedGroup = screen.getByRole("group", { name: "Shared project labels" });
    await user.click(within(sharedGroup).getByRole("button", { name: "Blocker" }));
    expect(handlers.onSetLabels).toHaveBeenCalledWith(["lbl-s1"], []);

    await user.click(within(sharedGroup).getByRole("button", { name: "Add shared label" }));
    await user.type(screen.getByLabelText("New label name"), "QA check");
    await user.click(screen.getByRole("button", { name: "Emerald" }));
    await user.click(screen.getByRole("button", { name: "Create label" }));

    await waitFor(() => {
      expect(handlers.onQuickCreateLabel).toHaveBeenCalledWith({
        name: "QA check",
        color: "emerald",
        shared: true,
      });
    });
  });

  it("shows audience notice when moving private task to shared and blocks link text", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={makeTask({
          title: "Read https://example.test/doc",
          privateUrls: ["https://example.test/private-only"],
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Private links")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /https:\/\/example\.test\/private-only/i });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    await user.click(screen.getByLabelText("Move to project"));
    await user.click(await screen.findByRole("radio", { name: /Shared Launch/i }));

    expect(
      screen.getByText(
        "Visible to project members after moving. Private links stay visible only to you.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Remove link text from the title or description before moving this task to a shared project.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move task" })).toBeDisabled();

    rerender(
      <TaskDetailPanel
        open
        task={makeTask({
          title: "Read clean notes",
          titleVersion: 2,
          privateUrls: ["https://example.test/private-only"],
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    await user.click(await screen.findByLabelText("Move to project"));
    await user.click(await screen.findByRole("radio", { name: /Shared Launch/i }));

    const moveButton = screen.getByRole("button", { name: "Move task" });
    expect(moveButton).toBeEnabled();
    await user.click(moveButton);
    expect(handlers.onMoveProject).toHaveBeenCalledWith("g-shared", null);
  });

  it("handles inline delete confirmation inside the panel and complete/reopen actions", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={makeTask({ completed: false })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    expect(handlers.onToggleComplete).toHaveBeenCalledWith(true);

    rerender(
      <TaskDetailPanel
        open
        task={makeTask({ completed: true })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Reopen task" }));
    expect(handlers.onToggleComplete).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole("button", { name: "Delete task" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Confirm delete" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Confirm delete" })).not.toBeInTheDocument();
    expect(handlers.onDelete).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete task" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
  });

  it("renders field conflicts and deleted-task recovery actions", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const fieldConflict: WorkspaceConflictDraft = {
      fields: ["title"],
      deleted: false,
      localTitle: "Local conflict revision",
    };

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={makeTask({ title: "Server conflict revision" })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        conflict={fieldConflict}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Server conflict revision")).toBeInTheDocument();
    const localDraftBox = screen.getByText("Your local draft").parentElement;
    expect(localDraftBox).not.toBeNull();
    expect(within(localDraftBox!).getByText("Local conflict revision")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Use my version" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("use-local", {
      title: "Local conflict revision",
      description: "Review checklist items",
    });

    await user.click(screen.getByRole("button", { name: "Keep server version" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("keep-server");

    const deletedConflict: WorkspaceConflictDraft = {
      fields: ["deleted"],
      deleted: true,
      localTitle: "Recovered local title",
      localDescription: "Recovered local notes",
    };

    rerender(
      <TaskDetailPanel
        open
        task={makeTask()}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        conflict={deletedConflict}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Task was deleted")).toBeInTheDocument();
    expect(
      screen.getByText("This task was deleted on another device. Your edits are still saved here."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Edited recovered title" },
    });
    await user.click(screen.getByRole("button", { name: "Save as new task" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("save-as-new", {
      title: "Edited recovered title",
      description: "Recovered local notes",
    });

    await user.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("discard");
  });
});
