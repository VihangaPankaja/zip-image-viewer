import { ApplicationError } from "../../domain/models.js";
import { inspectPage } from "../../infrastructure/discovery/inspectPage.js";

import { crawlPages } from "../../infrastructure/discovery/crawlPages.js";

let activeInspections = 0;
let crawling = false;

export async function discoverPage(url: string, signal?: AbortSignal) {
  if (crawling)
    throw new ApplicationError(
      "CONFLICT",
      "Page discovery is already active. Try again shortly.",
      409,
    );
  if (activeInspections >= 2)
    throw new ApplicationError(
      "CONFLICT",
      "Two pages are already being inspected. Try again shortly.",
      409,
    );
  activeInspections++;
  try {
    return await inspectPage(url, { signal });
  } catch {
    // Network errors may contain signed URLs or credentials from a hostile response.
    throw new ApplicationError(
      "INVALID_INPUT",
      "Could not inspect this public HTML page. Check the URL and access permissions. Pages must finish within 10 seconds and contain at most 2 MiB of HTML.",
      400,
    );
  } finally {
    activeInspections--;
  }
}

export async function discoverLinkedPages(url: string, maxDepth: number, signal?: AbortSignal) {
  if (crawling || activeInspections > 0)
    throw new ApplicationError(
      "CONFLICT",
      "Page discovery is already active. Try again shortly.",
      409,
    );
  crawling = true;
  try {
    return await crawlPages(url, maxDepth, { signal });
  } catch {
    // Do not expose request errors that may contain URL query parameters.
    throw new ApplicationError(
      "INVALID_INPUT",
      "Could not start a crawl of this public HTML page. Check the URL, access and robots.txt rules.",
      400,
    );
  } finally {
    crawling = false;
  }
}
