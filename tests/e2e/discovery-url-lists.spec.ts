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
    dialog.getByText("Keep URL lists private if they contain access links."),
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
    "The imported list would exceed 50 URLs. Remove some drafts first.",
  );
  await expect(dialog.getByRole("textbox", { name: "Download URL", exact: true })).toHaveCount(2);
  expect(submissions).toHaveLength(0);
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await expect(dialog).toBeHidden();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ json: { items: [{ url: pasted }, { url }] } });
});
