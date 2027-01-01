import { DownloadActionButton } from "./DownloadActionButton";
import { ArchiveManifestView, ArchivePagination, archivePageSize } from "./ArchiveManifestView";
import { ArchiveInspectionFeedback } from "./ArchiveInspectionFeedback";
import { archiveFiles, changeArchiveSelection } from "../archiveChoices";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ArchiveManifest, Job } from "../../../../../shared/contracts";
import { useDismissibleDialog } from "../../../hooks/useModalDialog";
import { formatTransferBytes } from "../../../lib/formatterUtils";
import { workspaceRpc } from "../../../services/orpcClient";
import { FileGroup } from "./TorrentFileGroups";
import { groupFiles } from "./TorrentFileList";

type ArchiveFile = ArchiveManifest["entries"][number] & { size: number };

function useArchiveChoices({
  manifest,
  job,
  onClose,
}: {
  manifest: ArchiveManifest;
  job: Job;
  onClose: () => void;
}) {
  const files = useMemo(() => archiveFiles(manifest), [manifest]);
  const available = useMemo(() => files.filter((file) => !file.extracted), [files]);
  const [selected, setSelected] = useState(() => new Set(available.map((file) => file.id)));
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const client = useQueryClient();
  const submit = useMutation(
    workspaceRpc.archives.select.mutationOptions({
      onSuccess: async () => {
        await client.invalidateQueries();
        onClose();
      },
    }),
  );
  const visible = useMemo(
    () => available.filter((entry) => entry.path.toLowerCase().includes(search.toLowerCase())),
    [available, search],
  );
  const groups = groupFiles(visible.slice(page * archivePageSize, (page + 1) * archivePageSize));
  const matchingGroups = useMemo(() => groupFiles(visible), [visible]);
  const change = (entries: ArchiveFile[], checked: boolean) =>
    setSelected((current) => changeArchiveSelection(current, entries, checked));
  const chosen = useMemo(
    () => available.filter((file) => selected.has(file.id)),
    [available, selected],
  );
  const expanded = useMemo(
    () =>
      files
        .filter((file) => file.extracted || selected.has(file.id))
        .reduce((total, entry) => total + entry.expandedBytes, 0),
    [files, selected],
  );
  const busy = submit.isPending;
  const canSelect = ["awaiting_selection", "ready"].includes(job.status);
  return {
    manifest,
    job,
    files,
    available,
    selected,
    search,
    setSearch,
    page,
    setPage,
    submit,
    visible,
    groups,
    matchingGroups,
    change,
    chosen,
    expanded,
    busy,
    canSelect,
  };
}
type Choices = ReturnType<typeof useArchiveChoices>;

