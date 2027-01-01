import { expect, test } from "@playwright/test";

test("distinguishes a queue outage, loading, and a confirmed empty queue", async ({ page }) => {
  let canLoad = false;
  let requests = 0;
  let releaseInitialResponse: () => void = () => undefined;
  const initialResponse = new Promise<void>((resolve) => {
    releaseInitialResponse = resolve;
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/rpc/jobs/list", async (route) => {
    requests += 1;
    await initialResponse;
    if (canLoad) {
      await route.fulfill({ json: { json: { items: [] } } });
    } else {
      await route.abort("failed");
    }
  });

  await page.goto("/");
  const queue = page.getByRole("region", { name: "Downloads", exact: true });
  await expect(queue.getByRole("status")).toHaveText("Loading downloads…");
  await expect(queue.getByText("No transfers yet")).toHaveCount(0);
  releaseInitialResponse();
  await expect(queue.getByRole("alert")).toContainText("Couldn’t load downloads");
  await expect(queue.getByText("No transfers yet")).toHaveCount(0);
  const retry = queue.getByRole("button", { name: "Retry loading downloads" });
  await retry.focus();
  const before = requests;
  canLoad = true;
  await retry.press("Enter");
  await expect.poll(() => requests).toBeGreaterThan(before);
  await expect(queue.getByText("No transfers yet")).toBeVisible();
  await expect(queue.getByRole("alert")).toHaveCount(0);
});

test("keeps the last known downloads when a refresh fails", async ({ page }) => {
  let canLoad = true;
  await page.route("**/rpc/jobs/list", async (route) => {
    if (!canLoad) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({
      json: {
        json: {
          items: [
            {
              id: "00000000-0000-4000-8000-000000000001",
              url: "https://example.test/field-notes.zip",
              torrentFiles: [],
              sourceKind: "http",
              sourcePreference: "auto",
              status: "queued",
              phase: "queued",
              percent: null,
              queuePosition: 0,
              requiresConfirmation: false,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        },
      },
    });
  });

  await page.goto("/");
  const queue = page.getByRole("region", { name: "Downloads", exact: true });
  await expect(queue.getByText("field-notes.zip", { exact: true })).toBeVisible();
  canLoad = false;
  await expect(queue.getByRole("alert")).toContainText("Showing the last known downloads.");
  await expect(queue.getByText("field-notes.zip", { exact: true })).toBeVisible();
  canLoad = true;
  await expect(queue.getByRole("alert")).toHaveCount(0);
  await expect(queue.getByText("field-notes.zip", { exact: true })).toBeVisible();
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
]) {
  test(`shows empty download guidance without scrolling at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.route("**/rpc/jobs/list", (route) =>
      route.fulfill({ json: { json: { items: [] } } }),
    );
    await page.goto("/");
    const queue = page.getByRole("region", { name: "Downloads", exact: true });
    await expect(queue.getByText("No transfers yet")).toBeInViewport({ ratio: 1 });
    await expect(
      queue.getByText("Add direct download links or magnet URLs to start a transfer."),
    ).toBeInViewport({ ratio: 1 });
  });
}
