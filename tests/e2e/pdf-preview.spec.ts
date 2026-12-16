import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { startLocalImportApp } from "../fixtures/localImportApp";
import { zipBytes } from "../fixtures/zipBytes";
import { setCssViewport } from "./helpers/viewport";
import { tapVisibleTarget } from "./touch";

test.use({ hasTouch: true, reducedMotion: "reduce" });

async function pickFile(page: Page, name: string) {
  const files = page.locator('label[for="workspace-pane-files"]');
  if (await files.isVisible()) await tapVisibleTarget(files);
  await tapVisibleTarget(page.getByRole("treeitem", { name: new RegExp(name) }));
  const preview = page.locator('label[for="workspace-pane-preview"]');
  if (await preview.isVisible()) await tapVisibleTarget(preview);
}

async function openPdfArchive(page: Page, origin: string, archive: Buffer) {
  await page.goto(origin);
  await page.getByLabel("Choose local files", { exact: true }).setInputFiles({
    name: "documents.zip",
    mimeType: "application/zip",
    buffer: archive,
  });
  await page.getByRole("button", { name: "Review ZIP contents", exact: true }).click();
  await page.getByRole("button", { name: "Extract selected files", exact: true }).click();
  await page
    .locator(".download-row")
    .filter({ hasText: "documents.zip" })
    .getByRole("button", { name: "Open", exact: true })
    .click();
}

async function expectRenderedPdfPage(page: Page, number: number) {
  const canvas = page.getByRole("img", { name: `PDF page ${number} of 3`, exact: true });
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() =>
      canvas.evaluate((element) => {
        const ctx = (element as HTMLCanvasElement).getContext("2d");
        return ctx ? [...ctx.getImageData(12, 12, 1, 1).data] : [];
      }),
    )
    .toEqual([20, 51, 46, 255]);
}

test("PDF preview renders and searches archive files, with bounded and locked states", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  try {
    const fixtures = await Promise.all(
      ["field-notes.pdf", "locked-notes.pdf", "over-page-limit.pdf"].map(async (name) => ({
        name,
        data: await readFile(new URL(`../fixtures/documents/${name}`, import.meta.url)),
      })),
    );
    const office = { name: "unsupported.docx", data: Buffer.from("Unmodified Office bytes") };
    const unreadable = `unreadable-${"document-".repeat(12)}preview.pdf`;
    const archive = zipBytes([
      ...fixtures,
      office,
      { name: unreadable, data: Buffer.from("Invalid PDF bytes") },
    ]);
    const dialogs: string[] = [];
    const externalRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    page.on("request", (request) => {
      if (request.url().startsWith("https://example.invalid/"))
        externalRequests.push(request.url());
    });

    await page.emulateMedia({ colorScheme: "dark" });
    await setCssViewport(page, 1440, 900);
    await openPdfArchive(page, app.origin, archive);
    await pickFile(page, "field-notes.pdf");

    const pdf = page.getByRole("region", { name: "PDF preview", exact: true });
    await expectRenderedPdfPage(page, 1);
    expect(page.workers().length).toBeGreaterThan(0);
    const stage = pdf.getByRole("region", { name: "PDF page view" });
    await stage.click({ position: { x: 120, y: 380 }, timeout: 5_000 });
    expect(dialogs).toEqual([]);
    expect(externalRequests).toEqual([]);
    await expect(pdf.getByRole("link")).toHaveCount(0);

    await pdf.getByRole("button", { name: "Next page" }).press("Enter");
    await expect(pdf.getByRole("img", { name: "PDF page 2 of 3" })).toBeVisible();
    const next = pdf.getByRole("button", { name: "Next page" });
    const previous = pdf.getByRole("button", { name: "Previous page" });
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expectRenderedPdfPage(page, 3);
    await expect(previous).toBeFocused();
    await page.keyboard.press("Enter");
    await expectRenderedPdfPage(page, 2);
    await expect(previous).toBeFocused();
    await page.keyboard.press("Enter");
    await expectRenderedPdfPage(page, 1);
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expectRenderedPdfPage(page, 2);
    const search = pdf.getByRole("searchbox", { name: "Find text in PDF" });
    await search.fill("interrupted import");
    await search.press("Enter");
    await expect(pdf.getByText("Match on page 3.")).toBeVisible();
    await expectRenderedPdfPage(page, 3);
    await pdf.getByRole("button", { name: "Previous page" }).click();
    await expectRenderedPdfPage(page, 2);
    await search.fill("no such phrase");
    await pdf.getByRole("button", { name: "Find page" }).click();
    await expect(pdf.getByText("No matching text found.")).toBeVisible();
    // The inline canvas has no frames to audit, so keep axe in the current tab.
    const axe = new AxeBuilder({ page }).include(".pdf-preview").setLegacyMode();
    expect((await axe.analyze()).violations).toEqual([]);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expectRenderedPdfPage(page, 1);
    expect((await axe.analyze()).violations).toEqual([]);
    await page.emulateMedia({ colorScheme: "dark" });

    await setCssViewport(page, 360, 800);
    await pickFile(page, "locked-notes.pdf");
    const password = pdf.getByLabel("PDF password", { exact: true });
    await password.fill("incorrect");
    await tapVisibleTarget(pdf.getByRole("button", { name: "Unlock PDF" }));
    await expect(pdf.getByRole("alert")).toContainText("Incorrect PDF password");
    await password.fill("local-preview");
    await tapVisibleTarget(pdf.getByRole("button", { name: "Unlock PDF" }));
    await expect(pdf.getByRole("img", { name: "PDF page 1 of 3" })).toBeVisible({
      timeout: 20_000,
    });
    await tapVisibleTarget(pdf.getByRole("button", { name: "Next page" }));
    await expect(pdf.getByRole("img", { name: "PDF page 2 of 3" })).toBeVisible();
    await pdf.getByLabel("Zoom").selectOption("200");
    await expect
      .poll(() => stage.evaluate((element) => element.scrollWidth > element.clientWidth))
      .toBe(true);
    await stage.focus();
    await stage.press("ArrowRight");
    await expect.poll(() => stage.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);

    await pickFile(page, "over-page-limit.pdf");
    await expect(pdf.getByRole("alert")).toContainText("up to 200 pages");
    await pickFile(page, unreadable);
    await expect(pdf.getByRole("alert")).toContainText("could not be opened");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect.poll(() => page.workers().length).toBe(0);
    await pickFile(page, "unsupported.docx");
    await expect(page.getByText("Binary file", { exact: true })).toBeVisible();
    const original = page.getByRole("link", { name: "Download original", exact: true });
    const download = page.waitForEvent("download");
    await original.click();
    expect(await readFile(await (await download).path())).toEqual(office.data);
    expect(pageErrors).toEqual([]);
  } finally {
    await page.goto("about:blank").catch(() => undefined);
    await app.close();
  }
});

