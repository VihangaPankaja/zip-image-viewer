import type { Job } from "../../../../../shared/contracts";
export function queueGroup(status: Job["status"]) {
  if (status.startsWith("awaiting_") || status === "error") return "Needs attention";
  if (status === "ready") return "Ready";
  if (status === "paused") return "Paused";
  if (status === "cancelled") return "Cancelled";
  return "Active";
}

export function QueueFilters({
  total,
  count,
  filter,
  setFilter,
}: {
  total: number;
  count: number;
  filter: string;
  setFilter: (value: string) => void;
}) {
  return total ? (
    <div className="queue-filters">
      <label>
        <span className="visually-hidden">Filter downloads</span>
        <select value={filter} onChange={(event) => setFilter(event.currentTarget.value)}>
          {["All", "Active", "Needs attention", "Paused", "Ready", "Cancelled"].map((name) => (
            <option key={name} value={name}>
              {name === "All" ? "All downloads" : name}
            </option>
          ))}
        </select>
      </label>
      <span role="status">
        {count} of {total} downloads
      </span>
    </div>
  ) : null;
}
