import { describe, expect, it, vi } from "vite-plus/test";
import type { SessionJob } from "../../../../../server/domain/models.js";
import { createSessionJobQueue } from "../../../../../server/application/jobs/sessionJobQueue.js";
import { takeArchivePassword } from "../../../../../server/application/jobs/archivePasswords.js";

function createJob(id: string): SessionJob {
  return {
    id,
    url: `https://example.com/${id}.zip`,
    sourceKind: "http",
    torrentFiles: [],
    sourcePreference: "auto",
    status: "queued",
    phase: "queued",
    percent: null,
    downloadedBytes: 0,
    reportedSize: 0,
    extractedEntries: 0,
    totalEntries: 0,
    downloadSpeedBytesPerSec: 0,
    averageSpeedBytesPerSec: 0,
    etaSeconds: null,
    isStalled: false,
    stallDurationMs: 0,
    retryCount: 0,
    maxRetries: 3,
    canResume: true,
    canPause: true,
    queuePosition: 0,
    pauseRequested: false,
    threadMode: "auto",
    threadCount: 2,
    peerCount: 0,
    verifiedBytes: 0,
    uploadedBytes: 0,
    uploadSpeedBytesPerSec: 0,
    enableMultithread: true,
    enableResume: true,
    message: "Queued",
    error: "",
    transcodedEntries: 0,
    totalTranscodeEntries: 0,
    videoQuality: "720p",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    zipPath: "",
    workspaceDir: "",
    sessionId: "",
    requiresConfirmation: false,
    cleanupAt: 0,
    abortController: null,
    extractDir: "",
    downloadOptions: {
      transport: { mode: "auto", threads: 2, multithread: true, resume: true },
      retry: { maxRetries: 3, timeoutMs: 30_000 },
      media: { videoQuality: "720p" },
      extraction: { enabled: true },
      request: { headers: {} },
    },
    subscribers: new Set(),
    socketSubscribers: new Set(),
  };
}

function queueDependencies(maxActiveSessionJobs: number) {
  let active = 0;
  return {
    pendingSessionJobs: [],
    getActiveSessionJobCount: () => active,
    incrementActiveSessionJobCount: () => {
      active += 1;
    },
    decrementActiveSessionJobCount: () => {
      active -= 1;
    },
    maxActiveSessionJobs,
    processSessionJob: vi.fn((_job: SessionJob) => Promise.resolve()),
    logEvent: vi.fn(),
  };
}

