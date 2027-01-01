import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { jobSchema, type Job } from "../../shared/contracts";
import { setCssViewport } from "./helpers/viewport";

function transfer(index: number, name: string, status: Job["status"], sourceKind = "http") {
  return jobSchema.parse({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    url: `https://downloads.example.org/${name}`,
    sourceKind,
    retained: true,
    status,
    phase: status,
    percent: status === "ready" ? 100 : 42,
    downloadedBytes: 42_000_000,
    reportedSize: 100_000_000,
    canPause: status === "downloading",
    canResume: status === "paused" || status === "downloading",
    queuePosition: index,
    createdAt: index,
    updatedAt: index,
  });
}

async function mockQueue(page: Page) {
  const first = transfer(1, "Coast.zip", "downloading");
  const second = transfer(2, "Forest.zip", "downloading", "torrent");
  const third = transfer(3, "River.zip", "paused");
  const fourth = transfer(4, "Alpine.zip", "downloading");
  const items = [
    second,
    first,
    third,
    fourth,
    transfer(5, "Harbour.zip", "ready"),
    transfer(6, "Meadow.zip", "cancelled"),
    transfer(7, "Lake.zip", "error"),
    { ...transfer(8, "Station.zip", "downloading"), canPause: false },
    { ...transfer(9, "City.zip", "paused"), canResume: false },
    transfer(10, "Sky.zip", "queued"),
  ];
  const requests: string[] = [];
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/rpc/jobs/list", (route) => route.fulfill({ json: { json: { items } } }));
  await page.route(/\/rpc\/jobs\/(pause|resume)$/, async (route) => {
    const { json } = z
      .object({ json: z.object({ id: z.uuid() }).strict() })
      .parse(route.request().postDataJSON());
    const job = items.find((item) => item.id === json.id);
    if (!job) throw new Error("Unknown transfer");
    const pause = route.request().url().endsWith("/pause");
    requests.push(`${pause ? "pause" : "resume"} ${job.queuePosition}`);
    if (pause && job === first) await gate;
    if (job === fourth) {
      Object.assign(job, { status: "ready", phase: "ready", canPause: false });
      return route.fulfill({
        status: 409,
        json: {
          json: {
            defined: true,
            code: "ALREADY_FINISHED",
            status: 409,
            message: "Download already finished.",
          },
        },
      });
    }
    if (!pause && job === first) return route.abort("failed");
    const status = pause ? "paused" : "queued";
    Object.assign(job, { status, phase: status, canPause: false });
    return route.fulfill({ json: { json: job } });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  return { requests, release };
}

test.use({ hasTouch: true });
for (const width of [390, 1440]) {
  test(`pause across filters and resume only checked transfers at ${width}px`, async ({ page }) => {
    await setCssViewport(page, width, 900);
    const { requests, release } = await mockQueue(page);
    const manager = page.getByRole("region", { name: "Downloads" });
    const button = (name: string) => manager.getByRole("button", { name, exact: true });
    const filter = manager.getByRole("combobox", { name: "Filter downloads" });
    await expect(button("Resume selected (0)")).toBeDisabled();
    await expect(manager.getByRole("checkbox")).toHaveCount(1);
    await filter.selectOption("Paused");
    await button("Pause all (3)").press("Enter");
    try {
      await expect(button("Pausing…")).toBeDisabled();
      await expect(button("Resume: River.zip")).toBeDisabled();
      await expect(button("Retry failed HTTP downloads (1)")).toBeDisabled();
      await expect(button("Cancel: River.zip")).toBeEnabled();
      await expect.poll(() => requests.length).toBe(1);
    } finally {
      release();
    }
    await expect(manager.getByText("Paused 2. 2 already finished. 6 ineligible.")).toBeVisible();
    const select = (name: string) =>
      manager.getByRole("checkbox", { name: `Select for resume: ${name}.zip` });
    await select("Forest").press("Space");
    if (width === 390) await select("Coast").tap();
    else await select("Coast").click();
    await expect(select("River")).not.toBeChecked();
    await filter.selectOption("Ready");
    const resume = button("Resume selected (2)");
    if (width === 390) await resume.tap();
    else await resume.click();
    await expect(manager.getByRole("alert")).toHaveText("Could not resume: Coast.zip.");
    await expect(manager.getByText("Queued to resume 1. 1 failed.")).toBeVisible();
    await filter.selectOption("Paused");
    await expect(select("Coast")).toBeChecked();
    await expect(button("Resume selected (1)")).toBeEnabled();
    expect(requests).toEqual(["pause 1", "pause 2", "pause 4", "resume 1", "resume 2"]);
    expect(await manager.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  });
}
