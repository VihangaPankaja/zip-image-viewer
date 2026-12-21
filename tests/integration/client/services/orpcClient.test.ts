import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { queueConflictMessage } from "../../../../shared/contracts";
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
const { workspaceRpcClient } = await import("../../../../client/src/services/orpcClient");
vi.unstubAllGlobals();

afterEach(() => {
  fetchMock.mockReset();
});

const input = { jobIds: ["00000000-0000-4000-8000-000000000001"] };

type Reorder = typeof workspaceRpcClient.jobs.reorder;
expectTypeOf<{ jobIds: number[] }>().not.toExtend<Parameters<Reorder>[0]>();
expectTypeOf<{ items: [] }>().not.toExtend<Awaited<ReturnType<Reorder>>>();
expectTypeOf<Awaited<ReturnType<Reorder>>[number]["status"]>().not.toEqualTypeOf<string>();

it("accepts a response with additive server fields", async () => {
  fetchMock.mockResolvedValue(Response.json({ json: { items: [], future: true } }));
  await expect(workspaceRpcClient.jobs.list()).resolves.toEqual({ items: [] });
});

it("rejects malformed RPC results before they enter the query cache", async () => {
  fetchMock.mockResolvedValue(Response.json({ json: { items: [{ status: "future" }] } }));
  await expect(workspaceRpcClient.jobs.list()).rejects.toThrow("does not match expected schema");
});

it.each([
  ["CONFLICT", 409, true],
  ["FUTURE", 500, false],
] as const)("classifies %s errors", async (code, status, defined) => {
  fetchMock.mockResolvedValue(
    Response.json(
      { json: { defined: true, code, status, message: queueConflictMessage } },
      { status },
    ),
  );
  await expect(workspaceRpcClient.jobs.reorder(input)).rejects.toMatchObject({ code, defined });
});

it("propagates cancellation through the validation link", async () => {
  const controller = new AbortController();
  fetchMock.mockImplementation(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        const request = new Request(input);
        request.signal.addEventListener(
          "abort",
          () => reject(new DOMException("Cancelled", "AbortError")),
          { once: true },
        );
        controller.abort();
      }),
  );
  await expect(
    workspaceRpcClient.jobs.list(undefined, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
});
