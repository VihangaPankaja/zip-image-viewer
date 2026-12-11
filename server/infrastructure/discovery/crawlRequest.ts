import { once } from "node:events";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import type { LookupFunction } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import got, { type Response } from "got";
import { CRAWL_USER_AGENT } from "./crawlRobots.js";
import { assertPublicPageUrl, publicPageLookup } from "./publicPageUrl.js";

const MAX_REQUESTS = 10;
export const CRAWL_DEADLINE_MS = 10_000;
const MAX_PAGE_BYTES = 2 * 1024 ** 2;
const MAX_TOTAL_BYTES = 4 * 1024 ** 2;
const MAX_ROBOTS_BYTES = 500 * 1024;
const MAX_REDIRECTS = 3;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const DIRECT_AGENTS = {
  http: new HttpAgent({ keepAlive: false }),
  https: new HttpsAgent({ keepAlive: false }),
};

export class CrawlStop extends Error {
  constructor(readonly reason: "budget" | "rate-limited") {
    super("Page crawl stopped.");
  }
}

function getResponseAction({ statusCode, headers }: Response, robots: boolean) {
  if (statusCode === 429 || headers["retry-after"] !== undefined)
    throw new CrawlStop("rate-limited");
  if (headers.location && REDIRECTS.has(statusCode))
    return { action: "redirect" as const, location: headers.location };
  if (robots && (statusCode === 404 || statusCode === 410)) return { action: "missing" as const };
  const contentType = headers["content-type"] ?? "";
  const accepted = robots
    ? /^text\/plain(?:\s*;|$)/i.test(contentType)
    : /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType);
  if (statusCode !== 200 || !accepted) throw new Error("A linked page was not available.");
  return { action: "read" as const, contentType };
}

async function readBody(
  stream: ReturnType<typeof got.stream>,
  limit: number,
  count: (_bytes: number) => void,
) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    count(buffer.length);
    length += buffer.length;
    if (length > limit) throw new Error("A linked response exceeded its size limit.");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, length);
}

function createBudget(signal: AbortSignal) {
  let requests = 0;
  let bytes = 0;
  let lastStarted: number | undefined;
  const pacing = { interval: 200 };
  async function admit() {
    if (requests >= MAX_REQUESTS || bytes >= MAX_TOTAL_BYTES) throw new CrawlStop("budget");
    if (lastStarted !== undefined) {
      const wait = pacing.interval - (performance.now() - lastStarted);
      if (wait >= CRAWL_DEADLINE_MS) throw new CrawlStop("budget");
      if (wait > 0) await delay(Math.ceil(wait), undefined, { signal });
    }
    signal.throwIfAborted();
    requests++;
    lastStarted = performance.now();
  }
  const count = (length: number) => {
    bytes += length;
    if (bytes > MAX_TOTAL_BYTES) throw new CrawlStop("budget");
  };
  return { admit, count, pacing };
}

export function createCrawlRequester(origin: string, signal: AbortSignal, lookup?: LookupFunction) {
  const budget = createBudget(signal);
  async function request(url: URL, robots: boolean) {
    assertPublicPageUrl(url);
    await budget.admit();
    const stream = got.stream(url, {
      signal,
      // An environment-configured proxy would bypass the socket's public-address lookup.
      agent: DIRECT_AGENTS,
      dnsLookup: lookup ?? publicPageLookup,
      retry: { limit: 0 },
      followRedirect: false,
      throwHttpErrors: false,
      headers: {
        accept: robots ? "text/plain" : "text/html, application/xhtml+xml",
        "user-agent": CRAWL_USER_AGENT,
      },
    });
    try {
      const [response] = (await once(stream, "response")) as [Response];
      const action = getResponseAction(response, robots);
      if (action.action === "redirect") return { redirect: action.location };
      if (action.action === "missing") return { body: Buffer.alloc(0), contentType: "text/plain" };
      const body = await readBody(stream, robots ? MAX_ROBOTS_BYTES : MAX_PAGE_BYTES, budget.count);
      return { body, contentType: action.contentType };
    } finally {
      stream.destroy();
    }
  }
  async function fetch(
    url: URL,
    visited: Set<string>,
    allows: (target: URL) => boolean,
    robots = false,
  ) {
    let current = url;
    for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
      if (current.origin !== origin || visited.has(current.href) || !allows(current))
        throw new Error("A linked page was duplicate, excluded or outside the starting origin.");
      visited.add(current.href);
      const response = await request(current, robots);
      if (response.body) return { ...response, url: current.href };
      current = new URL(response.redirect, current);
      current.hash = "";
    }
    throw new Error("A linked page exceeded the redirect limit.");
  }
  return { fetch, pacing: budget.pacing };
}
