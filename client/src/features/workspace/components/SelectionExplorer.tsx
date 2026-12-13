import { ListChecks } from "lucide-react";
import { TreeExplorer, type TreeExplorerProps } from "../../../components/TreeExplorer";
import type { SelectionExport } from "../useSelectionExport";

export function SelectionExportTools({
  selection,
  showToggle = true,
}: {
  selection: SelectionExport;
  showToggle?: boolean;
}) {
  return (
    <div className="selection-export-tools">
      <div className="selection-export-actions">
        {showToggle ? (
          <button
            type="button"
            className="ghost-button compact-button"
            aria-pressed={selection.selecting}
            onClick={() => selection.setSelecting(!selection.selecting)}
          >
            {selection.selecting ? "Done selecting" : "Select files"}
          </button>
        ) : null}
        {selection.selecting ? (
          <>
            <button
              type="button"
              className="primary-button compact-button"
              disabled={!selection.paths.size || selection.busy}
              onClick={() => void selection.download()}
            >
              {selection.busy ? "Checking selection…" : "Download selection"}
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              disabled={!selection.paths.size || selection.busy}
              onClick={selection.clear}
            >
              Clear selection
            </button>
          </>
        ) : null}
      </div>
      {selection.selecting ? (
        <p role="status">
          {[...selection.paths].filter((name) => name !== ".").length} entries selected. Select
          folders to include all their contents. Arrow keys browse; Space or Enter selects.
        </p>
      ) : null}
      {selection.message ? (
        <p role="status" className="selection-export-message">
          {selection.message}
        </p>
      ) : null}
      {selection.error ? <p role="alert">{selection.error}</p> : null}
    </div>
  );
}

export function SelectionExplorer({
  sessionId,
  exportSelection: selection,
  ...props
}: TreeExplorerProps & { sessionId?: string; exportSelection?: SelectionExport }) {
  return (
    <div className="selection-explorer">
      {sessionId && selection?.selecting ? (
        <SelectionExportTools selection={selection} showToggle={false} />
      ) : null}
      <TreeExplorer
        {...props}
        selectionAction={
          sessionId && selection ? (
            <button
              className="tree-tool"
              type="button"
              aria-label={selection.selecting ? "Done selecting" : "Select files"}
              aria-pressed={selection.selecting}
              title={selection.selecting ? "Done selecting" : "Select files"}
              onClick={() => selection.setSelecting(!selection.selecting)}
            >
              <ListChecks aria-hidden="true" size={18} />
            </button>
          ) : null
        }
        selection={sessionId && selection?.selecting ? selection : undefined}
      />
    </div>
  );
}
