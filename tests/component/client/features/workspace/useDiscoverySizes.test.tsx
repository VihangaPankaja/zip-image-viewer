import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { DiscoveredFileSizes } from "../../../../../shared/contracts";
import { useDiscoverySizes } from "../../../../../client/src/features/workspace/useDiscoverySizes";
import { workspaceRpc } from "../../../../../client/src/services/orpcClient";

vi.mock("../../../../../client/src/services/orpcClient", () => ({
  workspaceRpc: {
    discovery: { sizes: { call: vi.fn(), mutationOptions: () => ({}) } },
  },
}));

it("observes explicit size checks and retained estimates through the query client", async () => {
  const url = "https://example.com/archive.zip";
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  let finish: (value: DiscoveredFileSizes) => void = () => {};
  const check = vi.mocked(workspaceRpc.discovery.sizes.call).mockReturnValueOnce(
    new Promise<DiscoveredFileSizes>((resolve) => {
      finish = resolve;
    }),
  );
  const { result } = renderHook(() => useDiscoverySizes(vi.fn()), { wrapper });
  expect(check).not.toHaveBeenCalled();
  act(() => {
    result.current.check([url]);
  });
  await waitFor(() => expect(client.isMutating()).toBe(1));
  expect(result.current.pending).toBe(true);
  const data = { items: [{ url, sizeBytes: 128 }], incomplete: true };
  await act(async () => {
    finish(data);
    await Promise.resolve();
  });
  await waitFor(() => expect(result.current.results.get(url)).toBe(128));
  expect(result.current.status).toMatch(/stopped early/);
  expect(
    client.getQueryCache().findAll({
      predicate: (query) => query.state.data === result.current.results,
    }),
  ).toHaveLength(1);
  act(() => result.current.reset());
  expect(result.current.results.size).toBe(0);
});
