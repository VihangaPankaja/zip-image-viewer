import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TorrentBandwidthSettings } from "../../../../client/src/components/TorrentBandwidthSettings";
import { GlobalSettingsSheet } from "../../../../client/src/components/GlobalSettingsSheet";

describe("GlobalSettingsSheet", () => {
  it.each([0, 256])(
    "preserves edits and withholds success when saving %i KiB/s before another edit",
    async (submittedKiB) => {
      let resolveSave: () => void = () => {};
      const pending = new Promise<void>((resolve) => {
        resolveSave = resolve;
      });
      const saveLimits = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(undefined);
      const { rerender } = render(
        <TorrentBandwidthSettings
          torrentLimits={{ downloadBytesPerSec: 0, uploadBytesPerSec: 0 }}
          onSetTorrentLimits={saveLimits}
        />,
      );
      const download = screen.getByRole("spinbutton", { name: "Torrent download limit (KiB/s)" });
      const save = screen.getByRole("button", { name: "Save torrent limits" });
      fireEvent.change(download, { target: { value: String(submittedKiB) } });
      fireEvent.click(save);
      const savedLimits = { downloadBytesPerSec: submittedKiB * 1024, uploadBytesPerSec: 0 };
      expect(saveLimits).toHaveBeenLastCalledWith(savedLimits);
      fireEvent.change(download, { target: { value: "512" } });
      rerender(
        <TorrentBandwidthSettings torrentLimits={savedLimits} onSetTorrentLimits={saveLimits} />,
      );
      await act(async () => {
        resolveSave();
        await pending;
      });
      expect(download).toHaveValue(512);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      expect(save).toHaveAttribute("aria-disabled", "false");
      fireEvent.click(save);
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Torrent limits saved."),
      );
      expect(saveLimits).toHaveBeenLastCalledWith({
        downloadBytesPerSec: 512 * 1024,
        uploadBytesPerSec: 0,
      });
    },
  );

  it("keeps the bandwidth save control focused and retryable if the server rejects it", async () => {
    let rejectSave: (reason: Error) => void = () => {};
    const saveLimits = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    render(
      <TorrentBandwidthSettings
        torrentLimits={{ downloadBytesPerSec: 0, uploadBytesPerSec: 0 }}
        onSetTorrentLimits={saveLimits}
      />,
    );
    const save = screen.getByRole("button", { name: "Save torrent limits" });
    save.focus();
    fireEvent.click(save);
    expect(save).toHaveFocus();
    expect(save).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Saving torrent limits");
    fireEvent.click(save);
    expect(saveLimits).toHaveBeenCalledTimes(1);
    rejectSave(new Error("Offline"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not update torrent limits");
    expect(save).toHaveFocus();
    expect(save).toHaveAttribute("aria-disabled", "false");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(save);
    expect(saveLimits).toHaveBeenCalledTimes(2);
  });

  it("groups controls in a native dialog and saves theme and concurrency", async () => {
    const setTheme = vi.fn();
    const setAccent = vi.fn();
    const setDarkSurface = vi.fn();
    const onSetTorrentLimits = vi.fn().mockResolvedValue(undefined);
    const onSetConcurrency = vi.fn().mockRejectedValue(new Error("Offline"));
    render(
      <GlobalSettingsSheet
        accent="teal"
        setAccent={setAccent}
        accentSaveError={false}
        darkSurface="charcoal"
        setDarkSurface={setDarkSurface}
        theme="system"
        setTheme={setTheme}
        maxConcurrent={2}
        onSetConcurrency={onSetConcurrency}
        torrentLimits={{ downloadBytesPerSec: 0, uploadBytesPerSec: 0 }}
        onSetTorrentLimits={onSetTorrentLimits}
        settingsOpen
        setSettingsOpen={vi.fn()}
        downloadSettings={{
          enableMultithread: true,
          enableResume: true,
          maxRetries: 3,
          threadCount: 4,
          threadMode: "auto",
          videoQuality: "auto",
        }}
        setDownloadSettings={vi.fn()}
        normalizeDownloadSettings={(value) => value as never}
        sortMode="name"
        setSortMode={vi.fn()}
        sortOptions={[{ value: "name", label: "Name" }]}
        previewQuality="balanced"
        setPreviewQuality={vi.fn()}
        previewQualityOptions={[{ value: "balanced", label: "Balanced" }]}
        videoTranscodeQuality="auto"
        setVideoTranscodeQuality={vi.fn()}
        videoTranscodeQualityOptions={[{ value: "auto", label: "Auto" }]}
        keyboardSettings={{ jumpSeconds: 5, rateStep: 0.25 }}
        setKeyboardSettings={vi.fn()}
        explorerColumns={{ date: true, path: true, size: true, type: true }}
        setExplorerColumns={vi.fn()}
        downloadThreadModeOptions={[{ value: "auto", label: "Auto" }]}
        downloadRetryOptions={[{ value: 3, label: "3" }]}
        clampNumber={(value) => Number(value)}
      />,
    );

    fireEvent.change(
      screen.getByRole("spinbutton", {
        name: "Torrent download limit (KiB/s)",
      }),
      { target: { value: "256" } },
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: "Torrent upload limit (KiB/s)" }), {
      target: { value: "64" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save torrent limits" }));
    await waitFor(() =>
      expect(onSetTorrentLimits).toHaveBeenCalledWith({
        downloadBytesPerSec: 262144,
        uploadBytesPerSec: 65536,
      }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
    fireEvent.click(screen.getByRole("radio", { name: "AMOLED" }));
    expect(setDarkSurface).toHaveBeenCalledWith("amoled");
    fireEvent.click(screen.getByRole("radio", { name: "Violet" }));
    expect(setAccent).toHaveBeenCalledWith("violet");
    fireEvent.change(screen.getByRole("combobox", { name: "Concurrent downloads" }), {
      target: { value: "4" },
    });
    expect(onSetConcurrency).toHaveBeenCalledWith(4);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not update"));
    expect(screen.getByRole("combobox", { name: "Concurrent downloads" })).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Default sort" })).toBeVisible();
    expect(screen.getByRole("dialog")).toHaveProperty("tagName", "DIALOG");
    expect(screen.getByRole("group", { name: "Downloads" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Preview and explorer" })).toBeVisible();
  });
});
