import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test } from "vite-plus/test";
import { workspaceRpc } from "../../../../../client/src/services/orpcClient";
import { useWorkspaceQueue } from "../../../../../client/src/features/workspace/useWorkspaceQueue";

test("the workspace does not rerender when an unchanged jobs response is refreshed", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const jobsKey = workspaceRpc.jobs.list.queryOptions().queryKey;
  client.setQueryData(jobsKey, { items: [] });
  client.setQueryData(workspaceRpc.sessions.list.queryOptions().queryKey, { items: [] });
  client.setQueryData(workspaceRpc.torrentLimits.get.queryOptions().queryKey, {
    downloadBytesPerSec: 0,
    uploadBytesPerSec: 0,
  });
  client.setQueryData(workspaceRpc.scheduler.get.queryOptions().queryKey, { maxConcurrent: 2 });
  const jobs = client.getQueryCache().find({ queryKey: jobsKey, exact: true });
  if (!jobs) throw new Error("Missing jobs query");
  let renders = 0;
  const hook = renderHook(
    () => {
      renders++;
      return useWorkspaceQueue();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  try {
    const initial = renders;
    let release: () => void = () => undefined;
    const response = new Promise<void>((resolve) => {
      release = resolve;
    });
    let refetch: Promise<unknown> = Promise.resolve();
    await act(async () => {
      refetch = jobs.fetch({
        ...jobs.options,
        queryFn: async () => {
          await response;
          return { items: [] };
        },
      });
      expect(jobs.state.fetchStatus).toBe("fetching");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      release();
      await refetch;
      expect(jobs.state.fetchStatus).toBe("idle");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(renders).toBe(initial);
  } finally {
    hook.unmount();
    client.clear();
  }
});
