import { transferEligibility } from "../../../shared/queueControls.js";
import { ApplicationError, type SessionJob } from "../../domain/models.js";
import type { QueueItem } from "./sourceHostAdmission.js";

export type TransferState = {
  activeItems: Map<string, QueueItem>;
  jobs: Map<string, QueueItem>;
  pausing: Set<string>;
  requeueAfterActive: Set<string>;
  pauseJob?: (job: SessionJob) => Promise<void>;
};

function rejectTransfer(item: QueueItem | undefined): never {
  if (item?.job.status === "ready")
    throw new ApplicationError("ALREADY_FINISHED", "Download already finished.", 409);
  throw new ApplicationError("INELIGIBLE", "Download is no longer eligible.", 409);
}

export async function pauseSessionJob(state: TransferState, jobId: string): Promise<SessionJob> {
  const item = state.activeItems.get(jobId);
  const pauseJob = state.pauseJob;
  if (
    !item ||
    !pauseJob ||
    state.pausing.has(jobId) ||
    transferEligibility(item.job, "pause") !== "eligible"
  )
    rejectTransfer(state.jobs.get(jobId));
  item.job.pauseRequested = true;
  state.pausing.add(jobId);
  try {
    await pauseJob(item.job);
  } catch (error) {
    state.pausing.delete(jobId);
    item.job.pauseRequested = false;
    throw error;
  }
  return item.job;
}

export function resumeSessionJob(
  state: TransferState,
  jobId: string,
  enqueue: (job: SessionJob, confirmed: boolean) => void,
): SessionJob {
  const item = state.jobs.get(jobId);
  if (
    !item ||
    transferEligibility(item.job, "resume") !== "eligible" ||
    state.requeueAfterActive.has(jobId)
  )
    rejectTransfer(item);
  Object.assign(item.job, {
    status: "queued",
    phase: "queued",
    message: "Waiting to resume",
    canPause: false,
  });
  enqueue(item.job, item.confirmOversize);
  return item.job;
}
