import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { pageCrawlSchema, pageDiscoverySchema } from "../../../../shared/contracts";
import { workspaceRpc } from "../../services/orpcClient";

export const DISCOVERY_SELECTION_LIMIT = 50;

const emptyFilters = { name: "", type: "", include: "", exclude: "" };

export function usePageDiscovery() {
  const [url, setUrl] = useState("");
  const [crawlDepth, setCrawlDepth] = useState<CrawlDepth>(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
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
    inspection.reset();
    clearSelection();
    setPage(0);
    setFilters(emptyFilters);
  };
  const updateFilter = (key: keyof typeof emptyFilters, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(0);
  };
  const inspect = () => {
    reset();
    inspection.mutate({ url: url.trim(), maxDepth: crawlDepth });
  };
  const toggle = (target: string) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(target)) next.delete(target);
      else if (next.size < DISCOVERY_SELECTION_LIMIT) next.add(target);
      return next;
    });
  const selectMatches = (urls: string[]) =>
    setSelected((previous) => {
      const next = new Set([...previous, ...urls]);
      return next.size <= DISCOVERY_SELECTION_LIMIT ? next : previous;
    });
  return {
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
