import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Session, VideoRendition, VideoTranscodeEntry } from "../../domain/models.js";
import { ApplicationError } from "../../domain/models.js";

const DERIVED_DIRS = [
  "thumbnails",
  "previews",
  "video-thumbnails",
  "video-storyboards",
  "video-transcodes",
  "video-quality",
] as const;
// A playing HLS client requests a segment every few seconds, with idle gaps.
const ACTIVE_PLAYBACK_MS = 30_000;

type Candidate = {
  path: string;
  session: Session;
  size: number;
  modifiedAt: number;
  isTranscode: boolean;
};

async function diskUsage(
  filePath: string,
  seen = new Set<string>(),
  account?: (_file: string, _size: number) => void,
): Promise<{ size: number; modifiedAt: number }> {
  const entry = await lstat(filePath).catch(() => null);
  if (!entry || entry.isSymbolicLink()) return { size: 0, modifiedAt: 0 };
  if (!entry.isDirectory()) {
    const identity = `${entry.dev}:${entry.ino}`;
    if (seen.has(identity)) return { size: 0, modifiedAt: entry.mtimeMs };
    seen.add(identity);
    account?.(filePath, entry.size);
    return { size: entry.size, modifiedAt: entry.mtimeMs };
  }
  let size = 0;
  let modifiedAt = entry.mtimeMs;
  for (const name of await readdir(filePath).catch(() => [])) {
    const child = await diskUsage(path.join(filePath, name), seen, account);
    size += child.size;
    modifiedAt = Math.max(modifiedAt, child.modifiedAt);
  }
  return { size, modifiedAt };
}

// Each nested workspace begins after the source path hash and child session ID.
// Stop at extracted/ so user folders named "previews" count as published files.
function nestedOutputDirectory(relative: string) {
  const parts = relative.split(path.sep);
  let index = 0;
  while (parts[index] === ".nested-archives") index += 3;
  return parts[index];
}

