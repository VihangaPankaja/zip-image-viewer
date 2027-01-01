import { expect, test } from "@playwright/test";
import { tapVisibleTarget } from "./touch";

test.use({ hasTouch: true, colorScheme: "dark" });

for (const width of [390, 1440]) {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`modal dismissal at ${width}px with motion ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion });
      await page.goto("/");
      for (const name of ["Settings", "Add downloads"]) {
        const opener = page.getByRole("button", { name, exact: true });
        const dialog = page.getByRole("dialog");
        const close = dialog.getByRole("button", { name: "Close", exact: true });
        await opener.press("Enter");
        await expect(dialog).toBeVisible();
        const durations = await dialog.evaluate((element) =>
          [null, "::backdrop"].map((pseudo) =>
            Number.parseFloat(getComputedStyle(element, pseudo).transitionDuration),
          ),
        );
        for (const duration of durations) {
          if (reducedMotion === "reduce") expect(duration).toBeLessThan(0.001);
          else {
            expect(duration).toBeGreaterThanOrEqual(0.12);
            expect(duration).toBeLessThanOrEqual(0.18);
          }
        }
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
        await opener.click();
        await expect(dialog).toHaveCSS("opacity", "1");
        await close.click();
        await expect(opener).toBeFocused();
        await tapVisibleTarget(opener);
        await tapVisibleTarget(close);
        await expect(opener).toBeFocused();
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
    });
  }
}

test("switching download sources keeps the desktop frame and controls in place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  const dialog = page.getByRole("dialog");
  const bounds = () =>
    Promise.all([
      dialog.boundingBox(),
      dialog.getByRole("button", { name: "Close" }).boundingBox(),
      dialog.locator("footer").boundingBox(),
    ]);
  const direct = await bounds();
  await dialog.getByRole("button", { name: "From a page" }).click();
  expect(await bounds()).toEqual(direct);
});
