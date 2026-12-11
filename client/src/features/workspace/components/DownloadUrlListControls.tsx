import { useId, useRef, useState } from "react";
import { downloadUrlList, readDownloadUrlList } from "../downloadUrlList";

export function DownloadUrlListImport({
  disabled,
  onReview,
}: {
  disabled: boolean;
  onReview: (urls: string[]) => { skippedDuplicates: number } | { error: string };
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [list, setList] = useState<Awaited<ReturnType<typeof readDownloadUrlList>> | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const load = async (file: File) => {
    setReading(true);
    setList(null);
    setError("");
    setStatus("");
    try {
      setList(await readDownloadUrlList(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not read the URL list.");
    } finally {
      setReading(false);
    }
  };
  const review = () => {
    if (!list) return;
    const result = onReview(list.urls);
    setError("error" in result ? result.error : "");
    if ("error" in result) return;
    const duplicates = list.duplicateCount + result.skippedDuplicates;
    const notice = duplicates
      ? ` Skipped ${duplicates} duplicate ${duplicates === 1 ? "URL" : "URLs"}.`
      : "";
    setStatus(`Imported URLs ready for review.${notice}`);
    setList(null);
  };
  return (
    <div className="download-url-list download-url-list-import">
      <div className="download-url-list-actions">
        <input
          ref={inputRef}
          type="file"
          accept=".txt,text/plain"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void load(file);
          }}
        />
        <button
          type="button"
          className="ghost-button"
          disabled={disabled || reading}
          onClick={() => inputRef.current?.click()}
        >
          {reading ? "Reading URL list…" : "Import URL list"}
        </button>
        {list ? (
          <button type="button" className="ghost-button" disabled={disabled} onClick={review}>
            Review {list.urls.length} imported {list.urls.length === 1 ? "URL" : "URLs"}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="discovery-meta" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="discovery-meta" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

export function DownloadUrlListExport({
  disabled,
  selected,
  limit,
}: {
  disabled: boolean;
  selected: ReadonlySet<string>;
  limit: number;
}) {
  const warningId = useId();
  const count = (
    <span>
      {selected.size} of {limit} selected
    </span>
  );
  if (!selected.size) return count;
  return (
    <div className="download-url-list-export">
      {count}
      <button
        type="button"
        className="ghost-button"
        aria-describedby={warningId}
        disabled={disabled}
        onClick={() => downloadUrlList(selected)}
      >
        Export URL list
      </button>
      <p id={warningId} className="discovery-meta">
        This file contains complete, unredacted URLs. Signed links can contain private access
        tokens. Keep the file private.
      </p>
    </div>
  );
}
