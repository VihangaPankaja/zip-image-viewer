import { ArrowDownToLine, HardDrive, Keyboard } from "lucide-react";
import type { ExplorerNode } from "../../../components/TreeExplorer";
import { formatTransferBytes } from "../../../lib/formatterUtils";
import type { WorkspacePageController } from "../useWorkspacePageController";
import { useDownloadListStatus } from "../useWorkspaceQueue";
export function sizeOfTree(node: ExplorerNode | null | undefined): number {
  if (!node) return 0;
  if (node.type === "file") return node.size ?? 0;
  return node.children?.reduce((total, file) => total + sizeOfTree(file), 0) ?? 0;
}
export function SidebarActions({
  onStorage,
  onHelp,
}: {
  onStorage?: () => void;
  onHelp: () => void;
}) {
  return (
    <div className="sidebar-actions">
      {onStorage ? (
        <button
          type="button"
          onClick={(event) => {
            event.currentTarget.focus();
            onStorage();
          }}
        >
          <HardDrive size={17} aria-hidden="true" />
          Storage
        </button>
      ) : null}
      <button
        type="button"
        title="Keyboard shortcuts"
        aria-label="Keyboard shortcuts"
        onClick={(event) => {
          event.currentTarget.focus();
          onHelp();
        }}
      >
        <Keyboard size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
export function WorkspaceStatus({ controller }: { controller: WorkspacePageController }) {
  const { status } = useDownloadListStatus();
  const { state, queue, media } = controller;
  const speed = queue.jobs.reduce(
    (total, job) => total + (job.status === "downloading" ? job.downloadSpeedBytesPerSec : 0),
    0,
  );
  const selected = media.selection.selectedNode;
  return (
    <footer className="workspace-status">
      <span className={`connection ${status}`}>
        {status === "success" ? "Connected" : status === "pending" ? "Connecting" : "Disconnected"}
      </span>
      <span className="status-path">
        {media.selection.sortedTree?.name}
        {state.selectedPath ? "   /   " + state.selectedPath : ""}
      </span>
      <span>
        <ArrowDownToLine size={15} aria-hidden="true" />
        {formatTransferBytes(speed)}/s
      </span>
      {selected?.type === "file" && selected.size !== undefined ? (
        <span title="Selected file size">
          <HardDrive size={15} aria-hidden="true" />
          {formatTransferBytes(selected.size)}
        </span>
      ) : null}
    </footer>
  );
}
