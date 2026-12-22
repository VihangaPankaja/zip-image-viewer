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

it("defers expiry for active owners and rejects replaced or unindexed files", async () => {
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
    const sweep = createLibrarySweep(
      {
        sessions,
        jobs,
        mediaActive: cache.mediaActive,
        clearMediaCache: cache.clear,
        save: store.save,
        removeFromQueue: vi.fn(),
        cleanupJob: vi.fn(),
      },
      libraryFiles,
      failure,
    );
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
