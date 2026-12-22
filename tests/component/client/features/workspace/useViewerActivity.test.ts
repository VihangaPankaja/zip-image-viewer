import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { useViewerActivity } from "../../../../../client/src/features/workspace/useViewerActivity";
const get = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("../../../../../client/src/services/orpcClient", () => ({
  workspaceRpcClient: { sessions: { get } },
}));

it("keeps a buffered track active in Downloads and hidden tabs until playback pauses", () => {
  get.mockClear();
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const audio = document.createElement("audio");
  document.body.append(audio);
  const paused = vi.spyOn(audio, "paused", "get").mockReturnValue(false);
  const hook = renderHook(() => useViewerActivity("library", false));
  try {
    audio.dispatchEvent(new Event("play"));
    expect(get).toHaveBeenCalledWith({ id: "library" });
    vi.advanceTimersByTime(45000);
    expect(get).toHaveBeenCalledTimes(4);
    vi.setSystemTime(Date.now() + 20000);
    audio.dispatchEvent(new Event("timeupdate"));
    expect(get).toHaveBeenCalledTimes(5);
    paused.mockReturnValue(true);
    vi.advanceTimersByTime(60000);
    expect(get).toHaveBeenCalledTimes(5);
  } finally {
    hook.unmount();
    audio.remove();
    paused.mockRestore();
    visibility.mockRestore();
    vi.useRealTimers();
  }
});

it("immediately reports a return to Explore and navigation to a child", () => {
  get.mockClear();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const hook = renderHook(({ id, exploring }) => useViewerActivity(id, exploring), {
    initialProps: { id: "root", exploring: false },
  });
  try {
    expect(get).not.toHaveBeenCalled();
    hook.rerender({ id: "root", exploring: true });
    expect(get).toHaveBeenCalledWith({ id: "root" });
    hook.rerender({ id: "child", exploring: true });
    expect(get).toHaveBeenLastCalledWith({ id: "child" });
  } finally {
    hook.unmount();
    visibility.mockRestore();
  }
});
