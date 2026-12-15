import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { pageCrawlSchema, pageDiscoverySchema } from "../../../../shared/contracts";
import { workspaceRpc } from "../../services/orpcClient";

import { useDiscoverySizes } from "./useDiscoverySizes";

export const DISCOVERY_SELECTION_LIMIT = 50;

const emptyFilters = { name: "", type: "", include: "", exclude: "" };

function toggleSelection(previous: Set<string>, target: string): Set<string> {
  const next = new Set(previous);
  if (next.has(target)) next.delete(target);
  else if (next.size < DISCOVERY_SELECTION_LIMIT) next.add(target);
  return next;
}

export function usePageDiscovery() {
  const [url, setUrlValue] = useState("");
  const [crawlDepth, setCrawlDepth] = useState<CrawlDepth>(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const size = useDiscoverySizes(() => setPage(0));
  const [filters, setFilters] = useState(emptyFilters);
  const controller = useRef<AbortController | null>(null);
  const inspection = useMutation({
    ...workspaceRpc.discovery.inspect.mutationOptions(),
    mutationFn: async (input: { url: string; maxDepth: CrawlDepth }) => {
      controller.current?.abort();
      const request = new AbortController();
      controller.current = request;
      if (input.maxDepth) {
        const result = await workspaceRpc.discovery.crawl.call(
          { url: input.url, maxDepth: input.maxDepth },
          { signal: request.signal },
        );
        request.signal.throwIfAborted();
        return pageCrawlSchema.parse(result);
      }
      const result = await workspaceRpc.discovery.inspect.call(
        { url: input.url },
        { signal: request.signal },
      );
      request.signal.throwIfAborted();
      return pageDiscoverySchema.parse(result);
    },
  });
  useEffect(() => () => controller.current?.abort(), []);
  const clearSelection = () => setSelected(new Set<string>());
  const reset = () => {
    controller.current?.abort();
    inspection.reset();
    clearSelection();
    setPage(0);
    setFilters(emptyFilters);
    size.reset();
  };
  const setUrl = (value: string) => {
    setUrlValue(value);
    if (value.trim() !== url.trim()) reset();
  };
  const updateFilter = (key: keyof typeof emptyFilters, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(0);
  };
  const inspect = () => {
    reset();
    inspection.mutate({ url: url.trim(), maxDepth: crawlDepth });
  };
  const toggle = (target: string) => setSelected((previous) => toggleSelection(previous, target));
  const selectMatches = (urls: string[]) =>
    setSelected((previous) => {
      const next = new Set([...previous, ...urls]);
      return next.size <= DISCOVERY_SELECTION_LIMIT ? next : previous;
    });
  return {
    size,
    filters,
    updateFilter,
    selectMatches,
    clearSelection,
    url,
    setUrl,
    crawlDepth,
    setCrawlDepth,
    selected,
    page,
    setPage,
    inspection,
    inspect,
    toggle,
    reset,
    cancel: () => controller.current?.abort(),
  };
}

export type CrawlDepth = 0 | 1 | 2;
