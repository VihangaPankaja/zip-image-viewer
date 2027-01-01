import { StrictMode, useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DownloadDialog } from "../../../../../../client/src/features/workspace/components/DownloadDialog";
import type { DownloadOptions } from "../../../../../../client/src/types/download";
import { DEFAULT_DOWNLOAD_OPTIONS } from "../../../../../../client/src/lib/appConstants";

function DownloadFlow() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Add downloads</button>
      <button>Review files</button>
      <DownloadDialog
        defaultOptions={DEFAULT_DOWNLOAD_OPTIONS}
        open={open}
        onClose={() => setOpen(false)}
        onSubmit={() => Promise.resolve()}
      />
    </>
  );
}

it("returns focus to the opener after closing and announces batch totals", async () => {
  const user = userEvent.setup();
  render(
    <StrictMode>
      <DownloadFlow />
    </StrictMode>,
  );
  const opener = screen.getByRole("button", { name: "Add downloads" });
  await user.click(opener);
  await user.type(
    screen.getByRole("textbox", { name: "Paste download URLs" }),
    "https://example.com/film.zip",
  );
  expect(screen.getByRole("status")).toHaveTextContent("1 of 50 ready");
  await user.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(opener).toHaveFocus());
});

it("preserves focus moved to another control before delayed dialog cleanup", async () => {
  const frames: FrameRequestCallback[] = [];
  const animationFrame = vi
    .spyOn(globalThis, "requestAnimationFrame")
    .mockImplementation((callback) => frames.push(callback));
  try {
    const user = userEvent.setup();
    render(<DownloadFlow />);
    await user.click(screen.getByRole("button", { name: "Add downloads" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    const review = screen.getByRole("button", { name: "Review files" });
    review.focus();
    expect(frames).toHaveLength(1);
    act(() => frames[0](performance.now()));
    expect(review).toHaveFocus();
  } finally {
    animationFrame.mockRestore();
  }
});

it("preserves an oversized paste and waits for the user to reduce it", async () => {
  const user = userEvent.setup();
  const onSubmit = vi
    .fn<(_items: { url: string; downloadOptions: DownloadOptions }[]) => Promise<void>>()
    .mockResolvedValue(undefined);
  render(
    <DownloadDialog
      open
      defaultOptions={DEFAULT_DOWNLOAD_OPTIONS}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  const box = screen.getByRole("textbox", { name: "Paste download URLs" });
  const lines = Array.from({ length: 51 }, (_, index) => `https://example.com/file-${index}.txt`);
  await user.click(box);
  await user.paste(lines.join("\n"));
  await user.tab();
  expect(box).toHaveValue(lines.join("\n"));
  expect(screen.getByRole("alert")).toHaveTextContent("51 links");
  const submit = screen.getByRole("button", { name: "Add to queue" });
  expect(submit).toBeDisabled();
  await user.click(box);
  await user.keyboard("{Control>}a{/Control}");
  await user.paste(lines.slice(0, 50).join("\n"));
  await user.click(submit);
  expect(onSubmit.mock.calls[0]?.[0].map(({ url }) => url)).toEqual(lines.slice(0, 50));
});

it("blocks an HTTP retry count over the actual server cap", async () => {
  const user = userEvent.setup();
  const onSubmit = vi
    .fn<(_items: { url: string; downloadOptions: DownloadOptions }[]) => Promise<void>>()
    .mockResolvedValue(undefined);
  render(
    <DownloadDialog
      open
      defaultOptions={DEFAULT_DOWNLOAD_OPTIONS}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  await user.type(
    screen.getByRole("textbox", { name: "Paste download URLs" }),
    "https://example.com/file.txt",
  );
  await user.tab();
  await user.click(screen.getByText("Per-download settings"));
  const retries = screen.getByRole("spinbutton", { name: "Retries" });
  expect(retries).toHaveAttribute("max", "7");
  await user.clear(retries);
  await user.type(retries, "8");
  const submit = screen.getByRole("button", { name: "Add to queue" });
  expect(submit).toBeDisabled();
  expect(screen.getByText("Enter 0–7 retries.")).toBeVisible();
  await user.clear(retries);
  await user.type(retries, "7");
  await user.click(submit);
  expect(onSubmit.mock.calls[0]?.[0][0]?.downloadOptions.retry.maxRetries).toBe(7);
});

it("keeps inherited unlimited retries for torrent sources but bounds HTTP", async () => {
  const user = userEvent.setup();
  const onSubmit = vi
    .fn<(_items: { url: string; downloadOptions: DownloadOptions }[]) => Promise<void>>()
    .mockResolvedValue(undefined);
  render(
    <DownloadDialog
      open
      defaultOptions={{
        ...DEFAULT_DOWNLOAD_OPTIONS,
        retry: { ...DEFAULT_DOWNLOAD_OPTIONS.retry, maxRetries: -1 },
      }}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  await user.click(screen.getByRole("textbox", { name: "Paste download URLs" }));
  await user.paste(
    [
      "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567",
      "https://example.com/bundle.TORRENT?download=1",
      "https://example.com/direct.zip",
      "https://example.com/torrent-metadata",
    ].join("\n"),
  );
  await user.tab();
  for (const details of screen.getAllByText("Per-download settings")) await user.click(details);
  const [magnet, torrent, http, forcedTorrent] = screen.getAllByRole("spinbutton", {
    name: "Retries",
  });
  expect(magnet).toHaveValue(-1);
  expect(torrent).toHaveValue(-1);
  expect(http).toHaveValue(7);
  expect(forcedTorrent).toHaveValue(7);
  const [, torrentSource, , forcedSource] = screen.getAllByRole("combobox", {
    name: "Source type",
  });
  await user.selectOptions(torrentSource, "http");
  expect(torrent).toHaveValue(7);
  await user.selectOptions(torrentSource, "auto");
  expect(torrent).toHaveValue(-1);
  await user.selectOptions(forcedSource, "torrent");
  expect(forcedTorrent).toHaveValue(-1);
  await user.click(screen.getByRole("button", { name: "Add to queue" }));
  expect(onSubmit.mock.calls[0]?.[0].map((item) => item.downloadOptions.retry.maxRetries)).toEqual([
    -1, -1, 7, -1,
  ]);
});

it("waits for dismissal and ignores a stale fade after reopening", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const dialog = (open: boolean) => (
    <DownloadDialog
      open={open}
      defaultOptions={DEFAULT_DOWNLOAD_OPTIONS}
      onClose={onClose}
      onSubmit={() => Promise.resolve()}
    />
  );
  const { rerender } = render(dialog(true));
  let finish!: () => void;
  const fade = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const first = screen.getByRole("dialog");
  Object.defineProperty(first, "getAnimations", { value: () => [{ finished: fade }] });
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(first.inert).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  rerender(dialog(false));
  rerender(dialog(true));
  await act(async () => {
    finish();
    await fade;
  });
  expect(screen.getByRole("dialog")).not.toBe(first);
  expect(onClose).not.toHaveBeenCalled();
});
