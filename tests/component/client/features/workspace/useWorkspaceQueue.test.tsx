import { jobSchema } from "../../../../../shared/contracts";
import { ORPCError } from "@orpc/client";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test, vi } from "vite-plus/test";
import { workspaceRpc } from "../../../../../client/src/services/orpcClient";
import { useWorkspaceQueue } from "../../../../../client/src/features/workspace/useWorkspaceQueue";

const { reorder, pause } = vi.hoisted(() => ({ reorder: vi.fn(), pause: vi.fn() }));
vi.mock("../../../../../client/src/services/orpcClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../../client/src/services/orpcClient")>()),
  workspaceRpcClient: { jobs: { reorder, pause } },
}));

function seededClient() {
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
  return { client, jobsKey };
}

test.each([
  [
    new ORPCError("CONFLICT", { defined: true, message: "unexpected detail" }),
    "The download queue changed. Try moving the download again.",
  ],
  [new ORPCError("INVALID_INPUT", { message: "Invalid order." }), "Invalid order."],
] as const)("refreshes the queue after a failed reorder (%s)", async (error, message) => {
  const { client } = seededClient();
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  reorder.mockRejectedValueOnce(error);
  const hook = renderHook(useWorkspaceQueue, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    await act(async () => {
      await expect(hook.result.current.reorder(["a"])).rejects.toThrow(message);
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: workspaceRpc.jobs.list.key() });
  } finally {
    hook.unmount();
    client.clear();
  }
});

test("the workspace does not rerender when an unchanged jobs response is refreshed", async () => {
  const { client, jobsKey } = seededClient();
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

test("serializes overlapping pause requests, separates stale results and continues after failure", async () => {
  const { client, jobsKey } = seededClient();
  const items = [4, 3, 2, 1].map((index) =>
    jobSchema.parse({
      id: `00000000-0000-4000-8000-00000000000${index}`,
      url: `https://example.org/${index}.zip`,
      status: "downloading",
      phase: "downloading",
      percent: 25,
      canPause: true,
      canResume: true,
      queuePosition: index,
      createdAt: index,
      updatedAt: index,
    }),
  );
  client.setQueryData(jobsKey, { items });
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  pause
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockRejectedValueOnce(new ORPCError("INELIGIBLE", { defined: true, status: 409 }))
    .mockRejectedValueOnce(new ORPCError("ALREADY_FINISHED", { defined: true, status: 409 }))
    .mockResolvedValueOnce(items[0]);
  const hook = renderHook(useWorkspaceQueue, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    act(() => {
      hook.result.current.actions.pauseAll();
      hook.result.current.actions.pauseAll();
      hook.result.current.actions.transferOne("pause", items[0]);
    });
    await waitFor(() => expect(hook.result.current.actions.busy).toBe(false));
    expect(pause.mock.calls).toEqual([...items].reverse().map(({ id }) => [{ id }]));
    expect(invalidate).toHaveBeenCalledOnce();
    expect(hook.result.current.actions).toMatchObject({
      busy: false,
      summary: "Paused 1. 1 failed. 1 already finished. 1 ineligible.",
      failure: "Could not pause: 1.zip.",
    });
  } finally {
    hook.unmount();
    client.clear();
  }
});
