import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PageDiscoveryForm } from "../../../../../../client/src/features/workspace/components/PageDiscoveryForm";
import { workspaceRpc } from "../../../../../../client/src/services/orpcClient";
import { DEFAULT_DOWNLOAD_OPTIONS } from "../../../../../../client/src/lib/appConstants";

vi.mock("../../../../../../client/src/services/orpcClient", () => ({
  workspaceRpc: {
    discovery: {
      inspect: { call: vi.fn(), mutationOptions: () => ({}) },
      sizes: { call: vi.fn(), mutationOptions: () => ({}) },
    },
  },
}));

const result = {
  sourcePage: "https://example.com/index",
  truncated: false,
  items: [
    {
      url: "https://example.com/get?id=1",
      name: "Photos.zip",
      type: "Unknown",
      kind: "file" as const,
      confidence: "high" as const,
      sizeBytes: null,
      sourcePage: "https://example.com/index",
    },
    {
      url: "https://example.com/next",
      name: "Next",
      type: "Unknown",
      kind: "page" as const,
      confidence: "low" as const,
      sizeBytes: null,
      sourcePage: "https://example.com/index",
    },
  ],
};

async function inspectPage(submit = vi.fn().mockResolvedValue(undefined)) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <PageDiscoveryForm
        defaultOptions={DEFAULT_DOWNLOAD_OPTIONS}
        onSubmit={submit}
        onBack={() => {}}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  await user.type(screen.getByRole("textbox", { name: "Page URL" }), "https://example.com/index");
  await user.click(screen.getByRole("button", { name: "Inspect page" }));
  return { user, submit };
}

it("requires explicit selection and submission, retains failed choices and clears success", async () => {
  const inspect = vi.mocked(workspaceRpc.discovery.inspect.call).mockResolvedValue(result);
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new Error("Queue unavailable"))
    .mockResolvedValue(undefined);
  const { user } = await inspectPage(submit);
  const file = await screen.findByRole("checkbox", { name: /Photos.zip/ });
  expect(file).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: /Next/ })).toBeDisabled();
  expect(screen.getAllByText("Size unknown", { exact: false })).toHaveLength(2);
  expect(submit).not.toHaveBeenCalled();
  await user.click(file);
  const add = screen.getByRole("button", { name: "Add selected" });
  await user.click(add);
  expect(await screen.findByRole("alert")).toHaveTextContent("Queue unavailable");
  expect(file).toBeChecked();
  await user.click(add);
  await waitFor(() => expect(screen.queryByRole("checkbox")).not.toBeInTheDocument());
  expect(submit.mock.calls[1][0]).toEqual([
    {
      url: result.items[0].url,
      sourcePreference: "auto",
      downloadOptions: DEFAULT_DOWNLOAD_OPTIONS,
    },
  ]);
  inspect.mockRestore();
});