describe("createSessionJobQueue", () => {
  it("selects every volume in a multipart torrent set when any part is chosen", async () => {
    const job = createJob("volumes");
    Object.assign(job, { sourceKind: "torrent", status: "awaiting_selection" });
    job.torrentFiles = ["folder/book.7z.002", "folder/book.7z.001", "other/book.7z.001"].map(
      (path, i) => ({
        id: String(i),
        path,
        size: 10,
        selected: false,
        complete: false,
        downloadedBytes: 0,
      }),
    );
    const deps = queueDependencies(1);
    const queue = createSessionJobQueue({
      ...deps,
      initialJobs: [job],
      getActiveSessionJobCount: () => 1,
    });
    queue.selectTorrentFiles(job.id, ["0"]);
    expect(job.torrentFiles.map((file) => file.selected)).toEqual([true, true, false]);
    expect(job.reportedSize).toBe(20);
    await queue.stopSessionJobs();
  });
  it.each(["cancel", "shutdown"])("discards a queued archive password on %s", async (action) => {
    const job = createJob("private");
    Object.assign(job, { status: "awaiting_password", phase: "password" });
    const deps = queueDependencies(1);
    const queue = createSessionJobQueue({
      ...deps,
      initialJobs: [job],
      getActiveSessionJobCount: () => 1,
    });
    expect(() => queue.submitArchivePassword("unknown", "secret")).toThrow("Job not found");
    queue.submitArchivePassword(job.id, "secret");
    expect(() => queue.submitArchivePassword(job.id, "second")).toThrow("not awaiting a password");
    expect(JSON.stringify({ ...job, abortController: undefined })).not.toContain("secret");
    if (action === "cancel") queue.cancelSessionJob(job.id);
    await queue.stopSessionJobs();
    expect(takeArchivePassword(job)).toBeUndefined();
    expect(deps.processSessionJob).not.toHaveBeenCalled();
  });
  it("queues a retained job only once while all worker slots are occupied", async () => {
    const dependencies = queueDependencies(1);
    const queue = createSessionJobQueue(dependencies);
    const blocking = createJob("blocking");
    let finish: (() => void) | undefined;
    dependencies.processSessionJob.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    queue.enqueueSessionJob(blocking, false);
    const pending = createJob("retained");
    queue.enqueueSessionJob(pending, false);
    queue.enqueueSessionJob(pending, true);
    expect(dependencies.pendingSessionJobs).toHaveLength(1);
    finish?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2));
    expect(dependencies.processSessionJob).toHaveBeenLastCalledWith(pending, true);
    await queue.stopSessionJobs();
  });
  it("waits for a cancelled worker to release its files before retrying the same job", async () => {
    let finish: (() => void) | undefined;
    const dependencies = queueDependencies(2);
    let starts = 0;
    dependencies.processSessionJob.mockImplementation(() => {
      starts++;
      return starts === 1
        ? new Promise<void>((resolve) => {
            finish = resolve;
          })
        : Promise.resolve();
    });
    const queue = createSessionJobQueue(dependencies);
    const job = createJob("retained");
    queue.enqueueSessionJob(job, false);
    queue.cancelSessionJob(job.id);
    queue.enqueueSessionJob(job, true);
    queue.enqueueSessionJob(job, true);
    expect(starts).toBe(1);
    finish?.();
    await vi.waitFor(() => expect(starts).toBe(2));
    await queue.stopSessionJobs();
    expect(dependencies.processSessionJob).toHaveBeenLastCalledWith(job, true);
    expect(queue.getSchedulerState().activeCount).toBe(0);
  });
  it("registers restored jobs without starting them and drains only active work on shutdown", async () => {
    const restored = createJob("restored");
    restored.status = "paused";
    const active = createJob("active");
    active.abortController = new AbortController();
    let finish: (() => void) | undefined;
    const dependencies = queueDependencies(1);
    dependencies.processSessionJob.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const queue = createSessionJobQueue({
      ...dependencies,
      initialJobs: [restored],
    });
    expect(queue.getOrderedJobs()).toEqual([restored]);
    expect(dependencies.processSessionJob).not.toHaveBeenCalled();
    queue.enqueueSessionJob(active, false);
    queue.enqueueSessionJob(createJob("pending"), false);
    const stopped = queue.stopSessionJobs();
    expect(active.abortController.signal.aborted).toBe(true);
    expect(active.pauseRequested).toBe(true);
    finish?.();
    await stopped;
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1);
    expect(queue.getSchedulerState().activeCount).toBe(0);
    expect(queue.getOrderedJobs()).toHaveLength(3);
  });
  it.each([0, 9, 1.5, Number.NaN])("rejects worker limit %s", (limit) => {
    expect(() => createSessionJobQueue(queueDependencies(limit))).toThrow(
      "Session job concurrency must be between one and eight.",
    );
  });

  it.each([1, 2, 8])("accepts worker limit %s", (limit) => {
    expect(() => createSessionJobQueue(queueDependencies(limit))).not.toThrow();
  });

  it("holds the third job until one of two active workers completes", async () => {
    let active = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
        peak = Math.max(peak, active);
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 2,
      processSessionJob: vi.fn(() => new Promise<void>((resolve) => releases.push(resolve))),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);

    queue.enqueueSessionJob(createJob("one"), false);
    queue.enqueueSessionJob(createJob("two"), false);
    queue.enqueueSessionJob(createJob("three"), false);

    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2);
    releases.shift()?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(3));
    releases.splice(0).forEach((release) => release());
    await vi.waitFor(() => expect(active).toBe(0));
    expect(peak).toBe(2);
  });

  it("requeues one confirmed run after the awaiting worker releases its slot", async () => {
    let active = 0;
    let peak = 0;
    let releaseAwaiting: (() => void) | undefined;
    const job = createJob("oversized");
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
        peak = Math.max(peak, active);
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 2,
      processSessionJob: vi.fn((activeJob: SessionJob, confirmOversize: boolean) => {
        if (confirmOversize) return Promise.resolve();
        Object.assign(activeJob, {
          status: "awaiting_confirmation",
          phase: "confirm",
          requiresConfirmation: true,
        });
        return new Promise<void>((resolve) => (releaseAwaiting = resolve));
      }),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(job, false);

    expect(queue.confirmSessionJob(job.id)).toMatchObject({
      status: "queued",
      phase: "queued",
      requiresConfirmation: false,
      cleanupAt: 0,
      message: "Confirmation accepted. Waiting to start.",
    });
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1);
    expect(active).toBe(1);
    expect(() => queue.confirmSessionJob(job.id)).toThrow("Job is not awaiting confirmation.");
    expect(() => queue.confirmSessionJob("missing")).toThrow("Job not found.");

    releaseAwaiting?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2));
    expect(dependencies.processSessionJob).toHaveBeenLastCalledWith(job, true);
    await vi.waitFor(() => expect(active).toBe(0));
    expect(peak).toBe(1);
  });

  it("validates selected IDs and safely requeues a still-active metadata worker", async () => {
    const deps = queueDependencies(1);
    let release: (() => void) | undefined;
    deps.processSessionJob.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const queue = createSessionJobQueue(deps);
    const job = createJob("torrent");
    job.sourceKind = "torrent";
    job.torrentFiles = ["0", "1", "2"].map((id) => ({
      id,
      path: `${id}.txt`,
      size: 10,
      selected: false,
      complete: false,
      downloadedBytes: 0,
    }));
    queue.enqueueSessionJob(job, false);
    job.status = "awaiting_selection";
    for (const ids of [[], ["bad"], ["1", "1"]]) {
      expect(() => queue.selectTorrentFiles(job.id, ids)).toThrow("Choose one or more known");
    }
    expect(() => queue.selectTorrentFiles("missing", ["1"])).toThrow("Job not found.");
    queue.selectTorrentFiles(job.id, ["1"]);
    expect(job.torrentFiles.map((file) => file.selected)).toEqual([false, true, false]);
    expect(job.reportedSize).toBe(10);
    expect(deps.processSessionJob).toHaveBeenCalledTimes(1);
    expect(() => queue.selectTorrentFiles(job.id, ["0"])).toThrow("not awaiting file selection");
    release?.();
    await vi.waitFor(() => expect(deps.processSessionJob).toHaveBeenCalledTimes(2));
  });

  it("starts a selection after metadata released its worker and emits the accepted state", async () => {
    const emitJob = vi.fn();
    const deps = { ...queueDependencies(1), emitJob };
    const queue = createSessionJobQueue(deps);
    const job = createJob("torrent");
    job.sourceKind = "torrent";
    job.torrentFiles = [
      {
        id: "0",
        path: "zero.txt",
        size: 0,
        selected: false,
        complete: false,
        downloadedBytes: 0,
      },
    ];
    queue.enqueueSessionJob(job, false);
    await vi.waitFor(() => expect(queue.getSchedulerState().activeCount).toBe(0));
    job.status = "awaiting_selection";
    queue.selectTorrentFiles(job.id, ["0"]);
    expect(emitJob).toHaveBeenCalledWith(job, {});
    expect(deps.processSessionJob).toHaveBeenCalledTimes(2);
  });

  it("adds skipped files to a completed torrent without dropping earlier selections", async () => {
    const deps = queueDependencies(1);
    const queue = createSessionJobQueue(deps);
    const job = createJob("torrent");
    job.sourceKind = "torrent";
    job.torrentFiles = ["0", "1"].map((id) => ({
      id,
      path: `${id}.bin`,
      size: 10,
      selected: id === "0",
      complete: id === "0",
      downloadedBytes: id === "0" ? 10 : 0,
    }));
    queue.enqueueSessionJob(job, false);
    await vi.waitFor(() => expect(queue.getSchedulerState().activeCount).toBe(0));
    job.status = "ready";
    for (const ids of [[], ["missing"], ["1", "1"]])
      expect(() => queue.selectTorrentFiles(job.id, ids)).toThrow("Choose one or more known");
    queue.selectTorrentFiles(job.id, ["1"]);
    expect(job.torrentFiles.map(({ selected }) => selected)).toEqual([true, true]);
    expect(job.torrentFiles[0].complete).toBe(true);
    expect(job.reportedSize).toBe(20);
    expect(deps.processSessionJob).toHaveBeenCalledTimes(2);
  });

  it("starts waiting work when concurrency increases", async () => {
    let active = 0;
    const releases: Array<() => void> = [];
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 1,
      processSessionJob: vi.fn(() => new Promise<void>((resolve) => releases.push(resolve))),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);

    queue.enqueueSessionJob(createJob("one"), false);
    queue.enqueueSessionJob(createJob("two"), false);
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1);

    queue.setMaxActiveSessionJobs(2);
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2);
    expect(queue.getSchedulerState()).toEqual({
      activeCount: 2,
      maxConcurrent: 2,
    });

    releases.splice(0).forEach((release) => release());
    await vi.waitFor(() => expect(active).toBe(0));
  });

  it("uses authoritative order when choosing the next waiting job", async () => {
    let active = 0;
    const releases: Array<() => void> = [];
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 1,
      processSessionJob: vi.fn(() => new Promise<void>((resolve) => releases.push(resolve))),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(createJob("one"), false);
    queue.enqueueSessionJob(createJob("two"), false);
    queue.enqueueSessionJob(createJob("three"), false);

    queue.reorderSessionJobs(["one", "three", "two"]);
    releases.shift()?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2));
    expect(dependencies.processSessionJob).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ id: "three" }),
      false,
    );

    releases.shift()?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(3));
    releases.shift()?.();
    await vi.waitFor(() => expect(active).toBe(0));
  });

  it("rejects an order that omits or invents jobs", () => {
    const dependencies = queueDependencies(1);
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(createJob("one"), false);
    queue.enqueueSessionJob(createJob("two"), false);

    expect(() => queue.reorderSessionJobs(["one"])).toThrow(
      expect.objectContaining({ code: "CONFLICT", status: 409 }),
    );
    expect(() => queue.reorderSessionJobs(["one", "two", "unknown"])).toThrow(
      "The download queue changed. Try moving the download again.",
    );
  });

  it("preempts the lowest-priority resumable job", async () => {
    let active = 0;
    const releases = new Map<string, () => void>();
    const first = createJob("one");
    const second = createJob("two");
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 1,
      processSessionJob: vi.fn(
        (job: SessionJob) =>
          new Promise<void>((resolve) => {
            job.status = "downloading";
            releases.set(job.id, resolve);
          }),
      ),
      pauseJob: vi.fn((job: SessionJob) => {
        job.status = "paused";
        releases.get(job.id)?.();
        return Promise.resolve();
      }),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(first, false);
    queue.enqueueSessionJob(second, false);

    queue.reorderSessionJobs(["two", "one"]);

    await vi.waitFor(() => expect(dependencies.pauseJob).toHaveBeenCalledWith(first));
    await vi.waitFor(() =>
      expect(dependencies.processSessionJob).toHaveBeenLastCalledWith(second, false),
    );
    second.status = "ready";
    releases.get(second.id)?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(3));
    first.status = "ready";
    releases.get(first.id)?.();
    await vi.waitFor(() => expect(active).toBe(0));
  });

  it("pauses and resumes the same job without losing its order", async () => {
    let active = 0;
    let release: (() => void) | undefined;
    const job = createJob("one");
    const dependencies = {
      pendingSessionJobs: [] as Array<{
        job: SessionJob;
        confirmOversize: boolean;
      }>,
      getActiveSessionJobCount: () => active,
      incrementActiveSessionJobCount: () => {
        active += 1;
      },
      decrementActiveSessionJobCount: () => {
        active -= 1;
      },
      maxActiveSessionJobs: 1,
      processSessionJob: vi.fn(() => new Promise<void>((resolve) => (release = resolve))),
      pauseJob: vi.fn((activeJob: SessionJob) => {
        activeJob.status = "paused";
        release?.();
        return Promise.resolve();
      }),
      logEvent: vi.fn(),
    };
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(job, false);

    job.status = "downloading";
    await queue.pauseSessionJob(job.id);
    await vi.waitFor(() => expect(active).toBe(0));
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1);

    queue.resumeSessionJob(job.id);
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2);
    expect(queue.getOrderedJobs()).toEqual([
      expect.objectContaining({ id: job.id, queuePosition: 0 }),
    ]);
    job.status = "ready";
    release?.();
    await vi.waitFor(() => expect(active).toBe(0));
  });

  it("waits for a pausing worker to settle before resuming with a spare slot", async () => {
    let release: (() => void) | undefined;
    const dependencies = queueDependencies(2);
    dependencies.processSessionJob.mockImplementation(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const queue = createSessionJobQueue({
      ...dependencies,
      pauseJob: (job) => {
        job.status = "paused";
        return Promise.resolve();
      },
    });
    const job = createJob("one");
    queue.enqueueSessionJob(job, false);
    job.status = "downloading";
    await queue.pauseSessionJob(job.id);
    await expect(queue.pauseSessionJob(job.id)).rejects.toMatchObject({ code: "INELIGIBLE" });
    queue.resumeSessionJob(job.id);
    // The abort handler finishes after the first resume request.
    job.status = "paused";
    expect(() => queue.resumeSessionJob(job.id)).toThrow(/eligible/);
    expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1);
    release?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2));
    expect(() => queue.resumeSessionJob(job.id)).toThrow(/eligible/);
    expect(dependencies.getActiveSessionJobCount()).toBe(1);
    release?.();
    await vi.waitFor(() => expect(dependencies.getActiveSessionJobCount()).toBe(0));
  });

  it("keeps cancellation final during resume and distinguishes completed transfers", async () => {
    const { queue, releases, deps } = heldQueue(2);
    const job = createJob("cancel");
    queue.enqueueSessionJob(job, false);
    await queue.pauseSessionJob(job.id);
    queue.resumeSessionJob(job.id);
    queue.cancelSessionJob(job.id);
    releases.get(job.id)?.();
    await vi.waitFor(() => expect(deps.getActiveSessionJobCount()).toBe(0));
    expect(job.status).toBe("cancelled");
    expect(() => queue.resumeSessionJob(job.id)).toThrow(/eligible/);
    const done = createJob("done");
    done.status = "ready";
    queue.registerSessionJob(done);
    await expect(queue.pauseSessionJob(done.id)).rejects.toMatchObject({
      code: "ALREADY_FINISHED",
    });
    expect(() => queue.resumeSessionJob(done.id)).toThrow(/finished/);
  });

  it("cancels waiting work before it can start and removes terminal history", async () => {
    let release: (() => void) | undefined;
    const dependencies = queueDependencies(1);
    dependencies.processSessionJob.mockImplementation(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const first = createJob("one");
    const second = createJob("two");
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(first, false);
    queue.enqueueSessionJob(second, false);

    expect(() => queue.removeSessionJob(second.id)).toThrow("Pause or cancel the download");
    expect(queue.cancelSessionJob(second.id).status).toBe("cancelled");
    release?.();
    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(1));
    queue.removeSessionJob(second.id);

    expect(queue.getOrderedJobs().map(({ id }) => id)).toEqual([first.id]);
  });

  it("keeps active extraction in cancelling state until its worker finishes cleanup", async () => {
    let release: (() => void) | undefined;
    const dependencies = queueDependencies(1);
    dependencies.processSessionJob.mockImplementation(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const queue = createSessionJobQueue(dependencies);
    const job = createJob("extracting");
    job.abortController = new AbortController();
    queue.enqueueSessionJob(job, false);
    job.status = "extracting";
    job.extraction = {
      stage: "extracting",
      completedEntries: 0,
      totalEntries: 2,
      expandedBytes: 10,
      totalExpandedBytes: 100,
      currentEntry: "large.txt",
    };
    queue.cancelSessionJob(job.id);
    expect(job.abortController.signal.aborted).toBe(true);
    expect(job.status).toBe("extracting");
    expect(job.extraction.stage).toBe("cancelling");
    expect(() => queue.removeSessionJob(job.id)).toThrow(/wait for it to stop/);
    job.status = "cancelled";
    release?.();
    await vi.waitFor(() => expect(dependencies.getActiveSessionJobCount()).toBe(0));
    expect(queue.removeSessionJob(job.id).status).toBe("cancelled");
  });

  it("logs rejected jobs and continues draining the queue", async () => {
    const dependencies = queueDependencies(1);
    dependencies.processSessionJob
      .mockRejectedValueOnce(new Error("network failed"))
      .mockResolvedValueOnce(undefined);
    const queue = createSessionJobQueue(dependencies);

    queue.enqueueSessionJob(createJob("failed"), false);
    queue.enqueueSessionJob(createJob("next"), false);

    await vi.waitFor(() => expect(dependencies.processSessionJob).toHaveBeenCalledTimes(2));
    expect(dependencies.logEvent).toHaveBeenCalledWith(
      "error",
      "job.process.unhandled",
      expect.objectContaining({ jobId: "failed", error: "network failed" }),
    );
  });

  it("forwards confirmation and normalizes a non-error rejection", async () => {
    const dependencies = queueDependencies(1);
    dependencies.processSessionJob.mockRejectedValueOnce("failed");
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(createJob("confirmed"), true);
    await vi.waitFor(() => expect(dependencies.logEvent).toHaveBeenCalled());
    expect(dependencies.processSessionJob).toHaveBeenCalledWith(
      expect.objectContaining({ id: "confirmed" }),
      true,
    );
    expect(dependencies.logEvent).toHaveBeenCalledWith(
      "error",
      "job.process.unhandled",
      expect.objectContaining({ error: "Unknown" }),
    );
  });

  it("stops safely if a pending queue becomes inconsistent", () => {
    const dependencies = queueDependencies(1);
    dependencies.pendingSessionJobs.splice = () => [];
    const queue = createSessionJobQueue(dependencies);
    queue.enqueueSessionJob(createJob("ignored"), false);
    expect(dependencies.processSessionJob).not.toHaveBeenCalled();
  });
});

