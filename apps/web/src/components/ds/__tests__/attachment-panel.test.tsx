import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AttachmentPanel } from "@/components/ds/AttachmentPanel";
import {
  DEFAULT_ATTACHMENT_LIMIT,
  type AttachmentControls,
  type AttachmentItem,
} from "@/lib/attachment-types";

const SAVED_BRIEF: AttachmentItem = {
  id: "att-brief",
  name: "brief.png",
  size: 248_400,
  type: "image/png",
  canRemove: true,
  status: "saved",
};

const SAVED_LOCKED: AttachmentItem = {
  id: "att-locked",
  name: "team-diagram.jpg",
  size: 420_000,
  type: "image/jpeg",
  canRemove: false,
  status: "saved",
};

const PENDING_ITEM: AttachmentItem = {
  id: "att-pending",
  name: "board-photo.heic",
  size: 1_500_000,
  type: "image/heic",
  canRemove: true,
  status: "pending",
};

const FAILED_ITEM: AttachmentItem = {
  id: "att-failed",
  name: "layout-check.webp",
  size: 612_000,
  type: "image/webp",
  canRemove: true,
  status: "failed",
  error: "Connection dropped while uploading.",
};

function makeControls(overrides: Partial<AttachmentControls> = {}): AttachmentControls {
  return {
    items: [],
    loading: false,
    limit: DEFAULT_ATTACHMENT_LIMIT,
    error: null,
    add: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    read: vi.fn().mockResolvedValue(new Blob(["synthetic-image"], { type: "image/jpeg" })),
    ...overrides,
  };
}

