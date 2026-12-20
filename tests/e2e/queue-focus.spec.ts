import { test, expect } from "@playwright/test";
import { startLocalImportApp } from "../fixtures/localImportApp";
import { setCssViewport } from "./helpers/viewport";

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
      for (const name of ["alpha.txt", "bravo.txt", "charlie.txt"]) {
        await picker.setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(name) });
        await expect(page.locator(".download-row").filter({ hasText: name })).toContainText(
          "ready",
        );
      }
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
