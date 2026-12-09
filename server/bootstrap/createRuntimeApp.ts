import type { Session, SessionJob } from "../domain/models.js";
import { ApplicationError } from "../domain/models.js";
import { isTerminalJobStatus } from "../infrastructure/runtime/runtimePrimitives.js";
import { createApp } from "./createApp.js";
import type {
  Job,
  VideoQualities,
  VideoQualitiesInput,
  TorrentLimits,
  TorrentPriority,
} from "../../shared/contracts.js";
import type { ServerRpcDependencies } from "../rpc/serverRouter.js";
import { getArchiveManifest } from "../application/jobs/archiveSelection.js";
import { discoverPage } from "../application/discovery/discoverPage.js";
import {
  groupHttpArchiveDownloads,
  httpVolumeSources,
  supplyHttpVolumes,
} from "../application/jobs/httpArchiveVolumes.js";

type Dependencies = {
  submitArchivePassword: (_id: string, _password: string) => SessionJob;
  nestedArchives?: ServerRpcDependencies["nestedArchives"];
  storage: ServerRpcDependencies["storage"];
  videoQualities: (_input: VideoQualitiesInput) => Promise<VideoQualities>;
  metrics: { getSessionCount: () => number; getJobCount: () => number };
  distDir: string;
  jobs: Map<string, SessionJob>;
  sessions: Map<string, Session>;
  sanitizeJob: (_job: SessionJob) => Job;
  createJob: (
    _url: string,
    _options: unknown,
    _sourcePreference?: "auto" | "http" | "torrent",
  ) => SessionJob;
  enqueueJob: (_job: SessionJob, _confirmOversize: boolean) => void;
  confirmJob: (_id: string) => SessionJob;
  selectTorrentFiles: (_id: string, _fileIds: string[]) => SessionJob;
  selectArchiveFiles: (
    _id: string,
    _fingerprint: string,
    _fileIds: string[],
  ) => Promise<SessionJob>;
  setTorrentFilePriority: (_id: string, _fileId: string, _priority: TorrentPriority) => SessionJob;
  listOrderedJobs: () => readonly SessionJob[];
  pauseJob: (_id: string) => Promise<SessionJob>;
  resumeJob: (_id: string) => SessionJob;
  cancelJob: (_job: SessionJob) => SessionJob;
  retryJob: (_job: SessionJob) => SessionJob;
  removeJob: (_id: string) => Promise<void>;
  reorderJobs: (_ids: readonly string[]) => void;
  getSchedulerSettings: () => { activeCount: number; maxConcurrent: number };
  updateSchedulerSettings: (_value: number) => void;
  getTorrentLimits: () => TorrentLimits;
  updateTorrentLimits: (_limits: TorrentLimits) => TorrentLimits;
  removeSession: (_id: string, _reason: string) => Promise<void>;
};

function summarizeSession(session: Session) {
  return {
    id: session.id,
    jobId: session.jobId,
    firstFilePath: session.firstFilePath,
    fileCount: session.stats.fileCount,
    lastAccessedAt: session.lastAccessedAt,
  };
}

function getSessionSummary(sessions: Map<string, Session>, id: string) {
  const session = sessions.get(id);
  return session ? summarizeSession(session) : undefined;
}

function retryRuntimeJob(deps: Dependencies, id: string, expectedFailureAt?: number) {
  const previous = deps.jobs.get(id);
  if (!previous) throw new ApplicationError("NOT_FOUND", "Job not found.", 404);
  if (
    expectedFailureAt !== undefined &&
    (previous.status !== "error" ||
      previous.sourceKind !== "http" ||
      !previous.storageRoot ||
      previous.updatedAt !== expectedFailureAt)
  ) {
    throw new ApplicationError(
      "CONFLICT",
      "The failed HTTP download changed. Review the current queue before retrying.",
      409,
    );
  }
  if (previous.status !== "error" && previous.status !== "cancelled") {
    throw new ApplicationError("CONFLICT", "Only failed or cancelled jobs can be retried.", 409);
  }
  return deps.sanitizeJob(deps.retryJob(previous));
}

