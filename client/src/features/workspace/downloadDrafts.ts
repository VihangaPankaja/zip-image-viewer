import { MAX_HTTP_RETRIES } from "../../../../shared/downloadLimits";
import type { DownloadOptions } from "../../types/download";

export type DownloadItem = {
  url: string;
  downloadOptions: DownloadOptions;
  sourcePreference: "auto" | "http" | "torrent";
};
export type DownloadDraft = DownloadItem & { id: string; retryOverride?: number };

export function isTorrentDraft({ url, sourcePreference }: DownloadDraft) {
  return (
    sourcePreference === "torrent" ||
    (sourcePreference === "auto" &&
      (url.startsWith("magnet:") ||
        (URL.canParse(url) && new URL(url).pathname.toLowerCase().endsWith(".torrent"))))
  );
}

export function retryLimit(draft: DownloadDraft) {
  return isTorrentDraft(draft) ? 8 : MAX_HTTP_RETRIES;
}

export function draftRetries(draft: DownloadDraft) {
  if (draft.retryOverride !== undefined) return draft.retryOverride;
  const configured = draft.downloadOptions.retry.maxRetries;
  if (configured === -1 && isTorrentDraft(draft)) return -1;
  const limit = retryLimit(draft);
  return configured < 0 ? limit : Math.min(configured, limit);
}

export function validRetries(draft: DownloadDraft) {
  const retries = draftRetries(draft);
  return (
    Number.isInteger(retries) &&
    retries >= (isTorrentDraft(draft) ? -1 : 0) &&
    retries <= retryLimit(draft)
  );
}

export function toDownloadItem(draft: DownloadDraft): DownloadItem {
  return {
    url: draft.url,
    sourcePreference: draft.sourcePreference,
    downloadOptions: {
      ...draft.downloadOptions,
      retry: { ...draft.downloadOptions.retry, maxRetries: draftRetries(draft) },
    },
  };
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
      : lines.map((url, index): DownloadDraft => ({
          id: `download-${String(index)}`,
          url,
          downloadOptions: structuredClone(defaults),
          sourcePreference: "auto",
        })),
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
