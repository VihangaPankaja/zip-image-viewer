import { render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import { jobSchema, type Job } from "../../../../../../shared/contracts";
import {
  DownloadDialog,
  DownloadManager,
} from "../../../../../../client/src/features/workspace/components/DownloadManager";

import {
  useQueueRetryActions,
  type FailedHttpRetry,
} from "../../../../../../client/src/features/workspace/useQueueRetryActions";

function QueueFixture({
  onRetry,
  onRetryFailed,
  ...props
}: Omit<
  ComponentProps<typeof DownloadManager>,
  "retry" | "listStatus" | "listRefreshing" | "onRefresh"
> & {
  onRetry: (id: string) => Promise<void>;
  onRetryFailed: (targets: readonly FailedHttpRetry[]) => Promise<readonly string[]>;
}) {
  const retry = useQueueRetryActions(props.jobs, onRetry, onRetryFailed);
  return (
    <DownloadManager
      {...props}
      listStatus="success"
      listRefreshing={false}
      onRefresh={() => undefined}
      retry={retry}
    />
  );
}

function job(overrides: Partial<Job> = {}): Job {
  return jobSchema.parse({
    id: "2bf886fc-65bf-4e2f-b973-b607766b3131",
    url: "https://example.com/photos.zip",
    status: "downloading",
    phase: "downloading",
    reportedSize: 100,
    downloadedBytes: 42,
    percent: 42,
    canPause: true,
    queuePosition: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  });
}

describe("DownloadManager", () => {
  it.each([null, 1024])(
    "shows extraction work and an honest total of %s bytes",
    async (totalExpandedBytes) => {
      const cancel = vi.fn<(_id: string) => void>();
      const user = userEvent.setup();
      render(
        <QueueFixture
          jobs={[
            job({
              status: "extracting",
              phase: "extracting",
              canPause: false,
              percent: totalExpandedBytes === null ? null : 25,
              extraction: {
                stage: "extracting",
                completedEntries: 1,
                totalEntries: 3,
                expandedBytes: 256,
                totalExpandedBytes,
                currentEntry: "album/a-very-long-filename.txt",
              },
            }),
          ]}
          onCancel={cancel}
          onSelectFiles={vi.fn()}
          onFilePriority={vi.fn()}
          onConfirm={vi.fn()}
          onOpenSession={vi.fn()}
          onPause={vi.fn()}
          onRemove={vi.fn()}
          onReorder={vi.fn()}
          onResume={vi.fn()}
          onRetry={vi.fn()}
          onRetryFailed={vi.fn()}
        />,
      );
      const filter = screen.getByRole("combobox", { name: "Filter downloads" });
      await user.selectOptions(filter, "Ready");
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      expect(screen.getByText("0 of 1 downloads")).toBeVisible();
      await user.selectOptions(filter, "Active");
      expect(screen.getByText("1 / 3 files")).toBeVisible();
      expect(screen.getByText("album/a-very-long-filename.txt")).toBeVisible();
      expect(screen.queryByText("Speed")).not.toBeInTheDocument();
      expect(screen.queryByText("Network ETA")).not.toBeInTheDocument();
      const progress = screen.getByRole("progressbar");
      if (totalExpandedBytes === null) expect(progress).not.toHaveAttribute("value");
      else expect(progress).toHaveAttribute("value", "25");
      const button = screen.getByRole("button", { name: "Cancel: photos.zip" });
      button.focus();
      await user.keyboard("{Enter}");
      expect(cancel).toHaveBeenCalledWith("2bf886fc-65bf-4e2f-b973-b607766b3131");
    },
  );
  it("requires confirmation before removing a retained HTTP download and its files", async () => {
    const remove = vi.fn();
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    try {
      render(
        <QueueFixture
          jobs={[job({ status: "ready", phase: "ready", canPause: false, retained: true })]}
          onCancel={vi.fn()}
          onSelectFiles={vi.fn()}
          onFilePriority={vi.fn()}
          onConfirm={vi.fn()}
          onOpenSession={vi.fn()}
          onPause={vi.fn()}
          onRemove={remove}
          onReorder={vi.fn()}
          onResume={vi.fn()}
          onRetry={vi.fn()}
          onRetryFailed={vi.fn()}
        />,
      );
      await user.click(screen.getByRole("button", { name: "Delete files: photos.zip" }));
      expect(remove).not.toHaveBeenCalled();
      confirmation.mockReturnValue(true);
      await user.click(screen.getByRole("button", { name: "Delete files: photos.zip" }));
      expect(remove).toHaveBeenCalledWith("2bf886fc-65bf-4e2f-b973-b607766b3131");
    } finally {
      confirmation.mockRestore();
    }
  });
  it("shows live work and exposes pause and priority controls", async () => {
    const onPause = vi.fn();
    const onReorder = vi.fn();
    const user = userEvent.setup();
    render(
      <QueueFixture
        jobs={[job(), job({ id: "f86946a1-bcf7-4137-87c6-51502024367a", queuePosition: 1 })]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={vi.fn()}
        onOpenSession={vi.fn()}
        onPause={onPause}
        onRemove={vi.fn()}
        onReorder={onReorder}
        onResume={vi.fn()}
        onRetry={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    );

    expect(screen.getAllByText("42%")).toHaveLength(2);
    await user.click(screen.getAllByRole("button", { name: "Pause: photos.zip" })[0]);
    await user.click(screen.getAllByRole("button", { name: "Move later: photos.zip" })[0]);

    expect(onPause).toHaveBeenCalledOnce();
    expect(onReorder).toHaveBeenCalledWith([
      "f86946a1-bcf7-4137-87c6-51502024367a",
      "2bf886fc-65bf-4e2f-b973-b607766b3131",
    ]);
  });

  it("announces a stale reorder and clears the feedback after another attempt", async () => {
    const user = userEvent.setup();
    const onReorder = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("The download queue changed. Try moving the download again."),
      )
      .mockResolvedValue(undefined);
    render(
      <QueueFixture
        jobs={[job(), job({ id: "f86946a1-bcf7-4137-87c6-51502024367a", queuePosition: 1 })]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={vi.fn()}
        onOpenSession={vi.fn()}
        onPause={vi.fn()}
        onRemove={vi.fn()}
        onReorder={onReorder}
        onResume={vi.fn()}
        onRetry={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    );
    const first = screen.getAllByRole("button", { name: "Move later: photos.zip" })[0];
    await user.click(first);
    expect(await screen.findByRole("alert")).toHaveTextContent("The download queue changed.");
    await user.click(first);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onReorder).toHaveBeenCalledTimes(2);
  });

  it("offers an explicit confirmation action and explains the blocked state", async () => {
    let confirm: (() => void) | undefined;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          confirm = resolve;
        }),
    );
    const user = userEvent.setup();
    render(
      <QueueFixture
        jobs={[
          job({
            url: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Large%20archive.zip",
            sourceKind: "torrent",
            status: "awaiting_confirmation",
            phase: "confirm",
            canPause: false,
            message: "Torrent is larger than 1 GiB and needs confirmation.",
            requiresConfirmation: true,
          }),
        ]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={onConfirm}
        onOpenSession={vi.fn()}
        onPause={vi.fn()}
        onRemove={vi.fn()}
        onReorder={vi.fn()}
        onResume={vi.fn()}
        onRetry={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    );

    expect(screen.getByText("Large archive.zip")).toBeVisible();
    expect(screen.getByText(/larger than 1 GiB/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Confirm & download: Large archive.zip" }));
    expect(onConfirm).toHaveBeenCalledWith("2bf886fc-65bf-4e2f-b973-b607766b3131");
    expect(screen.getByRole("button", { name: "Confirming…: Large archive.zip" })).toBeDisabled();
    confirm?.();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Confirm & download: Large archive.zip" }),
      ).toBeEnabled(),
    );
  });

  it("reports confirmation failures and keeps the action available", async () => {
    const user = userEvent.setup();
    render(
      <QueueFixture
        jobs={[
          job({
            status: "awaiting_confirmation",
            phase: "confirm",
            canPause: false,
            requiresConfirmation: true,
          }),
        ]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={vi.fn().mockRejectedValue(new Error("Confirmation failed"))}
        onOpenSession={vi.fn()}
        onPause={vi.fn()}
        onRemove={vi.fn()}
        onReorder={vi.fn()}
        onResume={vi.fn()}
        onRetry={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Confirm & download: photos.zip" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Confirmation failed");
    expect(screen.getByRole("button", { name: "Confirm & download: photos.zip" })).toBeEnabled();
  });

  it("uses the pathname for HTTP torrent files", () => {
    render(
      <QueueFixture
        jobs={[
          job({
            url: "https://example.com/releases/archive-file.torrent?token=abc",
            sourceKind: "torrent",
          }),
        ]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        onOpenSession={vi.fn()}
        onPause={vi.fn()}
        onRemove={vi.fn()}
        onReorder={vi.fn()}
        onResume={vi.fn()}
        onRetry={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    );

    expect(screen.getByText("archive-file.torrent")).toBeVisible();
  });
  it("guards row retries while a failed HTTP batch is being queued", async () => {
    const failed = job({ status: "error", phase: "error", sourceKind: "http", retained: true });
    const cancelled = job({
      id: "f86946a1-bcf7-4137-87c6-51502024367a",
      status: "cancelled",
      phase: "error",
    });
    let finish: () => void = () => {};
    const retry = vi.fn().mockResolvedValue(undefined);
    const retryFailed = vi.fn(
      () =>
        new Promise<string[]>((resolve) => {
          finish = () => resolve([]);
        }),
    );
    const user = userEvent.setup();
    render(
      <QueueFixture
        jobs={[
          failed,
          cancelled,
          {
            ...failed,
            id: "11111111-0000-4000-8000-000000000011",
            canRetry: false,
            error: "Restore a backup.",
          },
        ]}
        onCancel={vi.fn()}
        onSelectFiles={vi.fn()}
        onFilePriority={vi.fn()}
        onConfirm={vi.fn()}
        onOpenSession={vi.fn()}
        onPause={vi.fn()}
        onRemove={vi.fn()}
        onReorder={vi.fn()}
        onResume={vi.fn()}
        onRetry={retry}
        onRetryFailed={retryFailed}
      />,
    );

    expect(screen.getAllByRole("button", { name: /^Retry: / })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Retry failed HTTP downloads (1)" }));
    expect(retryFailed).toHaveBeenCalledExactlyOnceWith([
      { id: failed.id, expectedFailureAt: failed.updatedAt },
    ]);
    expect(screen.getByRole("button", { name: "Queuing retries…" })).toBeDisabled();
    for (const control of screen.getAllByRole("button", { name: /^Retry: / })) {
      expect(control).toBeDisabled();
      await user.click(control);
    }
    expect(retry).not.toHaveBeenCalled();
    finish();
    expect(await screen.findByText("Queued 1 of 1 retries.")).toBeVisible();
    expect(screen.getAllByRole("button", { name: /^Retry: / })[1]).toBeEnabled();
  });
});

describe("DownloadDialog", () => {
  it("submits pasted source with one click while the textarea is focused", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 3,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Paste download URLs" }),
      "https://example.com/one-click.zip",
    );
    const submit = screen.getByRole("button", { name: "Add to queue" });
    expect(submit).toBeEnabled();
    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveBeenCalledWith([
      expect.objectContaining({ url: "https://example.com/one-click.zip" }),
    ]);
  });

  it("turns pasted lines into editable per-download cards", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 3,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Paste download URLs" }),
      "https://example.com/a.zip{enter}https://example.com/b.zip",
    );
    await user.tab();

    expect(screen.getAllByLabelText("Download URL")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Review links" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(onSubmit).toHaveBeenCalledWith([
      expect.objectContaining({ url: "https://example.com/a.zip" }),
      expect.objectContaining({ url: "https://example.com/b.zip" }),
    ]);
  });

  it("keeps duplicate rows visible and blocks submission", async () => {
    const user = userEvent.setup();
    render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Paste download URLs" }),
      "https://example.com/a.zip{enter}https://example.com/a.zip",
    );
    await user.tab();

    expect(screen.getAllByLabelText("Download URL")).toHaveLength(2);
    expect(screen.getByText(/2 duplicate/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to queue" })).toBeDisabled();
  });

  it("accepts a magnet and exposes its transport override", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    const magnet = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567";
    await user.type(screen.getByRole("textbox", { name: "Paste download URLs" }), magnet);
    await user.tab();
    await user.click(screen.getByText("Per-download settings"));
    await user.selectOptions(screen.getByLabelText("Source type"), "torrent");
    await user.click(screen.getByRole("button", { name: "Add to queue" }));

    expect(onSubmit).toHaveBeenCalledWith([
      expect.objectContaining({ url: magnet, sourcePreference: "torrent" }),
    ]);
  });

  it("clears submitted links only after the queue accepts them", async () => {
    let accept: (() => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          accept = resolve;
        }),
    );
    const user = userEvent.setup();
    const view = render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Paste download URLs" }),
      "https://example.com/accepted.zip",
    );
    await user.tab();
    await user.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(screen.getByRole("button", { name: "Adding to queue…" })).toBeDisabled();
    expect(screen.getByLabelText("Download URL")).toHaveValue("https://example.com/accepted.zip");

    accept?.();
    await waitFor(() => expect(screen.queryByLabelText("Download URL")).not.toBeInTheDocument());
    view.rerender(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    view.rerender(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.queryByLabelText("Download URL")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Paste download URLs" })).toHaveValue("");
  });

  it("keeps the draft and reports a failed enqueue", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("Queue unavailable"));
    const user = userEvent.setup();
    render(
      <DownloadDialog
        defaultOptions={{
          transport: {
            mode: "auto",
            threads: 2,
            multithread: true,
            resume: true,
          },
          retry: { maxRetries: 3, timeoutMs: 30_000 },
          media: { videoQuality: "720p" },
          extraction: { enabled: true },
          request: { headers: {} },
        }}
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    await user.type(
      screen.getByRole("textbox", { name: "Paste download URLs" }),
      "https://example.com/retry.zip",
    );
    await user.tab();
    await user.click(screen.getByRole("button", { name: "Add to queue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Queue unavailable");
    expect(screen.getByLabelText("Download URL")).toHaveValue("https://example.com/retry.zip");
    expect(screen.getByRole("button", { name: "Add to queue" })).toBeEnabled();
  });
});
