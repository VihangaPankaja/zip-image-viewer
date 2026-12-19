import { afterEach, expect, it, vi } from "vite-plus/test";
import type { SessionJob } from "../../../server/domain/models.js";
import { createDownloadProgressMonitor } from "../../../server/services/jobProgressMonitor.js";

afterEach(() => {
  vi.useRealTimers();
});

it("withholds the ETA during a stall and estimates again when bytes arrive", () => {
  vi.useFakeTimers();
  let bytes = 0;
  let size = 1000;
  const emitJob = vi.fn();
  const getMessage = vi.fn(() => "Downloading");
  const job = {} as SessionJob;
  const monitor = createDownloadProgressMonitor({
    job,
    emitJob,
    progressEmitIntervalMs: 1000,
    stallThresholdMs: 2000,
    state: {
      getDownloadedBytes: () => bytes,
      getReportedSize: () => size,
      phase: () => "downloading",
      status: () => "downloading",
      getMessage,
    },
  });

  function sample(nextBytes: number) {
    vi.advanceTimersByTime(1000);
    bytes = nextBytes;
    monitor.flush();
  }

  sample(100);
  expect(emitJob).toHaveBeenLastCalledWith(job, expect.objectContaining({ etaSeconds: 9 }));
  sample(100);
  expect(emitJob).toHaveBeenLastCalledWith(
    job,
    expect.objectContaining({ isStalled: false, etaSeconds: 11 }),
  );
  sample(100);
  expect(emitJob).toHaveBeenLastCalledWith(
    job,
    expect.objectContaining({
      isStalled: true,
      downloadedBytes: 100,
      percent: 10,
      etaSeconds: null,
    }),
  );
  expect(getMessage).toHaveBeenLastCalledWith(
    expect.objectContaining({ isStalled: true, etaSeconds: null }),
  );

  sample(200);
  expect(emitJob).toHaveBeenLastCalledWith(
    job,
    expect.objectContaining({ isStalled: false, percent: 20, etaSeconds: 10 }),
  );
  size = 0;
  sample(300);
  expect(emitJob).toHaveBeenLastCalledWith(
    job,
    expect.objectContaining({ downloadedBytes: 300, percent: null, etaSeconds: null }),
  );
});
