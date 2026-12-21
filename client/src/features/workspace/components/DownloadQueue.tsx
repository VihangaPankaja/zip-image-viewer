import { visiblePercent } from "../workspaceProgress";
import { DownloadActionButton } from "./DownloadActionButton";
import { queueGroup, QueueFilters } from "./QueueFilters";
import { DownloadListStatus, DownloadReorderError } from "./DownloadListStatus";
import { TorrentReviewAction } from "./TorrentFileDialog";
import { ArchiveReviewAction } from "./ArchiveFileDialog";
import { ArchivePasswordAction } from "./ArchivePasswordAction";
import { ArchiveVolumesAction } from "./ArchiveVolumesAction";
import { DownloadRetryAction, DownloadRetryReport } from "./DownloadRetryActions";
import { useLayoutEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { Job, TorrentPriority } from "../../../../../shared/contracts";
import { DownloadTelemetry } from "./DownloadTelemetry";
import { downloadTitle, type QueueRetryActions } from "../useQueueRetryActions";

type DownloadManagerProps = {
  jobs: readonly Job[];
  listStatus: "pending" | "error" | "success";
  listRefreshing: boolean;
  onRefresh: () => void;
  onCancel: (id: string) => void;
  onConfirm: (id: string) => Promise<void>;
  onOpenSession: (id: string) => void;
  onPause: (id: string) => void;
  onRemove: (id: string) => void;
  onReorder: (ids: string[]) => Promise<unknown>;
  onResume: (id: string) => void;
  retry: QueueRetryActions;
  onSelectFiles: (id: string, fileIds: string[]) => Promise<void>;
  onFilePriority: (id: string, fileId: string, priority: TorrentPriority) => Promise<void>;
};

function moveJob(ids: string[], from: number, to: number): string[] {
  if (to < 0 || to >= ids.length || from === to) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

type RowRetryProps = {
  retryBlocked: boolean;
  retryOne: (job: Job) => void;
};

type JobActionsProps = { job: Job } & RowRetryProps &
  Pick<
    DownloadManagerProps,
    | "onCancel"
    | "onConfirm"
    | "onOpenSession"
    | "onPause"
    | "onRemove"
    | "onResume"
    | "onSelectFiles"
    | "onFilePriority"
  >;

function JobActions({ job, retryBlocked, retryOne, ...actions }: JobActionsProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const confirm = async () => {
    setIsConfirming(true);
    setConfirmError("");
    try {
      await actions.onConfirm(job.id);
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "Could not confirm this download.");
    } finally {
      setIsConfirming(false);
    }
  };
  const terminal = ["ready", "cancelled", "error"].includes(job.status);
  const retained = job.sourceKind === "torrent" || job.retained;
  return (
    <div className="download-row-actions">
      <ArchivePasswordAction job={job} />
      <ArchiveVolumesAction job={job} />
      <ArchiveReviewAction job={job} />
      <TorrentReviewAction
        job={job}
        onSubmit={actions.onSelectFiles}
        onPriorityChange={actions.onFilePriority}
      />
      {job.status === "awaiting_confirmation" ? (
        <DownloadActionButton job={job} disabled={isConfirming} onClick={() => void confirm()}>
          {isConfirming ? "Confirming…" : "Confirm & download"}
        </DownloadActionButton>
      ) : null}
      {confirmError ? (
        <p className="download-confirm-error" role="alert">
          {confirmError}
        </p>
      ) : null}
      {job.status === "paused" ? (
        <DownloadActionButton job={job} onClick={() => actions.onResume(job.id)}>
          Resume
        </DownloadActionButton>
      ) : job.canPause ? (
        <DownloadActionButton job={job} onClick={() => actions.onPause(job.id)}>
          Pause
        </DownloadActionButton>
      ) : null}
      {job.status === "ready" ? (
        <DownloadActionButton job={job} onClick={() => actions.onOpenSession(job.id)}>
          Open
        </DownloadActionButton>
      ) : null}
      {(job.status === "error" || job.status === "cancelled") &&
      (job.sourceKind !== "local" || job.localFile?.complete) ? (
        <DownloadActionButton job={job} disabled={retryBlocked} onClick={() => retryOne(job)}>
          Retry
        </DownloadActionButton>
      ) : null}
      <DownloadActionButton
        job={job}
        disabled={job.status === "extracting" && job.extraction?.stage === "cancelling"}
        onClick={() =>
          terminal
            ? (!retained ||
                window.confirm(
                  "Delete this retained download and all its downloaded files? This cannot be undone.",
                )) &&
              actions.onRemove(job.id)
            : actions.onCancel(job.id)
        }
      >
        {terminal
          ? retained
            ? "Delete files"
            : "Remove from queue"
          : job.extraction?.stage === "cancelling"
            ? "Cancelling…"
            : "Cancel"}
      </DownloadActionButton>
    </div>
  );
}

function usePriorityFocus(index: number, jobCount: number) {
  const focusedArrowRef = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const arrow = focusedArrowRef.current;
    if (arrow?.disabled) {
      arrow.parentElement?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
    }
  }, [index, jobCount]);
  return focusedArrowRef;
}

