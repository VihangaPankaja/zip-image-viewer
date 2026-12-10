import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";

test("exports selected discovery links and imports them for review without queueing", async ({
  page,
}) => {
  const sourcePage = "https://example.com/field-library";
  const url = "https://example.com/files/Guide.pdf?signature=a%2Fb&expires=10";
  const items = [
    {
      url,
      name: "Guide.pdf",
      type: "PDF",
      kind: "file",
      confidence: "high",
      sizeBytes: null,
      sourcePage,
    },
    {
      url: "https://example.com/skip.zip",
      name: "Skip.zip",
      type: "ZIP",
      kind: "file",
      confidence: "high",
      sizeBytes: null,
      sourcePage,
    },
  ];
  await page.route("**/rpc/discovery/inspect", (route) =>
    route.fulfill({ json: { json: { sourcePage, items, truncated: false } } }),
  );
  const submissions: unknown[] = [];
  await page.route("**/rpc/jobs/enqueue", async (route) => {
    submissions.push(route.request().postDataJSON());
    await route.fulfill({ json: { json: { items: [] } } });
  });
  await setCssViewport(page, 360, 740);
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "From a page" }).click();
  await dialog.getByRole("textbox", { name: "Page URL" }).fill(sourcePage);
  await dialog.getByRole("button", { name: "Inspect page" }).click();
  await dialog.getByRole("checkbox", { name: "Guide.pdf" }).check();
  await expect(
    dialog.getByText(
      "Signed URLs can contain private access tokens. Keep this full URL list private.",
    ),
  ).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export URL list" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("download-urls.txt");
  const exportPath = await download.path();
  expect(await readFile(exportPath, "utf8")).toBe(`${url}\n`);
  expect(submissions).toHaveLength(0);
  await dialog.getByRole("button", { name: "Direct links" }).click();

  const fileInput = dialog.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "bad.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("https://example.com/guide.pdf\nnot a link"),
  });
  await expect(dialog.getByRole("alert")).toHaveText(
    "Line 2 is not a supported public download URL.",
  );
  await expect(dialog.getByRole("button", { name: "Add to queue" })).toBeDisabled();

  const pasted = "https://example.com/files/Other.pdf";
  await dialog.getByRole("textbox", { name: "Paste download URLs" }).fill(pasted);
  await dialog.getByRole("textbox", { name: "Paste download URLs" }).press("Tab");
  await fileInput.setInputFiles(exportPath);
  await dialog.getByRole("button", { name: "Review 1 imported URL" }).click();
  await expect(dialog.getByRole("textbox", { name: "Download URL", exact: true })).toHaveCount(2);
  await expect(
    dialog.getByRole("textbox", { name: "Download URL", exact: true }).nth(0),
  ).toHaveValue(pasted);
  await expect(
    dialog.getByRole("textbox", { name: "Download URL", exact: true }).nth(1),
  ).toHaveValue(url);
  await fileInput.setInputFiles(exportPath);
  await dialog.getByRole("button", { name: "Review 1 imported URL" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("These URLs are already in the batch.");
  await expect(dialog.getByRole("textbox", { name: "Download URL", exact: true })).toHaveCount(2);

  await fileInput.setInputFiles({
    name: "overflow.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      Array.from({ length: 49 }, (_, i) => `https://example.com/more-${i}.pdf`).join("\n"),
    ),
  });
  await dialog.getByRole("button", { name: "Review 49 imported URLs" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Import would exceed 50 URLs. Remove some drafts first.",
  );
  await expect(dialog.getByRole("textbox", { name: "Download URL", exact: true })).toHaveCount(2);
  expect(submissions).toHaveLength(0);
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await expect(dialog).toBeHidden();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ json: { items: [{ url: pasted }, { url }] } });
});

test("preserves an oversized paste while a URL list is ready to review", async ({ page }) => {
  await setCssViewport(page, 360, 740);
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  const dialog = page.getByRole("dialog");
  const urls = Array.from({ length: 51 }, (_, index) => `https://example.com/pasted-${index}.pdf`);
  const imported = "https://example.com/imported.pdf";
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "links.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(`${imported}\n${imported}\n${urls[0]}\n`),
  });
  const review = dialog.getByRole("button", { name: "Review 2 imported URLs" });
  await expect(review).toBeEnabled();
  const paste = dialog.getByRole("textbox", { name: "Paste download URLs" });
  await paste.fill(urls.join("\n"));
  await paste.press("Tab");
  await expect(dialog.getByRole("alert")).toContainText("51 links in this batch");
  await expect(review).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Add to queue" })).toBeDisabled();
  await expect(paste).toHaveValue(urls.join("\n"));

  await paste.fill(urls[0]);
  await review.click();
  const drafts = dialog.getByRole("textbox", { name: "Download URL", exact: true });
  await expect(drafts).toHaveCount(2);
  await expect(drafts.nth(0)).toHaveValue(urls[0]);
  await expect(drafts.nth(1)).toHaveValue(imported);
  await expect(dialog.getByText("Skipped 2 duplicate URLs.", { exact: false })).toBeVisible();
});
