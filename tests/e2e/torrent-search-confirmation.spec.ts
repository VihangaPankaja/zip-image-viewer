import { test, expect } from "@playwright/test";
import { reviewTorrentJob } from "../review/fixtures";

for (const width of [360, 1440]) {
  test(`torrent file search cannot submit the selection at ${width}px`, async ({ page }) => {
    const job = reviewTorrentJob();
    const submitted: unknown[] = [];
    await page.route("**/rpc/jobs/list", (route) =>
      route.fulfill({ json: { json: { items: [job] } } }),
    );
    await page.route("**/rpc/jobs/selectFiles", (route) => {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({ json: { json: { ...job, status: "downloading" } } });
    });
    await page.setViewportSize({ width, height: 840 });
    await page.goto("/");
    await page.getByRole("button", { name: "Review files", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Choose files" });
    await dialog.getByRole("button", { name: "Select none" }).click();
    await dialog.getByRole("checkbox", { name: "Coastal collection/03-film.mp4" }).check();
    const search = dialog.getByRole("searchbox", { name: "Search files" });
    await search.fill("English.srt");
    await expect(
      dialog.getByRole("checkbox", { name: "Coastal collection/03-film.mp4" }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("checkbox", { name: "Coastal collection/subtitles/English.srt" }),
    ).not.toBeChecked();
    await search.press("Enter");
    await expect(search).toBeFocused({ timeout: 3000 });
    await expect(dialog.getByRole("status")).toContainText("1 of 4 files selected");
    expect(submitted).toHaveLength(0);
    await dialog.getByRole("button", { name: "Start selected download" }).press("Enter");
    await expect(dialog).toBeHidden();
    expect(submitted).toEqual([{ json: { id: job.id, fileIds: ["0"] } }]);
  });
}
