import { implement, ORPCError } from "@orpc/server";
import {
  serverContract,
  type CreateSessionInput,
  type EnqueueSessionsInput,
  type Job,
  type SchedulerSettings,
  type TorrentLimits,
  type TorrentPriority,
  type SessionSummary,
  type VideoQualities,
  type VideoQualitiesInput,
  type LibraryPolicy,
  type SessionStorage,
  type ArchiveManifest,
  type PageDiscovery,
  type DiscoveredFileSizes,
  type PageCrawl,
} from "../../shared/contracts.js";

import { ApplicationError } from "../domain/models.js";

export type ServerRpcDependencies = {
  supplyVolumes: (_id: string, _urls: string[]) => Job;
  submitArchivePassword: (_id: string, _password: string) => Job;
  discoverPage: (_url: string, _signal?: AbortSignal) => Promise<PageDiscovery>;
  discoverSizes: (_urls: readonly string[], _signal?: AbortSignal) => Promise<DiscoveredFileSizes>;
  discoverLinkedPages: (
    _url: string,
    _maxDepth: number,
    _signal?: AbortSignal,
  ) => Promise<PageCrawl>;
  nestedArchives?: {
    inspect: (_id: string, _path: string, _password?: string) => Promise<ArchiveManifest>;
    open: (
      _id: string,
      _path: string,
      _fingerprint: string,
      _fileIds: string[],
      _password?: string,
    ) => Promise<{ id: string }>;
    cancel: (_id: string, _path: string) => Promise<void>;
  };
  archives: {
    get: (_id: string) => Promise<ArchiveManifest>;
    select: (_id: string, _fingerprint: string, _fileIds: string[]) => Promise<Job>;
  };
  storage: {
    save: (_id: string, _policy: LibraryPolicy, _expected?: LibraryPolicy) => void;
    get: (_id: string) => Promise<SessionStorage>;
    clear: (_id: string) => Promise<void>;
    pin: (_id: string, _pinned: boolean) => void;
  };
  videoQualities: (_input: VideoQualitiesInput) => Promise<VideoQualities>;
  listJobs: () => readonly Job[];
  listSessions: () => readonly SessionSummary[];
  createJob: (_input: CreateSessionInput) => Job | Promise<Job>;
  enqueueJobs: (_input: EnqueueSessionsInput) => Job[] | Promise<Job[]>;
  getSession: (_id: string) => SessionSummary | undefined;
  cancelJob: (_id: string) => Job | Promise<Job>;
  confirmJob: (_id: string) => Job | Promise<Job>;
  selectFiles: (_id: string, _fileIds: string[]) => Job | Promise<Job>;
  setFilePriority: (_id: string, _fileId: string, _priority: TorrentPriority) => Job | Promise<Job>;
  retryJob: (_id: string, _expectedFailureAt?: number) => Job | Promise<Job>;
  pauseJob: (_id: string) => Job | Promise<Job>;
  resumeJob: (_id: string) => Job | Promise<Job>;
  removeJob: (_id: string) => void | Promise<void>;
  reorderJobs: (_jobIds: readonly string[]) => Job[] | Promise<Job[]>;
  getSchedulerSettings: () => SchedulerSettings;
  updateSchedulerSettings: (_maxConcurrent: number) => SchedulerSettings;
  getTorrentLimits: () => TorrentLimits;
  updateTorrentLimits: (_limits: TorrentLimits) => TorrentLimits;
  removeSession: (_id: string) => void | Promise<void>;
};

export function createServerRpcRouter(deps: ServerRpcDependencies) {
  const contract = implement(serverContract);
  return contract.router({
    discovery: createDiscoveryRouter(deps),
    nestedArchives: createNestedRouter(deps),
    archives: {
      get: contract.archives.get.handler(({ input }) =>
        applicationResult(() => deps.archives.get(input.id)),
      ),
      select: contract.archives.select.handler(({ input }) =>
        applicationResult(() => deps.archives.select(input.id, input.fingerprint, input.fileIds)),
      ),
    },
    storage: createStorageRouter(deps.storage),
    video: {
      qualities: contract.video.qualities.handler(({ input }) =>
        applicationResult(() => deps.videoQualities(input)),
      ),
    },
    sessions: {
      create: contract.sessions.create.handler(({ input }) =>
        applicationResult(() => deps.createJob(input)),
      ),
      get: contract.sessions.get.handler(({ input }) => {
        const session = deps.getSession(input.id);
        if (!session) throw new Error("Session not found.");
        return session;
      }),
      list: contract.sessions.list.handler(() => ({
        items: [...deps.listSessions()],
      })),
      remove: contract.sessions.remove.handler(({ input }) =>
        applicationResult(() => deps.removeSession(input.id)),
      ),
    },
    jobs: createJobsRouter(deps),
    scheduler: {
      get: contract.scheduler.get.handler(() => deps.getSchedulerSettings()),
      update: contract.scheduler.update.handler(({ input }) =>
        deps.updateSchedulerSettings(input.maxConcurrent),
      ),
    },
    torrentLimits: {
      get: contract.torrentLimits.get.handler(() => deps.getTorrentLimits()),
      update: contract.torrentLimits.update.handler(({ input }) => deps.updateTorrentLimits(input)),
    },
  });
}

