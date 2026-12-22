import { useEffect } from "react";
import { workspaceRpcClient } from "../../services/orpcClient";

export function useViewerActivity(id: string | undefined, exploring: boolean) {
  useEffect(() => {
    if (!id) return;
    let lastTouch = 0;
    function touch() {
      if (!id || Date.now() - lastTouch < 10000) return;
      const viewing = exploring && document.visibilityState === "visible";
      if (
        !viewing &&
        !Array.from(document.querySelectorAll<HTMLMediaElement>("audio,video")).some(
          (media) => !media.paused && !media.ended,
        )
      )
        return;
      lastTouch = Date.now();
      void workspaceRpcClient.sessions.get({ id }).catch(() => undefined);
    }
    touch();
    // Buffered media can play without requests even when background timers are throttled.
    const timer = window.setInterval(touch, 15000);
    document.addEventListener("visibilitychange", touch);
    document.addEventListener("play", touch, true);
    document.addEventListener("timeupdate", touch, true);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", touch);
      document.removeEventListener("play", touch, true);
      document.removeEventListener("timeupdate", touch, true);
    };
  }, [id, exploring]);
}
