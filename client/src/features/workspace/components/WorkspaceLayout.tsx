import { useEffect, useRef, useState, type ReactNode } from "react";
import { Info, ArrowLeft, Download, Folder, PanelsTopLeft } from "lucide-react";
import { Group, Panel, Separator } from "react-resizable-panels";

type WorkspaceLayoutProps = {
  mobilePane: "files" | "preview";
  onMobilePaneChange: (pane: "files" | "preview") => void;
  onOpenDownloads: () => void;
  files: ReactNode;
  footer?: ReactNode;
  metadata: ReactNode;
  fileSummary?: string;
  preview: ReactNode;
  sessions: ReactNode;
};

const mobileViews: ReadonlyArray<{
  id: "files" | "preview";
  label: string;
}> = [
  { id: "files", label: "Files" },
  { id: "preview", label: "Preview" },
];

function useMobileFileDrawer({
  mobilePane,
  onMobilePaneChange,
}: Pick<WorkspaceLayoutProps, "mobilePane" | "onMobilePaneChange">) {
  const filesRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (
      !document.activeElement?.matches(".workspace-pane-control") &&
      window.matchMedia("(width <= 760px), (width <= 960px) and (height <= 500px)").matches
    ) {
      (mobilePane === "files" ? filesRef : previewRef).current?.focus({ preventScroll: true });
    }
  }, [mobilePane]);
  useEffect(() => {
    const sidebar = filesRef.current;
    function closeFiles(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        window.matchMedia("(width <= 760px), (width <= 960px) and (height <= 500px)").matches
      )
        onMobilePaneChange("preview");
    }
    sidebar?.addEventListener("keydown", closeFiles);
    return () => sidebar?.removeEventListener("keydown", closeFiles);
  }, [onMobilePaneChange]);
  return { filesRef, previewRef };
}

export function WorkspaceLayout({
  mobilePane,
  onMobilePaneChange,
  onOpenDownloads,
  files,
  metadata,
  footer,
  fileSummary,
  preview,
  sessions,
}: WorkspaceLayoutProps) {
  const [sessionsExpanded, setSessionsExpanded] = useState(false);
  const { filesRef, previewRef } = useMobileFileDrawer({ mobilePane, onMobilePaneChange });
  return (
    <>
      <Group className="workspace-panel-group" orientation="horizontal">
        <Panel defaultSize="286px" minSize="260px" maxSize="480px">
          <section
            ref={filesRef}
            tabIndex={-1}
            className={`explore-sidebar ${sessionsExpanded ? "sessions-expanded" : "sessions-collapsed"}`}
            aria-label="Explorer sidebar"
          >
            <div className="mobile-file-tools">
              <button
                className="mobile-close-files ghost-button"
                type="button"
                onClick={() => onMobilePaneChange("preview")}
              >
                Close files
              </button>
              <button
                className="mobile-sessions-toggle"
                type="button"
                aria-expanded={sessionsExpanded}
                aria-controls="workspace-sessions"
                onClick={() => setSessionsExpanded(!sessionsExpanded)}
              >
                {sessionsExpanded ? "Hide sessions" : "Show sessions"}
              </button>
            </div>
            <div id="workspace-sessions" className="unified-workspace-sessions">
              {sessions}
            </div>
            <div className="unified-workspace-files">{files}</div>
            {footer}
          </section>
        </Panel>
        <Separator aria-label="Resize file sidebar" className="workspace-resize-handle" />
        <Panel defaultSize="70" minSize="40">
          <section
            ref={previewRef}
            className="unified-workspace-preview"
            aria-label="Preview panel"
            tabIndex={0}
          >
            <button
              className="mobile-back-action"
              type="button"
              onClick={() => onMobilePaneChange("files")}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              <span className="back-label">Back to files</span>
            </button>
            {preview}
            <FileDetails summary={fileSummary}>{metadata}</FileDetails>
          </section>
        </Panel>
      </Group>
      <WorkspaceMobileNavigation
        mobilePane={mobilePane}
        onMobilePaneChange={onMobilePaneChange}
        onOpenDownloads={onOpenDownloads}
      />
    </>
  );
}

function WorkspaceMobileNavigation({
  mobilePane,
  onMobilePaneChange,
  onOpenDownloads,
}: Pick<WorkspaceLayoutProps, "mobilePane" | "onMobilePaneChange" | "onOpenDownloads">) {
  return (
    <nav className="workspace-mobile-nav" aria-label="Workspace views">
      <button type="button" onClick={onOpenDownloads}>
        <Download size={16} aria-hidden="true" />
        Downloads
      </button>
      {mobileViews.map((view) => (
        <div className="workspace-mobile-view" key={view.id}>
          <input
            className="workspace-pane-control"
            type="radio"
            name="workspace-pane"
            id={`workspace-pane-${view.id}`}
            aria-label={view.label}
            checked={mobilePane === view.id}
            onChange={() => onMobilePaneChange(view.id)}
          />
          <label htmlFor={`workspace-pane-${view.id}`} data-pane={view.id}>
            {view.id === "files" ? (
              <Folder size={16} aria-hidden="true" />
            ) : (
              <PanelsTopLeft size={16} aria-hidden="true" />
            )}
            {view.label}
          </label>
        </div>
      ))}
    </nav>
  );
}

function FileDetails({ summary, children }: { summary?: string; children: ReactNode }) {
  if (summary === undefined) return <div className="unified-workspace-metadata">{children}</div>;
  return (
    <details className="unified-workspace-metadata">
      <summary>
        <Info aria-hidden="true" size={17} />
        <span>File details</span>
        <span className="file-summary">{summary}</span>
      </summary>
      {children}
    </details>
  );
}
