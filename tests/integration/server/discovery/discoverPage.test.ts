import { call } from "@orpc/server";
import { expect, it, vi } from "vite-plus/test";
import { discoverPage } from "../../../../server/application/discovery/discoverPage.js";
import { inspectPage } from "../../../../server/infrastructure/discovery/inspectPage.js";
import {
  createServerRpcRouter,
  type ServerRpcDependencies,
} from "../../../../server/rpc/serverRouter.js";

vi.mock("../../../../server/infrastructure/discovery/inspectPage.js", () => ({
  inspectPage: vi.fn(),
}));

it("bounds concurrent inspections and releases slots on failure and cancellation", async () => {
  const pending: ((_value: { sourcePage: string; items: []; truncated: boolean }) => void)[] = [];
  vi.mocked(inspectPage).mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
  const first = discoverPage("https://example.com/first");
  const second = discoverPage("https://example.com/second");
  await expect(discoverPage("https://example.com/third")).rejects.toThrow(/Two pages/);
  const empty = { sourcePage: "https://example.com/", items: [] as [], truncated: false };
  pending.forEach((resolve) => resolve(empty));
  await Promise.all([first, second]);
  vi.mocked(inspectPage).mockRejectedValueOnce(new Error("https://host.example/?secret=private"));
  await expect(discoverPage("https://example.com/")).rejects.toThrow(
    /^Could not inspect this public HTML page/,
  );
  const controller = new AbortController();
  controller.abort();
  vi.mocked(inspectPage).mockImplementationOnce((_url, options) => {
    options?.signal?.throwIfAborted();
    return Promise.resolve(empty);
  });
  await expect(discoverPage("https://example.com/", controller.signal)).rejects.toThrow();
  vi.mocked(inspectPage).mockResolvedValue(empty);
  await expect(discoverPage("https://example.com/")).resolves.toEqual(empty);
});

it("validates RPC input and forwards caller cancellation without enqueueing", async () => {
  const discover = vi.fn(() =>
    Promise.resolve({ sourcePage: "https://example.com/", items: [], truncated: false }),
  );
  // Only the discovery router is called; other dependencies remain deliberately unusable.
  const deps = { discoverPage: discover } as unknown as ServerRpcDependencies;
  const router = createServerRpcRouter(deps);
  await expect(call(router.discovery.inspect, { url: "http://127.0.0.1/" })).rejects.toThrow();
  expect(discover).not.toHaveBeenCalled();
  const signal = new AbortController().signal;
  await expect(
    call(router.discovery.inspect, { url: "https://example.com/" }, { signal }),
  ).resolves.toMatchObject({ items: [] });
  expect(discover).toHaveBeenCalledWith("https://example.com/", signal);
});

it("requires an explicit safe crawl depth and forwards caller cancellation", async () => {
  const discoverLinkedPages = vi.fn(() =>
    Promise.resolve({
      sourcePage: "https://example.com/",
      items: [],
      truncated: false,
      pagesInspected: 1,
      stopReason: "complete" as const,
    }),
  );
  const router = createServerRpcRouter({ discoverLinkedPages } as unknown as ServerRpcDependencies);
  await expect(
    call(router.discovery.crawl, { url: "https://example.com/", maxDepth: 3 as 2 }),
  ).rejects.toThrow();
  expect(discoverLinkedPages).not.toHaveBeenCalled();
  const signal = new AbortController().signal;
  await expect(
    call(router.discovery.crawl, { url: "https://example.com/", maxDepth: 2 }, { signal }),
  ).resolves.toMatchObject({ pagesInspected: 1 });
  expect(discoverLinkedPages).toHaveBeenCalledWith("https://example.com/", 2, signal);
});
