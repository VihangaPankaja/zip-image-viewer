import { useId, useRef, useState } from "react";
import { downloadUrlList, readDownloadUrlList } from "../downloadUrlList";

export function DownloadUrlListImport({
  disabled,
  onReview,
}: {
  disabled: boolean;
  onReview: (urls: string[]) => string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [urls, setUrls] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const load = async (file: File) => {
    setReading(true);
    setUrls([]);
    setError("");
    setStatus("");
    try {
      setUrls(await readDownloadUrlList(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not read the URL list.");
    } finally {
      setReading(false);
    }
  };
  const review = () => {
    const message = onReview(urls);
    setError(message);
    if (!message) {
      setStatus("Imported URLs ready for review.");
      setUrls([]);
    }
  };
  return (
    <div className="download-url-list">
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
        {urls.length > 0 ? (
          <button type="button" className="ghost-button" disabled={disabled} onClick={review}>
            Review {urls.length} imported {urls.length === 1 ? "URL" : "URLs"}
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
        Keep URL lists private if they contain access links.
      </p>
    </div>
  );
}
