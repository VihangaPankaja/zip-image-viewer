import { transferEligibility, type TransferAction } from "../../../../shared/queueControls";
import { useEffect, useRef, useState } from "react";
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

type TransferResult = { succeeded: number; ineligible: number; finished: number; failed: Job[] };
type Pending = "single" | "batch" | TransferAction;

function useActionReport() {
  const locked = useRef(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [summary, setSummary] = useState("");
  const [failure, setFailure] = useState("");
  const run = async (mode: Pending, work: () => Promise<void>) => {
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

  return { run, pending, summary, failure, setSummary, setFailure };
}

type Transfer = (action: TransferAction, targets: readonly Job[]) => Promise<TransferResult>;

function useTransfers(
  ordered: readonly Job[],
  transfer: Transfer,
  { run, pending, setSummary, setFailure }: ReturnType<typeof useActionReport>,
) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const resumable = ordered.filter((job) => transferEligibility(job, "resume") === "eligible");
  const checked = resumable.filter((job) => selected.has(job.id));
  useEffect(() => {
    if (checked.length !== selected.size) setSelected(new Set(checked.map((job) => job.id)));
  }, [checked, selected]);
  const applyTransfer = (action: TransferAction, targets: readonly Job[], single = false) =>
    void run(single ? "single" : action, async () => {
      try {
        const { succeeded, finished, ineligible, failed } = await transfer(action, targets);
        const verb = action === "pause" ? "Paused" : "Queued to resume";
        if (!single || finished || ineligible)
          setSummary(
            [
              `${verb} ${succeeded}.`,
              failed.length && `${failed.length} failed.`,
              finished && `${finished} already finished.`,
              ineligible && `${ineligible} ineligible.`,
            ]
              .filter(Boolean)
              .join(" "),
          );
        if (failed.length)
          setFailure(`Could not ${action}: ${failed.map(downloadTitle).join(", ")}.`);
        if (action === "resume")
          setSelected((current) => {
            const next = new Set(current);
            for (const job of targets) if (!failed.includes(job)) next.delete(job.id);
            return next;
          });
      } catch {
        setFailure(`Could not confirm the ${action} results. Check the queue before trying again.`);
      }
    });

  return {
    selected,
    toggle: (id: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    pending,
    pauseCount: ordered.filter((job) => transferEligibility(job, "pause") === "eligible").length,
    resumeCount: resumable.length,
    selectedCount: checked.length,
    pauseAll: () => applyTransfer("pause", ordered),
    resumeSelected: () => applyTransfer("resume", checked),
    transferOne: (action: TransferAction, job: Job) => applyTransfer(action, [job], true),
  };
}

export function useQueueActions(
  jobs: readonly Job[],
  retryOneJob: (id: string) => Promise<void>,
  retryFailedJobs: (targets: readonly FailedHttpRetry[]) => Promise<readonly string[]>,
  transfer: Transfer,
) {
  const ordered = [...jobs].sort((a, b) => a.queuePosition - b.queuePosition);
  const report = useActionReport();
  const { run, pending, summary, failure, setFailure, setSummary } = report;
  const transfers = useTransfers(ordered, transfer, report);
  const failedHttp = ordered.filter(
    (job) =>
      canRetryJob(job) && job.status === "error" && job.sourceKind === "http" && job.retained,
  );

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
    ...transfers,
    busy: pending !== null,
    isBatchPending: pending === "batch",
    failedHttpCount: failedHttp.length,
    summary,
    failure,
    retryOne,
    retryAll,
  };
}

export type QueueActions = ReturnType<typeof useQueueActions>;
