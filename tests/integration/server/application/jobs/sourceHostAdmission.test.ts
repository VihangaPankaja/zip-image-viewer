import path from "node:path";
import { once } from "node:events";
import { readFile, rm, stat } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { expect, it, vi } from "vite-plus/test";
import { createJobManager } from "../../../../../server/application/jobs/jobManager.js";
import { createProcessSessionJob } from "../../../../../server/application/jobs/processSessionJob.js";
import { createSessionJobQueue } from "../../../../../server/application/jobs/sessionJobQueue.js";
import type { Session, SessionJob } from "../../../../../server/domain/models.js";
import { listExtractedEntries } from "../../../../../server/infrastructure/archive/listExtractedEntries.js";
import { downloadRuntimeSource } from "../../../../../server/runtimeAdapters.js";

const content = Buffer.from("Known HTTP fixture payload.\n".repeat(8192));
const burst = 64 * 1024;
const waitOptions = { timeout: 5_000 };

async function heldOrigin(host: string, resumable = true) {
  const held = new Map<string, ServerResponse>();
  const starts = new Map<string, number[]>();
  const server = createServer((request, response) => {
    const name = request.url ?? "/";
    const headers = {
      "accept-ranges": resumable ? "bytes" : "none",
      "content-length": content.length,
      etag: '"source-host-fixture"',
      "content-type": "text/plain",
    };
    if (request.method === "HEAD") {
      response.writeHead(200, headers).end();
      return;
    }
    const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range ? Number(range[2]) : content.length - 1;
    const previous = starts.get(name) ?? [];
    starts.set(name, [...previous, start]);
    const payload = content.subarray(start, end + 1);
    if (range)
      response.writeHead(206, {
        ...headers,
        "content-range": `bytes ${start}-${end}/${content.length}`,
        "content-length": payload.length,
      });
    else response.writeHead(200, headers);
    if (previous.length) {
      response.end(payload);
      return;
    }
    held.set(name, response);
    response.write(payload.subarray(0, burst));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("HTTP fixture did not bind.");
  return {
    url: (name: string) => `http://${host}:${address.port}${name}`,
    starts,
    release: (name: string) => held.get(name)?.end(content.subarray(burst)),
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function realQueue(maxActiveSessionJobs = 4) {
  const jobs = new Map<string, SessionJob>();
  const sessionStore = new Map<string, Session>();
  const logEvent = vi.fn();
  const manager = createJobManager(jobs, logEvent);
  const processSessionJob = createProcessSessionJob({
    sessionStore,
    emitJob: manager.emitJob,
    closeJob: manager.closeJob,
    download: downloadRuntimeSource,
    detectEncryption: () => Promise.resolve(false),
    extractWith7zip: vi.fn(),
    listExtractedEntries,
    logEvent,
    torrentAdapter: { download: vi.fn(), close: vi.fn() },
  });
  let activeCount = 0;
  const queue = createSessionJobQueue({
    pendingSessionJobs: [],
    getActiveSessionJobCount: () => activeCount,
    incrementActiveSessionJobCount: () => {
      activeCount++;
    },
    decrementActiveSessionJobCount: () => {
      activeCount--;
    },
    maxActiveSessionJobs,
    processSessionJob,
    pauseJob: (job) => {
      job.abortController?.abort();
      return Promise.resolve();
    },
    logEvent,
  });
  const enqueue = (url: string) => {
    const job = manager.createJob(url, {
      transport: { mode: "single", multithread: false, resume: true, threads: 1 },
      retry: { maxRetries: 0, timeoutMs: 30_000 },
    });
    queue.enqueueSessionJob(job, false);
    return job;
  };
  return { queue, jobs, sessionStore, enqueue };
}

async function expectPartial(job: SessionJob, canPause = true) {
  await vi.waitFor(async () => {
    expect({
      url: job.url,
      status: job.status,
      message: job.message,
      canPause: job.canPause,
    }).toMatchObject({ canPause });
    expect((await stat(job.zipPath)).size).toBe(burst);
  }, waitOptions);
}

it("admits two real HTTP downloads per source host, bypasses a busy host, and preempts and resumes safely", async () => {
  const a = await heldOrigin("127.0.0.1");
  const b = await heldOrigin("localhost");
  const { queue, jobs, sessionStore, enqueue } = realQueue();
  try {
    const first = enqueue(a.url("/first.txt"));
    const second = enqueue(a.url("/second.txt"));
    const third = enqueue(a.url("/third.txt"));
    const other = enqueue(b.url("/other.txt"));
    await Promise.all([expectPartial(first), expectPartial(second), expectPartial(other)]);
    expect(queue.getSchedulerState().activeCount).toBe(3);
    expect(third.status).toBe("queued");
    expect(a.starts.has("/third.txt")).toBe(false);

    queue.reorderSessionJobs([third.id, first.id, second.id, other.id]);
    await expectPartial(third);
    expect(second.status).toBe("paused");
    expect(other.status).toBe("downloading");
    expect(b.starts.get("/other.txt")).toEqual([0]);

    a.release("/first.txt");
    await vi.waitFor(() => expect(second.status).toBe("ready"), waitOptions);
    expect(a.starts.get("/second.txt")).toEqual([0, burst]);

    await queue.pauseSessionJob(third.id);
    await vi.waitFor(() => expect(third.status).toBe("paused"), waitOptions);
    queue.resumeSessionJob(third.id);
    b.release("/other.txt");
    await vi.waitFor(() => expect(queue.getSchedulerState().activeCount).toBe(0), waitOptions);
    expect(a.starts.get("/third.txt")).toEqual([0, burst]);
    for (const job of [first, second, third, other]) {
      expect(job.status).toBe("ready");
      const session = sessionStore.get(job.sessionId);
      if (!session) throw new Error("Expected a published playback session.");
      expect(await readFile(path.join(session.extractDir, session.firstFilePath))).toEqual(content);
    }
  } finally {
    await closeFixture({ queue, jobs, sessionStore }, [a, b]);
  }
}, 20_000);

async function closeFixture(
  {
    queue,
    jobs,
    sessionStore,
  }: Pick<ReturnType<typeof realQueue>, "queue" | "jobs" | "sessionStore">,
  origins: Awaited<ReturnType<typeof heldOrigin>>[],
) {
  await queue.stopSessionJobs();
  await Promise.all(origins.map((origin) => origin.close()));
  const owned = new Set([
    ...Array.from(jobs.values(), (job) => job.workspaceDir).filter(Boolean),
    ...Array.from(sessionStore.values(), (session) => session.workspaceDir),
  ]);
  await Promise.all([...owned].map((directory) => rm(directory, { recursive: true, force: true })));
}

it("preempts for a later eligible job past a saturated non-resumable host", async () => {
  const a = await heldOrigin("127.0.0.1", false);
  const b = await heldOrigin("localhost");
  const fixture = realQueue(3);
  const { queue, enqueue } = fixture;
  try {
    const a1 = enqueue(a.url("/one.txt"));
    const a2 = enqueue(a.url("/two.txt"));
    const b1 = enqueue(b.url("/one.txt"));
    const a3 = enqueue(a.url("/three.txt"));
    const b2 = enqueue(b.url("/two.txt"));
    await Promise.all([expectPartial(a1, false), expectPartial(a2, false), expectPartial(b1)]);
    expect(queue.getSchedulerState().activeCount).toBe(3);
    expect(a3.status).toBe("queued");
    expect(b2.status).toBe("queued");

    queue.reorderSessionJobs([a1.id, a2.id, a3.id, b2.id, b1.id]);
    await expectPartial(b2);
    expect(queue.getOrderedJobs().map(({ id }) => id)).toEqual([a1.id, a2.id, a3.id, b2.id, b1.id]);
    expect(b1.status).toBe("paused");
    expect(a1.status).toBe("downloading");
    expect(a2.status).toBe("downloading");
    expect(a3.status).toBe("queued");
    expect(a.starts.has("/three.txt")).toBe(false);

    b.release("/two.txt");
    await vi.waitFor(() => expect(b1.status).toBe("ready"), waitOptions);
    expect(b.starts.get("/one.txt")).toEqual([0, burst]);
  } finally {
    await closeFixture(fixture, [a, b]);
  }
}, 20_000);