function createJobsRouter(deps: ServerRpcDependencies) {
  const contract = implement(serverContract.jobs);
  return contract.router({
    volumes: contract.volumes.handler(({ input }) =>
      applicationResult(() => deps.supplyVolumes(input.id, input.urls)),
    ),
    password: contract.password.handler(({ input }) =>
      applicationResult(() => deps.submitArchivePassword(input.id, input.password)),
    ),
    list: contract.list.handler(() => ({ items: [...deps.listJobs()] })),
    enqueue: contract.enqueue.handler(({ input }) =>
      applicationResult(async () => ({ items: await deps.enqueueJobs(input) })),
    ),
    cancel: contract.cancel.handler(({ input }) => deps.cancelJob(input.id)),
    confirm: contract.confirm.handler(({ input }) => deps.confirmJob(input.id)),
    selectFiles: contract.selectFiles.handler(({ input }) =>
      deps.selectFiles(input.id, input.fileIds),
    ),
    setFilePriority: contract.setFilePriority.handler(({ input }) =>
      deps.setFilePriority(input.id, input.fileId, input.priority),
    ),
    retry: contract.retry.handler(({ input }) =>
      applicationResult(() => deps.retryJob(input.id, input.expectedFailureAt)),
    ),
    pause: contract.pause.handler(({ input }) => applicationResult(() => deps.pauseJob(input.id))),
    resume: contract.resume.handler(({ input }) =>
      applicationResult(() => deps.resumeJob(input.id)),
    ),
    remove: contract.remove.handler(({ input }) =>
      applicationResult(() => deps.removeJob(input.id)),
    ),
    reorder: contract.reorder.handler(({ input, errors }) =>
      applicationResult(
        () => deps.reorderJobs(input.jobIds),
        () => errors.CONFLICT(),
      ),
    ),
  });
}

function createDiscoveryRouter(
  deps: Pick<ServerRpcDependencies, "discoverPage" | "discoverLinkedPages" | "discoverSizes">,
) {
  const contract = implement(serverContract.discovery);
  return contract.router({
    inspect: contract.inspect.handler(({ input, signal }) =>
      applicationResult(() => deps.discoverPage(input.url, signal)),
    ),
    sizes: contract.sizes.handler(({ input, signal }) =>
      applicationResult(() => deps.discoverSizes(input.urls, signal)),
    ),
    crawl: contract.crawl.handler(({ input, signal }) =>
      applicationResult(() => deps.discoverLinkedPages(input.url, input.maxDepth, signal)),
    ),
  });
}

function nestedArchives(deps: ServerRpcDependencies) {
  if (!deps.nestedArchives)
    throw new ApplicationError("NOT_FOUND", "Nested archives are unavailable.", 404);
  return deps.nestedArchives;
}

function createStorageRouter(deps: ServerRpcDependencies["storage"]) {
  const contract = implement(serverContract.storage);
  return contract.router({
    get: contract.get.handler(({ input }) => applicationResult(() => deps.get(input.id))),
    save: contract.save.handler(({ input }) =>
      applicationResult(() => deps.save(input.id, input.policy, input.expected)),
    ),
    clear: contract.clear.handler(({ input }) => applicationResult(() => deps.clear(input.id))),
    pin: contract.pin.handler(({ input }) =>
      applicationResult(() => deps.pin(input.id, input.pinned)),
    ),
  });
}

async function applicationResult<Result>(
  operation: () => Result | Promise<Result>,
  conflict?: () => Error,
): Promise<Result> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "DOWNLOAD_FATAL")
      throw new ORPCError("INVALID_INPUT", { status: 400, message: error.message });
    if (error instanceof ApplicationError && error.code === "CONFLICT" && conflict)
      throw conflict();
    if (error instanceof ApplicationError)
      throw new ORPCError(error.code, {
        status: error.status,
        message: error.message,
      });
    throw error;
  }
}

function createNestedRouter(deps: ServerRpcDependencies) {
  const contract = implement(serverContract);
  return {
    inspect: contract.nestedArchives.inspect.handler(({ input }) =>
      applicationResult(() => nestedArchives(deps).inspect(input.id, input.path, input.password)),
    ),
    open: contract.nestedArchives.open.handler(({ input }) =>
      applicationResult(() =>
        nestedArchives(deps).open(
          input.id,
          input.path,
          input.fingerprint,
          input.fileIds,
          input.password,
        ),
      ),
    ),
    cancel: contract.nestedArchives.cancel.handler(({ input }) =>
      applicationResult(() => nestedArchives(deps).cancel(input.id, input.path)),
    ),
  };
}