it("preserves existing selections while adding matching files without submitting", async () => {
  const sourcePage = result.sourcePage;
  const inspect = vi.mocked(workspaceRpc.discovery.inspect.call).mockResolvedValue({
    ...result,
    items: [
      ...result.items,
      ...["Manual.pdf", "Release.pdf"].map((name) => ({
        url: `https://example.com/${name}`,
        name,
        type: "PDF",
        kind: "file" as const,
        confidence: "high" as const,
        sizeBytes: null,
        sourcePage,
      })),
    ],
  });
  const { user, submit } = await inspectPage();
  await user.click(await screen.findByRole("checkbox", { name: "Photos.zip" }));
  await user.selectOptions(screen.getByLabelText("File type"), "PDF");
  await user.type(screen.getByRole("searchbox", { name: "Filter by filename" }), "manual{Enter}");
  expect(inspect).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Select all matching" }));
  expect(screen.getByRole("checkbox", { name: "Manual.pdf" })).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: "Release.pdf" })).not.toBeInTheDocument();
  expect(screen.getByText("1 selected outside these filters.")).toBeVisible();
  expect(screen.getByText("2 of 50 selected")).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Clear selection" }));
  expect(screen.getByRole("button", { name: "Add selected" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Manual.pdf" })).not.toBeChecked();
  inspect.mockRestore();
});

it("combines include and exclude patterns without changing what is queued until confirmation", async () => {
  const sourcePage = result.sourcePage;
  const inspect = vi.mocked(workspaceRpc.discovery.inspect.call).mockResolvedValue({
    ...result,
    items: [
      ...result.items,
      ...["Map-01.PDF", "Map-02.PDF", "Map-003.PDF", "Notes.txt"].map((name) => ({
        url: `https://example.com/${name}`,
        name,
        type: name.endsWith(".PDF") ? "PDF" : "TXT",
        kind: "file" as const,
        confidence: "high" as const,
        sizeBytes: null,
        sourcePage,
      })),
    ],
  });
  const { user, submit } = await inspectPage();
  await user.click(await screen.findByRole("checkbox", { name: "Photos.zip" }));
  await user.click(screen.getByText("Filename patterns", { exact: true }));
  await user.type(screen.getByRole("searchbox", { name: "Include pattern" }), "map-??.pdf{Enter}");
  await user.type(screen.getByRole("searchbox", { name: "Exclude pattern" }), "*02*");
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("checkbox", { name: "Map-01.PDF" })).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: "Map-02.PDF" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox", { name: "Map-003.PDF" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Select all matching" }));
  expect(screen.getByText("1 selected outside these filters.")).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Add selected" }));
  expect(submit).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ url: result.items[0].url }),
    expect.objectContaining({ url: "https://example.com/Map-01.PDF" }),
  ]);
  inspect.mockRestore();
});

it("discards a late response after cancellation and queues only the retry selection", async () => {
  let finishInspection!: (value: typeof result) => void;
  const pending = new Promise<typeof result>((resolve) => {
    finishInspection = resolve;
  });
  const fresh = { ...result.items[0], name: "Retry.zip", url: "https://example.com/retry.zip" };
  const inspect = vi
    .mocked(workspaceRpc.discovery.inspect.call)
    .mockImplementationOnce(() => pending)
    .mockResolvedValueOnce({ ...result, items: [fresh] });
  const { user, submit } = await inspectPage();
  await user.click(await screen.findByRole("button", { name: "Cancel inspection" }));
  // Simulate a transport that delivers the original response despite cancellation.
  finishInspection(result);

  const retry = await screen.findByRole("button", { name: "Inspect page" });
  expect(screen.queryByRole("checkbox", { name: "Photos.zip" })).not.toBeInTheDocument();
  const add = screen.getByRole("button", { name: "Add selected" });
  expect(add).toBeDisabled();
  await user.click(retry);
  await user.click(await screen.findByRole("checkbox", { name: "Retry.zip" }));
  expect(submit).not.toHaveBeenCalled();
  await user.click(add);
  expect(submit).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ url: fresh.url })]);
  inspect.mockRestore();
});

it("cannot add stale selections after editing the inspected URL", async () => {
  const nextUrl = "https://example.com/second";
  const fresh = { ...result.items[0], name: "Fresh.zip", url: nextUrl + "/fresh.zip" };
  const inspect = vi
    .mocked(workspaceRpc.discovery.inspect.call)
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, sourcePage: nextUrl, items: [fresh] });
  const { user, submit } = await inspectPage();
  await user.click(await screen.findByRole("checkbox", { name: "Photos.zip" }));
  const url = screen.getByRole("textbox", { name: "Page URL" });
  await user.clear(url);
  await user.type(url, nextUrl);

  const add = screen.getByRole("button", { name: "Add selected" });
  expect(add).toBeDisabled();
  expect(screen.queryByRole("checkbox", { name: "Photos.zip" })).not.toBeInTheDocument();
  await user.click(add);
  expect(submit).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Inspect page" }));
  await user.click(await screen.findByRole("checkbox", { name: "Fresh.zip" }));
  await user.click(add);
  expect(submit).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ url: fresh.url })]);
  inspect.mockRestore();
});
