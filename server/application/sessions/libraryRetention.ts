import { removeDerivedFiles } from "../../infrastructure/media/derivedMediaCache.js";
import path from "node:path";
import { rm } from "node:fs/promises";
import type { Session, SessionJob } from "../../domain/models.js";
import {
  discardOriginals,
  inspectLibrary,
  originalFiles,
  removeEmptyDirectory,
} from "./libraryFiles.js";
import { createSession } from "../jobs/processSessionJob.js";

export async function restoreLibrary(job: SessionJob, sessions: Map<string, Session>) {
  if (
    !job.library ||
    job.passwordProtected ||
    !job.sessionId ||
    job.status !== "ready" ||
    sessions.has(job.sessionId)
  )
    throw new Error("Invalid retained library.");
  const entries = await inspectLibrary(job);
  // A crash can leave sources after committing the verified library snapshot.
  if (!job.library.pinned) await discardOriginals(await originalFiles(job, true));
  const session = createSession(job.workspaceDir, job.extractDir, job.library.name, entries);
  Object.assign(session, {
    id: job.sessionId,
    jobId: job.id,
    retained: true,
    pinned: job.library.pinned,
    archiveProcessingMs: job.archiveProcessingMs,
  });
  session.tree.name = job.library.name;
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

async function expire(job: SessionJob, session: Session | undefined, deps: Dependencies) {
  const policy = job.library;
  if (
    !policy ||
    !job.sessionId ||
    (session &&
      (job.workspaceDir !== session.workspaceDir ||
        session.extractDir !== job.extractDir ||
        session.jobId !== job.id)) ||
    !job.storageRoot ||
    job.sourceKind === "torrent"
  )
    return;
  const files = job.originalExpired ? [] : await originalFiles(job);
  await inspectLibrary(job);
  const library = { ...policy, expiresAt: null };
  if (policy.expire === "original") {
    if (job.passwordProtected) throw new Error("Encrypted libraries require their source.");
    const patch = { library, originalExpired: true, archive: undefined, zipSelection: undefined };
    deps.save({ ...job, ...patch });
    Object.assign(job, patch);
    await discardOriginals(files);
    return;
  }
  if (session) await deps.clearMediaCache(session);
  else await removeDerivedFiles(job.workspaceDir);
  if (policy.expire === "extracted" && !job.originalExpired) {
    const patch = {
      library,
      status: "cancelled" as const,
      phase: "cancelled" as const,
      sessionId: "",
      message: "Extracted files expired. Retry to rebuild from the retained original.",
    };
    await rm(job.extractDir, { recursive: true, force: true });
    deps.save({ ...job, ...patch });
    Object.assign(job, patch);
    if (session) deps.sessions.delete(session.id);
    return;
  }
  await discardOriginals(files);
  await rm(job.extractDir, { recursive: true, force: true });
  if (job.localSource || job.volumeSources) await removeEmptyDirectory(path.dirname(job.zipPath));
  await removeEmptyDirectory(job.workspaceDir);
  deps.removeFromQueue(job.id);
  await deps.cleanupJob(job.id, "library-expired");
  if (session) deps.sessions.delete(session.id);
}

export function createLibrarySweep(
  deps: Dependencies,
  onError: (_id: string, _error: unknown) => void,
) {
  return (startup = false) => expireLibraries(deps, onError, startup);
}
async function expireLibraries(
  deps: Dependencies,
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
      (job.status !== "ready" &&
        !(job.passwordProtected && job.status === "awaiting_password" && job.publishedDigest)) ||
      job.uploadOperation
    )
      continue;
    const session = deps.sessions.get(job.sessionId);
    if (
      !session
        ? job.status !== "awaiting_password"
        : !session.retained ||
          session.pinned ||
          deps.mediaActive(session) ||
          session.archiveRefreshing ||
          session.archiveOperations?.size ||
          (!startup && now - session.lastAccessedAt < 30_000) ||
          [...deps.sessions.values()].some((s) => s.parentSessionId === session.id)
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