function makeFile(name: string, size: number, type: string): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("AttachmentPanel", () => {
  let urlCounter = 0;
  let createObjectURLMock: ReturnType<typeof vi.fn>;
  let revokeObjectURLMock: ReturnType<typeof vi.fn>;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    urlCounter = 0;
    createObjectURLMock = vi.fn(() => `blob:todowow-test-${++urlCounter}`);
    revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectURLMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectURLMock,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: origCreateObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: origRevokeObjectURL,
    });
  });

  it("renders empty state first with artwork, limit text, and hidden file input", () => {
    const controls = makeControls();
    render(<AttachmentPanel controls={controls} shared={false} />);

    expect(screen.getByText("No images attached")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attach image" })).toBeInTheDocument();

    const emptyRegion = screen.getByRole("status");
    expect(within(emptyRegion).getByText(/25 MB/)).toBeInTheDocument();
    expect(emptyRegion.querySelector("svg")).not.toBeNull();

    const input = screen.getByTestId("attachment-file-input");
    expect(input).toHaveClass("sr-only");
    expect(input).toHaveAttribute("aria-hidden", "true");
    expect(input).toHaveAttribute("tabindex", "-1");
  });

  it("renders loading skeletons when loading with no items", () => {
    const controls = makeControls({ loading: true, items: [] });
    render(<AttachmentPanel controls={controls} shared={false} />);

    expect(screen.getByRole("status", { name: "Loading attached images" })).toBeInTheDocument();
    expect(screen.queryByText("No images attached")).not.toBeInTheDocument();
  });

  it("triggers the hidden file input from the branded button and accepts boundary size and HEIC", async () => {
    const user = userEvent.setup();
    const controls = makeControls({ limit: 1000 });
    render(<AttachmentPanel controls={controls} shared={false} />);

    const input = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    const clickSpy = vi.spyOn(input, "click");
    await user.click(screen.getByRole("button", { name: "Attach image" }));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const exactLimitPng = makeFile("brief.png", 1000, "image/png");
    fireEvent.change(input, { target: { files: [exactLimitPng] } });

    await waitFor(() => {
      expect(controls.add).toHaveBeenCalledWith(exactLimitPng);
    });

    const heicWithoutMime = makeFile("photo.heic", 512, "");
    fireEvent.change(input, { target: { files: [heicWithoutMime] } });

    await waitFor(() => {
      expect(controls.add).toHaveBeenCalledWith(heicWithoutMime);
    });
  });

  it("shows clear errors for unsupported format, empty file, and oversize file without calling add", async () => {
    const controls = makeControls({
      items: [SAVED_BRIEF],
      limit: 1000,
    });
    render(<AttachmentPanel controls={controls} shared={false} />);

    const input = screen.getByTestId("attachment-file-input");

    fireEvent.change(input, {
      target: { files: [makeFile("notes.pdf", 200, "application/pdf")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "notes.pdf is not a supported format. Choose a PNG, JPEG, WebP, or HEIC image.",
    );

    fireEvent.change(input, {
      target: { files: [makeFile("huge.png", 1001, "image/png")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "huge.png is 1 KB. The limit is 1 KB.",
    );

    fireEvent.change(input, {
      target: { files: [makeFile("empty.png", 0, "image/png")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "empty.png is empty. Choose a PNG, JPEG, WebP, or HEIC image.",
    );

    expect(controls.add).not.toHaveBeenCalled();
    expect(screen.getByText("brief.png")).toBeInTheDocument();
  });

  it("supports pasting images and leaves plain text paste intact", async () => {
    const controls = makeControls();
    render(<AttachmentPanel controls={controls} shared={false} />);

    const panel = screen.getByRole("region", { name: "Image attachments" });

    // Plain text paste must not be prevented or trigger add.
    const textPaste = fireEvent.paste(panel, {
      clipboardData: { items: [], files: [] },
    });
    expect(textPaste).toBe(true);
    expect(controls.add).not.toHaveBeenCalled();

    const pastedPng = makeFile("brief.png", 1200, "image/png");
    const imagePaste = fireEvent.paste(panel, {
      clipboardData: {
        items: [
          {
            kind: "file",
            getAsFile: () => pastedPng,
          },
        ],
        files: [pastedPng],
      },
    });
    expect(imagePaste).toBe(false);

    await waitFor(() => {
      expect(controls.add).toHaveBeenCalledWith(pastedPng);
    });
  });

  it("shows metadata warning and requires explicit confirmation before sharing originals", async () => {
    const user = userEvent.setup();
    const controls = makeControls({ limit: 1000 });
    render(<AttachmentPanel controls={controls} shared />);

    expect(screen.getByRole("note")).toHaveTextContent(
      "Previews remove photo metadata. Original files stay available for download",
    );

    const input = screen.getByTestId("attachment-file-input");
    const validFile = makeFile("brief.png", 500, "image/png");
    const invalidFile = makeFile("too-big.png", 1500, "image/png");

    fireEvent.change(input, { target: { files: [invalidFile, validFile] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("too-big.png");
    expect(controls.add).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Share original image?")).toBeInTheDocument();
    expect(within(dialog).getByText("brief.png")).toBeInTheDocument();

    // Cancel must not upload.
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(controls.add).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Paste also requires confirmation when shared.
    const panel = screen.getByRole("region", { name: "Image attachments" });
    fireEvent.paste(panel, {
      clipboardData: {
        items: [{ kind: "file", getAsFile: () => validFile }],
        files: [],
      },
    });

    const confirmDialog = await screen.findByRole("dialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "Share original" }));

    await waitFor(() => {
      expect(controls.add).toHaveBeenCalledTimes(1);
      expect(controls.add).toHaveBeenCalledWith(validFile);
    });
  });

  it("renders saved, queued, and failed states, retries failed uploads, and respects canRemove", async () => {
    const user = userEvent.setup();
    const controls = makeControls({
      items: [SAVED_BRIEF, SAVED_LOCKED, PENDING_ITEM, FAILED_ITEM],
    });
    render(<AttachmentPanel controls={controls} shared />);

    // Preview read runs only for saved items, not pending or failed.
    await waitFor(() => {
      expect(controls.read).toHaveBeenCalledWith("att-brief", true);
      expect(controls.read).toHaveBeenCalledWith("att-locked", true);
    });
    expect(controls.read).not.toHaveBeenCalledWith("att-pending", true);
    expect(controls.read).not.toHaveBeenCalledWith("att-failed", true);

    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Connection dropped while uploading.")).toBeInTheDocument();

    // Removal button only appears when canRemove is true.
    expect(screen.getByRole("button", { name: "Remove brief.png" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove team-diagram.jpg" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry upload for layout-check.webp" }));
    await waitFor(() => {
      expect(controls.retry).toHaveBeenCalledWith("att-failed");
    });
  });

  it("confirms removal, preserves item when removal fails, and handles cancel cleanly", async () => {
    const user = userEvent.setup();
    const removeMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("Access revoked for this project."))
      .mockResolvedValueOnce(undefined);
    const controls = makeControls({ items: [SAVED_BRIEF], remove: removeMock });
    render(<AttachmentPanel controls={controls} shared />);

    await user.click(screen.getByRole("button", { name: "Remove brief.png" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Remove image?")).toBeInTheDocument();

    // Failed removal keeps dialog open and displays error.
    await user.click(within(dialog).getByRole("button", { name: "Remove image" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Access revoked for this project.",
    );
    expect(removeMock).toHaveBeenCalledWith("att-brief");

    // Second attempt succeeds and closes dialog.
    await user.click(within(dialog).getByRole("button", { name: "Remove image" }));
    await waitFor(() => {
      expect(removeMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("opens preview, handles read errors and retry, downloads original, and revokes object URLs", async () => {
    const user = userEvent.setup();
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const readMock = vi.fn().mockImplementation(async (id: string, preview: boolean) => {
      if (id === "att-brief" && preview && readMock.mock.calls.length === 1) {
        throw new Error("Transient read error.");
      }
      return new Blob(["binary"], { type: preview ? "image/jpeg" : "image/png" });
    });

    const controls = makeControls({ items: [SAVED_BRIEF], read: readMock });
    const { unmount } = render(<AttachmentPanel controls={controls} shared={false} />);

    // First thumbnail fetch fails and offers retry.
    expect(await screen.findByText("Transient read error.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry preview" }));
    await waitFor(() => {
      expect(screen.getByAltText("brief.png")).toHaveAttribute("src", "blob:todowow-test-1");
    });

    // Opening preview dialog creates a dedicated modal object URL and revokes it on close.
    await user.click(screen.getByRole("button", { name: "Open preview for brief.png" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByAltText("brief.png")).toHaveAttribute("src", "blob:todowow-test-2");
    });
    await user.click(within(dialog).getByRole("button", { name: "Close preview" }));
    await waitFor(() => {
      expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:todowow-test-2");
    });

    // Download original calls read(id, false) and revokes URL on unmount.
    await user.click(screen.getByRole("button", { name: "Download original brief.png" }));
    await waitFor(() => {
      expect(readMock).toHaveBeenCalledWith("att-brief", false);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    });

    unmount();
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:todowow-test-1");
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:todowow-test-3");
  });

  it("shows download errors inline and invokes loadMore when provided", async () => {
    const user = userEvent.setup();
    const loadMore = vi.fn().mockResolvedValue(undefined);
    const readMock = vi.fn().mockImplementation(async (_id: string, preview: boolean) => {
      if (!preview) throw new Error("Original download failed.");
      return new Blob(["preview"], { type: "image/jpeg" });
    });

    const controls = makeControls({
      items: [SAVED_BRIEF],
      read: readMock,
      loadMore,
    });
    render(<AttachmentPanel controls={controls} shared={false} />);

    await user.click(screen.getByRole("button", { name: "Download original brief.png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Original download failed.");

    await user.click(screen.getByRole("button", { name: "Load more images" }));
    await waitFor(() => {
      expect(loadMore).toHaveBeenCalledTimes(1);
    });
  });

  it("hides attach, paste, metadata upload notice, and remove actions in readOnly Viewer mode", () => {
    const controls = makeControls({ items: [SAVED_BRIEF] });
    render(<AttachmentPanel controls={controls} shared readOnly />);

    expect(screen.queryByRole("button", { name: "Attach image" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("attachment-file-input")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open preview for brief.png" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download original brief.png" })).toBeInTheDocument();
  });
});
