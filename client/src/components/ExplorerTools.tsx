import { useId, type ReactNode, type KeyboardEvent } from "react";
import { ArrowDownAZ, ListFilter, Rows3, Search } from "lucide-react";
import { SORT_OPTIONS } from "../lib/appConstants";
import { MediaTypeFilter } from "./MediaTypeFilter";
import type { TreeExplorerProps } from "./TreeExplorer";
function focusTree(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "ArrowDown") return;
  const item = event.currentTarget
    .closest(".tree-browser")
    ?.querySelector<HTMLElement>('.tree-shell[tabindex="0"], .tree-item[tabindex="0"]');
  if (item) {
    event.preventDefault();
    item.focus();
  }
}
export function ExplorerTools({
  action,
  filters,
  search,
  onSearch,
  mediaType,
  onMediaType,
  density,
  onDensity,
}: {
  action?: ReactNode;
  filters?: TreeExplorerProps["filters"];
  search: string;
  onSearch: (search: string) => void;
  mediaType: string;
  onMediaType: (mediaType: string) => void;
  density: string;
  onDensity: (density: string) => void;
}) {
  const densityId = useId();
  return (
    <div className="explorer-tools">
      <label className="explorer-search">
        <Search size={17} aria-hidden="true" />
        <kbd aria-hidden="true">/</kbd>
        <span className="visually-hidden">Search explorer files</span>
        <input
          placeholder="Search files"
          onKeyDown={focusTree}
          type="search"
          value={search}
          onChange={(event) => onSearch(event.currentTarget.value)}
        />
      </label>
      <div className="tree-tools-row">
        <ListFilter size={17} aria-hidden="true" />
        <MediaTypeFilter value={mediaType} onChange={onMediaType} />
        {filters?.onSort ? (
          <label title="Sort files" className="tree-tool">
            <ArrowDownAZ size={17} aria-hidden="true" />
            <select
              aria-label="Sort files"
              value={filters.sort}
              onChange={(event) => filters.onSort?.(event.currentTarget.value)}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="explorer-density tree-tool" title="Row density" htmlFor={densityId}>
          <Rows3 size={17} aria-hidden="true" />
          <span className="visually-hidden">Row density</span>
          <select
            id={densityId}
            value={density}
            onChange={(event) => onDensity(event.currentTarget.value)}
          >
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
          </select>
        </label>
        {action}
      </div>
    </div>
  );
}