function heldQueue(maxActiveSessionJobs: number) {
  const deps = queueDependencies(maxActiveSessionJobs);
  const releases = new Map<string, () => void>();
  const pauseJob = vi.fn((job: SessionJob) => {
    job.status = "paused";
    releases.get(job.id)?.();
    return Promise.resolve();
  });
  deps.processSessionJob.mockImplementation(
    (job: SessionJob) =>
      new Promise<void>((resolve) => {
        job.status = "downloading";
        releases.set(job.id, resolve);
      }),
  );
  return { deps, releases, pauseJob, queue: createSessionJobQueue({ ...deps, pauseJob }) };
}

describe("HTTP source-host admission", () => {
  it("keeps same-host FIFO while mixed sources can pass a saturated host", async () => {
    const { deps, releases, queue } = heldQueue(4);
    const first = createJob("one");
    const second = createJob("two");
    const third = createJob("three");
    const fourth = createJob("four");
    first.url = "https://EXAMPLE.com.:8443/one";
    const other = { ...createJob("other"), url: "https://another.example.com/other" };
    const torrent = { ...createJob("torrent"), sourceKind: "torrent" as const };
    [first, second, third, fourth, other, torrent].forEach((job) =>
      queue.enqueueSessionJob(job, false),
    );
    expect([...releases.keys()]).toEqual(["one", "two", "other", "torrent"]);
    expect(queue.getOrderedJobs().map(({ id }) => id)).toEqual([
      "one",
      "two",
      "three",
      "four",
      "other",
      "torrent",
    ]);

    releases.get("other")?.();
    await vi.waitFor(() => expect(queue.getSchedulerState().activeCount).toBe(3));
    expect(deps.processSessionJob).toHaveBeenCalledTimes(4);
    releases.get("one")?.();
    await vi.waitFor(() => expect(deps.processSessionJob).toHaveBeenLastCalledWith(third, false));
    queue.cancelSessionJob(fourth.id);
    releases.forEach((resolve) => resolve());
    await queue.stopSessionJobs();
    expect(deps.processSessionJob).toHaveBeenCalledTimes(5);
  });

  it.each([3, 4])(
    "preempts only a same-host worker for a blocked job (global limit %s)",
    async (limit) => {
      const { deps, releases, pauseJob, queue } = heldQueue(limit);
      const one = createJob("one");
      const two = createJob("two");
      const another = { ...createJob("another"), url: "https://another.example.com/another" };
      const urgent = createJob("urgent");
      for (const job of [one, two, another, urgent]) queue.enqueueSessionJob(job, false);

      queue.reorderSessionJobs([urgent.id, one.id, two.id, another.id]);
      expect(pauseJob).toHaveBeenCalledExactlyOnceWith(two);
      await vi.waitFor(() =>
        expect(deps.processSessionJob).toHaveBeenLastCalledWith(urgent, false),
      );
      expect(another.status).toBe("downloading");

      const stopped = queue.stopSessionJobs();
      releases.forEach((resolve) => resolve());
      await stopped;
    },
  );

  it("keeps a cancelled same-host transfer cancelled when reordering before it drains", async () => {
    const { deps, releases, pauseJob, queue } = heldQueue(4);
    const first = createJob("first");
    const cancelled = createJob("cancelled");
    const urgent = createJob("urgent");
    for (const job of [first, cancelled, urgent]) queue.enqueueSessionJob(job, false);

    queue.cancelSessionJob(cancelled.id);
    queue.reorderSessionJobs([first.id, urgent.id, cancelled.id]);
    try {
      expect(cancelled.status).toBe("cancelled");
      expect(pauseJob).not.toHaveBeenCalled();
      releases.get(cancelled.id)?.();
      await vi.waitFor(() =>
        expect(deps.processSessionJob).toHaveBeenLastCalledWith(urgent, false),
      );
      expect(deps.processSessionJob.mock.calls.map(([job]) => job.id)).toEqual([
        first.id,
        cancelled.id,
        urgent.id,
      ]);
    } finally {
      const stopped = queue.stopSessionJobs();
      releases.forEach((resolve) => resolve());
      await stopped;
    }
  });

  it("lets workers drain when one pause cannot free a slot at the new concurrency limit", async () => {
    const { releases, pauseJob, queue } = heldQueue(4);
    const first = createJob("first");
    const second = createJob("second");
    const other = { ...createJob("other"), url: "https://another.example.com/other" };
    const urgent = createJob("urgent");
    for (const job of [first, second, other, urgent]) queue.enqueueSessionJob(job, false);
    queue.setMaxActiveSessionJobs(2);

    queue.reorderSessionJobs([urgent.id, first.id, second.id, other.id]);
    try {
      expect(pauseJob).not.toHaveBeenCalled();
      expect(queue.getSchedulerState().activeCount).toBe(3);
    } finally {
      const stopped = queue.stopSessionJobs();
      releases.forEach((resolve) => resolve());
      await stopped;
    }
  });
});
