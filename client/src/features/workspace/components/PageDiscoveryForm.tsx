import { DownloadUrlListExport } from "./DownloadUrlListControls";
import { useEffect, useRef, useState } from "react";
import {
  DiscoveryCrawlGroups,
  DiscoveryCrawlOption,
  DiscoveryCrawlSummary,
  groupDiscoveryCandidates,
  isCrawlResult,
} from "./DiscoveryCrawlControls";
import type { PageDiscovery } from "../../../../../shared/contracts";
import type { DownloadOptions } from "../../../types/download";
import { matchesDiscoveryPattern } from "../discoveryPatterns";
import { DISCOVERY_SELECTION_LIMIT, usePageDiscovery } from "../usePageDiscovery";
import { CandidatePatterns } from "./CandidatePatterns";

type Props = {
  defaultOptions: DownloadOptions;
  onSubmit: (
    _items: { url: string; downloadOptions: DownloadOptions; sourcePreference: "auto" }[],
  ) => Promise<void>;
  onBack: () => void;
  onClose: () => void;
};
type Discovery = ReturnType<typeof usePageDiscovery>;
type Candidate = PageDiscovery["items"][number];
const PAGE_SIZE = 20;

function matchingCandidates(items: Candidate[], filters: Discovery["filters"]) {
  const query = filters.name.trim().toLowerCase();
  const include = filters.include.trim();
  const exclude = filters.exclude.trim();
  return items.filter(
    (item) =>
      item.kind === "file" &&
      (!filters.type || item.type === filters.type) &&
      item.name.toLowerCase().includes(query) &&
      (!include || matchesDiscoveryPattern(item.name, include)) &&
      (!exclude || !matchesDiscoveryPattern(item.name, exclude)),
  );
}

function CandidateRow({
  item,
  discovery,
  busy,
}: {
  item: Candidate;
  discovery: Discovery;
  busy: boolean;
}) {
  const selected = discovery.selected.has(item.url);
  return (
    <label className="discovery-candidate" aria-label={item.name}>
      <input
        type="checkbox"
        checked={selected}
        disabled={
          busy ||
          item.kind === "page" ||
          (!selected && discovery.selected.size >= DISCOVERY_SELECTION_LIMIT)
        }
        onChange={() => discovery.toggle(item.url)}
      />
      <span className="discovery-candidate-content">
        <strong>{item.name}</strong>
        <span className="discovery-url" title={item.url}>
          {item.url}
        </span>
        <span className="discovery-meta">
          {item.kind === "file" ? "File candidate" : "Page / unconfirmed"} · {item.type} ·{" "}
          {item.confidence} confidence · Size unknown
        </span>
      </span>
    </label>
  );
}

