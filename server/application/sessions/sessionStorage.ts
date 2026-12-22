import { diskPlanning } from "../../infrastructure/runtime/resourceLimits.js";
import type { Session, SessionJob } from "../../domain/models.js";
import { ApplicationError } from "../../domain/models.js";
import type { LibraryPolicy, SessionStorage } from "../../../shared/contracts.js";

export function createSessionStorage(
  touchSession: (_id: string) => Session | undefined,
  media: {
    storage: (_session: Session) => Promise<Omit<SessionStorage, "retained" | "pinned">>;
    clearMediaCache: (_session: Session) => Promise<void>;
  },
  retained?: { jobs: Map<string, SessionJob>; save: (_job: SessionJob) => void },
) {
  function owner(item: Session) {
    const job = item.jobId && retained?.jobs.get(item.jobId);
    if (
      job &&
      job.storageRoot &&
      job.sourceKind !== "torrent" &&
      job.sessionId === item.id &&
      job.workspaceDir === item.workspaceDir &&
      item.retained &&
      !item.parentSessionId
    )
      return job;
  }
  function save(id: string, input: LibraryPolicy, expected?: LibraryPolicy) {
    const item = session(id);
    const job = owner(item);
    if (
      !job ||
      job.status !== "ready" ||
      job.expiring ||
      job.cleanupToken ||
      item.archiveRefreshing
    )
      throw new ApplicationError("CONFLICT", "Wait for the library to be ready.", 409);
    validatePolicy(job, input, policy(item, job), expected);
    retained?.save({ ...job, library: input });
    job.library = input;
    item.tree.name = input.name;
    item.pinned = input.pinned;
  }
  function session(id: string) {
    const item = touchSession(id);
    if (!item) throw new ApplicationError("NOT_FOUND", "Session not found.", 404);
    return item;
  }
  return {
    save,
    get: async (id: string) => {
      const item = session(id);
      const job = owner(item);
      return {
        ...(await media.storage(item)),
        disk: diskPlanning(item.workspaceDir),
        ...(job && {
          library: policy(item, job),
          originalExpired: !!job.originalExpired,
          passwordProtected: !!job.passwordProtected,
        }),
        retained: !!item.retained,
        pinned: !!item.pinned,
      };
    },
    clear: (id: string) => media.clearMediaCache(session(id)),
    pin: (id: string, pinned: boolean) => {
      const item = session(id);
      const job = owner(item);
      if (job) save(id, { ...policy(item, job), pinned });
      else item.pinned = pinned;
    },
  };
}
function policy(item: Session, job: SessionJob): LibraryPolicy {
  return (
    job.library ?? {
      name: item.tree.name.slice(0, 120).trim() || "Library",
      pinned: !!item.pinned,
      expiresAt: null,
      expire: "both",
    }
  );
}

function validatePolicy(
  job: SessionJob,
  input: LibraryPolicy,
  current: LibraryPolicy,
  expected?: LibraryPolicy,
) {
  if (
    expected &&
    (expected.name !== current.name ||
      expected.pinned !== current.pinned ||
      expected.expire !== current.expire ||
      expected.expiresAt !== current.expiresAt)
  )
    throw new ApplicationError(
      "CONFLICT",
      "Library settings changed. Reopen Storage to review the latest settings.",
      409,
    );
  if (
    input.expiresAt &&
    input.expire === "original" &&
    (job.passwordProtected || job.originalExpired)
  )
    throw new ApplicationError(
      "CONFLICT",
      "This library cannot discard its original separately.",
      409,
    );
}
