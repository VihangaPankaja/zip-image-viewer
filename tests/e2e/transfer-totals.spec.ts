import { expect, test } from "@playwright/test";
test.use({ hasTouch: true });
for (const width of [360, 1440]) {
  test("transfer and processing totals at " + String(width) + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    const states = ["unknown", "stalled", "moving", "indexing", "extracting"] as const;
    const items = states.map((state, i) => ({
      id: "00000000-0000-4000-8000-00000000000" + String(i),
      url: "https://example.org/" + state + "-" + "album".repeat(45) + ".zip",
      status: i >= 3 ? "extracting" : "downloading",
      phase: i >= 3 ? state : "downloading",
      isStalled: state === "stalled",
      reportedSize: i === 0 ? 0 : 2048,
      downloadedBytes: 1024,
      downloadSpeedBytesPerSec: 512,
      percent: 50,
      etaSeconds: 2,
      createdAt: 1,
      updatedAt: 1,
      queuePosition: i,
      extraction:
        i === 4
          ? {
              stage: "extracting",
              completedEntries: 1,
              totalEntries: 2,
              expandedBytes: 512,
              totalExpandedBytes: null,
              currentEntry: "photo".repeat(28) + ".jpg",
            }
          : undefined,
    }));
    await page.route("**/rpc/jobs/list", (route) => route.fulfill({ json: { json: { items } } }));
    await page.goto("/");
    for (const [i, state] of states.entries()) {
      const row = page.locator(".download-row").filter({ hasText: state + "-" });
      const status = row.getByRole("status");
      await expect(status).toHaveText(i === 1 ? "stalled" : i >= 3 ? state : "downloading");
      await expect(row.locator(".download-progress-line b")).toHaveText(
        i === 2 ? "50%" : "Unknown",
      );
      if (i !== 2) await expect(row.getByRole("progressbar")).not.toHaveAttribute("value", /.+/);
      await expect(
        row.getByText(i >= 3 ? "Processing ETA" : "Network ETA").locator("+ dd"),
      ).toHaveText(i === 2 ? "2s" : "Unknown");
      if (i >= 3) await expect(row.getByText("Network ETA")).toHaveCount(0);
      const cancel = row.getByRole("button", { name: /^Cancel:/ });
      await cancel.scrollIntoViewIfNeeded();
      await expect(cancel).toBeInViewport();
      for (const control of [status, cancel, row.locator(".download-telemetry")]) {
        expect(
          await control.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
          }),
        ).toBe(true);
      }
    }
  });
}
