import { expect, test } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";

test("checks sizes on request and filters files within crawl source groups", async ({ page }) => {
  const sourcePage = "https://example.com/downloads";
  const linkedPage = "https://example.com/archives";
  const items = ["small.zip", "large.zip", "unknown.zip"].map((name) => ({
    url: new URL(name, sourcePage).href,
    name,
    sourcePage: name === "small.zip" ? sourcePage : linkedPage,
    type: "ZIP",
    kind: "file",
    confidence: "high",
    sizeBytes: null,
  }));
  await page.route("**/rpc/discovery/crawl", (route) =>
    route.fulfill({
      json: {
        json: { sourcePage, items, truncated: false, pagesInspected: 2, stopReason: "complete" },
      },
    }),
  );
  const probes: unknown[] = [];
  await page.route("**/rpc/discovery/sizes", (route) => {
    probes.push(route.request().postDataJSON());
    const sizes = [128, 3 * 1024 ** 2, null];
    return route.fulfill({
      json: {
        json: {
          items: items.map(({ url }, index) => ({ url, sizeBytes: sizes[index] })),
          incomplete: false,
        },
      },
    });
  });
  let enqueues = 0;
  await page.route("**/rpc/jobs/enqueue", (route) => {
    enqueues++;
    return route.fulfill({ json: { json: { items: [] } } });
  });
  await setCssViewport(page, 360, 780);
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  await page.getByRole("button", { name: "From a page" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Page URL" }).fill(sourcePage);
  await dialog.getByRole("combobox", { name: "Follow same-site links" }).selectOption("1");
  await dialog.getByRole("button", { name: "Inspect linked pages" }).click();
  const linkedFiles = dialog.getByRole("group", { name: linkedPage, exact: true });
  await expect(linkedFiles.getByRole("checkbox", { name: "large.zip" })).toBeVisible();
  expect(probes).toHaveLength(0);
  await dialog.getByText("File size options", { exact: true }).click();
  await dialog.getByRole("button", { name: "Check up to 20 sizes" }).click();
  await expect(dialog.getByText(/Size estimate: 3/)).toBeVisible();
  expect(probes).toEqual([{ json: { urls: items.map(({ url }) => url) } }]);
  await dialog.getByLabel("Minimum (MiB)").fill("2");
  await dialog.getByLabel("Maximum (MiB)").fill("4");
  await expect(dialog.getByRole("group", { name: sourcePage, exact: true })).toHaveCount(0);
  await expect(linkedFiles.getByRole("checkbox", { name: "unknown.zip" })).toBeVisible();
  await expect(linkedFiles.getByText(/Size unknown/)).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Include unknown sizes" }).uncheck();
  await expect(linkedFiles.getByRole("checkbox", { name: "unknown.zip" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Select all matching" }).click();
  await expect(dialog.getByRole("checkbox", { name: "large.zip" })).toBeChecked();
  await expect(dialog.getByText("1 of 50 selected")).toBeVisible();
  expect(enqueues).toBe(0);
});

test("bounds and cancels batch checks and clears estimates on reinspection", async ({ page }) => {
  const sourcePage = "https://example.com/files/";
  const items = Array.from({ length: 23 }, (_, index) => ({
    url: new URL(`pack-${index}.zip`, sourcePage).href,
    name: `pack-${index}.zip`,
    sourcePage,
    type: "ZIP",
    kind: "file",
    confidence: "high",
    sizeBytes: null,
  }));
  await page.route("**/rpc/discovery/inspect", (route) =>
    route.fulfill({ json: { json: { sourcePage, items, truncated: false } } }),
  );
  const probes: unknown[] = [];
  let releaseLateRequest: () => void = () => {};
  const lateRequest = new Promise<void>((resolve) => {
    releaseLateRequest = resolve;
  });
  await page.route("**/rpc/discovery/sizes", async (route) => {
    probes.push(route.request().postDataJSON());
    const start = probes.length === 2 ? 20 : 0;
    if (probes.length === 3) await lateRequest;
    await route.fulfill({
      json: {
        json: {
          items: items.slice(start, start + 20).map(({ url }) => ({ url, sizeBytes: 1024 })),
          incomplete: false,
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  await page.getByRole("button", { name: "From a page" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Page URL" }).fill(sourcePage);
  const inspect = dialog.getByRole("button", { name: "Inspect page" });
  await inspect.click();
  await dialog.getByText("File size options", { exact: true }).click();
  const check = dialog.getByRole("button", { name: "Check up to 20 sizes" });
  await check.click();
  await expect(dialog.getByText(/Size estimate:/)).toHaveCount(20);
  expect(probes).toHaveLength(1);
  await check.click();
  await expect(check).toBeDisabled();
  expect(probes).toEqual([
    { json: { urls: items.slice(0, 20).map(({ url }) => url) } },
    { json: { urls: items.slice(20).map(({ url }) => url) } },
  ]);
  await dialog.getByRole("button", { name: "Next links" }).click();
  await expect(dialog.getByText(/Size estimate:/)).toHaveCount(3);
  await inspect.click();
  await expect(dialog.getByRole("checkbox", { name: "pack-0.zip" })).toBeVisible();
  await expect(dialog.getByText(/Size estimate:/)).toHaveCount(0);

  // Hold the response so cancellation happens while the real browser request is pending.
  const requested = page.waitForRequest("**/rpc/discovery/sizes");
  await dialog.getByText("File size options", { exact: true }).click();
  await check.click();
  await requested;
  const canceled = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url().endsWith("/rpc/discovery/sizes"),
  });
  await dialog.getByRole("button", { name: "Cancel size check" }).click();
  releaseLateRequest();
  await canceled;
  await expect(check).toBeEnabled();
  await expect(dialog.getByText(/Size estimate:/)).toHaveCount(0);
});
