import { useRef, type KeyboardEvent } from "react";
import { Archive, CircleHelp, Download, FolderTree, HardDrive, Plus, Settings } from "lucide-react";

export type WorkspaceView = "downloads" | "explore";
const workspaceTabs = [
  { view: "downloads", label: "Downloads", Icon: Download },
  { view: "explore", label: "Explore", Icon: FolderTree },
] as const;

type WorkspaceAppBarProps = {
  activeView: WorkspaceView;
  onAddDownloads: () => void;
  onOpenSettings: () => void;
  onOpenStorage?: () => void;
  onOpenHelp?: () => void;
  onSelectView: (view: WorkspaceView) => void;
};

export function WorkspaceAppBar({
  activeView,
  onAddDownloads,
  onOpenSettings,
  onOpenStorage,
  onOpenHelp,
  onSelectView,
}: WorkspaceAppBarProps) {
  const tabs = useRef<Record<WorkspaceView, HTMLButtonElement | null>>({
    downloads: null,
    explore: null,
  });
  const navigateTabs = (event: KeyboardEvent<HTMLButtonElement>, current: WorkspaceView) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: WorkspaceView;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        next = current === "downloads" ? "explore" : "downloads";
        break;
      case "Home":
        next = "downloads";
        break;
      case "End":
        next = "explore";
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    onSelectView(next);
  };
  return (
    <div className="workspace-appbar">
      <div className="workspace-brand" aria-label="ZIP Image Viewer">
        <span className="workspace-brand-mark" aria-hidden="true">
          <Archive size={17} strokeWidth={1.8} />
        </span>
        <div>
          <p className="panel-label">ZIP Image Viewer</p>
          <h1>Transfer desk</h1>
        </div>
      </div>
      <div className="workspace-tabs" role="tablist" aria-label="Workspace">
        {workspaceTabs.map(({ view, label, Icon }) => (
          <button
            key={view}
            ref={(node) => {
              tabs.current[view] = node;
            }}
            id={`workspace-tab-${view}`}
            className={activeView === view ? "active" : ""}
            type="button"
            role="tab"
            aria-selected={activeView === view}
            aria-controls={`workspace-tabpanel-${view}`}
            tabIndex={activeView === view ? 0 : -1}
            onClick={() => onSelectView(view)}
            onKeyDown={(event) => navigateTabs(event, view)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <WorkspaceActions
        onOpenHelp={onOpenHelp}
        onOpenStorage={onOpenStorage}
        onAddDownloads={onAddDownloads}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
}

function WorkspaceActions({
  onOpenHelp,
  onOpenStorage,
  onAddDownloads,
  onOpenSettings,
}: Pick<
  WorkspaceAppBarProps,
  "onOpenHelp" | "onOpenStorage" | "onAddDownloads" | "onOpenSettings"
>) {
  return (
    <div className="workspace-appbar-actions">
      {onOpenHelp ? (
        <button
          className="icon-button"
          type="button"
          aria-label="Help and shortcuts"
          onClick={(event) => {
            event.currentTarget.focus();
            onOpenHelp();
          }}
        >
          <CircleHelp size={18} aria-hidden="true" />
        </button>
      ) : null}
      {onOpenStorage ? (
        <button
          className="ghost-button compact-button workspace-storage-button"
          aria-label="Storage"
          type="button"
          onClick={(event) => {
            event.currentTarget.focus();
            onOpenStorage();
          }}
        >
          <HardDrive size={16} aria-hidden="true" />
          <span>Storage</span>
        </button>
      ) : null}
      <button
        className="primary-button compact-button"
        type="button"
        onClick={(event) => {
          // WebKit pointer clicks need explicit focus for native dialog return.
          event.currentTarget.focus();
          onAddDownloads();
        }}
      >
        <Plus size={18} aria-hidden="true" />
        Add downloads
      </button>
      <button
        className="icon-button"
        type="button"
        aria-label="Settings"
        onClick={(event) => {
          event.currentTarget.focus();
          onOpenSettings();
        }}
      >
        <Settings size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
