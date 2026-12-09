import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { DownloadOptions } from "../../../types/download";
import { useModalDialog } from "../../../hooks/useModalDialog";
import { PageDiscoveryForm } from "./PageDiscoveryForm";
import { DownloadDialogFooter } from "./DownloadDialogFooter";
import { DownloadUrlListImport } from "./DownloadUrlListControls";
import { validDownloadUrl } from "../downloadUrlList";
import { MAX_BATCH_URLS } from "../workspaceUrls";

type DownloadItem = {
  url: string;
  downloadOptions: DownloadOptions;
  sourcePreference: "auto" | "http" | "torrent";
};
type DownloadDraft = DownloadItem & { id: string };
type DownloadDialogProps = {
  defaultOptions: DownloadOptions;
  open: boolean;
  onClose: () => void;
  onSubmit: (items: DownloadItem[]) => Promise<void>;
};

function parseDrafts(value: string, options: DownloadOptions, startId: number) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_BATCH_URLS)
    .map((url, index): DownloadDraft => ({
      id: `download-${String(startId + index)}`,
      url,
      downloadOptions: structuredClone(options),
      sourcePreference: "auto",
    }));
}

function validDraft(draft: DownloadDraft): boolean {
  return (
    validDownloadUrl(draft.url) &&
    !(draft.url.startsWith("magnet:") && draft.sourcePreference === "http")
  );
}

