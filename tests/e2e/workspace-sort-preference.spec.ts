import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  return page.getByRole("dialog", { name: "Settings", exact: true });
}

test("a shared file restores its own sort without changing the recipient's default", async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Missing workspace origin");
  const sender = await browser.newContext();
  const receiver = await browser.newContext();
  try {
    const from = await sender.newPage();
    await from.goto(baseURL);
    const senderSettings = await openSettings(from);
    await senderSettings
      .getByRole("combobox", { name: "Default sort", exact: true })
      .selectOption("name-desc");
    await senderSettings.getByRole("button", { name: "Close", exact: true }).click();
    const filename = `ridge-route-${randomUUID()}.txt`;
    await from.getByLabel("Choose local files", { exact: true }).setInputFiles({
      name: filename,
      mimeType: "text/plain",
      buffer: Buffer.from("Ridge route planning for the next survey."),
    });
    await from
      .locator(".download-row")
      .filter({ hasText: filename })
      .getByRole("button", { name: "Open", exact: true })
      .click();
    await expect(
      from.getByText("Ridge route planning for the next survey.", { exact: true }),
    ).toBeVisible();
    const shared = from.url();

    const to = await receiver.newPage();
    await setCssViewport(to, 360, 800);
    await to.goto(baseURL);
    const receiverSettings = await openSettings(to);
    await receiverSettings
      .getByRole("combobox", { name: "Default sort", exact: true })
      .selectOption("date-asc");
    await receiverSettings.getByRole("button", { name: "Close", exact: true }).click();
    await to.goto(shared);
    await expect(
      to.getByText("Ridge route planning for the next survey.", { exact: true }),
    ).toBeVisible();
    const linkedView = new URLSearchParams(new URL(to.url()).hash.slice(1)).get("workspace");
    expect(linkedView).toContain('"sort":"name-desc"');
    const settingsOnLink = await openSettings(to);
    await expect(
      settingsOnLink.getByRole("combobox", { name: "Default sort", exact: true }),
    ).toHaveValue("date-asc", { timeout: 2500 });
    await settingsOnLink.getByRole("button", { name: "Close", exact: true }).click();

    await to.goto(baseURL);
    const settingsAfter = await openSettings(to);
    await expect(
      settingsAfter.getByRole("combobox", { name: "Default sort", exact: true }),
    ).toHaveValue("date-asc", { timeout: 2500 });
  } finally {
    await sender.close();
    await receiver.close();
  }
});
