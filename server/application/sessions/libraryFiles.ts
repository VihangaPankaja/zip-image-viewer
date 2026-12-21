import { createHash } from "node:crypto";
import { lstat, realpath, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import type { SessionJob, Session, ExplorerNode } from "../../domain/models.js";
import { listExtractedEntries } from "../../infrastructure/archive/listExtractedEntries.js";
import { hashDownloadFile } from "../../infrastructure/downloads/httpCheckpoint.js";
import {
  assertHttpWorkspace,
  httpSourcePath,
} from "../../infrastructure/downloads/httpWorkspace.js";

async function ownedDirectory(job: SessionJob, name: string) {
  const dir = path.join(job.workspaceDir, name);
  if (
    !(await lstat(dir)).isDirectory() ||
    (await realpath(dir)) !== path.join(await realpath(job.workspaceDir), name)
  )
    throw new Error("Invalid library directory.");
  return dir;
}

function publishedFiles(tree: ExplorerNode) {
  const files = new Map<string, number | undefined>();
  const pending = [tree];
  while (pending.length) {
    const node = pending.pop();
    if (node?.type === "file") files.set(node.path, node.size);
    else if (node?.children) for (const child of node.children) pending.push(child);
  }
  return files;
}

export async function inspectLibrary(job: SessionJob, session?: Session) {
  await assertHttpWorkspace(job);
  const root = await ownedDirectory(job, "extracted");
  if (root !== job.extractDir) throw new Error("Library ownership mismatch.");
  const entries = await listExtractedEntries(root);
  const files = session && publishedFiles(session.tree);
  const hash = createHash("sha256");
  for (const entry of entries.sort((a, b) => (a.relativePath < b.relativePath ? -1 : 1))) {
    const name = entry.relativePath;
    if (entry.type === "file") {
      if (files && files.get(name) !== entry.size) throw new Error("Library contents changed.");
      files?.delete(name);
    }
    hash.update(
      JSON.stringify([
        name,
        entry.type,
        entry.type === "file" ? await hashDownloadFile(path.join(root, name)) : null,
      ]),
    );
  }
  if (files?.size) throw new Error("Library files missing.");
  return { entries, digest: hash.digest("hex") };
}

export async function originalFiles(job: SessionJob, allowMissing = false) {
  await assertHttpWorkspace(job);
  if (job.zipPath !== httpSourcePath(job)) throw new Error("Original ownership mismatch.");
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

export async function discardOriginals(files: string[]) {
  for (const filename of files) await rm(filename);
}

export async function removeEmptyDirectory(directory: string) {
  await rmdir(directory).catch((error: unknown) => {
    if (
      (error as NodeJS.ErrnoException).code !== "ENOTEMPTY" &&
      (error as NodeJS.ErrnoException).code !== "ENOENT"
    )
      throw error;
  });
}
