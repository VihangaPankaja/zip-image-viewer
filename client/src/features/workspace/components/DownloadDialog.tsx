import {
  type DownloadItem,
  type DownloadDraft,
  retryLimit,
  draftRetries,
  isTorrentDraft,
  toDownloadItem,
  validRetries,
  parseDrafts,
  validDraft,
} from "../downloadDrafts";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { DownloadOptions } from "../../../types/download";
import { useDismissibleDialog } from "../../../hooks/useModalDialog";
import { PageDiscoveryForm } from "./PageDiscoveryForm";
import { MAX_BATCH_URLS } from "../workspaceUrls";
import { DownloadDialogFooter } from "./DownloadDialogFooter";
import { DownloadUrlListImport } from "./DownloadUrlListControls";

type DownloadDialogProps = {
  defaultOptions: DownloadOptions;
  open: boolean;
  onClose: () => void;
  onSubmit: (items: DownloadItem[]) => Promise<void>;
};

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
      retryOverride: maxRetries,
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
            disabled={isTorrentDraft(draft)}
            value={draft.downloadOptions.transport.threads}
            onChange={(event) => updateTransport(Number(event.currentTarget.value))}
          />
        </label>
        <RetryQuota draft={draft} onChange={updateRetries} />
      </div>
    </details>
  );
}

function RetryQuota({
  draft,
  onChange,
}: {
  draft: DownloadDraft;
  onChange: (retries: number) => void;
}) {
  const retriesInvalid = !validRetries(draft);
  const retriesErrorId = `${draft.id}-retries-error`;
  const torrent = isTorrentDraft(draft);
  const retriesHintId = `${draft.id}-retries-hint`;
  return (
    <label>
      <span>Retries</span>
      <input
        type="number"
        min={torrent ? -1 : 0}
        aria-label="Retries"
        max={retryLimit(draft)}
        aria-invalid={retriesInvalid}
        aria-describedby={retriesInvalid ? retriesErrorId : torrent ? retriesHintId : undefined}
        value={draftRetries(draft)}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      {retriesInvalid ? (
        <span id={retriesErrorId} className="draft-error">
          {torrent
            ? "Enter -1 (unlimited) or 0–8 retries."
            : `Enter 0–${retryLimit(draft)} retries.`}
        </span>
      ) : torrent ? (
        <small id={retriesHintId}>-1 means unlimited retries.</small>
      ) : null}
    </label>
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
  const dialog = useDismissibleDialog(onClose, open);
  if (!open) return null;
  const { lines, overflow, pendingDrafts } = parseDrafts(
    source,
    defaultOptions,
    MAX_BATCH_URLS - drafts.length,
  );
  const submissionDrafts = [...drafts, ...pendingDrafts];
  const urlCounts = new Map<string, number>();
  submissionDrafts.forEach(({ url }) => urlCounts.set(url, (urlCounts.get(url) ?? 0) + 1));
  const invalidCount = submissionDrafts.filter(
    (draft) => !validDraft(draft) || !validRetries(draft),
  ).length;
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
    if (overflow) return;
    const added = allocate(pendingDrafts);
    setDrafts((current) => [...current, ...added]);
    setSource("");
  };
  const reviewImportedUrls = (urls: string[]) => {
    const fresh = urls.filter((url) => !urlCounts.has(url));
    if (!fresh.length) return { error: "These URLs are already in the batch." };
    const { overflow: importOverflow, pendingDrafts: imported } = parseDrafts(
      fresh.join("\n"),
      defaultOptions,
      MAX_BATCH_URLS - submissionDrafts.length,
    );
    if (importOverflow) {
      return { error: `Import would exceed ${MAX_BATCH_URLS} URLs. Remove some drafts first.` };
    }
    setDrafts([...drafts, ...allocate([...pendingDrafts, ...imported])]);
    setSource("");
    return { skippedDuplicates: urls.length - fresh.length };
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
      await onSubmit(submittedDrafts.map(toDownloadItem));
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
      ref={dialog.ref}
      className="download-dialog add-downloads-dialog"
      aria-labelledby="download-dialog-title"
      onCancel={dialog.onCancel}
    >
      {fromPage ? (
        <PageDiscoveryForm
          defaultOptions={defaultOptions}
          onSubmit={onSubmit}
          onBack={() => setFromPage(false)}
          onClose={dialog.dismiss}
        />
      ) : (
        <form
          className="download-dialog-sheet"
          onSubmit={(event) => {
            event.preventDefault();
            if (!overflow && !invalidCount && !duplicateCount && submissionDrafts.length) {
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
            <button type="button" className="ghost-button" onClick={dialog.dismiss}>
              Close
            </button>
          </header>
          <div className="download-dialog-body">
            <DownloadCompose source={source} setSource={setSource} addDrafts={addDrafts} />
            <DownloadUrlListImport
              disabled={isSubmitting || overflow}
              onReview={reviewImportedUrls}
            />
            <DraftList drafts={drafts} urlCounts={urlCounts} setDrafts={setDrafts} />
          </div>
          {overflow ? (
            <p className="download-submit-error" role="alert">
              {drafts.length + lines} links in this batch. Keep at most {MAX_BATCH_URLS}; all pasted
              links are still in the text box.
            </p>
          ) : null}
          {submitError && !overflow ? (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Long errors scroll independently and need keyboard access.
            <p className="download-submit-error" role="alert" tabIndex={0}>
              {submitError}
            </p>
          ) : null}
          <DownloadDialogFooter
            readyCount={submissionDrafts.length}
            invalidCount={invalidCount}
            blocked={overflow}
            duplicateCount={duplicateCount}
            isSubmitting={isSubmitting}
          />
        </form>
      )}
    </dialog>
  );
}
