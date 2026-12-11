import { expect, test } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";

for (const width of [360, 1440]) {
  test(`Settings saves a typed decimal only after editing at ${width}px`, async ({ page }) => {
    await setCssViewport(page, width, 800);
    await page.goto("/");
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    await settings.click();
    const speed = page.getByLabel("Speed step", { exact: true });
    await speed.focus();
    await speed.press("ControlOrMeta+A");
    await speed.pressSequentially("0.5");
    await expect(speed).toHaveValue("0.5", { timeout: 2000 });
    await speed.press("Tab");
    await page
      .getByRole("dialog", { name: "Settings" })
      .getByRole("button", { name: "Close" })
      .click();
    await settings.click();
    await expect(speed).toHaveValue("0.5");
    await speed.fill("");
    await speed.press("Tab");
    await expect(speed).toHaveValue("0.5");
    await page.reload();
    await settings.click();
    await expect(speed).toHaveValue("0.5");
  });
}
