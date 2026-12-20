import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useVideoPlaybackController } from "../../../../client/src/hooks/useVideoPlaybackController";

vi.mock("../../../../client/src/features/player/useVideoQualities", () => ({
  useVideoQualities: () => ({ ready: true, audioTracks: [], subtitleTracks: [] }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("clears a previously valid HLS status when the next poll returns malformed JSON data", async () => {
  vi.useFakeTimers();
  const status = {
    path: "clip.mp4",
    status: "running",
    durationSeconds: 12,
    renditions: [
      {
        quality: "720p",
        status: "running",
        availableSegments: 1,
        expectedSegments: 3,
        encoderWaitMs: null,
      },
    ],
  };
  const poll = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(status))
    .mockResolvedValueOnce(Response.json({ ...status, renditions: {} }));
  vi.stubGlobal("fetch", poll);

  const { result } = renderHook(() =>
    useVideoPlaybackController({
      selectedKind: "video",
      selectedNode: { type: "file", path: status.path, extension: "mp4" },
      session: { id: "session" },
    }),
  );
  act(() => {
    result.current.setSelectedVideoQuality("720p");
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(result.current.videoHlsStatus).toEqual(status);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(poll).toHaveBeenCalledTimes(2);
  expect(result.current.videoHlsStatus).toBeNull();
});
