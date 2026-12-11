import { MAX_BATCH_URLS } from "../workspaceUrls";

export function DownloadDialogFooter({
  readyCount,
  invalidCount,
  duplicateCount,
  isSubmitting,
  blocked = false,
}: {
  readyCount: number;
  invalidCount: number;
  duplicateCount: number;
  isSubmitting: boolean;
  blocked?: boolean;
}) {
  return (
    <footer>
      <span role="status" aria-atomic="true">
        {readyCount} of {MAX_BATCH_URLS} ready
        {invalidCount ? ` · ${invalidCount} invalid` : ""}
        {duplicateCount ? ` · ${duplicateCount} duplicates` : ""}
      </span>
      <button
        className="primary-button"
        type="submit"
        disabled={blocked || isSubmitting || !readyCount || invalidCount > 0 || duplicateCount > 0}
      >
        {isSubmitting ? "Adding to queue…" : "Add to queue"}
      </button>
    </footer>
  );
}
