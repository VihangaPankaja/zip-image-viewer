import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { setCssViewport } from "./helpers/viewport";

test("requires opt-in, groups linked files by source and queues only explicit selections", async ({
  page,
}) => {
  const sourcePage = "https://example.com/library";
  const folder = "https://example.com/reports";
  let inspections = 0;
  const crawlInputs: unknown[] = [];
  const submissions: unknown[] = [];
  function candidate(url: string, name: string, source: string) {
    return {
      url,
      name,
      type: "PDF",
      kind: "file",
      confidence: "high",
      sizeBytes: null,
      sourcePage: source,
    };
  }
  const items = [
    candidate("https://example.com/atlas.pdf", "Atlas.pdf", sourcePage),
    candidate("https://example.com/report.pdf", "Report.pdf", folder),
    candidate("https://example.com/survey.pdf", "Survey.pdf", folder),
  ];
  await page.route("**/rpc/discovery/inspect", (route) => {
    inspections++;
    return route.fulfill({ json: { json: { sourcePage, items: [items[0]], truncated: false } } });
  });
  await page.route("**/rpc/discovery/crawl", (route) => {
    crawlInputs.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        json: { sourcePage, items, truncated: true, pagesInspected: 2, stopReason: "rate-limited" },
      },
    });
  });
  await page.route("**/rpc/jobs/enqueue", (route) => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill({ json: { json: { items: [] } } });
  });
  await setCssViewport(page, 360, 740);
  await page.goto("/");
  await page.getByRole("button", { name: "Add downloads" }).click();
  await page.getByRole("button", { name: "From a page" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Page URL" }).fill(sourcePage);
  await dialog.getByRole("button", { name: "Inspect page", exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: "Atlas.pdf" })).toBeVisible();
  expect(inspections).toBe(1);
  expect(crawlInputs).toHaveLength(0);
  await dialog.getByRole("combobox", { name: "Follow same-site links" }).selectOption("2");
  await dialog.getByRole("button", { name: "Inspect linked pages" }).click();
  await expect(dialog.getByText("2 pages inspected.")).toBeVisible();
  await expect(dialog.getByText(/site rate limit/i)).toBeVisible();
  expect(crawlInputs).toEqual([{ json: { url: sourcePage, maxDepth: 2 } }]);
  const source = dialog.getByRole("group", { name: folder, exact: true });
  await expect(source.getByRole("checkbox")).toHaveCount(2);
  await expect(source.getByRole("checkbox", { name: "Atlas.pdf" })).toHaveCount(0);
  await source.getByRole("checkbox", { name: "Report.pdf" }).focus();
  await source.getByRole("checkbox", { name: "Report.pdf" }).press("Space");
  await expect(dialog.getByRole("button", { name: "Add selected" })).toBeEnabled();
  expect(submissions).toHaveLength(0);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  );
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
  await dialog.getByRole("button", { name: "Add selected" }).click();
  await expect(dialog).toBeHidden();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ json: { items: [{ url: items[1].url }] } });
});
