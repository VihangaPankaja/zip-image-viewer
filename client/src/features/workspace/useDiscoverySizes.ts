import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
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

type CheckedSizes = Map<string, number | null>;
const emptyCheckedSizes: CheckedSizes = new Map();
type SizeCheck = { urls: string[]; request: AbortController };

function sizeCheckStatus(error: boolean, data?: DiscoveredFileSizes): string {
  if (error) return "Could not check file sizes. Try again.";
  if (!data) return "";
  return data.incomplete
    ? "The size check stopped early. Some files were not checked."
    : "Size check finished.";
}

export function useDiscoverySizes(resetPage: () => void) {
  const queryClient = useQueryClient();
  const queryKey = ["discovery", "checked-file-sizes", useId()];
  // Only a successful, explicitly requested batch writes this per-dialog cache.
  const { data: results = emptyCheckedSizes } = useQuery<CheckedSizes>({
    queryKey,
    queryFn: skipToken,
    initialData: emptyCheckedSizes,
    gcTime: 0,
  });
  const [range, setRange] = useState(initialRange);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => cancelRequest(controller), []);
  const mutation = useMutation({
    ...workspaceRpc.discovery.sizes.mutationOptions(),
    retry: false,
    gcTime: 0,
    mutationFn: async ({ urls, request }: SizeCheck) => {
      request.signal.throwIfAborted();
      return discoveredFileSizesSchema.parse(
        await workspaceRpc.discovery.sizes.call({ urls }, { signal: request.signal }),
      );
    },
    onSuccess: (data, { urls, request }) => {
      if (controller.current !== request) return;
      const requested = new Set(urls);
      queryClient.setQueryData<CheckedSizes>(queryKey, (previous) =>
        mergeCheckedSizes(previous ?? emptyCheckedSizes, data.items, requested),
      );
      resetPage();
    },
    onSettled: (_data, _error, { request }) => {
      if (controller.current === request) controller.current = null;
    },
  });

  const cancel = () => {
    cancelRequest(controller);
    mutation.reset();
  };
  const reset = () => {
    cancel();
    queryClient.setQueryData<CheckedSizes>(queryKey, emptyCheckedSizes);
    setRange(initialRange);
  };
  const updateRange = (change: Partial<typeof initialRange>) => {
    setRange((previous) => ({ ...previous, ...change }));
    resetPage();
  };
  const check = (candidates: string[]) => {
    const urls = [...new Set(candidates)]
      .filter((url) => !results.has(url))
      .slice(0, DISCOVERY_SIZE_BATCH_LIMIT);
    if (!urls.length || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    mutation.mutate({ urls, request });
  };
  return {
    results,
    range,
    updateRange,
    check,
    reset,
    cancel,
    pending: mutation.isPending,
    status: sizeCheckStatus(mutation.isError, mutation.data),
  };
}
