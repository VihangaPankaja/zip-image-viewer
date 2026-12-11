import { publicHttpUrlSchema } from "../../../../shared/contracts";
import { getBatchValidationMessage, parseWorkspaceUrls, validDownloadUrl } from "./workspaceUrls";

const MAX_LIST_BYTES = 512 * 1024;

function validImportedUrl(value: string) {
  if (/\p{Cc}/u.test(value)) return false;
  if (!value.startsWith("magnet:")) return publicHttpUrlSchema.safeParse(value).success;
  return (
    value.length <= 8_192 && validDownloadUrl(value) && !new URL(value).searchParams.has("x.pe")
  );
}

async function decodeList(file: File) {
  if (file.size > MAX_LIST_BYTES) throw new Error("A URL list can be at most 512 KiB.");
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Choose a plain UTF-8 text file.");
  }
}

export async function readDownloadUrlList(file: File) {
  const text = await decodeList(file);
  const urls = parseWorkspaceUrls(text);
  if (urls.length === 0) throw new Error("The file must contain at least one public URL.");
  const batchError = getBatchValidationMessage(urls);
  if (batchError) throw new Error(batchError);
  const lines = text.split(/\r?\n/);
  const invalid = lines.findIndex((line) => {
    const url = line.trim();
    return url !== "" && !validImportedUrl(url);
  });
  if (invalid !== -1)
    throw new Error(`Line ${invalid + 1} is not a supported public download URL.`);
  return { urls, duplicateCount: lines.filter((line) => line.trim()).length - urls.length };
}

export function downloadUrlList(urls: Iterable<string>) {
  const blob = new Blob([[...urls].join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "download-urls.txt";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
}
