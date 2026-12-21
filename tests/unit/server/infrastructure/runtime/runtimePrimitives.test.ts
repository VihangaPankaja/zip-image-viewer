import { describe, expect, it, vi } from "vite-plus/test";
import {
  formatBytes,
  getLogEntries,
  isTerminalJobStatus,
  logEvent,
  parseRangeHeader,
  sanitizeEntryPath,
  setPlainLoggingEnabled,
  subscribeLogEvents,
} from "../../../../../server/infrastructure/runtime/runtimePrimitives.js";

describe("runtime primitives", () => {
  it("parses bounded, open-ended, and suffix byte ranges", () => {
    expect(parseRangeHeader("bytes=2-5", 10)).toEqual({ start: 2, end: 5 });
    expect(parseRangeHeader("bytes=8-", 10)).toEqual({ start: 8, end: 9 });
    expect(parseRangeHeader("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(parseRangeHeader("bytes=0-99", 10)).toEqual({ start: 0, end: 9 });
  });

  it.each([
    [undefined, null],
    ["items=0-2", null],
    ["bytes=0-1,3-4", null],
    ["bytes=-0", "invalid"],
    ["bytes=2", "invalid"],
    ["bytes=2-4-6", "invalid"],
    ["bytes=1e0-2", "invalid"],
    ["bytes=0x1-2", "invalid"],
    ["bytes=10-11", "invalid"],
    ["bytes=5-2", "invalid"],
  ] as const)("rejects malformed range %s", (header, expected) => {
    expect(parseRangeHeader(header, 10)).toBe(expected);
  });

  it("normalizes safe archive paths and rejects traversal", () => {
    expect(sanitizeEntryPath("\\folder\\image.jpg/")).toBe("folder/image.jpg");
    expect(() => sanitizeEntryPath("../secret.txt")).toThrow("Unsafe entry");
    expect(() => sanitizeEntryPath(".")).toThrow("Unsafe entry");
  });

  it("formats byte sizes and recognizes terminal jobs", () => {
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(12 * 1024)).toBe("12 KiB");
    expect(isTerminalJobStatus("ready")).toBe(true);
    expect(isTerminalJobStatus("downloading")).toBe(false);
  });

  it("writes structured events to the selected logger", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logEvent("warn", "fixture", { jobId: "job-1" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[WARN] fixture {"jobId":"job-1"}'));
    warn.mockRestore();
  });

  it("publishes tagged events to subscribers and the bounded ring", () => {
    const subscriber = vi.fn();
    const unsubscribe = subscribeLogEvents(subscriber);

    logEvent("info", "download.progress", {
      jobId: "job-1",
      sessionId: "session-1",
    });
    unsubscribe();

    expect(subscriber).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "download.progress",
        jobId: "job-1",
        sessionId: "session-1",
      }),
    );
    expect(getLogEntries().at(-1)).toMatchObject({
      event: "download.progress",
      jobId: "job-1",
      sessionId: "session-1",
    });
  });

  it("keeps only the latest one thousand structured log entries", () => {
    setPlainLoggingEnabled(false);
    for (let index = 0; index < 1_005; index += 1) {
      logEvent("info", `ring-${String(index)}`);
    }
    setPlainLoggingEnabled(true);

    expect(getLogEntries()).toHaveLength(1_000);
    expect(getLogEntries()[0]?.event).toBe("ring-5");
  });
});
