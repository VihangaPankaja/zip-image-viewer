import { MAX_HTTP_RETRIES } from "../../../../shared/downloadLimits";
import type { DownloadOptions } from "../../types/download";

export type DownloadItem = {
  url: string;
  downloadOptions: DownloadOptions;
  sourcePreference: "auto" | "http" | "torrent";
};
export type DownloadDraft = DownloadItem & { id: string };

function isTorrentSource(url: string, preference: DownloadDraft["sourcePreference"]) {
  return (
    url.startsWith("magnet:") ||
    preference === "torrent" ||
    (preference === "auto" &&
      URL.canParse(url) &&
      new URL(url).pathname.toLowerCase().endsWith(".torrent"))
  );
}

export function retryLimit(draft: DownloadDraft) {
  return isTorrentSource(draft.url, draft.sourcePreference) ? 8 : MAX_HTTP_RETRIES;
}

export function validRetries(draft: DownloadDraft) {
  const retries = draft.downloadOptions.retry.maxRetries;
  return Number.isInteger(retries) && retries >= 0 && retries <= retryLimit(draft);
}

export function parseDrafts(value: string, defaults: DownloadOptions, capacity: number) {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const overflow = lines.length > capacity;
  return {
    lines: lines.length,
    overflow,
    pendingDrafts: overflow
      ? []
      : lines.map((url, index): DownloadDraft => {
          const downloadOptions = structuredClone(defaults);
          const limit = isTorrentSource(url, "auto") ? 8 : MAX_HTTP_RETRIES;
          const maxRetries = downloadOptions.retry.maxRetries;
          downloadOptions.retry.maxRetries = maxRetries < 0 ? limit : Math.min(maxRetries, limit);
          return {
            id: `download-${String(index)}`,
            url,
            downloadOptions,
            sourcePreference: "auto",
          };
        }),
  };
}

function validHttpUrl(value: string): boolean {
  if (value.startsWith("magnet:")) {
    if (!URL.canParse(value)) return false;
    return new URL(value).searchParams
      .getAll("xt")
      .some((item) => /^urn:btih:(?:[a-f\d]{40}|[a-z2-7]{32})$/i.test(item));
  }
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function validDraft(draft: DownloadDraft): boolean {
  return (
    validHttpUrl(draft.url) &&
    !(draft.url.startsWith("magnet:") && draft.sourcePreference === "http")
  );
}
