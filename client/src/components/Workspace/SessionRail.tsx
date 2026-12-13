import { useRef, useState } from "react";
import { FolderArchive, ChevronsUpDown } from "lucide-react";
import type { LivePreview } from "../../features/workspace/workspaceRail";

type SessionRailState = "downloading" | "ready";

export type SessionRailItem = {
  detail: string;
  id: string;
  label: string;
  state: SessionRailState;
  livePreview?: LivePreview;
};

type SessionRailProps = {
  activeId: string;
  total?: string;
  onSelect: (id: string) => void;
  onOpenDownloads: () => void;
  sessions: readonly SessionRailItem[];
};

const stateLabels: Record<SessionRailState, string> = {
  downloading: "Video available",
  ready: "Ready",
};

export function SessionRail({
  total,
  activeId,
  onSelect,
  onOpenDownloads,
  sessions,
}: SessionRailProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const current = sessions.find((item) => item.id === activeId && item.state === "ready");
  return (
    <section className="session-rail" aria-labelledby="sessions-title">
      {current ? (
        <button
          ref={trigger}
          className="session-switch"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          title="Switch session"
        >
          <FolderArchive aria-hidden="true" size={20} />
          <span>
            <strong>
              <span className="visually-hidden">Switch session, </span>
              {current.label}
            </strong>
            <small>
              {current.detail}
              {total ? " · " + total : ""}
            </small>
          </span>
          <ChevronsUpDown aria-hidden="true" size={17} />
        </button>
      ) : null}
      <div className="session-rail-heading">
        <div>
          <h2 id="sessions-title">Sessions</h2>
        </div>
        <span className="session-count">{sessions.length}</span>
      </div>
      {sessions.length === 0 ? (
        <div className="session-empty">
          <p>No previews available yet. Ready files and playable torrents appear here.</p>
          <button className="ghost-button" type="button" onClick={onOpenDownloads}>
            View downloads
          </button>
        </div>
      ) : (
        <ol className="session-list" aria-label="Sessions">
          {sessions.map((session) => (
            <li key={session.id}>
              <button
                className={`session-item ${session.id === activeId ? "active" : ""}`}
                type="button"
                aria-current={session.id === activeId ? "true" : undefined}
                title={session.label}
                onClick={() => {
                  if (expanded) trigger.current?.focus();
                  setExpanded(false);
                  onSelect(session.id);
                }}
              >
                <span className={`session-state state-${session.state}`}>
                  {stateLabels[session.state]}
                </span>{" "}
                <strong>{session.label}</strong> <span>{session.detail}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
