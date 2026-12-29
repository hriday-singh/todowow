import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SharedTaskEditor } from "@/components/ds/SharedTaskEditor";

describe("SharedTaskEditor", () => {
  it("renders add mode without onCancel, shows audience reminder, and submits via click or Ctrl+Enter", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    function AddHarness() {
      const [value, setValue] = useState("");
      return <SharedTaskEditor value={value} onChange={setValue} onSave={onSave} busy={false} />;
    }

    render(<AddHarness />);

    const input = screen.getByLabelText("New task");
    const submitButton = screen.getByRole("button", { name: "Add task" });

    expect(screen.getByText("Visible to project members")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(submitButton).toBeDisabled();

    await user.type(input, "Prepare weekly review{Enter}Check timing");
    expect(input).toHaveValue("Prepare weekly review\nCheck timing");
    expect(onSave).not.toHaveBeenCalled();
    expect(submitButton).toBeEnabled();

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(submitButton);
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("renders edit mode with onCancel and handles Escape and Cancel", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onCancel = vi.fn();

    render(
      <SharedTaskEditor
        value="Update shared checklist"
        onChange={vi.fn()}
        onSave={onSave}
        onCancel={onCancel}
        busy={false}
      />,
    );

    const input = screen.getByLabelText("Task title");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();

    await user.click(input);
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows server and local titles in conflict mode and wires resolution actions", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onCancel = vi.fn();

    render(
      <SharedTaskEditor
        value="Local synthetic revision"
        onChange={vi.fn()}
        onSave={onSave}
        onCancel={onCancel}
        currentTitle="Server synthetic revision"
        busy={false}
      />,
    );

    expect(screen.getByText("Current server title")).toBeInTheDocument();
    expect(screen.getByText("Server synthetic revision")).toBeInTheDocument();
    expect(screen.getByLabelText("Task title")).toHaveValue("Local synthetic revision");

    await user.click(screen.getByRole("button", { name: "Use my version" }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Keep server version" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("explains links stay private and blocks saving until removed without stripping text", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    function LinkHarness() {
      const [value, setValue] = useState("Review https://example.test/notes before Friday");
      return (
        <SharedTaskEditor
          value={value}
          onChange={setValue}
          onSave={onSave}
          onCancel={vi.fn()}
          busy={false}
        />
      );
    }

    render(<LinkHarness />);

    const input = screen.getByLabelText("Task title");
    expect(input).toHaveValue("Review https://example.test/notes before Friday");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Links stay private. Remove any link text before saving.",
    );
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

    await user.click(input);
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "Review www.example.test before Friday" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Links stay private");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "Review notes before Friday" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("does not truncate titles over 4096 characters and blocks saving until shortened", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const exactLimit = "a".repeat(4096);
    const overLimit = "a".repeat(4097);

    const { rerender } = render(
      <SharedTaskEditor value={exactLimit} onChange={vi.fn()} onSave={onSave} busy={false} />,
    );

    expect(screen.getByLabelText("New task")).toHaveValue(exactLimit);
    expect(screen.getByLabelText("New task")).not.toHaveAttribute("maxlength");
    expect(screen.getByText("4096 / 4096")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add task" })).toBeEnabled();

    rerender(
      <SharedTaskEditor value={overLimit} onChange={vi.fn()} onSave={onSave} busy={false} />,
    );

    expect(screen.getByLabelText("New task")).toHaveValue(overLimit);
    expect(screen.getByText("4097 / 4096")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Shorten the title to 4096 characters or fewer. Nothing was removed.",
    );
    expect(screen.getByRole("button", { name: "Add task" })).toBeDisabled();

    await user.click(screen.getByLabelText("New task"));
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows external errors, allows keeping server version when local draft is invalid, and guards busy state", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <SharedTaskEditor
        value="Bad https://example.test/link"
        onChange={vi.fn()}
        onSave={onSave}
        onCancel={onCancel}
        currentTitle="Valid server title"
        busy={false}
        error="Permission check failed. Retry when connected."
      />,
    );

    expect(screen.getAllByRole("alert").map((el) => el.textContent).join(" ")).toContain(
      "Permission check failed. Retry when connected.",
    );
    expect(screen.getByRole("button", { name: "Use my version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Keep server version" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Keep server version" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <SharedTaskEditor
        value="Valid local title"
        onChange={vi.fn()}
        onSave={onSave}
        onCancel={onCancel}
        currentTitle="Valid server title"
        busy
      />,
    );

    expect(screen.getByLabelText("Task title")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Keep server version" })).toBeDisabled();
    await user.click(screen.getByLabelText("Task title"));
    await user.keyboard("{Enter}{Escape}");
    expect(onSave).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
