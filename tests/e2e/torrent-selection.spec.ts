import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Locator } from "@playwright/test";
import { test } from "./media-fixture";
import { filenames, installReviewFixtures } from "../review/fixtures";

async function keyboardActivate(page: Page, control: Locator) {
  await control.focus();
  await page.keyboard.press("Enter");
}

test("keyboard adds a torrent, reviews files, starts selection, seeks and closes", async ({
  page,
  appOrigin,
}) => {
  test.setTimeout(90_000);
  const state = await installReviewFixtures(page);
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto(appOrigin);
  await keyboardActivate(page, page.getByRole("button", { name: "Add downloads", exact: true }));
  await page.getByRole("textbox", { name: "Paste download URLs" }).focus();
  await page.keyboard.insertText(
    "magnet:?xt=urn:btih:1234567890abcdef1234567890abcdef12345678&dn=Open%20film%20collection",
  );
  await page.keyboard.press("Tab");
  await keyboardActivate(page, page.getByRole("button", { name: "Add to queue", exact: true }));
  const review = page.getByRole("button", {
    name: "Review files",
    exact: true,
  });
  await expect(review).toBeVisible();
  await keyboardActivate(page, review);
  const dialog = page.getByRole("dialog", { name: "Choose files" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const start = dialog.getByRole("button", { name: "Start selected download" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(start).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(review).toBeFocused();
  await page.keyboard.press("Enter");
  await keyboardActivate(page, dialog.getByRole("button", { name: "Select none" }));
  await expect(start).toBeDisabled();
  await expect(dialog.getByRole("status")).toContainText("0 of 4 files selected");
  await dialog.getByRole("searchbox", { name: "Search files" }).focus();
  await page.keyboard.type("03-film");
  const file = dialog.getByRole("checkbox", {
    name: "Coastal collection/03-film.mp4",
    exact: true,
  });
  await file.focus();
  await page.keyboard.press("Space");
  await expect(file).toBeChecked();
  await expect(dialog.getByRole("status")).toContainText("1 of 4 files selected");
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await keyboardActivate(page, start);
  await expect(dialog).toHaveCount(0);
  expect(state.selectedFileIds).toEqual(["0"]);
  await expect(page.getByRole("button", { name: "View files", exact: true })).toBeFocused();
  await expect(page.locator(".download-row-title").getByRole("status")).toHaveText("downloading");

  await keyboardActivate(page, page.getByRole("tab", { name: "Explore", exact: true }));
  await keyboardActivate(page, page.getByRole("button", { name: "Show sessions" }));
  await keyboardActivate(
    page,
    page
      .getByRole("list", { name: "Sessions", exact: true })
      .getByRole("button", { name: /^Ready Coastal collection \d+ files$/ }),
  );
  await page.getByRole("treeitem", { name: "Coastal collection Folder", exact: true }).focus();
  for (const name of filenames.slice(0, 3)) {
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("treeitem", { name: `${name} ${name.split(".").at(-1)}`, exact: true }),
    ).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page.locator("video source")).toHaveAttribute("src", /\/api\/sessions\//);
  await page.locator("video").evaluate(async (video: HTMLVideoElement) => {
    video.muted = true;
    await video.play();
    video.pause();
  });
  await expect
    .poll(
      () =>
        page.locator("video").evaluate((video: HTMLVideoElement) => ({
          duration: String(video.duration),
          error: video.error?.message,
          network: video.networkState,
        })),
      { timeout: 15000 },
    )
    .toMatchObject({ duration: "8" });
  const seek = page.getByRole("slider", { name: "Seek video" });
  await expect(seek).toHaveAttribute("max", "8");
  await expect(seek).not.toHaveValue("8");
  await seek.focus();
  await page.keyboard.press("End");
  await expect(seek).toHaveValue("8");
  await expect
    .poll(
      () =>
        page.locator("video").evaluate((video: HTMLVideoElement) => {
          if (video.seeking) return Number.POSITIVE_INFINITY;
          return Math.abs(video.currentTime - 8);
        }),
      { message: "Native seek must finish within 2 ms of the exact slider target" },
    )
    // WebKit's media clock can drift by about 1 ms at the clip boundary.
    .toBeLessThanOrEqual(0.002);
  await keyboardActivate(page, page.getByRole("button", { name: "Open explorer", exact: true }));
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
