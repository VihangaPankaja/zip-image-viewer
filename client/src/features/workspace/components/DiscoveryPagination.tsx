export function DiscoveryPagination({
  page,
  pageSize,
  total,
  setPage,
  busy,
}: {
  page: number;
  pageSize: number;
  total: number;
  setPage: (_page: number) => void;
  busy: boolean;
}) {
  if (total <= pageSize) return null;
  const start = page * pageSize;
  return (
    <nav className="discovery-pagination" aria-label="Link pages">
      <button
        className="ghost-button"
        type="button"
        disabled={!page || busy}
        onClick={() => setPage(page - 1)}
      >
        Previous links
      </button>
      <span>
        {start + 1}–{Math.min(start + pageSize, total)} of {total}
      </span>
      <button
        className="ghost-button"
        type="button"
        disabled={start + pageSize >= total || busy}
        onClick={() => setPage(page + 1)}
      >
        Next links
      </button>
    </nav>
  );
}
