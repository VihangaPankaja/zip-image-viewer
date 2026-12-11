import { useMemo, useState } from "react";
import type { ArchiveManifest } from "../../../../../shared/contracts";
import { formatTransferBytes } from "../../../lib/formatterUtils";
import { archiveFiles } from "../archiveChoices";

export const archivePageSize = 100;

export function ArchivePagination({
  count,
  page,
  setPage,
  busy = false,
}: {
  count: number;
  page: number;
  setPage: (page: number) => void;
  busy?: boolean;
}) {
  if (count <= archivePageSize) return null;
  return (
    <nav className="torrent-file-pagination" aria-label="ZIP file pages">
      <button
        className="ghost-button"
        type="button"
        disabled={busy || page === 0}
        onClick={() => setPage(page - 1)}
      >
        Previous files
      </button>
      <span>
        {page * archivePageSize + 1}–{Math.min(count, (page + 1) * archivePageSize)} of {count}
      </span>
      <button
        className="ghost-button"
        type="button"
        disabled={busy || (page + 1) * archivePageSize >= count}
        onClick={() => setPage(page + 1)}
      >
        Next files
      </button>
    </nav>
  );
}

export function ArchiveManifestView({ manifest }: { manifest: ArchiveManifest }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const files = useMemo(() => archiveFiles(manifest), [manifest]);
  const visible = useMemo(
    () => files.filter(({ path }) => path.toLowerCase().includes(query)),
    [files, query],
  );

  return (
    <div className="archive-file-body">
      <div className="torrent-file-tools">
        <p>All files have been extracted. Use Open in Downloads to browse them in Explore.</p>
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
        <p role="status">
          {visible.length} of {files.length} extracted files
        </p>
      </div>
      <ArchivePagination count={visible.length} page={page} setPage={setPage} />
      {visible.length ? (
        <ul className="archive-manifest-list" aria-label="ZIP files">
          {visible.slice(page * archivePageSize, (page + 1) * archivePageSize).map((file) => (
            <li key={file.id}>
              <span>{file.path}</span>
              <span>{formatTransferBytes(file.expandedBytes)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="torrent-file-list">No files match your search.</p>
      )}
    </div>
  );
}
