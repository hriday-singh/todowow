import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ShowcaseTask } from "@todowow/shared";
import { TaskTree } from "@/components/ds";

function makeTask(overrides: Partial<ShowcaseTask> = {}): ShowcaseTask {
  return {
    id: "task-1",
    title: "Synthetic task item",
    projectId: "inbox",
    projectName: "Inbox",
    section: "Main",
    priority: 4,
    completed: false,
    labels: [],
    subtasks: [],
    ...overrides,
  };
}

describe("TaskTree W01-list adaptations", () => {
  it("hides per-row actions when neither move nor focus is provided", () => {
    const task = makeTask({
      id: "task-no-actions",
      title: "Parent task without actions",
      subtasks: [
        makeTask({
          id: "sub-no-actions",
          title: "Child task without actions",
        }),
      ],
    });

    render(<TaskTree tasks={[task]} onToggleComplete={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /^Actions for / })).not.toBeInTheDocument();
  });

  it("shows per-row actions when only move or only focus is provided", async () => {
    const user = userEvent.setup();
    const onMoveTask = vi.fn();
    const onStartFocus = vi.fn();
    const tasks = [
      makeTask({ id: "t-a", title: "Alpha task" }),
      makeTask({ id: "t-b", title: "Beta task" }),
    ];

    const { rerender } = render(
      <TaskTree tasks={tasks} onToggleComplete={vi.fn()} onMoveTask={onMoveTask} />,
    );

    const alphaActions = screen.getByRole("button", { name: "Actions for Alpha task" });
    expect(alphaActions).toHaveClass("size-11");
    await user.click(alphaActions);
    expect(await screen.findByRole("button", { name: "Move down" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start focus session" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Move down" }));
    expect(onMoveTask).toHaveBeenCalledWith("t-a", "down");

    rerender(
      <TaskTree tasks={tasks} onToggleComplete={vi.fn()} onStartFocus={onStartFocus} />,
    );

    await user.click(screen.getByRole("button", { name: "Actions for Beta task" }));
    expect(await screen.findByRole("button", { name: "Start focus session" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move up" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start focus session" }));
    expect(onStartFocus).toHaveBeenCalledWith(tasks[1]);
  });

  it("preserves multiline titles and wraps long unbroken text", () => {
    const multilineTitle = "First line\nSecond line\nThird line";
    const unbrokenTitle = "LongToken_".repeat(18) + "end";

    render(
      <TaskTree
        tasks={[
          makeTask({ id: "t-multi", title: multilineTitle }),
          makeTask({ id: "t-long", title: unbrokenTitle }),
        ]}
        onToggleComplete={vi.fn()}
      />,
    );

    const multiEl = screen.getByText((_content, element) => {
      return element?.tagName === "P" && element.textContent === multilineTitle;
    });
    expect(multiEl).toHaveClass("whitespace-pre-wrap");
    expect(multiEl).toHaveClass("[overflow-wrap:anywhere]");

    const longEl = screen.getByText(unbrokenTitle);
    expect(longEl).toHaveClass("whitespace-pre-wrap");
    expect(longEl).toHaveClass("[overflow-wrap:anywhere]");
  });

  it("renders passive indicator when privateLinks is omitted", () => {
    render(
      <TaskTree
        tasks={[
          makeTask({
            id: "t-passive",
            title: "Task with passive private link",
            hasPrivateLink: true,
          }),
        ]}
        onToggleComplete={vi.fn()}
      />,
    );

    expect(screen.getByText("Private link")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("replaces passive indicator with accessible HTTP(S) links preserving query strings and rejecting unsafe schemes", () => {
    const httpsWithQuery = "https://example.test/docs?tab=sync&v=2&tag=alpha&empty=&flag";
    const httpWithQuery = "http://example.test/ref?id=42&id=99&note=hello%20world";
    const uppercaseHttps = "HTTPS://example.test/notes?page=3#top";

    const parentTask = makeTask({
      id: "t-1",
      title: "Parent task with private links",
      hasPrivateLink: true,
      subtasks: [
        makeTask({
          id: "t-1-1",
          title: "Subtask with unsafe and safe links",
          hasPrivateLink: true,
        }),
      ],
    });
    const passiveOther = makeTask({
      id: "t-unmapped",
      title: "Task without privateLinks entry",
      hasPrivateLink: true,
    });
    const onlyUnsafe = makeTask({
      id: "t-unsafe-only",
      title: "Task with only unsafe links",
      hasPrivateLink: true,
    });
    const prototypeKey = makeTask({
      id: "toString",
      title: "Task with prototype property name",
      hasPrivateLink: false,
    });

    render(
      <TaskTree
        tasks={[parentTask, passiveOther, onlyUnsafe, prototypeKey]}
        privateLinks={{
          "t-1": [httpsWithQuery, httpWithQuery],
          "t-1-1": [
            "javascript:alert(1)",
            "JAVASCRIPT:void(0)",
            "data:text/html,<script>alert(1)</script>",
            "vbscript:msgbox(1)",
            "file:///tmp/synthetic.txt",
            "ftp://example.test/archive",
            "//example.test/protocol-relative",
            "/relative/path",
            "https://example.test/bad\nline?a=1",
            "ht\ttps://example.test/tab?a=1",
            "not a url",
            uppercaseHttps,
          ],
          "t-unsafe-only": ["javascript:alert(2)", "data:text/plain,nope"],
        }}
        onToggleComplete={vi.fn()}
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);

    expect(links[0]).toHaveAttribute("href", httpsWithQuery);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[0]).toHaveAccessibleName(`Private link: ${httpsWithQuery} (opens in a new tab)`);
    expect(links[0]).toHaveClass("min-h-11");
    expect(links[0]).toHaveClass("focus-visible:outline-2");
    expect(links[0]).toHaveClass("[overflow-wrap:anywhere]");

    expect(links[1]).toHaveAttribute("href", httpWithQuery);
    expect(links[1]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[1]).toHaveAccessibleName(`Private link: ${httpWithQuery} (opens in a new tab)`);

    expect(links[2]).toHaveAttribute("href", "https://example.test/notes?page=3#top");

    // Verify no unsafe schemes appear anywhere in rendered DOM
    const html = document.body.innerHTML.toLowerCase();
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:text/html");
    expect(html).not.toContain("vbscript:");
    expect(html).not.toContain("file:///");
    expect(html).not.toContain("ftp://");

    // Only the unmapped task keeps the passive indicator text
    expect(screen.getAllByText("Private link")).toHaveLength(1);
  });

  it("keeps keyboard focus and completion toggle working without row actions", async () => {
    const user = userEvent.setup();
    const onToggleComplete = vi.fn();
    const task = makeTask({ id: "t-kbd", title: "Keyboard task" });

    render(
      <TaskTree
        tasks={[task]}
        privateLinks={{ "t-kbd": ["https://example.test/item?x=1"] }}
        onToggleComplete={onToggleComplete}
      />,
    );

    const checkbox = screen.getByRole("checkbox", { name: /Mark Keyboard task complete/i });
    expect(checkbox).toHaveClass("size-11");
    checkbox.focus();
    expect(checkbox).toHaveFocus();
    await user.keyboard(" ");
    await waitFor(() => {
      expect(onToggleComplete).toHaveBeenCalledWith("t-kbd");
    });

    await user.tab();
    const link = screen.getByRole("link", { name: /https:\/\/example\.test\/item\?x=1/i });
    expect(link).toHaveFocus();
  });

  it("expands arbitrary UUID four-level trees when defaultExpandAll is true, toggles collapse, and keeps focused branch levels accurate", async () => {
    const user = userEvent.setup();
    const uuidTree: ShowcaseTask[] = [
      makeTask({
        id: "11111111-1111-4111-8111-111111111111",
        title: "UUID Level 1 root",
        subtasks: [
          makeTask({
            id: "22222222-2222-4222-8222-222222222222",
            title: "UUID Level 2 branch",
            subtasks: [
              makeTask({
                id: "33333333-3333-4333-8333-333333333333",
                title: "UUID Level 3 branch",
                subtasks: [
                  makeTask({
                    id: "44444444-4444-4444-8444-444444444444",
                    title: "UUID Level 4 leaf",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ];

    render(
      <TaskTree
        tasks={uuidTree}
        defaultExpandAll
        onToggleComplete={vi.fn()}
      />,
    );

    expect(screen.getByText("UUID Level 1 root")).toBeInTheDocument();
    expect(screen.getByText("UUID Level 2 branch")).toBeInTheDocument();
    expect(screen.getByText("UUID Level 3 branch")).toBeInTheDocument();
    expect(screen.getByText("UUID Level 4 leaf")).toBeInTheDocument();

    expect(screen.getByText("Level 1 of 4")).toBeInTheDocument();
    expect(screen.getByText("Level 2 of 4")).toBeInTheDocument();
    expect(screen.getByText("Level 3 of 4")).toBeInTheDocument();

    // Collapse level 2 branch via chevron
    const collapseL2 = screen.getByRole("button", {
      name: "Collapse subtasks for UUID Level 2 branch",
    });
    await user.click(collapseL2);
    await waitFor(() => {
      expect(screen.queryByText("UUID Level 3 branch")).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Expand subtasks for UUID Level 2 branch" }),
    ).toBeInTheDocument();

    // Focus branch on the collapsed level 2 task expands it and shifts labels to start at Level 2 of 4
    const focusButtons = screen.getAllByRole("button", { name: "Focus branch" });
    await user.click(focusButtons[1]);

    await waitFor(() => {
      expect(screen.getByText("UUID Level 3 branch")).toBeInTheDocument();
    });
    expect(screen.getByText("UUID Level 4 leaf")).toBeInTheDocument();
    expect(screen.getByText("Level 2 of 4")).toBeInTheDocument();
    expect(screen.getByText("Level 3 of 4")).toBeInTheDocument();
    expect(screen.queryByText("Level 1 of 4")).not.toBeInTheDocument();
  });

  it("renders orphaned parent hints from parentHints and ignores prototype property names", () => {
    render(
      <TaskTree
        tasks={[
          makeTask({ id: "orphan-1", title: "Orphaned subtask row" }),
          makeTask({ id: "toString", title: "Prototype key task" }),
        ]}
        parentHints={{
          "orphan-1": "Quarterly planning root",
        }}
        onToggleComplete={vi.fn()}
      />,
    );

    expect(screen.getByText("Subtask of Quarterly planning root")).toBeInTheDocument();
    expect(screen.queryByText(/Subtask of function/i)).not.toBeInTheDocument();
  });
});