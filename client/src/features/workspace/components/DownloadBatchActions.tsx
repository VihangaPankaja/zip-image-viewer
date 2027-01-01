import type { Job } from "../../../../../shared/contracts";
import { transferEligibility } from "../../../../../shared/queueControls";
import { downloadTitle } from "../useQueueActions";
import { DownloadActionButton } from "./DownloadActionButton";
import type { QueueActions } from "../useQueueActions";

function DownloadRetryAction({ controls }: { controls: QueueActions }) {
  if (!controls.failedHttpCount && !controls.isBatchPending) return null;

  return (
    <button
      className="ghost-button"
      type="button"
      disabled={controls.busy}
      onClick={controls.retryAll}
    >
      {controls.isBatchPending
        ? "Queuing retries…"
        : `Retry failed HTTP downloads (${controls.failedHttpCount})`}
    </button>
  );
}

export function DownloadActionReport({ controls }: { controls: QueueActions }) {
  if (!controls.summary && !controls.failure) return null;

  return (
    <div className="download-retry-report">
      {controls.summary ? <p role="status">{controls.summary}</p> : null}
      {controls.failure ? <p role="alert">{controls.failure}</p> : null}
    </div>
  );
}

type Props = { controls: QueueActions };
export function DownloadBatchActions({ controls }: Props) {
  const { pending, busy, pauseCount, selectedCount, resumeCount } = controls;
  if (!pauseCount && !resumeCount && !controls.failedHttpCount && !pending) return null;
  return (
    <div className="download-batch-actions">
      {pauseCount || pending === "pause" ? (
        <button className="ghost-button" type="button" disabled={busy} onClick={controls.pauseAll}>
          {pending === "pause" ? "Pausing…" : `Pause all (${pauseCount})`}
        </button>
      ) : null}
      {resumeCount || pending === "resume" ? (
        <button
          className="ghost-button"
          type="button"
          disabled={busy || !selectedCount}
          onClick={controls.resumeSelected}
        >
          {pending === "resume" ? "Resuming…" : `Resume selected (${selectedCount})`}
        </button>
      ) : null}
      <DownloadRetryAction controls={controls} />
    </div>
  );
}

export function TransferButtons({ job, controls }: Props & { job: Job }) {
  if (transferEligibility(job, "resume") === "eligible")
    return (
      <>
        <label className="download-resume-selection">
          <input
            type="checkbox"
            aria-label={`Select for resume: ${downloadTitle(job)}`}
            disabled={controls.busy}
            checked={controls.selected.has(job.id)}
            onChange={() => controls.toggle(job.id)}
          />
          Select
        </label>
        <DownloadActionButton
          job={job}
          disabled={controls.busy}
          onClick={() => controls.transferOne("resume", job)}
        >
          Resume
        </DownloadActionButton>
      </>
    );
  if (transferEligibility(job, "pause") !== "eligible") return null;
  return (
    <DownloadActionButton
      job={job}
      disabled={controls.busy}
      onClick={() => controls.transferOne("pause", job)}
    >
      Pause
    </DownloadActionButton>
  );
}
