import { expect, test } from "@playwright/test";
import { z } from "zod";

const retryRequest = z.object({
  json: z.object({ id: z.uuid(), expectedFailureAt: z.number() }),
});

function download(index: number, status = "error", sourceKind = "http") {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    url: `https://downloads.example.org/archive-${index}.zip`,
    sourceKind,
    retained: true,
    torrentFiles: [],
    status,
    phase: status === "error" ? "error" : "queued",
    percent: null,
    queuePosition: index,
    createdAt: index,
    updatedAt: index + 10,
  };
}

test("retries only the displayed retained HTTP failures and keeps an individual rejection visible after navigating", async ({
  page,
}) => {
  const first = download(1);
  const second = download(2);
  const items = [
    first,
    second,
    download(3, "cancelled"),
    download(4, "error", "torrent"),
    { ...download(5), retained: false },
  ];
  let finishFirstRetry = () => {};
  const firstRetryGate = new Promise<void>((resolve) => {
    finishFirstRetry = resolve;
  });
  const attempts: unknown[] = [];
  await page.route("**/rpc/jobs/list", (route) => route.fulfill({ json: { json: { items } } }));
  await page.route("**/rpc/jobs/retry", async (route) => {
    const { json } = retryRequest.parse(route.request().postDataJSON());
    attempts.push(json);
    if (json.id === first.id) {
      await firstRetryGate;
      first.status = "queued";
      first.phase = "queued";
      return route.fulfill({ json: { json: first } });
    }
    return route.abort("failed");
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  const retry = page.getByRole("button", { name: "Retry failed HTTP downloads (2)" });
  await expect(retry).toBeVisible();
  const manager = page.getByRole("region", { name: "Downloads" });
  expect(await manager.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  expect(attempts).toHaveLength(0);
  await retry.focus();
  await page.keyboard.press("Enter");
  try {
    await expect(manager.getByRole("button", { name: "Queuing retries…" })).toBeDisabled();
    await page.getByRole("tab", { name: "Explore" }).click();
    await page.getByRole("tab", { name: "Downloads" }).click();
    await expect(manager.getByRole("button", { name: "Queuing retries…" })).toBeDisabled();
    await expect.poll(() => attempts.length).toBe(1);
  } finally {
    finishFirstRetry();
  }

  await expect(manager.getByRole("alert")).toHaveText("Could not retry: archive-2.zip.");
  await expect(manager.getByText("Queued 1 of 2 retries.")).toBeVisible();
  expect(attempts).toEqual([
    { id: first.id, expectedFailureAt: first.updatedAt },
    { id: second.id, expectedFailureAt: second.updatedAt },
  ]);
  await expect(page.getByRole("button", { name: "Retry failed HTTP downloads (1)" })).toBeEnabled();
});
