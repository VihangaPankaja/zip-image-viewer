import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
import { startLocalImportApp } from "../fixtures/localImportApp";
import { zipBytes } from "../fixtures/zipBytes";
import { setCssViewport } from "./helpers/viewport";
import { tapVisibleTarget } from "./touch";

test.use({ hasTouch: true });

test("a CBZ opens in natural order and resumes the last page", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  try {
    const jpeg = await sharp({
      create: { width: 240, height: 100, channels: 3, background: "teal" },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const spread = await sharp({
      create: { width: 400, height: 100, channels: 3, background: "purple" },
    })
      .jpeg()
      .toBuffer();
    const archive = zipBytes([
      ...Array.from({ length: 16 }, (_, index) => ({
        name: `page${index + 10}.jpg`,
        data: index === 0 ? spread : jpeg,
      })),
      { name: "page2.jpg", data: jpeg },
      { name: "page3.txt", data: Buffer.from("Credits") },
      { name: "page26.jpg", data: Buffer.from("Unreadable image") },
    ]);
    await page.emulateMedia({ colorScheme: "dark" });
    await setCssViewport(page, 1440, 900);
    await page.addInitScript(() => localStorage.setItem("zip-explorer-sort", "name-asc"));
    await page.goto(app.origin);
    await page.getByLabel("Choose local files", { exact: true }).setInputFiles({
      name: "reader.cbz",
      mimeType: "application/vnd.comicbook+zip",
      buffer: archive,
    });
    await page.getByRole("button", { name: "Review ZIP contents", exact: true }).click();
    await page.getByRole("button", { name: "Extract selected files", exact: true }).click();
    const openBook = page
      .locator(".download-row")
      .filter({ hasText: "reader.cbz" })
      .getByRole("button", { name: "Open", exact: true });
    await openBook.click();
    const opener = page.getByRole("button", { name: "Slideshow", exact: true });
    await opener.click();
    const reader = page.getByRole("dialog", { name: "Image slideshow" });
    const stage = reader.getByRole("region", { name: "Image page" });
    const heading = reader.getByRole("heading");
    await expect(stage).toBeFocused();
    await expect(heading).toHaveText("page2.jpg");
    await expect(stage.getByRole("img")).toHaveJSProperty("naturalHeight", 240);
    await page.keyboard.press("ArrowRight");
    await expect(heading).toHaveText("page10.jpg");
    const fitMode = reader.getByLabel("Fit mode");
    await fitMode.selectOption("fit-height");
    await expect
      .poll(() => stage.evaluate((element) => element.scrollWidth > element.clientWidth))
      .toBe(true);
    await expect(stage).toHaveAccessibleDescription(/Shift/);
    await stage.focus();
    await stage.press("Shift+ArrowRight");
    await expect.poll(() => stage.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await expect(heading).toHaveText("page10.jpg");
    await stage.press("Shift+ArrowLeft");
    await expect.poll(() => stage.evaluate((element) => element.scrollLeft)).toBe(0);
    await expect(heading).toHaveText("page10.jpg");
    const direction = reader.getByLabel("Reading direction");
    await direction.focus();
    await direction.selectOption("rtl");
    await expect(direction).toBeFocused();
    await direction.press("Home");
    await expect(heading).toHaveText("page10.jpg");
    await direction.selectOption("rtl");
    await stage.focus();
    await stage.press("ArrowLeft");
    await expect(heading).toHaveText("page11.jpg");
    await stage.press("End");
    await expect(reader.getByRole("alert")).toHaveText(/Image preview unavailable/);
    await reader.getByRole("button", { name: "Retry preview" }).click();
    await expect(reader.getByRole("alert")).toBeVisible();
    await reader.getByRole("button", { name: "Previous image" }).click();
    await expect(heading).toHaveText("page25.jpg");
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();

    await setCssViewport(page, 390, 780);
    await tapVisibleTarget(page.locator('label[for="workspace-pane-preview"]'));
    await tapVisibleTarget(opener);
    await fitMode.selectOption("fit-width");
    await expect
      .poll(() => stage.evaluate((element) => element.scrollHeight > element.clientHeight))
      .toBe(true);
    await tapVisibleTarget(reader.locator("summary").filter({ hasText: "Folder thumbnails" }));
    const thumbs = reader.getByRole("group", { name: "Nearby images" });
    await expect(thumbs.getByRole("button")).toHaveCount(7);
    await expect(thumbs.getByRole("button", { name: "page25.jpg" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect
      .poll(() => reader.evaluate((dialog) => dialog.scrollWidth === dialog.clientWidth))
      .toBe(true);
    await tapVisibleTarget(reader.getByRole("button", { name: "Previous image" }));
    await expect(heading).toHaveText("page24.jpg");
    expect(
      (await new AxeBuilder({ page }).include(".slideshow-overlay").analyze()).violations,
    ).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();

    await page.goto(app.origin);
    await openBook.click();
    await tapVisibleTarget(page.locator('label[for="workspace-pane-preview"]'));
    await opener.click();
    await expect(heading).toHaveText("page24.jpg");
    await expect(fitMode).toHaveValue("fit-width");
    await expect(direction).toHaveValue("rtl");
  } finally {
    await page.close();
    await app.close();
  }
});
