import { useRef, useState } from "react";
import type { Job } from "../../../../shared/contracts";

export function downloadTitle(job: Job): string {
  if (job.libraryName) return job.libraryName;
  if (job.localFile) return job.localFile.name;
  const url = new URL(job.url);
  return job.url.startsWith("magnet:")
    ? url.searchParams.get("dn") || "Magnet download"
    : url.pathname.split("/").at(-1) || job.url;
}

export function canRetryJob(job: Job) {
  return (
    job.canRetry !== false &&
    (job.status === "error" || job.status === "cancelled") &&
    (job.sourceKind !== "local" || !!job.localFile?.complete)
  );
}

export type FailedHttpRetry = { id: string; expectedFailureAt: number };

export function useQueueRetryActions(
  jobs: readonly Job[],
  retryOneJob: (id: string) => Promise<void>,
  retryFailedJobs: (targets: readonly FailedHttpRetry[]) => Promise<readonly string[]>,
) {
  const locked = useRef(false);
  const [pending, setPending] = useState<"single" | "batch" | null>(null);
  const [summary, setSummary] = useState("");
  const [failure, setFailure] = useState("");
  const failedHttp = jobs
    .filter(
      (job) =>
        canRetryJob(job) && job.status === "error" && job.sourceKind === "http" && job.retained,
    )
    .sort((a, b) => a.queuePosition - b.queuePosition);

  const run = async (mode: "single" | "batch", work: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setPending(mode);
    setSummary("");
    setFailure("");
    try {
      await work();
    } finally {
      locked.current = false;
      setPending(null);
    }
  };

  const retryOne = (job: Job) =>
    void run("single", async () => {
      try {
        await retryOneJob(job.id);
      } catch {
        setFailure(`Could not retry: ${downloadTitle(job)}.`);
      }
    });

  const retryAll = () =>
    void run("batch", async () => {
      if (!failedHttp.length) return;
      const targets = failedHttp.map(({ id, updatedAt }) => ({ id, expectedFailureAt: updatedAt }));
      let rejected: Set<string>;
      try {
        rejected = new Set(await retryFailedJobs(targets));
      } catch {
        setFailure("Could not confirm the retry results. Check the queue before trying again.");
        return;
      }
      const rejectedTitles = failedHttp.filter(({ id }) => rejected.has(id)).map(downloadTitle);
      setSummary(
        `Queued ${failedHttp.length - rejectedTitles.length} of ${failedHttp.length} retries.`,
      );
      if (rejectedTitles.length) setFailure(`Could not retry: ${rejectedTitles.join(", ")}.`);
    });

  return {
    busy: pending !== null,
    isBatchPending: pending === "batch",
    failedHttpCount: failedHttp.length,
    summary,
    failure,
    retryOne,
    retryAll,
  };
}

export type QueueRetryActions = ReturnType<typeof useQueueRetryActions>;
