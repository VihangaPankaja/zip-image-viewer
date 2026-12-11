import type { ReactNode } from "react";
import type { PageCrawl, PageDiscovery } from "../../../../../shared/contracts";
import type { CrawlDepth } from "../usePageDiscovery";

type Candidate = PageDiscovery["items"][number];

export function isCrawlResult(data: PageDiscovery | PageCrawl): data is PageCrawl {
  return "pagesInspected" in data;
}

export function DiscoveryCrawlOption({
  depth,
  setDepth,
  busy,
}: {
  depth: CrawlDepth;
  setDepth: (_depth: CrawlDepth) => void;
  busy: boolean;
}) {
  return (
    <label>
      <span>Follow same-site links</span>
      <select
        value={depth}
        disabled={busy}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setDepth(value === "1" ? 1 : value === "2" ? 2 : 0);
        }}
      >
        <option value="0">Off (this page only)</option>
        <option value="1">Follow 1 level</option>
        <option value="2">Follow 2 levels</option>
      </select>
    </label>
  );
}

export function DiscoveryCrawlSummary({ data }: { data: PageCrawl }) {
  let notice: string | undefined;
  if (data.stopReason === "rate-limited")
    notice = "The site rate limit stopped inspection. Results may be incomplete.";
  else if (data.stopReason === "budget")
    notice = "The inspection limit was reached. Results may be incomplete.";
  else if (data.truncated)
    notice = "Some linked pages or results were outside the inspection limits.";
  return (
    <div role="status">
      <span>
        {data.pagesInspected === 1
          ? "1 page inspected."
          : `${data.pagesInspected} pages inspected.`}
      </span>
      {notice ? <p className="discovery-meta">{notice}</p> : null}
    </div>
  );
}

export function groupDiscoveryCandidates(items: Candidate[]) {
  const groups = new Map<string, Candidate[]>();
  for (const item of items) {
    const group = groups.get(item.sourcePage);
    if (group) group.push(item);
    else groups.set(item.sourcePage, [item]);
  }
  return groups;
}

export function DiscoveryCrawlGroups({
  items,
  renderItem,
}: {
  items: Candidate[];
  renderItem: (_item: Candidate) => ReactNode;
}) {
  return [...groupDiscoveryCandidates(items)].map(([source, group]) => (
    <div key={source} role="group" aria-label={source} className="discovery-source-group">
      <h3 className="discovery-meta">
        Found on{" "}
        <span className="discovery-url" title={source}>
          {source}
        </span>
      </h3>
      {group.map(renderItem)}
    </div>
  ));
}
