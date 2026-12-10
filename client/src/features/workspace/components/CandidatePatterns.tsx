import type { usePageDiscovery } from "../usePageDiscovery";

const patternFields = [
  { key: "include", label: "Include pattern", placeholder: "*.pdf" },
  { key: "exclude", label: "Exclude pattern", placeholder: "*draft*" },
] as const;

export function CandidatePatterns({
  discovery,
  busy,
}: {
  discovery: Pick<ReturnType<typeof usePageDiscovery>, "filters" | "updateFilter">;
  busy: boolean;
}) {
  const active = Boolean(discovery.filters.include.trim() || discovery.filters.exclude.trim());
  return (
    <details className="discovery-patterns">
      <summary>{active ? "Filename patterns (active)" : "Filename patterns"}</summary>
      <p className="discovery-meta">
        Whole filename, ignoring case. Use <kbd>*</kbd> for any text or <kbd>?</kbd> for one
        character.
      </p>
      <div className="discovery-filter-fields">
        {patternFields.map(({ key, label, placeholder }) => (
          <label key={key}>
            {label}
            <input
              type="search"
              placeholder={placeholder}
              value={discovery.filters[key]}
              maxLength={300}
              disabled={busy}
              onChange={(event) => discovery.updateFilter(key, event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </label>
        ))}
      </div>
    </details>
  );
}
