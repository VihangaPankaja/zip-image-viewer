import { removeDerivedFiles } from "../media/derivedMediaCache.js";
import { createHash } from "node:crypto";
import { lstat, realpath, rm, rmdir, rename, readdir } from "node:fs/promises";
import path from "node:path";
import type { SessionJob } from "../../domain/models.js";
import { listExtractedEntries } from "../archive/listExtractedEntries.js";
import { hashDownloadFile } from "../downloads/httpCheckpoint.js";
import { assertHttpWorkspace, httpSourcePath } from "../downloads/httpWorkspace.js";

async function ownedDirectory(job: SessionJob, name: string) {
  const dir = path.join(job.workspaceDir, name);
  if (
    !(await lstat(dir)).isDirectory() ||
    (await realpath(dir)) !== path.join(await realpath(job.workspaceDir), name)
  )
    throw new Error("Invalid library directory.");
  return dir;
}

export async function libraryDigest(
  root: string,
  entries: Awaited<ReturnType<typeof listExtractedEntries>>,
  signal?: AbortSignal,
) {
  const hash = createHash("sha256");
  const files = entries
    .filter((entry) => entry.type === "file")
    .map((entry) => entry.relativePath)
    .sort();
  for (const name of files) {
    signal?.throwIfAborted();
    hash.update(
      JSON.stringify([name, await hashDownloadFile(path.join(root, name), undefined, signal)]),
    );
  }
  return hash.digest("hex");
}

async function inspectLibrary(job: SessionJob) {
  await assertHttpWorkspace(job);
  const root = await ownedDirectory(job, "extracted");
  if (root !== job.extractDir) throw new Error("Library ownership mismatch.");
  const entries = await listExtractedEntries(root);
  if (!job.publishedDigest || (await libraryDigest(root, entries)) !== job.publishedDigest)
    throw new Error("Stored library could not be verified.");
  return entries;
}

async function originalFiles(job: SessionJob, allowMissing = false) {
  await assertHttpWorkspace(job);
  if (job.zipPath !== httpSourcePath(job)) throw new Error("Original ownership mismatch.");
  if (
    allowMissing &&
    (job.localSource || job.volumeSources) &&
    !(await exists(path.dirname(job.zipPath)))
  )
    return [];
  if (job.localSource) await ownedDirectory(job, "source");
  const volumes = job.volumeSources;
  const folder = volumes && (await ownedDirectory(job, "volumes"));
  const files = folder
    ? volumes.map((v) => ({
        filename: path.join(folder, v.name),
        hash: v.checkpoint?.completedSha256,
      }))
    : [
        {
          filename: job.zipPath,
          hash: job.localSource?.sha256 ?? job.httpDownload?.completedSha256,
        },
      ];
  const verified: string[] = [];
  for (const { filename, hash } of files) {
    const info = await lstat(filename).catch((error: unknown) => {
      if (!allowMissing || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    });
    if (!info) continue;
    if (!info.isFile() || !hash || (await hashDownloadFile(filename)) !== hash)
      throw new Error("Original file changed.");
    verified.push(filename);
  }
  return verified;
}

async function discardOriginals(files: string[]) {
  for (const filename of files) await rm(filename);
}

async function removeEmptyDirectory(directory: string) {
  await rmdir(directory).catch((error: unknown) => {
    if (
      (error as NodeJS.ErrnoException).code !== "ENOTEMPTY" &&
      (error as NodeJS.ErrnoException).code !== "ENOENT"
    )
      throw error;
  });
}

async function exists(filename: string) {
  try {
    await lstat(filename);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

// Persist the unique destination before moving the verified tree. A retry can
// finish a partially removed tree without touching a new extraction.
async function removeExtraction(job: SessionJob) {
  await assertHttpWorkspace(job);
  if (!job.cleanupToken || job.extractDir !== path.join(job.workspaceDir, "extracted"))
    throw new Error("Invalid cleanup ownership.");
  const pending = path.join(job.workspaceDir, ".expiring-" + job.cleanupToken);
  if (await exists(job.extractDir)) {
    await inspectLibrary(job);
    if (await exists(pending)) throw new Error("Unexpected cleanup directory.");
    await rename(job.extractDir, pending);
  }
  await rm(pending, { recursive: true, force: true });
}
async function removeNestedOutput(job: SessionJob) {
  await assertHttpWorkspace(job);
  if (!(await exists(path.join(job.workspaceDir, ".nested-archives")))) return;
  const root = await ownedDirectory(job, ".nested-archives");
  for (const name of await readdir(root)) {
    if (!/^[a-f0-9]{64}$/.test(name)) continue;
    const directory = await ownedDirectory(job, path.join(".nested-archives", name));
    await rm(directory, { recursive: true, force: true });
  }
  await removeEmptyDirectory(root);
}

export const libraryFiles = {
  removeNestedOutput,
  inspectLibrary,
  originalFiles,
  discardOriginals,
  removeDerivedFiles,
  removeExtraction,
  async removeEmptyWorkspace(job: SessionJob) {
    if (job.localSource || job.volumeSources) await removeEmptyDirectory(path.dirname(job.zipPath));
    await removeEmptyDirectory(job.workspaceDir);
  },
};
