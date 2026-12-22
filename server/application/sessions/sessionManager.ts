import { rm } from "node:fs/promises";
import type { Session, VideoTranscodeEntry } from "../../domain/models.js";

type LogEvent = (
  _level: "info" | "warn" | "error",
  _event: string,
  _details?: Record<string, unknown>,
) => void;

export function createSessionManager(
  sessions: Map<string, Session>,
  transcodes: Map<string, VideoTranscodeEntry>,
  logEvent: LogEvent,
  cleanupVideoSession: (_session: Session) => Promise<void>,
) {
  async function removeSession(sessionId: string, reason = "manual"): Promise<void> {
    const session = sessions.get(sessionId);
    if (!session) return;
    if ((session.retained || session.pinned) && (reason === "expired" || reason === "viewer"))
      return;
    if (session.retained && reason === "shutdown") {
      await drainArchiveOperations(session);
      await cleanupVideoSession(session);
      return;
    }
    sessions.delete(sessionId);
    const operations = [...(session.archiveOperations ?? [])];
    for (const operation of operations) operation.controller.abort();
    for (const child of sessions.values()) {
      if (child.parentSessionId === sessionId) await removeSession(child.id, "parent");
    }
    if (operations.length) await Promise.allSettled(operations.map((operation) => operation.done));
    await cleanupVideoSession(session);
    for (const [key, entry] of transcodes.entries()) {
      if (entry.sessionId !== sessionId) continue;
      transcodes.delete(key);
    }
    await rm(session.workspaceDir, { recursive: true, force: true });
    logEvent("info", "session.removed", {
      sessionId,
      reason,
      workspaceDir: session.workspaceDir,
    });
  }

  return { removeSession, touchSession: (id: string) => touchSession(sessions, id) };
}

export function touchSession(
  sessions: Map<string, Session>,
  sessionId: string,
): Session | undefined {
  const session = sessions.get(sessionId);
  if (session?.expiring) return undefined;
  if (session?.parentSessionId && !touchSession(sessions, session.parentSessionId))
    return undefined;
  if (session) session.lastAccessedAt = Date.now();
  return session;
}

async function drainArchiveOperations(session: Session) {
  const operations = [...(session.archiveOperations ?? [])];
  for (const operation of operations) operation.controller.abort();
  await Promise.allSettled(operations.map((operation) => operation.done));
}
