import { lstat, rm } from "node:fs/promises";
import path from "node:path";
import type { SessionJob } from "../../domain/models.js";
import { restoreExtractionCancellation } from "../jobs/extractionProgress.js";
import type { RetainedTorrentStore } from "../../repositories/retainedTorrents.js";
import { saveRetainedTorrent } from "../../repositories/retainedTorrents.js";
import { normalizeDownloadOptions } from "./downloadOptions.js";
import { assertResourceSize } from "../../infrastructure/runtime/resourceLimits.js";
import {
  hashDownloadFile,
  reconcileHttpFiles,
} from "../../infrastructure/downloads/httpCheckpoint.js";
import {
  assertHttpWorkspace,
  httpSourcePath,
} from "../../infrastructure/downloads/httpWorkspace.js";
import {
  cleanupIncompleteLocalSource,
  verifyLocalSource,
} from "../../infrastructure/downloads/localUpload.js";

async function verifyHttpVolumes(job: SessionJob) {
  let complete = true;
  let downloaded = 0;
  for (const source of job.volumeSources ?? []) {
    const filename = path.join(job.workspaceDir, "volumes", source.name);
    const info = await lstat(filename).catch(() => null);
    if (
      info?.isFile() &&
      source.checkpoint?.completedSha256 &&
      (await hashDownloadFile(filename)) === source.checkpoint.completedSha256
    )
      downloaded += info.size;
    else {
      complete = false;
      if (source.checkpoint) {
        source.checkpoint.completedSha256 = "";
        downloaded += await reconcileHttpFiles(filename, source.checkpoint);
      }
    }
    assertResourceSize(downloaded);
    await rm(`${filename}.assembling`, { force: true });
  }
  job.downloadedBytes = downloaded;
  return complete;
}

async function restoreVolumeJob(
  job: SessionJob,
  processJob: (_job: SessionJob, _confirmed: boolean) => Promise<void>,
) {
  const complete = await verifyHttpVolumes(job);
  if (complete && !["paused", "cancelled", "error", "awaiting_confirmation"].includes(job.status))
    await processJob(job, !!job.oversizeConfirmed);
  else {
    job.sessionId = "";
    if (!["cancelled", "error", "awaiting_confirmation"].includes(job.status))
      Object.assign(job, {
        status: "paused",
        phase: "paused",
        canResume: true,
        percent: null,
        message: "Restored archive volumes. Resume to verify and fetch missing bytes.",
      });
  }
}

async function restoreLocalJob(
  job: SessionJob,
  processJob: (_job: SessionJob, _confirmed: boolean) => Promise<void>,
  restorePublished: (_job: SessionJob) => Promise<void>,
) {
  if (!job.localSource?.sha256) {
    await cleanupIncompleteLocalSource(job);
    Object.assign(job, {
      status: "cancelled",
      phase: "cancelled",
      sessionId: "",
      downloadedBytes: 0,
      percent: null,
      message: "Upload was interrupted. Choose the local file again to finish importing.",
      cleanupAt: Date.now() + 15 * 60_000,
    });
  } else {
    await verifyLocalSource(job);
    if (job.status === "cancelled" || job.status === "error") {
      if (!job.passwordProtected && job.sessionId && job.zipSelection?.extractedIds.length)
        await restorePublished(job);
      else job.sessionId = "";
    } else await processJob(job, true);
  }
}

function missingLibrary(): never {
  throw new Error("Cannot restore a library without its original.");
}
export async function restoreHttpDownloads(
  store: RetainedTorrentStore,
  jobs: Map<string, SessionJob>,
  processJob: (_job: SessionJob, _confirmed: boolean) => Promise<void>,
  restorePublished: (_job: SessionJob) => Promise<void>,
  restoreLibrary: (_job: SessionJob) => Promise<void> = missingLibrary,
) {
  for (const snapshot of store.readHttp()) {
    const job = hydrateHttpJob(snapshot, store.directory);
    jobs.set(job.id, job);
    try {
      await assertHttpWorkspace(job);
      if (job.cleanupToken) continue;
      if (job.originalExpired) {
        await restoreLibrary(job);
        if (snapshot.status === "error") saveRetainedTorrent(store, job);
        continue;
      }
      await restoreExtractionCancellation(job);
      if (job.sourceKind === "local") {
        await restoreLocalJob(job, processJob, restorePublished);
        saveRetainedTorrent(store, job);
        continue;
      }
      if (job.volumeSources) {
        await restoreVolumeJob(job, processJob);
        saveRetainedTorrent(store, job);
        continue;
      }
      const source = await lstat(job.zipPath).catch(() => null);
      const complete =
        source?.isFile() &&
        job.httpDownload?.completedSha256 &&
        (await hashDownloadFile(job.zipPath)) === job.httpDownload.completedSha256;
      if (
        complete &&
        !job.requiresConfirmation &&
        !["paused", "cancelled", "error"].includes(job.status)
      ) {
        await processJob(job, !!job.oversizeConfirmed);
      } else {
        if (complete && source) {
          job.downloadedBytes = source.size;
        } else if (job.httpDownload) {
          job.httpDownload.completedSha256 = "";
          job.downloadedBytes = await reconcileHttpFiles(job.zipPath, job.httpDownload);
        } else job.downloadedBytes = 0;
        await rm(`${job.zipPath}.assembling`, { force: true });
        if (
          complete &&
          !job.passwordProtected &&
          job.sessionId &&
          job.zipSelection?.extractedIds.length
        )
          await restorePublished(job);
        else job.sessionId = "";
        if (
          !["awaiting_confirmation", "awaiting_selection", "cancelled", "error"].includes(
            job.status,
          )
        )
          Object.assign(job, {
            status: "paused",
            phase: "paused",
            canResume: true,
            percent: null,
            message: "Restored download. Resume to verify the source and fetch missing bytes.",
          });
      }
    } catch (error) {
      reportRestoreFailure(job, error);
    }
    saveRetainedTorrent(store, job);
  }
}

function hydrateHttpJob(
  snapshot: ReturnType<RetainedTorrentStore["readHttp"]>[number],
  directory: string,
): SessionJob {
  const workspaceDir = path.join(directory, snapshot.id);
  const job: SessionJob = {
    ...snapshot,
    downloadOptions: normalizeDownloadOptions(snapshot.downloadOptions),
    storageRoot: directory,
    workspaceDir,
    zipPath: "",
    extractDir: path.join(workspaceDir, "extracted"),
    abortController: null,
    pauseRequested: false,
    cleanupAt: 0,
    subscribers: new Set(),
    socketSubscribers: new Set(),
    extractedEntries: 0,
    totalEntries: 0,
    transcodedEntries: 0,
    totalTranscodeEntries: 0,
    isStalled: false,
    stallDurationMs: 0,
    videoQuality: "720p",
    enableResume: true,
    enableMultithread: true,
    canPause: false,
    downloadSpeedBytesPerSec: 0,
    averageSpeedBytesPerSec: 0,
    etaSeconds: null,
  };
  job.zipPath = httpSourcePath(job);
  if (!job.requiresConfirmation || !job.reportedSize)
    job.reportedSize = job.httpDownload?.size || job.reportedSize;
  return job;
}

function reportRestoreFailure(job: SessionJob, error: unknown) {
  Object.assign(job, {
    status: "error",
    phase: "error",
    canResume: false,
    error: error instanceof Error ? error.message : "Could not restore HTTP download.",
    message: job.originalExpired
      ? "Restore the extracted files from backup and restart to verify this library."
      : "Stored HTTP download could not be verified.",
    sessionId: job.originalExpired ? job.sessionId : "",
  });
}