test("PDF preview loads packaged maps to render and search Japanese text", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  try {
    const name = "cjk-notes.pdf";
    const bytes = await readFile(new URL("../fixtures/documents/cjk-notes.pdf", import.meta.url));
    const maps: string[] = [];
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (response.ok() && url.origin === app.origin && url.pathname.endsWith(".bcmap")) {
        maps.push(url.pathname);
      }
    });
    await setCssViewport(page, 1440, 900);
    await openPdfArchive(page, app.origin, zipBytes([{ name, data: bytes }]));
    await pickFile(page, name);
    const pdf = page.getByRole("region", { name: "PDF preview", exact: true });
    await expect(pdf.getByRole("img", { name: "PDF page 1 of 1" })).toBeVisible({
      timeout: 20_000,
    });
    const search = pdf.getByRole("searchbox", { name: "Find text in PDF" });
    await search.fill("日本語");
    await search.press("Enter");
    await expect(pdf.getByText("Match on page 1.")).toBeVisible();
    expect(maps.some((map) => map.includes("90ms-RKSJ-H"))).toBe(true);
    expect(maps.some((map) => map.includes("Adobe-Japan1-UCS2"))).toBe(true);
  } finally {
    await page.goto("about:blank").catch(() => undefined);
    await app.close();
  }
});

test("PDF preview renders a JPEG 2000 scan with the packaged decoder", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  try {
    const name = "scanned-notes.pdf";
    const bytes = await readFile(new URL(`../fixtures/documents/${name}`, import.meta.url));
    await setCssViewport(page, 1440, 900);
    await openPdfArchive(page, app.origin, zipBytes([{ name, data: bytes }]));
    let decoderLoaded = false;
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (
        response.ok() &&
        url.origin === app.origin &&
        /\/openjpeg(?:-[\w-]+)?\.wasm$/.test(url.pathname)
      ) {
        decoderLoaded = true;
      }
    });
    await pickFile(page, name);
    const canvas = page.getByRole("img", { name: "PDF page 1 of 1", exact: true });
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(() =>
        canvas.evaluate((element) => {
          const ctx = (element as HTMLCanvasElement).getContext("2d");
          return ctx ? [...ctx.getImageData(72, 72, 1, 1).data] : [];
        }),
      )
      .toEqual([20, 108, 93, 255]);
    expect(decoderLoaded).toBe(true);
  } finally {
    await page.goto("about:blank").catch(() => undefined);
    await app.close();
  }
});

test("short phone previews show the first PDF page and match equivalent Unicode queries", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  if (!baseURL) throw new Error("Missing frontend URL");
  const app = await startLocalImportApp(baseURL);
  const name = "unicode-notes.pdf";
  const data = await readFile(new URL(`../fixtures/documents/${name}`, import.meta.url));
  try {
    await setCssViewport(page, 844, 390);
    await openPdfArchive(page, app.origin, zipBytes([{ name, data }]));

    // Opening a single-file ZIP from Downloads goes straight to Preview.
    const first = page.getByRole("img", { name: "PDF page 1 of 2", exact: true });
    await expect(first).toBeVisible({ timeout: 20_000 });
    const beforeNavigation = () =>
      first.evaluate((canvas) => {
        const top = Math.max(0, canvas.getBoundingClientRect().top);
        const nav = document.querySelector(".workspace-mobile-nav");
        return Math.min(innerHeight, nav?.getBoundingClientRect().top ?? innerHeight) - top;
      });
    await expect.poll(beforeNavigation).toBeGreaterThanOrEqual(44);

    await setCssViewport(page, 360, 800);
    await expect.poll(beforeNavigation).toBeGreaterThanOrEqual(100);
    const pdf = page.getByRole("region", { name: "PDF preview", exact: true });
    const search = pdf.getByRole("searchbox", { name: "Find text in PDF" });
    await search.fill("Résumé".normalize("NFD"));
    await search.press("Enter");
    await expect(pdf.getByText("Match on page 2.")).toBeVisible();
    await expect(pdf.getByRole("img", { name: "PDF page 2 of 2", exact: true })).toBeVisible();
    await search.fill("resume");
    await search.press("Enter");
    await expect(pdf.getByText("No matching text found.")).toBeVisible();
  } finally {
    await page.goto("about:blank").catch(() => undefined);
    await app.close();
  }
});
