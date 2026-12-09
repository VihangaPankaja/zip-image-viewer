import type { LookupFunction } from "node:net";
import type { PageDiscovery } from "../../../shared/contracts.js";
import { crawlRobotsPolicy } from "./crawlRobots.js";
import { CRAWL_DEADLINE_MS, CrawlStop, createCrawlRequester } from "./crawlRequest.js";
import { decodePage } from "./decodePage.js";
import { parsePage } from "./parsePage.js";
import { assertPublicPageUrl } from "./publicPageUrl.js";

const MAX_PAGES = 6;
const MAX_RESULTS = 500;

function crawlStatus(error: unknown, deadline: AbortSignal) {
  if (error instanceof CrawlStop) return error.reason;
  return deadline.aborted ? "budget" : "complete";
}

function createCrawlQueue(root: URL, maxDepth: number, allows: (_target: URL) => boolean) {
  const pending = [{ url: root, depth: 0 }];
  const queried = new Set<string>();
  const queued = new Set([root.href]);
  const files = new Map<string, PageDiscovery["items"][number]>();
  let incomplete = false;
  function addFile(item: PageDiscovery["items"][number]) {
    if (files.has(item.url)) return;
    if (files.size < MAX_RESULTS) files.set(item.url, item);
    else incomplete = true;
  }
  function addLinkedPage(target: URL, depth: number) {
    if (
      target.origin !== root.origin ||
      queued.has(target.href) ||
      queried.has(target.href) ||
      !allows(target)
    )
      return;
    if (depth >= maxDepth) {
      incomplete = true;
      return;
    }
    queued.add(target.href);
    pending.push({ url: target, depth: depth + 1 });
  }
  function collect(page: PageDiscovery, depth: number) {
    incomplete ||= page.truncated;
    for (const item of page.items) {
      if (item.kind === "file") addFile(item);
      else addLinkedPage(new URL(item.url), depth);
    }
  }
  return { pending, queried, files, collect, isIncomplete: () => incomplete };
}

export async function crawlPages(
  url: string,
  maxDepth: number,
  options: { signal?: AbortSignal; lookup?: LookupFunction } = {},
) {
  assertPublicPageUrl(url);
  const root = new URL(url);
  root.hash = "";
  const deadline = AbortSignal.timeout(CRAWL_DEADLINE_MS);
  const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;
  const fetcher = createCrawlRequester(root.origin, signal, options.lookup);
  const robots = await fetcher.fetch(new URL("/robots.txt", root), new Set(), () => true, true);
  const policy = crawlRobotsPolicy(new TextDecoder("utf-8", { fatal: true }).decode(robots.body));
  fetcher.pacing.interval = Math.max(fetcher.pacing.interval, policy.delay);
  const inspect = async (target: URL, visited: Set<string>) => {
    const page = await fetcher.fetch(target, visited, policy.allows);
    return parsePage(decodePage(page.body, page.contentType), page.url, signal);
  };
  const queue = createCrawlQueue(root, maxDepth, policy.allows);
  let sourcePage = root.href;
  let pagesInspected = 0;
  let truncated = false;
  let stopReason: "complete" | "budget" | "rate-limited" = "complete";
  for (const entry of queue.pending) {
    if (queue.queried.has(entry.url.href)) continue;
    if (pagesInspected >= MAX_PAGES || queue.files.size >= MAX_RESULTS) {
      stopReason = "budget";
      break;
    }
    try {
      const page = await inspect(entry.url, queue.queried);
      if (!pagesInspected) sourcePage = page.sourcePage;
      pagesInspected++;
      queue.collect(page, entry.depth);
    } catch (error) {
      options.signal?.throwIfAborted();
      if (!pagesInspected) throw error;
      truncated = true;
      stopReason = crawlStatus(error, deadline);
      if (stopReason !== "complete") break;
    }
  }
  return {
    sourcePage,
    items: [...queue.files.values()],
    pagesInspected,
    truncated: truncated || queue.isIncomplete() || stopReason !== "complete",
    stopReason,
  };
}
