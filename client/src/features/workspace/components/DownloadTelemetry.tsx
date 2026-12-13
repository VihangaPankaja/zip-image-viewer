import type { Job } from "../../../../../shared/contracts";
import { formatEta, formatSpeed, formatTransferBytes } from "../../../lib/formatterUtils";
export function DownloadTelemetry({ job }: { job: Job }) {
  const extraction = job.extraction;
  if (extraction)
    return (
      <dl className="download-telemetry">
        <div>
          <dt>Verified entries</dt>
          <dd>
            {extraction.completedEntries} / {extraction.totalEntries ?? "unknown"} files
          </dd>
        </div>
        <div>
          <dt>Expanded</dt>
          <dd>
            {formatTransferBytes(extraction.expandedBytes)} /{" "}
            {extraction.totalExpandedBytes === null
              ? "unknown"
              : formatTransferBytes(extraction.totalExpandedBytes)}
          </dd>
        </div>
        {extraction.currentEntry ? (
          <div className="download-current-entry">
            <dt>Current entry</dt>
            <dd>{extraction.currentEntry}</dd>
          </div>
        ) : null}
      </dl>
    );
  return (
    <dl className="download-telemetry">
      <div>
        <dt>{job.sourceKind === "local" ? "Uploaded to server" : "Transferred"}</dt>
        <dd>
          {formatTransferBytes(job.downloadedBytes)} /{" "}
          {job.reportedSize ? formatTransferBytes(job.reportedSize) : "—"}
        </dd>
      </div>
      <div>
        <dt>Speed</dt>
        <dd>{formatSpeed(job.downloadSpeedBytesPerSec)}</dd>
      </div>
      <div>
        <dt>ETA</dt>
        <dd>{job.etaSeconds == null ? "—" : formatEta(job.etaSeconds)}</dd>
      </div>
      <div>
        <dt>Retries</dt>
        <dd>
          {job.retryCount} / {job.maxRetries === -1 ? "∞" : job.maxRetries}
        </dd>
      </div>
      {job.sourceKind === "http" ? (
        <div>
          <dt>HTTP threads</dt>
          <dd>
            {job.threadMode} · {String(job.threadCount)}
          </dd>
        </div>
      ) : null}
      {job.sourceKind === "torrent" ? (
        <>
          <div>
            <dt>Peers</dt>
            <dd>{job.peerCount}</dd>
          </div>
          <div>
            <dt>Uploaded</dt>
            <dd>
              {formatTransferBytes(job.uploadedBytes)} · {formatSpeed(job.uploadSpeedBytesPerSec)}
            </dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}
