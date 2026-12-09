import got from "got";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import type { LookupFunction } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { type DiscoveredFileSizes, DISCOVERY_SIZE_BATCH_LIMIT } from "../../../shared/contracts.js";
import { assertPublicPageUrl, publicPageLookup } from "./publicPageUrl.js";

// Direct agents ensure the connection uses the same checked DNS answer even when
// Node's global agents are configured for an environment proxy.
const agents = { http: new HttpAgent(), https: new HttpsAgent() };

type Headers = Record<string, string | string[] | undefined>;

function hasFileResponse(headers: Headers): boolean {
  const encoding = String(headers["content-encoding"] ?? "")
    .trim()
    .toLowerCase();
  const contentType = String(headers["content-type"] ?? "");
  return (
    (!encoding || encoding === "identity") &&
    headers["content-range"] === undefined &&
    !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)
  );
}

function announcedSize(headers: Headers): number | null {
  const length = headers["content-length"];
  if (!hasFileResponse(headers) || typeof length !== "string" || !/^\d{1,16}$/.test(length))
    return null;
  const size = Number(length);
  return Number.isSafeInteger(size) ? size : null;
}

async function probe(
  url: string,
  signal: AbortSignal,
  lookup: LookupFunction,
): Promise<{ sizeBytes: number | null; stop: boolean }> {
  const response = await got.head(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(1_500)]),
    agent: agents,
    dnsLookup: lookup,
    followRedirect: false,
    retry: { limit: 0 },
    throwHttpErrors: false,
    headers: { "accept-encoding": "identity" },
  });
  return {
    sizeBytes: response.statusCode === 200 ? announcedSize(response.headers) : null,
    stop:
      response.statusCode === 429 ||
      (response.statusCode === 503 && response.headers["retry-after"] !== undefined),
  };
}

export async function probeFileSizes(
  urls: readonly string[],
  options: { signal?: AbortSignal; lookup?: LookupFunction } = {},
): Promise<DiscoveredFileSizes> {
  options.signal?.throwIfAborted();
  const unique = [...new Set(urls)];
  if (unique.length > DISCOVERY_SIZE_BATCH_LIMIT) throw new Error("Too many size checks.");
  const signal = AbortSignal.any([
    AbortSignal.timeout(8_000),
    ...(options.signal ? [options.signal] : []),
  ]);
  const items: DiscoveredFileSizes["items"] = [];
  for (const url of unique) {
    try {
      await wait(200, undefined, { signal });
      assertPublicPageUrl(url);
      const result = await probe(url, signal, options.lookup ?? publicPageLookup);
      if (result.stop) break;
      items.push({ url, sizeBytes: result.sizeBytes });
    } catch {
      options.signal?.throwIfAborted();
      if (signal.aborted) break;
      items.push({ url, sizeBytes: null });
    }
  }
  return { items, incomplete: items.length < unique.length };
}