export function createRuntimeApp(deps: Dependencies) {
  const listJobs = () => deps.listOrderedJobs().map(deps.sanitizeJob);
  const listSessions = () =>
    [...deps.sessions.values()].filter((session) => !session.parentSessionId).map(summarizeSession);
  return createApp({
    ...deps.metrics,
    distDir: deps.distDir,
    listJobs,
    listSessions,
    rpc: {
      supplyVolumes: (id, urls) => {
        const job = deps.jobs.get(id);
        if (!job) throw new ApplicationError("NOT_FOUND", "Job not found.", 404);
        supplyHttpVolumes(job, urls);
        deps.enqueueJob(job, !!job.oversizeConfirmed);
        return deps.sanitizeJob(job);
      },
      submitArchivePassword: (id, password) =>
        deps.sanitizeJob(deps.submitArchivePassword(id, password)),
      discoverPage,
      nestedArchives: deps.nestedArchives,
      archives: archiveActions(deps),
      storage: deps.storage,
      videoQualities: deps.videoQualities,
      listJobs,
      listSessions,
      createJob: (input) => {
        const job = deps.createJob(input.url, input.downloadOptions ?? input.downloadSettings);
        deps.enqueueJob(job, input.confirmOversize);
        return deps.sanitizeJob(job);
      },
      enqueueJobs: enqueueArchiveJobs(deps),
      getSession: (id) => getSessionSummary(deps.sessions, id),
      removeSession: (id) => deps.removeSession(id, "rpc"),
      cancelJob: (id) => {
        const job = deps.jobs.get(id);
        if (!job) throw new ApplicationError("NOT_FOUND", "Job not found.", 404);
        if (isTerminalJobStatus(job.status)) {
          throw new ApplicationError("CONFLICT", "Job is already complete.", 409);
        }
        return deps.sanitizeJob(deps.cancelJob(job));
      },
      confirmJob: (id) => deps.sanitizeJob(deps.confirmJob(id)),
      selectFiles: (id, fileIds) => deps.sanitizeJob(deps.selectTorrentFiles(id, fileIds)),
      setFilePriority: (id, fileId, priority) =>
        deps.sanitizeJob(deps.setTorrentFilePriority(id, fileId, priority)),
      retryJob: (id, expectedFailureAt) => retryRuntimeJob(deps, id, expectedFailureAt),
      pauseJob: async (id) => deps.sanitizeJob(await deps.pauseJob(id)),
      resumeJob: (id) => deps.sanitizeJob(deps.resumeJob(id)),
      removeJob: deps.removeJob,
      reorderJobs: (ids) => {
        deps.reorderJobs(ids);
        return listJobs();
      },
      getSchedulerSettings: deps.getSchedulerSettings,
      updateSchedulerSettings: (maxConcurrent) => {
        deps.updateSchedulerSettings(maxConcurrent);
        return deps.getSchedulerSettings();
      },
      getTorrentLimits: deps.getTorrentLimits,
      updateTorrentLimits: deps.updateTorrentLimits,
    },
  });
}

function archiveActions(deps: Dependencies): ServerRpcDependencies["archives"] {
  return {
    get: (id) => {
      const job = deps.jobs.get(id);
      if (!job) throw new ApplicationError("NOT_FOUND", "Job not found.", 404);
      return getArchiveManifest(job);
    },
    select: async (id, fingerprint, fileIds) => {
      return deps.sanitizeJob(await deps.selectArchiveFiles(id, fingerprint, fileIds));
    },
  };
}

function enqueueArchiveJobs(deps: Dependencies): ServerRpcDependencies["enqueueJobs"] {
  return (input) =>
    groupHttpArchiveDownloads(input.items).map((group) => {
      const { url, downloadOptions, sourcePreference } = group[0];
      const job = deps.createJob(url, downloadOptions, sourcePreference);
      if (job.volumeSources) {
        job.volumeSources = httpVolumeSources(group.map((item) => item.url));
        job.volumes = { names: job.volumeSources.map((source) => source.name), missing: [] };
      }
      deps.enqueueJob(job, input.confirmOversize);
      return deps.sanitizeJob(job);
    });
}