function ArchiveTotals({ choices: { manifest, expanded } }: { choices: Choices }) {
  return (
    <dl className="storage-totals">
      <div>
        <dt>Retained ZIP source</dt>
        <dd>{formatTransferBytes(manifest.sourceBytes)}</dd>
      </div>
      <div>
        <dt>Selected contents after extraction</dt>
        <dd>{formatTransferBytes(expanded)}</dd>
      </div>
      {manifest.disk && (
        <>
          <div>
            <dt>Shared media budget</dt>
            <dd>{formatTransferBytes(manifest.disk.mediaBudgetBytes)}</dd>
          </div>
          <div>
            <dt>Estimated disk after extraction</dt>
            <dd>
              {formatTransferBytes(
                manifest.sourceBytes + expanded + manifest.disk.mediaBudgetBytes,
              )}
            </dd>
          </div>
          <div>
            <dt>Staging reservation</dt>
            <dd>{formatTransferBytes(expanded)}</dd>
          </div>
          <div>
            <dt>Already reserved on volume</dt>
            <dd>{formatTransferBytes(manifest.disk.reservedBytes)}</dd>
          </div>
          <div>
            <dt>Free space safety margin</dt>
            <dd>{formatTransferBytes(manifest.disk.headroomBytes)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

function ArchiveTools({ choices }: { choices: Choices }) {
  const { search, setSearch, setPage, busy, canSelect, available, change, visible } = choices;
  return (
    <div className="torrent-file-tools">
      <p>The ZIP is kept so you can extract more files later.</p>
      <ArchiveTotals choices={choices} />
      <p>
        The estimate includes the full server-wide media budget. Staging needs temporary space for
        all selected files, including previous selections.
      </p>
      <label>
        Search ZIP files
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            setPage(0);
          }}
        />
      </label>
      <div className="torrent-file-bulk">
        <button
          className="ghost-button"
          type="button"
          disabled={busy || !canSelect}
          onClick={() => change(available, true)}
        >
          Select all
        </button>
        <button
          className="ghost-button"
          type="button"
          disabled={busy || !canSelect}
          onClick={() => change(available, false)}
        >
          Select none
        </button>
        <span>
          {visible.length} {visible.length === 1 ? "file" : "files"} available ·{" "}
          {choices.manifest.extractedCount} already extracted
        </span>
      </div>
      <p>
        Folder choices affect matching files across all pages. Select all and Select none include
        files hidden by search.
      </p>
    </div>
  );
}

function ArchiveList({ choices }: { choices: Choices }) {
  const {
    visible,
    page,
    setPage,
    busy,
    canSelect,
    groups,
    matchingGroups,
    selected,
    change,
    available,
  } = choices;
  return (
    <div className="torrent-file-results">
      <ArchivePagination count={visible.length} page={page} setPage={setPage} busy={busy} />
      <div className="torrent-file-list" role="region" aria-label="ZIP files">
        <fieldset className="torrent-file-fields" disabled={busy || !canSelect}>
          {[...groups].map(([folder, entries]) => (
            <FileGroup
              key={folder}
              folder={folder}
              files={entries}
              matchingFiles={
                folder
                  ? visible.filter((entry) => entry.path.startsWith(`${folder}/`))
                  : (matchingGroups.get(folder) ?? entries)
              }
              selected={selected}
              onChange={change}
            />
          ))}
        </fieldset>
        {!visible.length ? (
          <p>
            {available.length
              ? "No files match your search."
              : "All ZIP files have been extracted."}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ArchiveFooter({ choices }: { choices: Choices }) {
  const { chosen, submit, busy, canSelect, job, manifest } = choices;
  return (
    <>
      <div className="torrent-file-feedback">
        <p role="status">
          {chosen.length} {chosen.length === 1 ? "file" : "files"} selected ·{" "}
          {formatTransferBytes(chosen.reduce((total, entry) => total + entry.expandedBytes, 0))}{" "}
          expanded ·{" "}
          {formatTransferBytes(chosen.reduce((total, entry) => total + entry.compressedBytes, 0))}{" "}
          compressed
        </p>
        {submit.error ? (
          <p role="alert" className="download-confirm-error">
            {submit.error.message}
          </p>
        ) : null}
      </div>
      <footer>
        <button
          className="primary-button"
          type="button"
          disabled={!canSelect || busy || !chosen.length}
          onClick={() =>
            submit.mutate({
              id: job.id,
              fingerprint: manifest.fingerprint,
              fileIds: chosen.map((entry) => entry.id),
            })
          }
        >
          {busy ? "Starting…" : "Extract selected files"}
        </button>
      </footer>
    </>
  );
}

function ArchiveChoices(props: { manifest: ArchiveManifest; job: Job; onClose: () => void }) {
  const choices = useArchiveChoices(props);
  return (
    <>
      <div className="archive-file-body">
        <ArchiveTools choices={choices} />
        <ArchiveList choices={choices} />
      </div>
      <ArchiveFooter choices={choices} />
    </>
  );
}

function ArchiveFileDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const dialog = useDismissibleDialog(onClose);
  const manifest = useQuery(
    workspaceRpc.archives.get.queryOptions({
      input: { id: job.id },
      // Extraction can finish while the manifest is already open.
      queryKey: ["archive-manifest", job.id, job.archive?.fingerprint, job.archive?.extractedCount],
      retry: false,
    }),
  );
  const current = manifest.data ?? job.archive;
  const readOnly =
    job.status === "ready" && !!current && current.extractedCount === current.fileCount;
  return (
    <dialog
      ref={dialog.ref}
      className="download-dialog torrent-file-dialog"
      aria-labelledby="archive-file-title"
      onCancel={dialog.onCancel}
    >
      <div className="download-dialog-sheet archive-file-sheet">
        <header>
          <h2 id="archive-file-title">{readOnly ? "View ZIP contents" : "Choose ZIP contents"}</h2>
          <button type="button" className="ghost-button" onClick={dialog.dismiss}>
            Close
          </button>
        </header>
        <ArchiveInspectionFeedback
          pending={manifest.isPending}
          error={manifest.error?.message}
          onRetry={() => void manifest.refetch()}
          label="ZIP"
        />
        {manifest.data &&
          (readOnly ? (
            <ArchiveManifestView key={manifest.data.fingerprint} manifest={manifest.data} />
          ) : (
            <ArchiveChoices
              key={manifest.data.fingerprint}
              manifest={manifest.data}
              job={job}
              onClose={onClose}
            />
          ))}
      </div>
    </dialog>
  );
}

export function ArchiveReviewAction({ job }: { job: Job }) {
  const [open, setOpen] = useState(false);
  if (!job.archive) return null;
  return (
    <>
      <DownloadActionButton
        job={job}
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        {job.status === "awaiting_selection"
          ? "Review ZIP contents"
          : job.status === "ready" && job.archive.extractedCount < job.archive.fileCount
            ? "Extract more"
            : "View ZIP contents"}
      </DownloadActionButton>
      {open ? <ArchiveFileDialog job={job} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
