import { randomUUID } from "node:crypto";
import type { Session, SessionJob } from "../../domain/models.js";
import type { libraryFiles } from "../../infrastructure/files/libraryFiles.js";
import { createSession } from "../jobs/processSessionJob.js";

type LibraryFiles = typeof libraryFiles;

export async function restoreLibrary(
  job: SessionJob,
  sessions: Map<string, Session>,
  files: LibraryFiles,
) {
  if (
    !job.library ||
    job.passwordProtected ||
    !job.sessionId ||
    !["ready", "error"].includes(job.status) ||
    sessions.has(job.sessionId)
  )
    throw new Error("Invalid retained library.");
  const entries = await files.inspectLibrary(job);
  const session = createSession(job.workspaceDir, job.extractDir, job.library.name, entries);
  Object.assign(session, {
    id: job.sessionId,
    jobId: job.id,
    retained: true,
    pinned: job.library.pinned,
    archiveProcessingMs: job.archiveProcessingMs,
  });
  session.tree.name = job.library.name;
  Object.assign(job, {
    status: "ready",
    phase: "ready",
    error: "",
    message: "Retained library is ready to browse.",
  });
  sessions.set(session.id, session);
}

type Dependencies = {
  sessions: Map<string, Session>;
  jobs: Map<string, SessionJob>;
  save: (_job: SessionJob) => void;
  clearMediaCache: (_session: Session) => Promise<void>;
  mediaActive: (_session: Session) => boolean;
  removeFromQueue: (_id: string) => void;
  cleanupJob: (_id: string, _reason: string) => Promise<void>;
};

async function expire(
  job: SessionJob,
  session: Session | undefined,
  deps: Dependencies & { files: LibraryFiles },
) {
  const policy = job.library;
  if (
    !policy ||
    (session &&
      (job.workspaceDir !== session.workspaceDir ||
        session.extractDir !== job.extractDir ||
        session.jobId !== job.id)) ||
    !job.storageRoot ||
    job.sourceKind === "torrent"
  )
    return;
  const keepOriginal = policy.expire === "extracted" && !job.originalExpired;
  const files = job.originalExpired
    ? []
    : await deps.files.originalFiles(job, !!job.cleanupToken && !keepOriginal);
  if (!job.cleanupToken || policy.expire === "original") await deps.files.inspectLibrary(job);
  const library = { ...policy, expiresAt: null };
  if (policy.expire === "original") {
    await expireOriginal(job, session, deps, files, library);
    return;
  }
  if (!job.cleanupToken) {
    if (session) await deps.clearMediaCache(session);
    else await deps.files.removeDerivedFiles(job.workspaceDir);
    const intent = {
      cleanupToken: randomUUID(),
      status: "error" as const,
      phase: "error" as const,
      sessionId: "",
      message: "Library cleanup pending.",
      error: "Library cleanup pending.",
    };
    deps.save({ ...job, ...intent });
    Object.assign(job, intent);
    if (session) deps.sessions.delete(session.id);
  }
  await deps.files.removeNestedOutput(job);
  await deps.files.removeExtraction(job);
  if (keepOriginal) {
    const patch = {
      library,
      cleanupToken: undefined,
      publishedDigest: undefined,
      error: "",
      status: "cancelled" as const,
      phase: "cancelled" as const,
      sessionId: "",
      message: "Extracted files expired. Retry to rebuild from the retained original.",
    };
    deps.save({ ...job, ...patch });
    Object.assign(job, patch);
    return;
  }
  await deps.files.discardOriginals(files);
  await deps.files.removeEmptyWorkspace(job);
  deps.removeFromQueue(job.id);
  await deps.cleanupJob(job.id, "library-expired");
}

export function createLibrarySweep(
  deps: Dependencies,
  files: LibraryFiles,
  onError: (_id: string, _error: unknown) => void,
) {
  return (startup = false) => expireLibraries({ ...deps, files }, onError, startup);
}
async function expireLibraries(
  deps: Dependencies & { files: LibraryFiles },
  onError: (_id: string, _error: unknown) => void,
  startup = false,
) {
  const now = Date.now();
  for (const job of deps.jobs.values()) {
    const policy = job.library;
    if (
      !policy?.expiresAt ||
      policy.expiresAt > now ||
      policy.pinned ||
      job.expiring ||
      !job.publishedDigest ||
      !["ready", "awaiting_password", "cancelled", "error"].includes(job.status) ||
      job.uploadOperation
    )
      continue;
    const session = deps.sessions.get(job.sessionId);
    if (
      session &&
      (!session.retained ||
        session.pinned ||
        deps.mediaActive(session) ||
        session.archiveRefreshing ||
        session.archiveOperations?.size ||
        (!startup && now - session.lastAccessedAt < 30_000) ||
        [...deps.sessions.values()].some((s) => s.parentSessionId === session.id))
    )
      continue;
    job.expiring = true;
    if (session) session.expiring = true;
    try {
      await expire(job, session, deps);
    } catch (error) {
      onError(job.id, error);
    } finally {
      job.expiring = false;
      if (session) session.expiring = false;
    }
  }
}

async function expireOriginal(
  job: SessionJob,
  session: Session | undefined,
  deps: Dependencies & { files: LibraryFiles },
  files: string[],
  library: NonNullable<SessionJob["library"]>,
) {
  if (job.passwordProtected) throw new Error("Encrypted libraries require their source.");
  if (!job.cleanupToken) {
    const cleanupToken = randomUUID();
    deps.save({ ...job, cleanupToken });
    job.cleanupToken = cleanupToken;
  }
  await deps.files.discardOriginals(files);
  const patch = {
    library,
    cleanupToken: undefined,
    originalExpired: true,
    archive: undefined,
    zipSelection: undefined,
    sessionId: job.sessionId || randomUUID(),
    status: "ready" as const,
    phase: "ready" as const,
    error: "",
  };
  deps.save({ ...job, ...patch });
  Object.assign(job, patch);
  if (!session) await restoreLibrary(job, deps.sessions, deps.files);
}
