import { useDismissibleDialog } from "../../../hooks/useModalDialog";
import type { ExplorerNode } from "../../../components/TreeExplorer";
import { SelectionExplorer } from "./SelectionExplorer";
import type { SelectionExport } from "../useSelectionExport";
import { SlideshowOverlay, type SlideshowOverlayProps } from "./SlideshowOverlay";

type WorkspaceOverlaysProps = Omit<SlideshowOverlayProps, "selectedNode"> & {
  sessionId?: string;
  exportSelection?: SelectionExport;
  explorerModalOpen: boolean;
  onCloseExplorer: () => void;
  selectedKind: string;
  selectedNode: SlideshowOverlayProps["selectedNode"] | null;
  setExplorerModalOpen: (value: boolean) => void;
  slideshowOpen: boolean;
  sortedTree: ExplorerNode | null;
};

type ExplorerOverlayProps = Pick<
  WorkspaceOverlaysProps,
  | "onCloseExplorer"
  | "onSelectPath"
  | "selectedPath"
  | "setExplorerModalOpen"
  | "sortedTree"
  | "sessionId"
  | "exportSelection"
>;

export function WorkspaceOverlays(props: WorkspaceOverlaysProps) {
  const { explorerModalOpen, slideshowOpen, sortedTree } = props;
  return (
    <>
      {slideshowOpen && props.selectedKind === "image" && props.selectedNode ? (
        <SlideshowOverlay {...props} selectedNode={props.selectedNode} />
      ) : null}
      {explorerModalOpen && sortedTree ? <ExplorerOverlay {...props} /> : null}
    </>
  );
}

function ExplorerOverlay(props: ExplorerOverlayProps) {
  const dialog = useDismissibleDialog(props.onCloseExplorer);
  if (!props.sortedTree) return null;
  return (
    <dialog
      ref={dialog.ref}
      className="settings-dialog"
      aria-labelledby="explorer-dialog-title"
      onCancel={dialog.onCancel}
    >
      <div className="settings-sheet explorer-modal-sheet">
        <div className="panel-header">
          <div className="panel-title-group">
            <h2 id="explorer-dialog-title" title={props.sortedTree.name}>
              {props.sortedTree.name}
            </h2>
          </div>
          <button className="ghost-button compact-button" type="button" onClick={dialog.dismiss}>
            Close
          </button>
        </div>
        <div className="explorer-modal-body">
          <SelectionExplorer
            key={props.sessionId}
            sessionId={props.sessionId}
            exportSelection={props.exportSelection}
            rootNode={props.sortedTree}
            selectedPath={props.selectedPath}
            onSelect={(node) => {
              if (node.type === "file") {
                props.onSelectPath(node.path);
                props.setExplorerModalOpen(false);
              }
            }}
          />
        </div>
      </div>
    </dialog>
  );
}
