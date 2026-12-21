import { test, expect, type Page } from "@playwright/test";
import { startLocalImportApp } from "../fixtures/localImportApp";
import { setCssViewport } from "./helpers/viewport";

async function importReadyFile(page: Page, name: string) {
  await page.getByLabel("Choose local files", { exact: true }).setInputFiles({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(name),
  });
  await expect(page.locator(".download-row").filter({ hasText: name })).toContainText("ready");
}

for (const width of [390, 1440]) {
  test(`keyboard priority follows the moved download at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    if (!baseURL) throw new Error("Missing frontend URL");
    const app = await startLocalImportApp(baseURL);
    try {
      await setCssViewport(page, width, 850);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(app.origin);
      const picker = page.getByLabel("Choose local files", { exact: true });
      for (const name of ["alpha.txt", "bravo.txt", "charlie.txt"])
        await importReadyFile(page, name);
      const rows = page.locator(".download-row");
      const moved = rows.filter({ hasText: "bravo.txt" });
      const earlier = moved.getByRole("button", { name: /move earlier/i });
      const later = moved.getByRole("button", { name: /move later/i });
      await later.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(earlier).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(rows.first()).toContainText("bravo.txt");
      await expect(later).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(rows.nth(1)).toContainText("bravo.txt");
      await expect(later).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(rows.last()).toContainText("bravo.txt");
      await expect(earlier).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(rows.nth(1)).toContainText("bravo.txt");
      await expect(earlier).toBeFocused();

      // Leave the row before the server processes the next move.
      await page.route("**/rpc/jobs/reorder*", async (route) => {
        await picker.focus();
        await route.continue();
      });
      await page.keyboard.press("Enter");
      await expect(rows.first()).toContainText("bravo.txt");
      await expect(picker).toBeFocused();
    } finally {
      await app.close();
    }
  });
}

test("a stale move refreshes the queue after another tab adds a file", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  try {
    const other = await context.newPage();
    await page.goto(app.origin);
    const rows = page.locator(".download-row");
    await importReadyFile(page, "alpha.txt");
    await importReadyFile(page, "bravo.txt");
    await other.goto(app.origin);
    await expect(other.locator(".download-row")).toHaveCount(2);
    // Hold the submitted two-job order until the other tab changes membership.
    await page.route(
      "**/rpc/jobs/reorder*",
      async (route) => {
        await importReadyFile(other, "charlie.txt");
        await route.continue();
      },
      { times: 1 },
    );
    const move = rows
      .filter({ hasText: "bravo.txt" })
      .getByRole("button", { name: /move earlier/i });
    const conflict = page.waitForResponse("**/rpc/jobs/reorder*");
    await move.click();
    expect((await conflict).status()).toBe(409);
    const warning = page.getByRole("alert").filter({ hasText: "The download queue changed." });
    await expect(warning).toBeVisible();
    await expect(rows).toContainText(["alpha.txt", "bravo.txt", "charlie.txt"]);
    await move.click();
    await expect(rows).toContainText(["bravo.txt", "alpha.txt", "charlie.txt"]);
    await expect(warning).toHaveCount(0);
    await other.reload();
    await expect(other.locator(".download-row")).toContainText([
      "bravo.txt",
      "alpha.txt",
      "charlie.txt",
    ]);
  } finally {
    await app.close();
  }
});
