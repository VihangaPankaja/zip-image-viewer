import type { SessionJob } from "../../domain/models.js";

const MAX_ACTIVE_JOBS_PER_SOURCE_HOST = 2;

export type QueueItem = { job: SessionJob; confirmOversize: boolean };

// Group by the queued URL's hostname, not port, credentials or a later redirect.
function httpSourceHost(job: SessionJob): string | undefined {
  if (job.sourceKind !== "http") return undefined;
  return URL.parse(job.url)?.hostname.replace(/\.$/, "") || undefined;
}

function hasSourceHostSlot(
  activeItems: ReadonlyMap<string, QueueItem>,
  item: QueueItem,
  excludingJobId?: string,
): boolean {
  const host = httpSourceHost(item.job);
  if (!host) return true;
  let active = 0;
  for (const [id, candidate] of activeItems) {
    if (id !== excludingJobId && httpSourceHost(candidate.job) === host) active++;
  }
  return active < MAX_ACTIVE_JOBS_PER_SOURCE_HOST;
}

export function takeAdmittedSessionJob(
  pending: QueueItem[],
  activeItems: ReadonlyMap<string, QueueItem>,
): QueueItem | undefined {
  const index = pending.findIndex((item) => hasSourceHostSlot(activeItems, item));
  return index >= 0 ? pending.splice(index, 1).at(0) : undefined;
}

export function pickPreemptionCandidate(
  pendingItems: readonly QueueItem[],
  activeItems: ReadonlyMap<string, QueueItem>,
  maxConcurrent: number,
  pausing: ReadonlySet<string>,
): QueueItem | undefined {
  if (activeItems.size > maxConcurrent) return undefined;
  const candidates = [...activeItems.values()]
    .filter(({ job }) => job.canPause && job.canResume && !pausing.has(job.id))
    .sort((left, right) => right.job.queuePosition - left.job.queuePosition);

  // A saturated origin may prevent the first queued job from starting, even
  // after pausing another origin's worker. Look for the first feasible move.
  for (const pending of pendingItems) {
    if (activeItems.size < maxConcurrent && hasSourceHostSlot(activeItems, pending)) continue;
    const candidate = candidates.find(
      ({ job }) =>
        job.queuePosition > pending.job.queuePosition &&
        hasSourceHostSlot(activeItems, pending, job.id),
    );
    if (candidate) return candidate;
  }
  return undefined;
}
