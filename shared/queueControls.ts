import type { Job } from "./contracts.js";

export type TransferAction = "pause" | "resume";

export function transferEligibility(
  job: Pick<Job, "status" | "canPause" | "canResume">,
  action: TransferAction,
) {
  if (job.status === "ready") return "finished";
  const eligible =
    action === "pause"
      ? job.status === "downloading" && job.canPause
      : job.status === "paused" && job.canResume;
  return eligible ? "eligible" : "ineligible";
}