function protectSession(active: Map<string, number>, sessionId: string): () => void {
  active.set(sessionId, (active.get(sessionId) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (active.get(sessionId) ?? 1) - 1;
    if (count) active.set(sessionId, count);
    else active.delete(sessionId);
  };
}

function findRendition(
  transcodes: Map<string, VideoTranscodeEntry>,
  filePath: string,
): VideoRendition | undefined {
  for (const entry of transcodes.values())
    for (const rendition of entry.renditions.values())
      if (rendition.dir === filePath) return rendition;
  return undefined;
}

class DerivedMediaCache {
  private readonly active = new Map<string, number>();
  private readonly preparing = new Map<string, number>();
  private readonly evicting = new Map<string, Promise<void>>();
  private pending: Promise<void> | undefined;
  constructor(
    private readonly sessions: Map<string, Session>,
    private readonly transcodes: Map<string, VideoTranscodeEntry>,
    private readonly budgetBytes: number,
  ) {
    if (!Number.isFinite(budgetBytes) || budgetBytes < 0)
      throw new RangeError("Invalid derived media budget.");
  }

  private protectedByOwner(session: Session): boolean {
    if (session.pinned || session.expiring) return true;
    if (!session.parentSessionId) return false;
    const owner = this.sessions.get(session.parentSessionId);
    return !owner || this.protectedByOwner(owner);
  }

  private async sweep(): Promise<void> {
    const candidates: Candidate[] = [];
    let total = 0;
    for (const session of this.sessions.values()) {
      for (const directory of DERIVED_DIRS) {
        const root = path.join(session.workspaceDir, directory);
        const rootEntry = await lstat(root).catch(() => null);
        if (!rootEntry?.isDirectory() || rootEntry.isSymbolicLink()) continue;
        for (const name of await readdir(root).catch(() => [])) {
          const filePath = path.join(root, name);
          const { size, modifiedAt } = await diskUsage(filePath);
          total += size;
          if (!size) continue;
          candidates.push({
            path: filePath,
            session,
            size,
            modifiedAt,
            isTranscode: directory === "video-transcodes",
          });
        }
      }
    }
    candidates.sort((a, b) => a.modifiedAt - b.modifiedAt);
    for (const candidate of candidates) {
      if (total <= this.budgetBytes) break;
      if (this.sessions.get(candidate.session.id) !== candidate.session) continue;
      if (this.protectedByOwner(candidate.session) || this.active.has(candidate.session.id))
        continue;
      if (this.evicting.has(candidate.session.id)) continue;
      const rendition = candidate.isTranscode
        ? findRendition(this.transcodes, candidate.path)
        : undefined;
      if (rendition?.status === "queued" || rendition?.status === "running") continue;
      if (rendition?.lastAccessedAt && Date.now() - rendition.lastAccessedAt < ACTIVE_PLAYBACK_MS)
        continue;
      const eviction = rm(candidate.path, {
        recursive: true,
        force: true,
      }).finally(() => {
        if (!rendition) return;
        rendition.status = "idle";
        rendition.availableSegments = 0;
      });
      this.evicting.set(candidate.session.id, eviction);
      try {
        await eviction;
      } finally {
        this.evicting.delete(candidate.session.id);
      }
      total -= candidate.size;
    }
    // ponytail: active playback may exceed the budget until its 30-second idle window ends.
  }

  enforce = (): Promise<void> => {
    if (this.pending) return this.pending;
    this.pending = this.sweep().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  };

  storage = async (session: Session) => {
    const seen = new Set<string>();
    let extractedBytes = 0;
    let originalsBytes = 0;
    let previewsBytes = 0;
    let transcodesBytes = 0;
    const separate =
      session.retained &&
      session.jobId &&
      session.extractDir === path.join(session.workspaceDir, "extracted");
    const names = await readdir(session.workspaceDir);
    for (const name of names.sort(
      (a, b) => Number(a === "extracted") - Number(b === "extracted"),
    )) {
      if (separate && name === ".nested-archives") {
        await diskUsage(path.join(session.workspaceDir, name), seen, (file, size) => {
          const directory = nestedOutputDirectory(path.relative(session.workspaceDir, file));
          if (directory === "video-transcodes" || directory === "video-quality")
            transcodesBytes += size;
          else if (DERIVED_DIRS.some((dir) => dir === directory)) previewsBytes += size;
          else extractedBytes += size;
        });
        continue;
      }
      const { size } = await diskUsage(path.join(session.workspaceDir, name), seen);
      if (name === "video-transcodes" || name === "video-quality") transcodesBytes += size;
      else if (DERIVED_DIRS.some((directory) => directory === name)) previewsBytes += size;
      else if (separate && name === "extracted") extractedBytes += size;
      else originalsBytes += size;
    }
    return {
      originalsBytes,
      previewsBytes,
      transcodesBytes,
      ...(separate ? { extractedBytes } : {}),
    };
  };

  mediaActive = (session: Session) => {
    const entries = [...this.transcodes.values()].filter((entry) => entry.sessionId === session.id);
    return (
      this.active.has(session.id) ||
      this.preparing.has(session.id) ||
      entries.some((entry) =>
        [...entry.renditions.values()].some(
          (rendition) =>
            rendition.status === "queued" ||
            rendition.status === "running" ||
            (rendition.lastAccessedAt &&
              Date.now() - rendition.lastAccessedAt < ACTIVE_PLAYBACK_MS),
        ),
      )
    );
  };
  clear = async (session: Session, onCleared?: (_item: Session) => void): Promise<void> => {
    await this.pending;
    const directories = new Set([session.workspaceDir]);
    if (session.retained && session.jobId)
      await addNestedWorkspaces(session.workspaceDir, directories);
    const targets = [...this.sessions.values()].filter((item) =>
      directories.has(item.workspaceDir),
    );
    const busy = targets.find((item) => this.evicting.has(item.id));
    if (busy) {
      await this.evicting.get(busy.id);
      return this.clear(session, onCleared);
    }
    if (targets.some(this.mediaActive))
      throw new ApplicationError(
        "CONFLICT",
        "Media is active. Close playback and wait 30 seconds before clearing the cache.",
        409,
      );
    if (this.sessions.get(session.id) !== session)
      throw new ApplicationError("NOT_FOUND", "Session not found.", 404);
    const removal = (async () => {
      for (const directory of directories) await removeDerivedFiles(directory);
      for (const target of targets) {
        for (const [key, entry] of this.transcodes)
          if (entry.sessionId === target.id) this.transcodes.delete(key);
        onCleared?.(target);
      }
    })();
    for (const target of targets) this.evicting.set(target.id, removal);
    try {
      await removal;
    } finally {
      for (const target of targets) this.evicting.delete(target.id);
    }
  };

  protectSession = (sessionId: string, allowEviction = false) =>
    protectSession(allowEviction ? this.preparing : this.active, sessionId);
  waitForEviction = (sessionId: string) => this.evicting.get(sessionId) ?? Promise.resolve();
}

export function createDerivedMediaCache(
  sessions: Map<string, Session>,
  transcodes: Map<string, VideoTranscodeEntry>,
  budgetBytes: number,
) {
  return new DerivedMediaCache(sessions, transcodes, budgetBytes);
}

export async function removeDerivedFiles(workspaceDir: string) {
  for (const directory of DERIVED_DIRS)
    await rm(path.join(workspaceDir, directory), { recursive: true, force: true });
}

// Only descend through application-created archive indexes and session UUIDs.
// Never follow links or inspect extracted user folders for cache names.
async function addNestedWorkspaces(workspace: string, directories: Set<string>) {
  const root = path.join(workspace, ".nested-archives");
  const stat = await lstat(root).catch((error: unknown) => {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    return undefined;
  });
  if (!stat?.isDirectory() || stat.isSymbolicLink()) return;
  for (const index of await readdir(root, { withFileTypes: true })) {
    if (!index.isDirectory() || !/^[a-f0-9]{64}$/.test(index.name)) continue;
    const base = path.join(root, index.name);
    for (const child of await readdir(base, { withFileTypes: true })) {
      if (!child.isDirectory() || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(child.name))
        continue;
      const directory = path.join(base, child.name);
      directories.add(directory);
      await addNestedWorkspaces(directory, directories);
    }
  }
}
