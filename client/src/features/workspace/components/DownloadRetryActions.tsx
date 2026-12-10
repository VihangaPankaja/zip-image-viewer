import type { QueueRetryActions } from "../useQueueRetryActions";

export function DownloadRetryAction({ retry }: { retry: QueueRetryActions }) {
  if (!retry.failedHttpCount && !retry.isBatchPending) return null;

  return (
    <button className="ghost-button" type="button" disabled={retry.busy} onClick={retry.retryAll}>
      {retry.isBatchPending
        ? "Queuing retries…"
        : `Retry failed HTTP downloads (${retry.failedHttpCount})`}
    </button>
  );
}

export function DownloadRetryReport({ retry }: { retry: QueueRetryActions }) {
  if (!retry.summary && !retry.failure) return null;

  return (
    <div className="download-retry-report">
      {retry.summary ? <p role="status">{retry.summary}</p> : null}
      {retry.failure ? <p role="alert">{retry.failure}</p> : null}
    </div>
  );
}