function CandidateFilters({
  discovery,
  types,
  matches,
  busy,
}: {
  discovery: Discovery;
  types: string[];
  matches: Candidate[];
  busy: boolean;
}) {
  const missing = matches.filter((item) => !discovery.selected.has(item.url));
  const hiddenCount = discovery.selected.size - (matches.length - missing.length);
  const overLimit = discovery.selected.size + missing.length > DISCOVERY_SELECTION_LIMIT;
  return (
    <div className="discovery-filters">
      <div className="discovery-filter-fields">
        <label>
          Filter by filename
          <input
            type="search"
            value={discovery.filters.name}
            maxLength={300}
            disabled={busy}
            onChange={(event) => discovery.updateFilter("name", event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        </label>
        <label>
          File type
          <select
            value={discovery.filters.type}
            disabled={busy}
            onChange={(event) => discovery.updateFilter("type", event.currentTarget.value)}
          >
            <option value="">All file types</option>
            {types.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
      </div>
      <CandidatePatterns discovery={discovery} busy={busy} />
      <div className="discovery-filter-actions">
        <button
          className="ghost-button"
          type="button"
          disabled={busy || overLimit || missing.length === 0}
          onClick={() => discovery.selectMatches(missing.map((item) => item.url))}
        >
          Select all matching
        </button>
        <button
          className="ghost-button"
          type="button"
          disabled={busy || discovery.selected.size === 0}
          onClick={discovery.clearSelection}
        >
          Clear selection
        </button>
      </div>
      <p className="discovery-meta" role="status">
        {matches.length
          ? `Matching file candidates: ${matches.length}.`
          : "No file candidates match these filters."}{" "}
        {hiddenCount > 0 ? <span>{hiddenCount} selected outside these filters.</span> : null}
        {overLimit ? " Narrow the filters or deselect files to stay within 50." : null}
      </p>
    </div>
  );
}

function CandidatePagination({
  discovery,
  total,
  busy,
}: {
  discovery: Discovery;
  total: number;
  busy: boolean;
}) {
  if (total <= PAGE_SIZE) return null;
  const start = discovery.page * PAGE_SIZE;
  return (
    <nav className="discovery-pagination" aria-label="Link pages">
      <button
        className="ghost-button"
        type="button"
        disabled={!discovery.page || busy}
        onClick={() => discovery.setPage(discovery.page - 1)}
      >
        Previous links
      </button>
      <span>
        {start + 1}–{Math.min(start + PAGE_SIZE, total)} of {total}
      </span>
      <button
        className="ghost-button"
        type="button"
        disabled={start + PAGE_SIZE >= total || busy}
        onClick={() => discovery.setPage(discovery.page + 1)}
      >
        Next links
      </button>
    </nav>
  );
}

function CandidateList({ discovery, busy }: { discovery: Discovery; busy: boolean }) {
  const data = discovery.inspection.data;
  if (!data) return null;
  const matches = matchingCandidates(data.items, discovery.filters);
  const types = [
    ...new Set(data.items.filter((item) => item.kind === "file").map((item) => item.type)),
  ].sort();
  const visible = Object.values(discovery.filters).some((value) => value.trim())
    ? matches
    : data.items;
  const crawl = isCrawlResult(data);
  const ordered = crawl ? [...groupDiscoveryCandidates(visible).values()].flat() : visible;
  const start = discovery.page * PAGE_SIZE;
  const pageItems = ordered.slice(start, start + PAGE_SIZE);
  const row = (item: Candidate) => (
    <CandidateRow key={item.url} item={item} discovery={discovery} busy={busy} />
  );
  return (
    <section className="discovery-results" aria-label="Discovered links">
      <p className="discovery-meta">
        {crawl ? "Starting page" : "Source page"}{" "}
        <span className="discovery-url">{data.sourcePage}</span>
      </p>
      <p role="status">
        {data.items.length} links found.{" "}
        {data.items.length
          ? "Select up to 50 file candidates. Files are not fetched until you add them."
          : "No public download links found. Try a different page or use direct links."}
      </p>
      {crawl ? <DiscoveryCrawlSummary data={data} /> : null}
      {!crawl && data.truncated ? (
        <p>Showing the first 500 links. Inspect a more specific page to find others.</p>
      ) : null}
      {types.length > 0 ? (
        <CandidateFilters discovery={discovery} types={types} matches={matches} busy={busy} />
      ) : null}
      {crawl ? <DiscoveryCrawlGroups items={pageItems} renderItem={row} /> : pageItems.map(row)}
      <CandidatePagination discovery={discovery} total={visible.length} busy={busy} />
    </section>
  );
}

function useSelectedSubmission(
  defaultOptions: DownloadOptions,
  onSubmit: Props["onSubmit"],
  discovery: Discovery,
) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const busy = adding || discovery.inspection.isPending;
  const addSelected = async () => {
    if (busy || !discovery.selected.size) return;
    setAdding(true);
    setError("");
    try {
      await onSubmit(
        [...discovery.selected].map((url) => ({
          url,
          downloadOptions: structuredClone(defaultOptions),
          sourcePreference: "auto",
        })),
      );
      discovery.reset();
      discovery.setUrl("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not add selected files.");
    } finally {
      setAdding(false);
    }
  };
  return { busy, adding, error, setError, addSelected };
}

function PageSearch({ discovery, busy }: { discovery: Discovery; busy: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  return (
    <div className="download-compose">
      <label>
        <span>Page URL</span>
        <input
          ref={inputRef}
          type="url"
          required
          maxLength={2048}
          value={discovery.url}
          disabled={busy}
          placeholder="https://example.com/downloads"
          onChange={(event) => discovery.setUrl(event.currentTarget.value)}
        />
      </label>
      <DiscoveryCrawlOption
        depth={discovery.crawlDepth}
        setDepth={discovery.setCrawlDepth}
        busy={busy}
      />
      <p className="discovery-meta">
        {discovery.crawlDepth
          ? "Only inspects public HTML pages on this site. Files are not downloaded during inspection."
          : "Inspects one public HTML page. File types are hints; sizes stay unknown until download."}
      </p>
      {discovery.inspection.isPending ? (
        <button type="button" className="ghost-button" onClick={discovery.cancel}>
          Cancel inspection
        </button>
      ) : (
        <button className="ghost-button" type="submit" disabled={busy || !discovery.url.trim()}>
          {discovery.crawlDepth ? "Inspect linked pages" : "Inspect page"}
        </button>
      )}
      {discovery.inspection.isPending ? (
        <p role="status">
          {discovery.crawlDepth ? "Inspecting linked pages…" : "Inspecting page…"}
        </p>
      ) : null}
    </div>
  );
}

export function PageDiscoveryForm({ defaultOptions, onSubmit, onBack, onClose }: Props) {
  const discovery = usePageDiscovery();
  const submission = useSelectedSubmission(defaultOptions, onSubmit, discovery);
  const { busy, adding, error, setError, addSelected } = submission;
  return (
    <form
      className="download-dialog-sheet"
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        if (!busy) discovery.inspect();
      }}
    >
      <header>
        <h2 id="download-dialog-title">Find downloads on a page</h2>
        <button type="button" className="ghost-button" disabled={adding} onClick={onBack}>
          Direct links
        </button>
        <button type="button" className="ghost-button" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="download-dialog-body">
        <PageSearch discovery={discovery} busy={busy} />
        <CandidateList discovery={discovery} busy={busy} />
      </div>
      {error || discovery.inspection.error ? (
        <p className="download-submit-error" role="alert">
          {error || discovery.inspection.error?.message}
        </p>
      ) : null}
      <footer>
        <DownloadUrlListExport
          selected={discovery.selected}
          disabled={busy}
          limit={DISCOVERY_SELECTION_LIMIT}
        />
        <button
          className="primary-button"
          type="button"
          disabled={busy || !discovery.selected.size}
          onClick={() => void addSelected()}
        >
          {adding ? "Adding…" : "Add selected"}
        </button>
      </footer>
    </form>
  );
}
