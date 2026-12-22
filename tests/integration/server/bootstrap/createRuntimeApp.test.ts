import { randomUUID } from "node:crypto";
import path from "node:path";
import { once } from "node:events";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { describe, expect, it, vi } from "vite-plus/test";
import { serverContract } from "../../../../shared/contracts.js";
import type { Session, SessionJob } from "../../../../server/domain/models.js";
import { createJobManager } from "../../../../server/application/jobs/jobManager.js";
import { createRuntimeApp } from "../../../../server/bootstrap/createRuntimeApp.js";

async function withRuntime(
  overrides: Partial<Parameters<typeof createRuntimeApp>[0]>,
  run: (
    rpc: ContractRouterClient<typeof serverContract>,
    manager: ReturnType<typeof createJobManager>,
  ) => Promise<void>,
) {
  const jobs = new Map<string, SessionJob>();
  const sessions = new Map<string, Session>();
  const manager = createJobManager(jobs, vi.fn());
  const app = createRuntimeApp({
    storage: { save: vi.fn(), get: vi.fn(), clear: vi.fn(), pin: vi.fn() },
    videoQualities: vi.fn(),
    metrics: { getSessionCount: () => 0, getJobCount: () => jobs.size },
    distDir: path.resolve("dist"),
    jobs,
    sessions,
    sanitizeJob: manager.sanitizeJob,
    createJob: manager.createJob,
    enqueueJob: vi.fn(),
    confirmJob: vi.fn(),
    selectTorrentFiles: vi.fn(),
    selectArchiveFiles: vi.fn(),
    submitArchivePassword: vi.fn(),
    setTorrentFilePriority: vi.fn(),
    listOrderedJobs: () => [...jobs.values()],
    pauseJob: vi.fn(),
    resumeJob: vi.fn(),
    cancelJob: vi.fn(),
    retryJob: vi.fn(),
    removeJob: vi.fn(),
    reorderJobs: vi.fn(),
    getSchedulerSettings: () => ({ activeCount: 0, maxConcurrent: 2 }),
    updateSchedulerSettings: vi.fn(),
    getTorrentLimits: () => ({
      downloadBytesPerSec: 0,
      uploadBytesPerSec: 0,
    }),
    updateTorrentLimits: (limits) => limits,
    removeSession: vi.fn(),
    ...overrides,
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Runtime test server did not bind to a TCP port.");
  }
  try {
    const rpc = createORPCClient<ContractRouterClient<typeof serverContract>>(
      new RPCLink({
        url: `http://127.0.0.1:${String(address.port)}/rpc`,
      }),
    );
    await run(rpc, manager);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

describe("createRuntimeApp", () => {
  it("requeues a confirmed oversized job with its size guard explicitly accepted", async () => {
    let job: SessionJob;
    const confirmJob = vi.fn(() => {
      Object.assign(job, {
        status: "queued",
        phase: "queued",
        requiresConfirmation: false,
        cleanupAt: 0,
        message: "Confirmation accepted. Waiting to start.",
      });
      return job;
    });
    const videoQualities = vi.fn(() =>
      Promise.resolve({
        path: "clip.mp4",
        source: { width: 640, height: 360, durationSeconds: 10 },
        options: [{ id: "source", label: "Original", height: null }],
        defaultQuality: "source",
      }),
    );
    await withRuntime({ confirmJob, videoQualities }, async (rpc, manager) => {
      job = manager.createJob("https://example.com/large.zip");
      Object.assign(job, {
        status: "awaiting_confirmation",
        phase: "confirm",
        requiresConfirmation: true,
        cleanupAt: Date.now() + 60_000,
      });
      await expect(rpc.jobs.confirm({ id: job.id })).resolves.toMatchObject({
        id: job.id,
        status: "queued",
        phase: "queued",
        requiresConfirmation: false,
      });
      await expect(
        rpc.video.qualities({ sessionId: job.id, path: "clip.mp4" }),
      ).resolves.toMatchObject({ path: "clip.mp4", defaultQuality: "source" });
      expect(videoQualities).toHaveBeenCalledWith({
        sessionId: job.id,
        path: "clip.mp4",
      });
      expect(confirmJob).toHaveBeenCalledWith(job.id);
      expect(job.cleanupAt).toBe(0);
      expect(job.message).toBe("Confirmation accepted. Waiting to start.");
      await expect(
        rpc.jobs.enqueue({
          items: [
            { url: "https://example.com/good.zip" },
            { url: "https://example.com/book.7z.001" },
            { url: "https://example.com/book.7z.001" },
          ],
        }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(rpc.jobs.list()).resolves.toMatchObject({ items: [{ id: job.id }] });
    });
  });

  it("requires the current failure snapshot for an HTTP queue retry", async () => {
    const retryJob = vi.fn((job: SessionJob) => {
      Object.assign(job, { status: "queued", phase: "queued" });
      return job;
    });
    await withRuntime({ retryJob }, async (rpc, manager) => {
      const job = manager.createJob("https://example.com/failed.zip");
      const target = { id: job.id, expectedFailureAt: 25 };
      await expect(
        rpc.jobs.retry({ ...target, id: "47b16d16-e9df-40f6-9397-bc40aaa8bf29" }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      Object.assign(job, {
        status: "error",
        phase: "error",
        storageRoot: "/mock-retained",
        updatedAt: 26,
      });
      await expect(rpc.jobs.retry(target)).rejects.toMatchObject({ code: "CONFLICT" });
      Object.assign(job, { updatedAt: 25, sourceKind: "torrent" });
      await expect(rpc.jobs.retry(target)).rejects.toMatchObject({ code: "CONFLICT" });
      Object.assign(job, { sourceKind: "http", status: "cancelled" });
      await expect(rpc.jobs.retry(target)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(retryJob).not.toHaveBeenCalled();

      Object.assign(job, { status: "error", storageRoot: undefined });
      await expect(rpc.jobs.retry(target)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(retryJob).not.toHaveBeenCalled();

      job.storageRoot = "/mock-retained";
      await expect(rpc.jobs.retry(target)).resolves.toMatchObject({ id: job.id, status: "queued" });
      await expect(rpc.jobs.retry(target)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(retryJob).toHaveBeenCalledExactlyOnceWith(job);

      job.status = "cancelled";
      await expect(rpc.jobs.retry({ id: job.id })).resolves.toMatchObject({
        id: job.id,
        status: "queued",
      });
      expect(retryJob).toHaveBeenCalledTimes(2);
    });
  });
});

it("refreshes the viewed nested archive and its ancestors together", async () => {
  const root = { id: randomUUID(), lastAccessedAt: 0 } as Session;
  const child = {
    id: randomUUID(),
    parentSessionId: root.id,
    jobId: randomUUID(),
    firstFilePath: "file.txt",
    stats: { fileCount: 1 },
    lastAccessedAt: 0,
  } as Session;
  const sessions = new Map([
    [root.id, root],
    [child.id, child],
  ]);
  await withRuntime({ sessions }, async (rpc) => {
    await rpc.sessions.get({ id: child.id });
    expect(child.lastAccessedAt).toBeGreaterThan(0);
    expect(root.lastAccessedAt).toBeGreaterThan(0);
  });
});