function DraftSettings({
  draft,
  onChange,
}: {
  draft: DownloadDraft;
  onChange: (draft: DownloadDraft) => void;
}) {
  const updateTransport = (threads: number) =>
    onChange({
      ...draft,
      downloadOptions: {
        ...draft.downloadOptions,
        transport: { ...draft.downloadOptions.transport, threads },
      },
    });
  const updateRetries = (maxRetries: number) =>
    onChange({
      ...draft,
      downloadOptions: {
        ...draft.downloadOptions,
        retry: { ...draft.downloadOptions.retry, maxRetries },
      },
    });
  return (
    <details>
      <summary>Per-download settings</summary>
      <div className="draft-settings">
        <label>
          <span>Source type</span>
          <select
            value={draft.sourcePreference}
            onChange={(event) =>
              onChange({
                ...draft,
                sourcePreference: event.currentTarget.value as DownloadItem["sourcePreference"],
              })
            }
          >
            <option value="auto">Auto detect</option>
            <option value="http">HTTP Direct</option>
            <option value="torrent">Torrent</option>
          </select>
        </label>
        <label>
          <span>HTTP threads</span>
          <input
            type="number"
            min="1"
            max="8"
            disabled={
              draft.sourcePreference === "torrent" ||
              (draft.sourcePreference === "auto" &&
                (draft.url.startsWith("magnet:") || /\.torrent(?:[?#]|$)/i.test(draft.url)))
            }
            value={draft.downloadOptions.transport.threads}
            onChange={(event) => updateTransport(Number(event.currentTarget.value))}
          />
        </label>
        <label>
          <span>Retries</span>
          <input
            type="number"
            min="0"
            max="8"
            value={draft.downloadOptions.retry.maxRetries}
            onChange={(event) => updateRetries(Number(event.currentTarget.value))}
          />
        </label>
      </div>
    </details>
  );
}

function DownloadDraftRow({
  draft,
  index,
  duplicate,
  onChange,
  onRemove,
}: {
  draft: DownloadDraft;
  index: number;
  duplicate: boolean;
  onChange: (draft: DownloadDraft) => void;
  onRemove: () => void;
}) {
  const valid = validDraft(draft) && !duplicate;
  const errorId = `${draft.id}-error`;
  return (
    <article className={valid ? "download-draft" : "download-draft invalid"}>
      <span className="draft-index">{String(index + 1).padStart(2, "0")}</span>
      <label>
        <span>Download URL</span>
        <input
          aria-label="Download URL"
          value={draft.url}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : errorId}
          onChange={(event) => onChange({ ...draft, url: event.currentTarget.value })}
        />
        {!valid ? (
          <span id={errorId} className="draft-error">
            {duplicate
              ? "This URL is already in the batch."
              : "Enter a valid download or magnet URL."}
          </span>
        ) : null}
      </label>
      <DraftSettings draft={draft} onChange={onChange} />
      <button
        type="button"
        className="ghost-button"
        aria-label={`Remove ${draft.url}`}
        onClick={onRemove}
      >
        Remove
      </button>
    </article>
  );
}

function DownloadCompose({
  source,
  setSource,
  addDrafts,
}: {
  source: string;
  setSource: (value: string) => void;
  addDrafts: () => void;
}) {
  return (
    <div className="download-compose">
      <label>
        <span>Paste download URLs</span>
        <textarea
          value={source}
          rows={6}
          placeholder="One public URL per line"
          onChange={(event) => setSource(event.currentTarget.value)}
          onBlur={addDrafts}
        />
      </label>
    </div>
  );
}

function DraftList({
  drafts,
  urlCounts,
  setDrafts,
}: {
  drafts: DownloadDraft[];
  urlCounts: Map<string, number>;
  setDrafts: Dispatch<SetStateAction<DownloadDraft[]>>;
}) {
  return (
    <div className="download-drafts">
      {drafts.map((draft, index) => (
        <DownloadDraftRow
          key={draft.id}
          draft={draft}
          index={index}
          duplicate={(urlCounts.get(draft.url) ?? 0) > 1}
          onChange={(next) =>
            setDrafts((current) => current.map((item) => (item.id === next.id ? next : item)))
          }
          onRemove={() => setDrafts((current) => current.filter(({ id }) => id !== draft.id))}
        />
      ))}
    </div>
  );
}

// The state and native dialog lifecycle stay together so submit failures preserve drafts.
// oxlint-disable-next-line max-lines-per-function
export function DownloadDialog({ defaultOptions, open, onClose, onSubmit }: DownloadDialogProps) {
  const [source, setSource] = useState("");
  const [drafts, setDrafts] = useState<DownloadDraft[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [fromPage, setFromPage] = useState(false);
  const nextDraftId = useRef(0);
  const dialogRef = useModalDialog(open);
  if (!open) return null;
  const pendingDrafts = parseDrafts(source, defaultOptions, 0).slice(
    0,
    Math.max(0, MAX_BATCH_URLS - drafts.length),
  );
  const submissionDrafts = [...drafts, ...pendingDrafts];
  const urlCounts = new Map<string, number>();
  submissionDrafts.forEach(({ url }) => urlCounts.set(url, (urlCounts.get(url) ?? 0) + 1));
  const invalidCount = submissionDrafts.filter((draft) => !validDraft(draft)).length;
  const duplicateCount = submissionDrafts.filter(({ url }) => (urlCounts.get(url) ?? 0) > 1).length;
  const allocate = (next: DownloadDraft[]) => {
    const startId = nextDraftId.current;
    nextDraftId.current += next.length;
    return next.map((draft, index) => ({
      ...draft,
      id: `download-${String(startId + index)}`,
    }));
  };
  const addDrafts = () => {
    const added = allocate(pendingDrafts);
    setDrafts((current) => [...current, ...added]);
    setSource("");
  };
  const reviewImportedUrls = (urls: string[]) => {
    const fresh = urls.filter((url) => !urlCounts.has(url));
    if (!fresh.length) return "These URLs are already in the batch.";
    if (submissionDrafts.length + fresh.length > MAX_BATCH_URLS) {
      return `The imported list would exceed ${MAX_BATCH_URLS} URLs. Remove some drafts first.`;
    }
    const imported = parseDrafts(fresh.join("\n"), defaultOptions, 0);
    setDrafts([...drafts, ...allocate([...pendingDrafts, ...imported])]);
    setSource("");
    return "";
  };
  const submit = async () => {
    let submittedDrafts = submissionDrafts;
    if (pendingDrafts.length) {
      submittedDrafts = [...drafts, ...allocate(pendingDrafts)];
      setDrafts(submittedDrafts);
      setSource("");
    }
    setIsSubmitting(true);
    setSubmitError("");
    try {
      await onSubmit(submittedDrafts.map(({ id: _, ...item }) => item));
      setSource("");
      setDrafts([]);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not add downloads to the queue.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <dialog
      ref={dialogRef}
      className="download-dialog"
      aria-labelledby="download-dialog-title"
      onClose={onClose}
    >
      {fromPage ? (
        <PageDiscoveryForm
          defaultOptions={defaultOptions}
          onSubmit={onSubmit}
          onBack={() => setFromPage(false)}
          onClose={onClose}
        />
      ) : (
        <form
          className="download-dialog-sheet"
          onSubmit={(event) => {
            event.preventDefault();
            if (!invalidCount && !duplicateCount && submissionDrafts.length) {
              void submit();
            }
          }}
        >
          <header>
            <div>
              <h2 id="download-dialog-title">Add downloads</h2>
            </div>
            <button type="button" className="ghost-button" onClick={() => setFromPage(true)}>
              From a page
            </button>
            <button type="button" className="ghost-button" onClick={onClose}>
              Close
            </button>
          </header>
          <div className="download-dialog-body">
            <DownloadCompose source={source} setSource={setSource} addDrafts={addDrafts} />
            <div className="download-url-list-import">
              <DownloadUrlListImport disabled={isSubmitting} onReview={reviewImportedUrls} />
            </div>
            <DraftList drafts={drafts} urlCounts={urlCounts} setDrafts={setDrafts} />
          </div>
          {submitError ? (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Long errors scroll independently and need keyboard access.
            <p className="download-submit-error" role="alert" tabIndex={0}>
              {submitError}
            </p>
          ) : null}
          <DownloadDialogFooter
            readyCount={submissionDrafts.length}
            invalidCount={invalidCount}
            duplicateCount={duplicateCount}
            isSubmitting={isSubmitting}
          />
        </form>
      )}
    </dialog>
  );
}
