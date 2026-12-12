import { expect, test } from "@playwright/test";
import { installReviewFixtures, prepareMedia } from "../review/fixtures";

test.beforeAll(async () => {
  await prepareMedia();
});

test("workspace shortcuts respect inputs, modal focus and the saved opt-out", async ({ page }) => {
  await installReviewFixtures(page);
  await page.goto("/");
  const explore = page.getByRole("tab", { name: "Explore" });
  await explore.focus();
  await page.keyboard.press("a");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(explore).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("F6");
  const session = page.getByRole("button", { name: /Ready Coastal collection/ });
  await expect(session).toBeFocused();
  await page.keyboard.press("Shift+F6");
  await expect(explore).toBeFocused();
  await page.keyboard.press("F6");
  await expect(session).toBeFocused();
  await page.keyboard.press("Enter");
  const search = page.getByRole("searchbox", { name: "Search explorer files" });
  await expect(search).toBeVisible();
  const switcher = page.getByRole("button", { name: /Switch session, Coastal collection/ });
  await switcher.focus();
  await page.keyboard.press("Enter");
  await expect(session).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(session).toBeHidden();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await page.keyboard.type("coast");
  await expect(search).toHaveValue("coast");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[role=treeitem]:focus")).toHaveCount(1);
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Help and shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Enable single-key shortcuts").uncheck();
  await page.keyboard.press("Escape");
  await page.reload();
  await explore.focus();
  await page.keyboard.press("a");
  await expect(dialog).toHaveCount(0);
});

test("F6 reaches expanded sessions after selecting a session on narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await installReviewFixtures(page);
  await page.goto("/");
  const explore = page.getByRole("tab", { name: "Explore" });
  await explore.click();
  await page.getByRole("button", { name: "Show sessions" }).click();
  const session = page.getByRole("button", { name: /Ready Coastal collection/ });
  await session.click();
  await expect(page.getByRole("searchbox", { name: "Search explorer files" })).toBeVisible();
  await explore.focus();
  await page.keyboard.press("F6");
  await expect(session).toBeFocused();
  await page.keyboard.press("F6");
  await page.keyboard.press("Shift+F6");
  await expect(session).toBeFocused();
});

test("color presets apply together and persist on reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  for (const [name, mode, surface, accent] of [
    ["Iris", "dark", "charcoal", "violet"],
    ["Ember", "dark", "charcoal", "amber"],
    ["Pearl", "light", "charcoal", "blue"],
    ["Tide", "dark", "charcoal", "teal"],
    ["Onyx", "dark", "amoled", "lime"],
  ]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-theme", mode);
    await expect(root).toHaveAttribute("data-dark-surface", surface);
    await expect(root).toHaveAttribute("data-accent", accent);
  }
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: "Onyx" })).toHaveAttribute("aria-pressed", "true");
});
