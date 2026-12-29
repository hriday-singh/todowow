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
    parentVersion: 1,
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
    dueDate: null,
    dueTime: null,
    dueTz: null,
    durationMinutes: null,
    deadlineDate: null,
    recurrence: null,
    occurrenceId: null,
    scheduleVersion: 1,
    durationVersion: 1,
    deadlineVersion: 1,
    reminders: [],
    reminderVersion: 1,
    remindersPaused: false,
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
    onCompleteOccurrence: vi.fn(),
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

  it("saves schedule, deadline, duration, and reminder patches and keeps deadline when clearing due date", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-06-10",
          dueTime: "09:00",
          dueTz: "UTC",
          durationMinutes: 30,
          deadlineDate: "2026-06-20",
          reminders: [{ id: "rem-1", kind: "relative", offsetMinutes: 10 }],
        })}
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

    // Update time zone
    await user.click(screen.getByLabelText("Time zone"));
    await user.click(await screen.findByRole("radio", { name: "Asia/Kolkata" }));

    // Update duration to 60m
    await user.click(screen.getByLabelText("Duration"));
    await user.click(await screen.findByRole("button", { name: "1h" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    // Update reminder to 30m before
    await user.click(screen.getByLabelText("Reminder"));
    await user.click(await screen.findByRole("radio", { name: /30 min before/i }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    // Update schedule time to 14:00
    await user.click(screen.getByLabelText("Date, time and repeat"));
    await user.click(await screen.findByRole("button", { name: "14:00" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(saveButton).toBeEnabled();
    await user.click(saveButton);

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        schedule: {
          dueDate: "2026-06-10",
          dueTime: "14:00",
          dueTz: "Asia/Kolkata",
          recurrence: null,
        },
        durationMinutes: 60,
        reminders: [{ id: "rem-1", kind: "relative", offsetMinutes: 30 }],
      });
    });

    // Clear deadline and save
    handlers.onSaveDetails.mockClear();
    await user.click(screen.getByRole("button", { name: "Clear deadline" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith(
        expect.objectContaining({
          deadlineDate: null,
        }),
      );
    });

    // C04: Clearing dueDate sets schedule nulls without emitting deadlineDate change
    handlers.onSaveDetails.mockClear();
    rerender(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-06-10",
          dueTime: "09:00",
          dueTz: "UTC",
          scheduleVersion: 2,
          deadlineDate: "2026-06-20",
          deadlineVersion: 2,
          durationMinutes: 30,
          reminders: [],
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Clear schedule date" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        schedule: {
          dueDate: null,
          dueTime: null,
          dueTz: null,
          recurrence: null,
        },
      });
    });
  });

  it("shows C31 DST gap warning in America/New_York and lets the user apply the adjusted time", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-03-08",
          dueTime: "02:30",
          dueTz: "America/New_York",
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect(
      await screen.findByText(/clock time 02:30 is skipped in America\/New_York/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Use 03:30 (UTC-04:00)" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        schedule: {
          dueDate: "2026-03-08",
          dueTime: "03:30",
          dueTz: "America/New_York",
          recurrence: null,
        },
      });
    });
  });

  it("shows C32 DST fold notice in America/New_York with both offsets", async () => {
    const handlers = makeHandlers();

    render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-11-01",
          dueTime: "01:30",
          dueTz: "America/New_York",
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("UTC-04:00");
    expect(notice).toHaveTextContent("UTC-05:00");
    expect(notice).toHaveTextContent("01:30");
  });

  it("keeps fixed reminders intact when updating task time or primary relative reminder (C26)", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-06-15",
          dueTime: "09:00",
          dueTz: "UTC",
          reminders: [
            { id: "rem-rel", kind: "relative", offsetMinutes: 30 },
            { id: "rem-fix", kind: "fixed", date: "2026-06-15", time: "12:00", timeZone: "UTC" },
          ],
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    expect(await screen.findByText(/Fixed alert: 2026-06-15 12:00/)).toBeInTheDocument();

    // Change task time to 14:00
    await user.click(screen.getByLabelText("Date, time and repeat"));
    await user.click(await screen.findByRole("button", { name: "14:00" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    // Fixed alert stays visible
    expect(screen.getByText(/Fixed alert: 2026-06-15 12:00/)).toBeInTheDocument();

    // Also adjust primary relative reminder
    await user.click(screen.getByLabelText("Reminder"));
    await user.click(await screen.findByRole("radio", { name: /10 min before/i }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        schedule: {
          dueDate: "2026-06-15",
          dueTime: "14:00",
          dueTz: "UTC",
          recurrence: null,
        },
        reminders: [
          { id: "rem-rel", kind: "relative", offsetMinutes: 10 },
          { id: "rem-fix", kind: "fixed", date: "2026-06-15", time: "12:00", timeZone: "UTC" },
        ],
      });
    });
  });

  it("supports recurring moveMode selection and Complete forever button", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const recurrence = {
      frequency: "weekly" as const,
      mode: "schedule" as const,
      interval: 1,
      anchorDate: "2026-06-10",
    };

    render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-06-10",
          dueTime: "09:00",
          dueTz: "UTC",
          recurrence,
          occurrenceId: "occ-1",
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    const completeForeverButton = await screen.findByRole("button", { name: "Complete forever" });
    await user.click(completeForeverButton);
    expect(handlers.onCompleteOccurrence).toHaveBeenCalledWith({ forever: true });

    // Edit schedule time to reveal moveMode selector
    await user.click(screen.getByLabelText("Date, time and repeat"));
    await user.click(await screen.findByRole("button", { name: "11:30" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    const occurrenceBtn = await screen.findByRole("button", { name: "Move this occurrence only" });
    const ruleBtn = screen.getByRole("button", { name: "Change entire repeat rule" });
    expect(occurrenceBtn).toHaveAttribute("aria-pressed", "true");
    expect(ruleBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(ruleBtn);
    expect(ruleBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        schedule: {
          dueDate: "2026-06-10",
          dueTime: "11:30",
          dueTz: "UTC",
          recurrence,
          occurrenceId: "occ-1",
          moveMode: "rule",
        },
      });
    });
  });

  it("renders C34 schedule conflict banner with paused reminders and resolution buttons", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const scheduleConflict: WorkspaceConflictDraft = {
      fields: ["completed-vs-reschedule"],
      deleted: false,
      completedVsReschedule: true,
      localDueDate: "2026-06-12",
      localDueTime: "10:00",
      localDueTz: "UTC",
    };

    render(
      <TaskDetailPanel
        open
        task={makeTask({
          dueDate: "2026-06-10",
          dueTime: "09:00",
          dueTz: "UTC",
          remindersPaused: true,
        })}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        conflict={scheduleConflict}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Schedule conflict")).toBeInTheDocument();
    expect(screen.getByText(/Reminders are paused until you resolve this conflict/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep server schedule" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("keep-server");

    await user.click(screen.getByRole("button", { name: "Use my version" }));
    expect(handlers.onResolveConflict).toHaveBeenCalledWith("use-local", {
      title: "Draft synthetic quarterly note",
      description: "Review checklist items",
    });
  });

  it("renders subtasks section with level badge, opens subtask and parent, and adds a subtask without saving parent form", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();
    const onCreateSubtask = vi.fn();
    const onOpenSubtask = vi.fn();

    const rootTask = makeTask({ id: "t-root", title: "Root task", parentId: null });
    const childOne = makeTask({
      id: "t-child-1",
      title: "First subtask",
      parentId: "t-root",
      completed: false,
    });
    const childTwo = makeTask({
      id: "t-child-2",
      title: "Second subtask",
      parentId: "t-root",
      completed: true,
    });
    const grandChild = makeTask({
      id: "t-grandchild",
      title: "Nested grandchild",
      parentId: "t-child-1",
    });
    const tasksInProject = [rootTask, childOne, childTwo, grandChild];

    const { rerender } = render(
      <TaskDetailPanel
        open
        task={rootTask}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        tasksInProject={tasksInProject}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        onCreateSubtask={onCreateSubtask}
        onOpenSubtask={onOpenSubtask}
        {...handlers}
      />,
    );

    const subtasksSection = await screen.findByRole("region", { name: "Subtasks" });
    expect(within(subtasksSection).getByText("Level 1 of 4")).toBeInTheDocument();
    const firstRow = within(subtasksSection).getByText("First subtask").closest("li");
    const secondRow = within(subtasksSection).getByText("Second subtask").closest("li");
    expect(firstRow).not.toBeNull();
    expect(secondRow).not.toBeNull();
    expect(within(firstRow!).getByText("Open", { selector: "span" })).toBeInTheDocument();
    expect(within(firstRow!).getByText("1 subtask")).toBeInTheDocument();
    expect(within(secondRow!).getByText("Completed", { selector: "span" })).toBeInTheDocument();

    await user.click(
      within(subtasksSection).getByRole("button", { name: "Open subtask First subtask" }),
    );
    expect(onOpenSubtask).toHaveBeenCalledWith("t-child-1");

    // Edit parent title to verify adding a subtask does not submit the main form
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Edited root title" } });

    const subtaskInput = within(subtasksSection).getByLabelText("New subtask title");
    fireEvent.change(subtaskInput, { target: { value: "  Third subtask  " } });
    await user.click(within(subtasksSection).getByRole("button", { name: "Add subtask" }));

    await waitFor(() => {
      expect(onCreateSubtask).toHaveBeenCalledWith({
        parentId: "t-root",
        title: "Third subtask",
      });
    });
    expect(handlers.onSaveDetails).not.toHaveBeenCalled();
    expect(subtaskInput).toHaveValue("");

    // Opening a child task renders the Parent jump button
    rerender(
      <TaskDetailPanel
        open
        task={childOne}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        tasksInProject={tasksInProject}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        onCreateSubtask={onCreateSubtask}
        onOpenSubtask={onOpenSubtask}
        {...handlers}
      />,
    );

    const parentBtn = await screen.findByRole("button", { name: "Parent: Root task" });
    await user.click(parentBtn);
    expect(onOpenSubtask).toHaveBeenCalledWith("t-root");
  });

  it("hides add subtask controls and shows depth message on a level 4 task", async () => {
    const handlers = makeHandlers();
    const onCreateSubtask = vi.fn();

    const l1 = makeTask({ id: "l-1", title: "Level one", parentId: null });
    const l2 = makeTask({ id: "l-2", title: "Level two", parentId: "l-1" });
    const l3 = makeTask({ id: "l-3", title: "Level three", parentId: "l-2" });
    const l4 = makeTask({ id: "l-4", title: "Level four", parentId: "l-3" });

    render(
      <TaskDetailPanel
        open
        task={l4}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        tasksInProject={[l1, l2, l3, l4]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        onCreateSubtask={onCreateSubtask}
        {...handlers}
      />,
    );

    const subtasksSection = await screen.findByRole("region", { name: "Subtasks" });
    expect(within(subtasksSection).getByText("Level 4 of 4")).toBeInTheDocument();
    expect(within(subtasksSection).getByText("No subtasks yet.")).toBeInTheDocument();
    expect(
      within(subtasksSection).getByText("Maximum subtask depth reached (4 levels)."),
    ).toBeInTheDocument();
    expect(within(subtasksSection).queryByLabelText("New subtask title")).not.toBeInTheDocument();
    expect(
      within(subtasksSection).queryByRole("button", { name: "Add subtask" }),
    ).not.toBeInTheDocument();
  });

  it("blocks link text when adding a subtask in a shared project", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();
    const onCreateSubtask = vi.fn();

    const sharedTask = makeTask({
      id: "t-shared-parent",
      projectId: "p-shared",
      sectionId: null,
      title: "Shared parent task",
    });

    render(
      <TaskDetailPanel
        open
        task={sharedTask}
        project={SHARED_PROJECT}
        projects={ALL_PROJECTS}
        sections={[]}
        tasksInProject={[sharedTask]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        onCreateSubtask={onCreateSubtask}
        {...handlers}
      />,
    );

    const subtasksSection = await screen.findByRole("region", { name: "Subtasks" });
    const subtaskInput = within(subtasksSection).getByLabelText("New subtask title");
    fireEvent.change(subtaskInput, { target: { value: "Check https://example.test/private" } });
    await user.click(within(subtasksSection).getByRole("button", { name: "Add subtask" }));

    expect(within(subtasksSection).getByRole("alert")).toHaveTextContent(
      "Links stay private. Remove any link text before saving.",
    );
    expect(onCreateSubtask).not.toHaveBeenCalled();
  });

  it("filters invalid parent candidates and saves updated parentId", async () => {
    const user = userEvent.setup();
    const handlers = makeHandlers();

    const target = makeTask({ id: "t-target", title: "Target branch", parentId: null });
    const targetChild = makeTask({
      id: "t-target-child",
      title: "Target descendant",
      parentId: "t-target",
    });
    const depth1 = makeTask({ id: "d-1", title: "Chain 1", parentId: null });
    const depth2 = makeTask({ id: "d-2", title: "Chain 2", parentId: "d-1" });
    const depth3 = makeTask({ id: "d-3", title: "Chain 3 (too deep)", parentId: "d-2" });
    const depth4 = makeTask({ id: "d-4", title: "Chain 4 (too deep)", parentId: "d-3" });

    render(
      <TaskDetailPanel
        open
        task={target}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        tasksInProject={[target, targetChild, depth1, depth2, depth3, depth4]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        {...handlers}
      />,
    );

    await user.click(await screen.findByLabelText("Parent task"));

    expect(await screen.findByRole("radio", { name: "None (top-level)" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Chain 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Chain 2" })).toBeInTheDocument();

    expect(screen.queryByRole("radio", { name: "Target branch" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Target descendant" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Chain 3 (too deep)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Chain 4 (too deep)" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Chain 2" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(handlers.onSaveDetails).toHaveBeenCalledWith({
        parentId: "d-2",
      });
    });
  });

  it("renders parentId conflict comparison inside Version conflict alert", async () => {
    const handlers = makeHandlers();

    const serverParent = makeTask({ id: "p-server", title: "Server parent task" });
    const localParent = makeTask({ id: "p-local", title: "Local parent task" });
    const task = makeTask({ id: "t-conflict", title: "Moved task", parentId: "p-server" });

    const parentConflict: WorkspaceConflictDraft = {
      fields: ["parentId"],
      deleted: false,
      localParentId: "p-local",
      parentBaseVersion: 1,
    };

    render(
      <TaskDetailPanel
        open
        task={task}
        project={INBOX_PROJECT}
        projects={ALL_PROJECTS}
        sections={INBOX_SECTIONS}
        tasksInProject={[serverParent, localParent, task]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        conflict={parentConflict}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Version conflict")).toBeInTheDocument();
    const serverBox = screen.getByText("Current server parent").parentElement;
    const localBox = screen.getByText("Your local draft").parentElement;
    expect(serverBox).not.toBeNull();
    expect(localBox).not.toBeNull();
    expect(within(serverBox!).getByText("Server parent task")).toBeInTheDocument();
    expect(within(localBox!).getByText("Local parent task")).toBeInTheDocument();
  });

  it("enforces read-only Viewer mode while keeping focus timer and attachments accessible", async () => {
    const handlers = makeHandlers();
    render(
      <TaskDetailPanel
        open
        task={makeTask({ readOnly: true })}
        project={{ ...SHARED_PROJECT, role: "viewer" }}
        projects={ALL_PROJECTS}
        sections={[]}
        tasksInProject={[]}
        personalLabels={PERSONAL_LABELS}
        sharedLabels={SHARED_LABELS}
        attachments={<div data-testid="viewer-images">Images slot</div>}
        onStartFocus={vi.fn()}
        onCreateSubtask={vi.fn()}
        {...handlers}
      />,
    );

    expect(await screen.findByText("Read-only access.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Description")).toHaveAttribute("readonly");
    expect(screen.queryByLabelText("Move to project")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add subtask" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start focus" })).toBeEnabled();
    expect(screen.getByTestId("viewer-images")).toBeInTheDocument();
  });
});