function DownloadProgress({ job }: { job: Job }) {
  const percent = visiblePercent(job);
  return (
    <div className="download-progress-line">
      <progress
        aria-label={`${downloadTitle(job)} progress`}
        value={percent ?? undefined}
        max="100"
      />
      <b>{percent == null ? "Unknown" : `${Math.floor(percent)}%`}</b>
    </div>
  );
}
function DownloadRow({
  job,
  index,
  jobCount,
  ids,
  onDrop,
  onDragStart,
  ...actions
}: {
  job: Job;
  index: number;
  jobCount: number;
  ids: string[];
  onDrop: (event: DragEvent<HTMLElement>, id: string) => void;
  onDragStart: (id: string) => void;
  onReorder: (ids: string[]) => void;
} & Omit<DownloadManagerProps, "onReorder"> &
  RowRetryProps) {
  const focusedArrowRef = usePriorityFocus(index, jobCount);
  return (
    <li
      className={`download-row status-${job.status}`}
      draggable
      onDragStart={() => onDragStart(job.id)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => onDrop(event, job.id)}
    >
      <div
        className="download-priority"
        onFocus={(event) => {
          if (event.target instanceof HTMLButtonElement) focusedArrowRef.current = event.target;
        }}
        onBlur={() => {
          focusedArrowRef.current = null;
        }}
        aria-label={`Priority ${String(index + 1)}`}
      >
        <span>{String(index + 1).padStart(2, "0")}</span>
        <button
          type="button"
          aria-label={`Move earlier: ${downloadTitle(job)}`}
          disabled={index === 0}
          onClick={() => actions.onReorder(moveJob(ids, index, index - 1))}
        >
          ↑
        </button>
        <button
          type="button"
          aria-label={`Move later: ${downloadTitle(job)}`}
          disabled={index === jobCount - 1}
          onClick={() => actions.onReorder(moveJob(ids, index, index + 1))}
        >
          ↓
        </button>
      </div>
      <div className="download-row-main">
        <div className="download-row-title">
          <strong title={job.url}>{downloadTitle(job)}</strong>
          <span role="status" aria-label={downloadTitle(job)} aria-atomic="true">
            {job.phase === "downloading" && job.isStalled
              ? "stalled"
              : job.phase === "indexing"
                ? "indexing"
                : job.status.replaceAll("_", " ")}
          </span>
        </div>
        <DownloadProgress job={job} />
        <DownloadTelemetry job={job} />
        <TorrentSelectionSummary job={job} />
        {job.message ? <p className="download-status-message">{job.message}</p> : null}
        <code>{job.sourceKind === "local" ? "Local file" : job.url}</code>
      </div>
      <JobActions job={job} {...actions} />
    </li>
  );
}

export function DownloadManager(props: DownloadManagerProps) {
  const jobs = useMemo(
    () => [...props.jobs].sort((a, b) => a.queuePosition - b.queuePosition),
    [props.jobs],
  );
  const ids = jobs.map(({ id }) => id);
  const [filter, setFilter] = useState("All");
  const visible = jobs
    .map((job, index) => ({ job, index }))
    .filter(({ job }) => filter === "All" || queueGroup(job.status) === filter);
  const { retry } = props;
  const [draggedId, setDraggedId] = useState("");
  const [reorderError, setReorderError] = useState("");
  const reorder = async (order: string[]) => {
    setReorderError("");
    try {
      await props.onReorder(order);
    } catch (error) {
      setReorderError(error instanceof Error ? error.message : "Could not move the download.");
    }
  };
  const dropOn = (event: DragEvent<HTMLElement>, targetId: string) => {
    event.preventDefault();
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from >= 0 && to >= 0 && from !== to) void reorder(moveJob(ids, from, to));
    setDraggedId("");
  };
  return (
    <section className="download-manager" aria-labelledby="downloads-title">
      <header className="download-manager-header">
        <div>
          <h2 id="downloads-title" tabIndex={-1}>
            Downloads
          </h2>
          {jobs.length ? <p>Drag downloads or use the arrows to change their priority.</p> : null}
        </div>
        <DownloadRetryAction retry={retry} />
      </header>
      <QueueFilters
        total={jobs.length}
        count={visible.length}
        filter={filter}
        setFilter={setFilter}
      />
      <DownloadRetryReport retry={retry} />
      <DownloadReorderError error={reorderError} />
      <DownloadListStatus
        status={props.listStatus}
        refreshing={props.listRefreshing}
        hasCachedJobs={jobs.length > 0}
        onRefresh={props.onRefresh}
      />
      {jobs.length ? (
        <ol className="download-list">
          {visible.map(({ job, index }) => (
            <DownloadRow
              key={job.id}
              {...props}
              job={job}
              index={index}
              jobCount={jobs.length}
              ids={ids}
              onReorder={(order) => void reorder(order)}
              onDrop={dropOn}
              onDragStart={setDraggedId}
              retryBlocked={retry.busy}
              retryOne={retry.retryOne}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function TorrentSelectionSummary({ job }: { job: Job }) {
  const selected = job.torrentFiles.filter((file) => file.selected);
  if (!selected.length) return null;
  const complete = selected.filter((file) => file.complete).length;
  return (
    <p className="torrent-selection-summary" role="status" aria-atomic="true">
      {selected.length} of {job.torrentFiles.length} files selected · {complete} complete
    </p>
  );
}
