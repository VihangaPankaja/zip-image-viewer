import type { Job } from "../../../../../shared/contracts";
import { formatEta, formatSpeed, formatTransferBytes } from "../../../lib/formatterUtils";
function SourceBytes({ job }: { job: Job }) {
  return (
    <div>
      <dt>{job.sourceKind === "local" ? "Uploaded to server" : "Source"}</dt>
      <dd>
        {formatTransferBytes(job.downloadedBytes)} /{" "}
        {job.reportedSize ? formatTransferBytes(job.reportedSize) : "unknown"}
      </dd>
    </div>
  );
}
export function DownloadTelemetry({ job }: { job: Job }) {
  if (job.phase === "indexing" || job.phase === "extracting")
    return <ProcessingTelemetry job={job} />;
  return <TransferTelemetry job={job} />;
}
function ProcessingTelemetry({ job }: { job: Job }) {
  const extraction = job.extraction;
  return (
    <dl className="download-telemetry">
      <SourceBytes job={job} />
      <div>
        <dt>Processing ETA</dt>
        <dd>Unknown</dd>
      </div>
      {extraction && (
        <>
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
        </>
      )}
    </dl>
  );
}
function TransferTelemetry({ job }: { job: Job }) {
  return (
    <dl className="download-telemetry">
      <SourceBytes job={job} />
      {job.phase === "downloading" && job.status === "downloading" && (
        <>
          <div>
            <dt>Speed</dt>
            <dd>{job.isStalled ? "Stalled" : formatSpeed(job.downloadSpeedBytesPerSec)}</dd>
          </div>
          <div>
            <dt>Network ETA</dt>
            <dd>
              {job.isStalled || !job.reportedSize || job.etaSeconds == null
                ? "Unknown"
                : formatEta(job.etaSeconds)}
            </dd>
          </div>
        </>
      )}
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
