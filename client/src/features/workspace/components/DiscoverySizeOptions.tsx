import type { useDiscoverySizes } from "../useDiscoverySizes";
import { discoverySizeRange } from "../discoverySizeRange";

const bounds = [
  { name: "minimum", label: "Minimum (MiB)" },
  { name: "maximum", label: "Maximum (MiB)" },
] as const;

export function DiscoverySizeOptions({
  size,
  candidates,
  busy,
}: {
  size: ReturnType<typeof useDiscoverySizes>;
  candidates: { url: string; sizeBytes: number | null }[];
  busy: boolean;
}) {
  const { active, invalid } = discoverySizeRange(size.range);
  const urls = candidates.filter(({ sizeBytes }) => sizeBytes === null).map(({ url }) => url);
  const unchecked = urls.some((url) => !size.results.has(url));
  return (
    <details className="discovery-size-options">
      <summary>{active ? "File size options (active)" : "File size options"}</summary>
      <p className="discovery-meta">
        Check estimates for files matching the filename and type filters. The server checks reported
        sizes without downloading the files.
      </p>
      <div className="discovery-filter-actions">
        <button
          type="button"
          className="ghost-button"
          disabled={busy || size.pending || !unchecked}
          onClick={() => void size.check(urls)}
        >
          {size.pending ? "Checking sizes…" : "Check up to 20 sizes"}
        </button>
        {size.pending ? (
          <button type="button" className="ghost-button" onClick={size.cancel}>
            Cancel size check
          </button>
        ) : null}
      </div>
      {size.status ? (
        <p className="discovery-meta" role="status">
          {size.status}
        </p>
      ) : null}
      <div className="discovery-filter-fields">
        {bounds.map(({ name, label }) => (
          <label key={name}>
            {label}
            <input
              type="text"
              inputMode="decimal"
              maxLength={32}
              placeholder="Any"
              disabled={busy}
              value={size.range[name]}
              onChange={(event) => size.updateRange({ [name]: event.currentTarget.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </label>
        ))}
      </div>
      <label className="discovery-unknown-size">
        <input
          type="checkbox"
          checked={size.range.includeUnknown}
          disabled={busy}
          onChange={(event) => size.updateRange({ includeUnknown: event.currentTarget.checked })}
        />
        Include unknown sizes
      </label>
      {invalid ? (
        <p className="discovery-meta" role="status">
          Enter a valid range with the minimum no larger than the maximum.
        </p>
      ) : null}
    </details>
  );
}
