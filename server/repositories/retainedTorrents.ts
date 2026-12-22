import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  libraryPolicySchema,
  jobSchema,
  httpDownloadStateSchema,
  zipSelectionSchema,
  archiveVolumeSourcesSchema,
  localSourceSchema,
} from "../../shared/contracts.js";
import { z } from "zod";
import { sanitizeEntryPath } from "../infrastructure/runtime/runtimePrimitives.js";
import type { SessionJob } from "../domain/models.js";

const retainedHttpJobSchema = jobSchema.extend({
  library: libraryPolicySchema.optional(),
  cleanupToken: z.uuid().optional(),
  originalExpired: z.boolean().optional(),
  publishedDigest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  localSource: localSourceSchema.optional(),
  volumeSources: archiveVolumeSourcesSchema.optional(),
  downloadOptions: z.unknown(),
  httpDownload: httpDownloadStateSchema.optional(),
  oversizeConfirmed: z.boolean().default(false),
  zipSelection: zipSelectionSchema.optional(),
});

export function createRetainedTorrentStore(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = path.join(directory, "torrents.sqlite");
  const database = new DatabaseSync(filename);
  chmodSync(filename, 0o600);
  database.exec(`
    CREATE TABLE IF NOT EXISTS http_downloads (id TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS torrents (
      id TEXT PRIMARY KEY, snapshot TEXT NOT NULL, metadata BLOB
    );
  `);

  const saveHttp = database.prepare(
    "INSERT INTO http_downloads VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET snapshot = excluded.snapshot",
  );
  const save = database.prepare(
    "INSERT INTO torrents VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET snapshot = excluded.snapshot, metadata = excluded.metadata",
  );
  const remove = database.prepare("DELETE FROM torrents WHERE id = ?");
  return {
    directory,
    save: (job: SessionJob) => {
      const snapshot = retainedSnapshot(job);
      database.exec("BEGIN IMMEDIATE");
      try {
        if (job.sourceKind !== "torrent") saveHttp.run(job.id, JSON.stringify(snapshot));
        else save.run(job.id, JSON.stringify(snapshot), job.torrentMetadata ?? null);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    read() {
      return database
        .prepare("SELECT snapshot, metadata FROM torrents ORDER BY rowid")
        .all()
        .map((row) => ({
          job: jobSchema
            .extend({
              downloadOptions: z.unknown(),
              torrentArchivePath: z.string().transform(sanitizeEntryPath).optional(),
              zipSelection: zipSelectionSchema.optional(),
            })
            .parse(JSON.parse(String(row.snapshot))),
          metadata: row.metadata instanceof Uint8Array ? row.metadata : undefined,
        }))
        .sort((left, right) => left.job.queuePosition - right.job.queuePosition);
    },
    readHttp() {
      return database
        .prepare("SELECT snapshot FROM http_downloads ORDER BY rowid")
        .all()
        .map((row) => retainedHttpJobSchema.parse(JSON.parse(String(row.snapshot))))
        .sort((left, right) => left.queuePosition - right.queuePosition);
    },
    remove(id: string) {
      remove.run(id);
      database.prepare("DELETE FROM http_downloads WHERE id = ?").run(id);
    },
    close() {
      database.close();
    },
  };
}

export type RetainedTorrentStore = ReturnType<typeof createRetainedTorrentStore>;

export function saveRetainedTorrent(store: RetainedTorrentStore | undefined, job: SessionJob) {
  try {
    store?.save(job);
  } catch (error) {
    const failure = new Error(
      `Could not save retained ${job.sourceKind === "torrent" ? "torrent" : "HTTP download"} state: ${error instanceof Error ? error.message : String(error)}`,
    );
    failure.name = "RetainedTorrentStorageError";
    Object.assign(job, {
      status: "error",
      phase: "error",
      error: failure.message,
      message: failure.message,
      canPause: false,
      canResume: false,
      downloadSpeedBytesPerSec: 0,
    });
    job.abortController?.abort(failure);
    return failure;
  }
}

function retainedSnapshot(job: SessionJob) {
  return {
    library: job.library,
    publishedDigest: job.publishedDigest,
    originalExpired: job.originalExpired,
    cleanupToken: job.cleanupToken,
    volumeSources: job.volumeSources,
    localSource: job.localSource,
    ...jobSchema.parse(job),
    downloadOptions: job.downloadOptions,
    torrentArchivePath: job.torrentArchivePath,
    httpDownload: job.httpDownload ? httpDownloadStateSchema.parse(job.httpDownload) : undefined,
    oversizeConfirmed: job.oversizeConfirmed ?? false,
    zipSelection: job.zipSelection,
  };
}
