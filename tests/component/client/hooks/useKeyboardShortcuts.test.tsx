import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { useKeyboardShortcuts } from "../../../../client/src/hooks/useKeyboardShortcuts";

describe("useKeyboardShortcuts", () => {
  function renderShortcuts(overrides: Partial<Parameters<typeof useKeyboardShortcuts>[0]> = {}) {
    const video = document.createElement("video");
    const setSelectedPath = vi.fn();
    renderHook(() =>
      useKeyboardShortcuts({
        keyboardSettings: { jumpSeconds: 5 },
        selectedKind: "video",
        videoRef: { current: video },
        videoShellRef: { current: document.createElement("div") },
        setVideoVolume: vi.fn(),
        setVideoPlaybackRate: vi.fn(),
        currentImageIndex: 0,
        nextImagePath: "next.mp4",
        previousImagePath: "previous.mp4",
        currentFolderImages: ["current.mp4", "next.mp4"],
        slideshowOpen: false,
        setSelectedPath,
        setSlideshowOpen: vi.fn(),
        ...overrides,
      }),
    );
    return { setSelectedPath, video };
  }

  it("keeps navigation available when character shortcuts are disabled", () => {
    const setSlideshowOpen = vi.fn();
    const { setSelectedPath } = renderShortcuts({
      selectedKind: "image",
      keyboardSettings: { singleKeys: false },
      setSlideshowOpen,
    });
    for (const key of ["f", "ArrowRight", "Enter"])
      window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
    expect(setSelectedPath).toHaveBeenCalledWith("next.mp4");
    expect(setSlideshowOpen).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("reserves modified F for the browser and opens an image with unmodified F", () => {
    const setSlideshowOpen = vi.fn();
    renderShortcuts({ selectedKind: "image", setSlideshowOpen });
    for (const modifier of ["ctrlKey", "metaKey", "altKey", "shiftKey"] as const) {
      const event = new KeyboardEvent("keydown", { key: "f", cancelable: true, [modifier]: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(setSlideshowOpen).not.toHaveBeenCalled();
    const unmodified = new KeyboardEvent("keydown", { key: "f", cancelable: true });
    window.dispatchEvent(unmodified);
    expect(unmodified.defaultPrevented).toBe(true);
    expect(setSlideshowOpen).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("leaves keyboard events from native video controls alone", () => {
    const video = document.createElement("video");
    video.tabIndex = 0;
    video.currentTime = 12;
    document.body.append(video);
    video.focus();

    renderHook(() =>
      useKeyboardShortcuts({
        keyboardSettings: { jumpSeconds: 5 },
        selectedKind: "video",
        videoRef: { current: video },
        videoShellRef: { current: document.createElement("div") },
        setVideoVolume: vi.fn(),
        setVideoPlaybackRate: vi.fn(),
        currentImageIndex: -1,
        nextImagePath: "",
        previousImagePath: "",
        currentFolderImages: [],
        slideshowOpen: false,
        setSelectedPath: vi.fn(),
        setSlideshowOpen: vi.fn(),
      }),
    );

    video.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" }));

    expect(video.currentTime).toBe(12);
    video.remove();
  });

  it("ignores handled events and controls that lose focus during activation", () => {
    const setSlideshowOpen = vi.fn();
    renderShortcuts({ selectedKind: "image", setSlideshowOpen });
    const handled = new KeyboardEvent("keydown", {
      key: "Enter",
      cancelable: true,
    });
    handled.preventDefault();
    window.dispatchEvent(handled);
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    button.addEventListener("keydown", () => button.blur());
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(setSlideshowOpen).not.toHaveBeenCalled();
    button.remove();
  });

  it("cycles previewable video siblings with arrow keys", () => {
    const { setSelectedPath } = renderShortcuts();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));

    expect(setSelectedPath).toHaveBeenCalledWith("next.mp4");
  });

  it("lets text and table scroll regions own their arrow keys", () => {
    const { setSelectedPath } = renderShortcuts({ selectedKind: "text" });
    const region = document.createElement("div");
    region.dataset.previewScroll = "true";
    region.tabIndex = 0;
    document.body.append(region);
    region.focus();
    const right = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    region.dispatchEvent(right);
    expect(right.defaultPrevented).toBe(false);
    expect(setSelectedPath).not.toHaveBeenCalled();
    region.remove();
  });

  it("leaves selection tree rows in control of media shortcut keys", () => {
    const { video } = renderShortcuts();
    const tree = document.createElement("div");
    tree.setAttribute("role", "tree");
    const row = document.createElement("div");
    row.setAttribute("role", "treeitem");
    row.tabIndex = 0;
    tree.append(row);
    document.body.append(tree);
    row.focus();
    video.playbackRate = 1;
    row.dispatchEvent(new KeyboardEvent("keydown", { key: "]", bubbles: true }));
    expect(video.playbackRate).toBe(1);
    tree.remove();
  });

  it("does not navigate the background preview while an overlay is open", () => {
    const { setSelectedPath, video } = renderShortcuts();
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.showModal();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
    expect(setSelectedPath).not.toHaveBeenCalled();
    expect(video.volume).toBe(1);
    dialog.remove();
  });

  it("uses J and L to seek a maximized video", () => {
    const { video } = renderShortcuts();
    video.currentTime = 12;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.createElement("section"),
    });

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "l" }));
    expect(video.currentTime).toBe(17);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "j" }));
    expect(video.currentTime).toBe(12);

    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    });
  });

  it("seeks when fullscreen entry leaves focus on the video fullscreen button", () => {
    const shell = document.createElement("div");
    const toggle = document.createElement("button");
    const input = document.createElement("input");
    toggle.dataset.videoFullscreenToggle = "";
    shell.append(toggle, input);
    document.body.append(shell);
    const { video } = renderShortcuts({ videoShellRef: { current: shell } });
    const descriptor = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
    let fullscreen: HTMLElement | null = shell;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreen,
    });
    const press = (target: HTMLElement, key: string, ctrlKey = false) => {
      target.focus();
      const event = new KeyboardEvent("keydown", {
        key,
        ctrlKey,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    try {
      video.currentTime = 12;
      expect(press(toggle, "l")).toBe(true);
      expect(video.currentTime).toBe(17);
      expect(press(toggle, "j")).toBe(true);
      expect(video.currentTime).toBe(12);
      expect(press(toggle, "l", true)).toBe(false);
      expect(press(input, "l")).toBe(false);
      fullscreen = null;
      expect(press(toggle, "l")).toBe(false);
      expect(video.currentTime).toBe(12);
    } finally {
      if (descriptor) Object.defineProperty(document, "fullscreenElement", descriptor);
      else Reflect.deleteProperty(document, "fullscreenElement");
      shell.remove();
    }
  });

  it("ignores the fullscreen shortcut when the API is unavailable", () => {
    renderShortcuts();

    expect(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "f" }))).not.toThrow();
  });
});
