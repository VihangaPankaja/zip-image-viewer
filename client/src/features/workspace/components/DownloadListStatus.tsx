import { Download } from "lucide-react";

type DownloadListStatusProps = {
  status: "pending" | "error" | "success";
  refreshing: boolean;
  hasCachedJobs: boolean;
  onRefresh: () => void;
};

export function DownloadReorderError({ error }: { error: string }) {
  return error ? (
    <p className="download-submit-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function DownloadListStatus({
  status,
  refreshing,
  hasCachedJobs,
  onRefresh,
}: DownloadListStatusProps) {
  if (status === "success") {
    return hasCachedJobs ? null : (
      <div className="download-empty">
        <span className="empty-state-icon">
          <Download size={28} aria-hidden="true" />
        </span>
        <strong>No transfers yet</strong>
        <p>Add direct download links or magnet URLs to start a transfer.</p>
      </div>
    );
  }
  if (status === "pending") {
    return (
      <div className="download-empty" role="status">
        Loading downloads…
      </div>
    );
  }
  return (
    <div className={hasCachedJobs ? "download-refresh-error" : "download-empty"}>
      <div role="alert">
        <strong>Couldn’t load downloads</strong>
        <p>
          {hasCachedJobs
            ? "Showing the last known downloads."
            : "Check your connection to the server and try again."}
        </p>
      </div>
      <button type="button" className="secondary" disabled={refreshing} onClick={onRefresh}>
        Retry loading downloads
      </button>
    </div>
  );
}
