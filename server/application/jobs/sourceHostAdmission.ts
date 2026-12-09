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
  pending: QueueItem,
  activeItems: ReadonlyMap<string, QueueItem>,
  maxConcurrent: number,
  jobOrder: readonly string[],
  pausing: ReadonlySet<string>,
): QueueItem | undefined {
  if (activeItems.size < maxConcurrent && hasSourceHostSlot(activeItems, pending)) return undefined;
  const pendingPosition = jobOrder.indexOf(pending.job.id);
  return [...activeItems.values()]
    .filter(
      ({ job }) =>
        job.canResume &&
        !pausing.has(job.id) &&
        jobOrder.indexOf(job.id) > pendingPosition &&
        hasSourceHostSlot(activeItems, pending, job.id),
    )
    .sort((left, right) => jobOrder.indexOf(right.job.id) - jobOrder.indexOf(left.job.id))
    .at(0);
}
