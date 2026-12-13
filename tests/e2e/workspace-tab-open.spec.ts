import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";
import { tapVisibleTarget } from "./touch";

for (const width of [360, 1440]) {
  test(`workspace tabs use roving focus and preserve browser history at ${width}px`, async ({
    page,
  }) => {
    await setCssViewport(page, width, 800);
    await page.goto("/");
    const tabs = page.getByRole("tablist", { name: "Workspace", exact: true });
    const downloads = tabs.getByRole("tab", { name: "Downloads" });
    const explore = tabs.getByRole("tab", { name: "Explore" });
    await downloads.focus();
    await downloads.press("ArrowRight");
    await expect(explore).toBeFocused({ timeout: 2000 });
    await expect(explore).toHaveAttribute("aria-selected", "true");
    await expect(explore).toHaveAttribute("tabindex", "0");
    await expect(downloads).toHaveAttribute("tabindex", "-1");
    await expect(page.getByRole("tabpanel", { name: "Explore" })).toBeVisible();
    await explore.press("Tab");
    await expect(tabs.getByRole("tab", { name: "Downloads" })).not.toBeFocused();
    await expect(explore).not.toBeFocused();
    await page.goBack();
    await expect(downloads).toHaveAttribute("aria-selected", "true");
    await page.goForward();
    await expect(explore).toHaveAttribute("aria-selected", "true");
    await explore.focus();
    await explore.press("ArrowLeft");
    await expect(downloads).toBeFocused();
    await expect(downloads).toHaveAttribute("aria-selected", "true");
    await downloads.press("End");
    await expect(explore).toBeFocused();
    await explore.press("Home");
    await expect(downloads).toBeFocused();
  });
}

test("opening the same ready single file always shows its preview at 360px", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.goto("/");
    // Earlier browser projects can leave completed imports in the shared queue.
    const name = `shoreline-${randomUUID()}.txt`;
    await page.getByLabel("Choose local files", { exact: true }).setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from("Field notes: the shoreline survey is ready."),
    });
    const open = page
      .locator(".download-row")
      .filter({ hasText: name })
      .getByRole("button", { name: "Open", exact: true });
    await tapVisibleTarget(open);
    await expect(
      page.getByText("Field notes: the shoreline survey is ready.", { exact: true }),
    ).toBeVisible({ timeout: 2500 });
    await tapVisibleTarget(page.locator('label[for="workspace-pane-files"]'));
    await tapVisibleTarget(page.getByRole("tab", { name: "Downloads" }));
    await tapVisibleTarget(open);
    await expect(
      page.getByText("Field notes: the shoreline survey is ready.", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
