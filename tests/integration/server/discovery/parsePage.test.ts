import { Worker } from "node:worker_threads";
import { expect, it, vi } from "vite-plus/test";
import { parsePage } from "../../../../server/infrastructure/discovery/parsePage.js";

it("keeps deeply nested parsing within its worker budget without blocking the server event loop", async () => {
  const markup = "<span>".repeat(24_000) + "</x>".repeat(24_000) + '<a href="/file.zip">File</a>';
  let timerRan = false;
  const timer = setTimeout(() => {
    timerRan = true;
  }, 20);
  const started = Date.now();
  try {
    await parsePage(markup, "https://example.com/", AbortSignal.timeout(1500)).then(
      (result) => expect(result.items).toMatchObject([{ url: "https://example.com/file.zip" }]),
      (error: unknown) => expect(error).toMatchObject({ name: "TimeoutError" }),
    );
    expect(timerRan).toBe(true);
    expect(Date.now() - started).toBeLessThan(4000);
  } finally {
    clearTimeout(timer);
  }
});

it("terminates a parsing worker after cancellation", async () => {
  const controller = new AbortController();
  const reason = new Error("Page parsing cancelled");
  const terminate = vi.spyOn(Worker.prototype, "terminate");
  try {
    const pending = parsePage(
      '<a href="/file.zip">File</a>',
      "https://example.com/",
      controller.signal,
    );
    queueMicrotask(() => controller.abort(reason));
    await expect(pending).rejects.toBe(reason);
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    terminate.mockRestore();
  }
});

it("parses ordinary pages in a worker and rejects an already cancelled operation", async () => {
  const signal = AbortSignal.timeout(5000);
  const result = await parsePage(
    '<a download href="/get">File</a>',
    "https://example.com/",
    signal,
  );
  expect(result.items[0]?.kind).toBe("file");
  await expect(parsePage("", "https://example.com/", AbortSignal.abort())).rejects.toThrow();
});
