import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { pageCrawlSchema, pageDiscoverySchema } from "../../../../shared/contracts";
import { workspaceRpc } from "../../services/orpcClient";

export function usePageDiscovery() {
  const [url, setUrl] = useState("");
  const [crawlDepth, setCrawlDepth] = useState<CrawlDepth>(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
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
  const reset = () => {
    inspection.reset();
    setSelected(new Set());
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
      else if (next.size < 50) next.add(target);
      return next;
    });
  return {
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
