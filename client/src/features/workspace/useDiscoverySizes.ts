import { useEffect, useRef, useState } from "react";
import {
  DISCOVERY_SIZE_BATCH_LIMIT,
  discoveredFileSizesSchema,
  type DiscoveredFileSizes,
} from "../../../../shared/contracts";
import { workspaceRpc } from "../../services/orpcClient";

const initialRange = { minimum: "", maximum: "", includeUnknown: false };

function cancelRequest(controller: { current: AbortController | null }) {
  const request = controller.current;
  controller.current = null;
  request?.abort();
}

function mergeCheckedSizes(
  previous: Map<string, number | null>,
  items: DiscoveredFileSizes["items"],
  requested: Set<string>,
) {
  const next = new Map(previous);
  for (const { url, sizeBytes } of items) {
    if (requested.has(url)) next.set(url, sizeBytes);
  }
  return next;
}

export function useDiscoverySizes(resetPage: () => void) {
  const [results, setResults] = useState(new Map<string, number | null>());
  const [range, setRange] = useState(initialRange);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => cancelRequest(controller), []);

  const cancel = () => {
    cancelRequest(controller);
    setPending(false);
  };
  const reset = () => {
    cancel();
    setResults(new Map());
    setRange(initialRange);
    setStatus("");
  };
  const updateRange = (change: Partial<typeof initialRange>) => {
    setRange((previous) => ({ ...previous, ...change }));
    resetPage();
  };
  const check = async (candidates: string[]) => {
    const urls = [...new Set(candidates)]
      .filter((url) => !results.has(url))
      .slice(0, DISCOVERY_SIZE_BATCH_LIMIT);
    if (!urls.length || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setStatus("");
    try {
      const result = discoveredFileSizesSchema.parse(
        await workspaceRpc.discovery.sizes.call({ urls }, { signal: request.signal }),
      );
      if (controller.current !== request) return;
      const requested = new Set(urls);
      setResults((previous) => mergeCheckedSizes(previous, result.items, requested));
      resetPage();
      setStatus(
        result.incomplete
          ? "The size check stopped early. Some files were not checked."
          : "Size check finished.",
      );
    } catch {
      if (controller.current === request) setStatus("Could not check file sizes. Try again.");
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setPending(false);
      }
    }
  };
  return { results, range, updateRange, check, reset, cancel, pending, status };
}
