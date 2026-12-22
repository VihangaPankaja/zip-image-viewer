import { jobUpdateSchema } from "../../../shared/contracts.js";
import { rm } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import type { RetainedTorrentStore } from "../../repositories/retainedTorrents.js";
import { saveRetainedTorrent } from "../../repositories/retainedTorrents.js";
import {
  DEFAULT_DOWNLOAD_OPTIONS,
  DEFAULT_DOWNLOAD_SETTINGS,
  JOB_TTL_MS,
} from "../../config/runtimeConstants.js";
import type { SessionJob } from "../../domain/models.js";
import {
  normalizeDownloadOptions,
  normalizeDownloadSettings,
} from "../downloads/downloadOptions.js";
import { isTerminalJobStatus } from "../../infrastructure/runtime/runtimePrimitives.js";
import { detectSourceKind, type SourcePreference } from "../torrents/torrentSource.js";
import { assertHttpWorkspace } from "../../infrastructure/downloads/httpWorkspace.js";
import { archiveVolume } from "../../../shared/archiveVolumes.js";
import { httpVolumeSources, volumeUrlName } from "./httpArchiveVolumes.js";
import type { LocalImportInput } from "../../../shared/contracts.js";
import { cleanupIncompleteLocalSource } from "../../infrastructure/downloads/localUpload.js";

type LogEvent = (
  _level: "info" | "warn" | "error",
  _event: string,
  _details?: Record<string, unknown>,
) => void;

class JobManager {
  private readonly progressSavedAt = new WeakMap<SessionJob, number>();
  constructor(
    private readonly jobStore: Map<string, SessionJob>,
    private readonly logEvent: LogEvent,
    private readonly retained?: RetainedTorrentStore,
  ) {}

  private saveJob(job: SessionJob) {
    const error = saveRetainedTorrent(this.retained, job);
    if (error)
      this.logEvent("error", "torrent.persistence.failed", {
        jobId: job.id,
        error: error.message,
      });
  }

  createJob = (
    url: string,
    downloadOptions: unknown = DEFAULT_DOWNLOAD_OPTIONS,
    sourcePreference: SourcePreference = "auto",
    local?: LocalImportInput,
  ): SessionJob => {
    const defaults = normalizeDownloadSettings(DEFAULT_DOWNLOAD_SETTINGS);
    const now = Date.now();
    const job: SessionJob = {
      id: local?.id ?? crypto.randomUUID(),
      url,
      sourceKind: local ? "local" : detectSourceKind(url, sourcePreference),
      localSource: local ? { name: local.name, size: local.size, sha256: "" } : undefined,
      sourcePreference,
      status: "queued",
      torrentFiles: [],
      phase: "queued",
      downloadedBytes: 0,
      reportedSize: 0,
      percent: 0,
      extractedEntries: 0,
      totalEntries: 0,
      downloadSpeedBytesPerSec: 0,
      averageSpeedBytesPerSec: 0,
      etaSeconds: null,
      isStalled: false,
      stallDurationMs: 0,
      retryCount: 0,
      maxRetries: defaults.maxRetries,
      canResume: false,
      canPause: false,
      queuePosition: 0,
      pauseRequested: false,
      threadMode: defaults.threadMode,
      threadCount: defaults.threadCount,
      peerCount: 0,
      verifiedBytes: 0,
      uploadedBytes: 0,
      uploadSpeedBytesPerSec: 0,
      enableMultithread: defaults.enableMultithread,
      enableResume: defaults.enableResume,
      message: "Waiting to start",
      error: "",
      requiresConfirmation: false,
      sessionId: "",
      createdAt: now,
      updatedAt: now,
      transcodedEntries: 0,
      totalTranscodeEntries: 0,
      videoQuality: defaults.videoQuality,
      subscribers: new Set(),
      socketSubscribers: new Set(),
      workspaceDir: "",
      zipPath: "",
      extractDir: "",
      abortController: null,
      cleanupAt: 0,
      downloadOptions: normalizeDownloadOptions(downloadOptions),
    };
    if (job.sourceKind === "http" && archiveVolume(volumeUrlName(url))) {
      job.volumeSources = httpVolumeSources([url]);
      job.volumes = { names: job.volumeSources.map((source) => source.name), missing: [] };
    }
    this.jobStore.set(job.id, job);
    if (this.retained) {
      job.storageRoot = this.retained.directory;
      job.workspaceDir = path.join(this.retained.directory, job.id);
      this.saveJob(job);
    }
    return job;
  };

  createLocalJob = (input: LocalImportInput) =>
    this.createJob(`local:${input.id}`, undefined, "auto", input);

