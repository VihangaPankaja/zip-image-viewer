import { libraryDigest, libraryFiles } from "../../server/infrastructure/files/libraryFiles.js";
import { restoreHttpDownloads } from "../../server/application/downloads/restoreHttpDownloads.js";
import { listExtractedEntries } from "../../server/infrastructure/archive/listExtractedEntries.js";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vite-plus/test";
import { createSession } from "../../server/application/jobs/processSessionJob.js";
import { createJobManager } from "../../server/application/jobs/jobManager.js";
import {
  createLibrarySweep,
  restoreLibrary,
} from "../../server/application/sessions/libraryRetention.js";
import { createRetainedTorrentStore } from "../../server/repositories/retainedTorrents.js";
import { createDerivedMediaCache } from "../../server/infrastructure/media/derivedMediaCache.js";
import type { SessionJob } from "../../server/domain/models.js";

it.each([
  "verify",
  "interrupted cleanup",
  "original retry",
  "error refresh",
  "partial volumes",
  "missing extraction",
  "source removal",
])("protects active owners and reconciles %s", async (scenario) => {
  const root = await mkdtemp(path.join(tmpdir(), "expiry-"));
  const store = createRetainedTorrentStore(root);
  try {
    const jobs = new Map<string, SessionJob>();
    const job = createJobManager(jobs, vi.fn(), store).createJob("https://example.com/test.txt");
    job.zipPath = path.join(job.workspaceDir, "source.txt");
    job.extractDir = path.join(job.workspaceDir, "extracted");
    await mkdir(job.extractDir, { recursive: true });
    const published = path.join(job.extractDir, "test.txt");
    await writeFile(job.zipPath, "safe");
    await writeFile(published, "safe");
    const session = createSession(job.workspaceDir, job.extractDir, "test.txt", [
      { relativePath: "test.txt", type: "file", size: 4, modifiedAt: 1 },
    ]);
    session.jobId = job.id;
    session.retained = true;
    job.sessionId = session.id;
    job.publishedDigest = await libraryDigest(
      job.extractDir,
      await listExtractedEntries(job.extractDir),
    );
    job.status = "ready";
    job.phase = "ready";
    job.library = { name: "My notes", pinned: false, expire: "original", expiresAt: 1 };
    job.httpDownload = {
      originalUrl: job.url,
      resolvedUrl: job.url,
      size: 4,
      validator: '"v1"',
      files: [
        {
          index: -1,
          start: 0,
          end: 3,
          bytes: 4,
          sha256: createHash("sha256").update("safe").digest("hex"),
        },
      ],
      completedSha256: createHash("sha256").update("safe").digest("hex"),
    };
    const sessions = new Map([[session.id, session]]);
    const cache = createDerivedMediaCache(sessions, new Map(), 0);
    const failure = vi.fn();
    const cleanupJob = vi.fn((id: string) => {
      store.remove(id);
      jobs.delete(id);
      return Promise.resolve();
    });
    const discardOriginals = vi.fn(libraryFiles.discardOriginals);
    const removeExtraction = vi.fn(libraryFiles.removeExtraction);
    const sweep = createLibrarySweep(
      {
        sessions,
        jobs,
        mediaActive: cache.mediaActive,
        clearMediaCache: cache.clear,
        save: store.save,
        removeFromQueue: vi.fn(),
        cleanupJob,
      },
      { ...libraryFiles, removeExtraction, discardOriginals },
      failure,
    );
    if (scenario === "missing extraction") {
      await rm(job.extractDir, { recursive: true });
      job.library.expire = "both";
      await sweep(true);
      expect(failure).toHaveBeenCalledOnce();
      expect(job.cleanupToken).toBeUndefined();
      expect(await readFile(job.zipPath, "utf8")).toBe("safe");
      return;
    }
    if (scenario === "partial volumes") {
      const folder = path.join(job.workspaceDir, "volumes");
      await mkdir(folder);
      const names = ["parts.7z.001", "parts.7z.002"];
      job.volumeSources = names.map((name) => ({
        url: "https://example.com/" + name,
        name,
        checkpoint: job.httpDownload,
      }));
      job.zipPath = path.join(folder, names[0]);
      for (const name of names) await writeFile(path.join(folder, name), "safe");
      discardOriginals.mockImplementationOnce(async (paths) => {
        await rm(paths[0]);
        throw new Error("Busy");
      });
      await sweep(true);
      expect(failure).toHaveBeenCalledOnce();
      expect(store.readHttp()[0].cleanupToken).toBeTruthy();
      jobs.clear();
      sessions.clear();
      await restoreHttpDownloads(store, jobs, vi.fn(), vi.fn());
      await sweep(true);
      expect(failure).toHaveBeenCalledOnce();
      expect(sessions.has(session.id)).toBe(true);
      await expect(readFile(path.join(folder, names[1]))).rejects.toMatchObject({ code: "ENOENT" });
      return;
    }
    if (scenario === "original retry") {
      discardOriginals.mockRejectedValueOnce(new Error("Busy"));
      await sweep(true);
      expect(store.readHttp()[0].library?.expiresAt).toBe(1);
      await writeFile(published, "evil");
      await sweep(true);
      expect(await readFile(job.zipPath, "utf8")).toBe("safe");
      await writeFile(published, "safe");
      await sweep(true);
      expect(store.readHttp()[0].library?.expiresAt).toBeNull();
      await expect(readFile(job.zipPath)).rejects.toMatchObject({ code: "ENOENT" });
      return;
    }
    if (scenario === "error refresh") {
      job.status = "error";
      session.lastAccessedAt = 0;
      session.archiveOperations = new Set([
        { controller: new AbortController(), done: Promise.resolve() },
      ]);
      await sweep();
      expect(await readFile(job.zipPath, "utf8")).toBe("safe");
      session.archiveOperations.clear();
      await sweep();
      expect(job.originalExpired).toBe(true);
      return;
    }
    if (scenario === "interrupted cleanup" || scenario === "source removal") {
      const nested = path.join(job.workspaceDir, ".nested-archives", "a".repeat(64));
      await mkdir(path.join(nested, "child"), { recursive: true });
      await writeFile(path.join(nested, "index.json"), "{}");
      await writeFile(path.join(nested, "child", "plain.txt"), "secret");
      const unrelated = path.join(job.workspaceDir, ".nested-archives", "other.txt");
      await writeFile(unrelated, "keep");
      job.library.expire = "both";
      job.status = "cancelled";
      if (scenario === "interrupted cleanup")
        removeExtraction.mockRejectedValueOnce(new Error("Busy"));
      else discardOriginals.mockRejectedValueOnce(new Error("Busy"));
      await sweep(true);
      expect(failure).toHaveBeenCalledOnce();
      expect(await readFile(job.zipPath, "utf8")).toBe("safe");
      expect(store.readHttp()[0].cleanupToken).toBeTruthy();
      jobs.clear();
      const process = vi.fn();
      await restoreHttpDownloads(store, jobs, process, vi.fn());
      expect(process).not.toHaveBeenCalled();
      await sweep(true);
      expect(failure).toHaveBeenCalledOnce();
      expect(store.readHttp()).toEqual([]);
      expect(await readFile(unrelated, "utf8")).toBe("keep");
      await expect(readFile(path.join(nested, "index.json"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      await expect(readFile(path.join(nested, "child", "plain.txt"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      await expect(readFile(job.zipPath)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(readFile(published)).rejects.toMatchObject({ code: "ENOENT" });
      return;
    }
    await sweep();
    session.lastAccessedAt = 0;
    const release = cache.protectSession(session.id);
    await sweep();
    release();
    session.archiveRefreshing = true;
    await sweep();
    session.archiveRefreshing = false;
    expect(failure).not.toHaveBeenCalled();
    expect(await readFile(job.zipPath, "utf8")).toBe("safe");
    const extra = path.join(job.extractDir, "unindexed.txt");
    await writeFile(extra, "other");
    await sweep();
    expect(failure).toHaveBeenCalledOnce();
    expect(await readFile(extra, "utf8")).toBe("other");
    await rm(extra);
    await writeFile(job.zipPath, "changed");
    await sweep();
    expect(await readFile(job.zipPath, "utf8")).toBe("changed");
    await writeFile(job.zipPath, "safe");
    await writeFile(published, "evil");
    await sweep();
    expect(await readFile(job.zipPath, "utf8")).toBe("safe");
    await writeFile(published, "safe");
    await sweep();
    expect(failure).toHaveBeenCalledTimes(3);
    await expect(readFile(job.zipPath)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(published, "utf8")).toBe("safe");
    sessions.clear();
    await writeFile(published, "evil");
    const restart = async () => {
      jobs.clear();
      sessions.clear();
      await restoreHttpDownloads(store, jobs, vi.fn(), vi.fn(), (item) =>
        restoreLibrary(item, sessions, libraryFiles),
      );
      return jobs.get(job.id);
    };
    expect(await restart()).toMatchObject({ status: "error", sessionId: session.id });
    expect(sessions.size).toBe(0);
    await writeFile(published, "safe");
    expect(await restart()).toMatchObject({ status: "ready", sessionId: session.id, error: "" });
    expect(store.readHttp()[0]).toMatchObject({ status: "ready", sessionId: session.id });
    expect(sessions.get(session.id)?.tree.name).toBe("My notes");
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});