  sanitizeJob = (job: SessionJob) => {
    return {
      canRetry: !(job.originalExpired || job.cleanupToken || job.expiring),
      libraryName: job.library?.name,
      volumes: job.volumes,
      passwordProtected: job.passwordProtected,
      id: job.id,
      url: job.url,
      sourceKind: job.sourceKind,
      localFile: job.localSource
        ? {
            name: job.localSource.name,
            size: job.localSource.size,
            complete: !!job.localSource.sha256,
          }
        : undefined,
      retained: job.sourceKind === "torrent" || !!job.storageRoot,
      sourcePreference: job.sourcePreference,
      status: job.status,
      torrentFiles: job.torrentFiles,
      archive: job.archive,
      extraction: job.extraction,
      archiveFailure: job.status === "error" ? job.archiveFailure : undefined,
      phase: job.phase,
      downloadedBytes: job.downloadedBytes,
      reportedSize: job.reportedSize,
      percent: job.percent,
      extractedEntries: job.extractedEntries,
      totalEntries: job.totalEntries,
      downloadSpeedBytesPerSec: job.downloadSpeedBytesPerSec,
      averageSpeedBytesPerSec: job.averageSpeedBytesPerSec,
      etaSeconds: job.etaSeconds,
      isStalled: job.isStalled,
      stallDurationMs: job.stallDurationMs,
      retryCount: job.retryCount,
      maxRetries: job.maxRetries,
      canResume: job.canResume,
      canPause: job.canPause,
      queuePosition: job.queuePosition,
      threadMode: job.threadMode,
      threadCount: job.threadCount,
      peerCount: job.peerCount,
      verifiedBytes: job.verifiedBytes,
      uploadedBytes: job.uploadedBytes,
      uploadSpeedBytesPerSec: job.uploadSpeedBytesPerSec,
      enableMultithread: job.enableMultithread,
      enableResume: job.enableResume,
      message: job.message,
      error: job.error,
      requiresConfirmation: job.requiresConfirmation,
      sessionId: job.originalExpired && job.status === "error" ? "" : job.sessionId,
      transcodedEntries: job.transcodedEntries,
      totalTranscodeEntries: job.totalTranscodeEntries,
      videoQuality: job.videoQuality,
      downloadOptions: {
        ...job.downloadOptions,
        request: { ...job.downloadOptions.request, headers: {} },
      },
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  };

  closeJob = (job: SessionJob, status: SessionJob["status"]): void => {
    Object.assign(job, {
      status,
      updatedAt: Date.now(),
      cleanupAt: Date.now() + JOB_TTL_MS,
    });
    this.saveJob(job);
  };

  emitJob = (job: SessionJob, patch: Partial<SessionJob> = {}, event = "progress"): void => {
    Object.assign(job, patch, { updatedAt: Date.now() });
    if (this.retained) {
      const progress =
        job.status === "downloading" &&
        patch.downloadedBytes !== undefined &&
        patch.httpDownload === undefined;
      if (!progress || Date.now() - (this.progressSavedAt.get(job) ?? 0) >= 1_000) {
        this.saveJob(job);
        if (progress) this.progressSavedAt.set(job, Date.now());
      }
    }
    if (!job.subscribers.size && !job.socketSubscribers.size) return;
    const sanitized = this.sanitizeJob(job);
    const update = { type: event, job: sanitized };
    if (!jobUpdateSchema.safeParse(update).success) {
      for (const response of job.subscribers) response.end();
      for (const socket of job.socketSubscribers) socket.close(1011, "invalid-update");
      job.subscribers.clear();
      job.socketSubscribers.clear();
      return;
    }
    // Keep legacy progress fields that the current client no longer consumes.
    const socketPayload = JSON.stringify(update);
    for (const response of job.subscribers) {
      response.write(`event: ${event}\ndata: ${JSON.stringify(sanitized)}\n\n`);
      if (isTerminalJobStatus(job.status)) response.end();
    }
    for (const socket of job.socketSubscribers) {
      if (socket.readyState === 1) socket.send(socketPayload);
    }
    if (isTerminalJobStatus(job.status)) {
      job.subscribers.clear();
      job.socketSubscribers.clear();
    }
  };

  cleanupJob = async (jobId: string, reason = "cleanup"): Promise<void> => {
    const job = this.jobStore.get(jobId);
    if (!job) return;
    if ((job.sourceKind === "torrent" || job.storageRoot) && reason === "expired") {
      if (job.sourceKind === "local" && !job.localSource?.sha256 && !job.uploadOperation) {
        const operation = this.expireLocalUpload(job);
        job.uploadOperation = operation;
        try {
          await operation;
        } finally {
          job.uploadOperation = undefined;
        }
      }
      return;
    }
    if (job.uploadOperation) {
      job.abortController?.abort();
      await job.uploadOperation.catch(() => undefined);
    }
    for (const response of job.subscribers) response.end();
    for (const socket of job.socketSubscribers) socket.close(1000, "job-cleanup");
    job.subscribers.clear();
    job.socketSubscribers.clear();
    if ((job.sourceKind === "torrent" || job.storageRoot) && reason === "shutdown") {
      this.saveJob(job);
      return;
    }
    if (job.workspaceDir && !job.sessionId && reason !== "library-expired") {
      await assertHttpWorkspace(job);
      await rm(job.workspaceDir, { recursive: true, force: true });
    }
    this.jobStore.delete(jobId);
    this.retained?.remove(jobId);
    this.logEvent("info", "job.removed", { jobId, reason });
  };

  private async expireLocalUpload(job: SessionJob) {
    await cleanupIncompleteLocalSource(job);
    this.emitJob(job, {
      cleanupAt: 0,
      status: "cancelled",
      phase: "cancelled",
      message: "Upload expired. Choose or retry the local file.",
    });
  }
}

export function createJobManager(
  jobStore: Map<string, SessionJob>,
  logEvent: LogEvent,
  retained?: RetainedTorrentStore,
) {
  return new JobManager(jobStore, logEvent, retained);
}
