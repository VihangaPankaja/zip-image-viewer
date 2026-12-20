import { expect, it, vi } from "vite-plus/test";
import { emitFailure } from "../../../../../server/application/jobs/jobFailure.js";
import { createJobManager } from "../../../../../server/application/jobs/jobManager.js";

it.each([
  ["notes.txt", "Download cancelled."],
  ["book.7z.001", "Archive loading was cancelled."],
])("reports cancellation for %s during transfer", (name, message) => {
  const manager = createJobManager(new Map(), vi.fn());
  const job = manager.createJob("https://example.com/" + name);
  manager.emitJob(job, { status: "downloading", phase: "downloading" });
  emitFailure(job, new DOMException("Cancelled", "AbortError"), {
    emitJob: manager.emitJob,
    closeJob: vi.fn(),
  });
  expect(job).toMatchObject({ status: "cancelled", phase: "cancelled", message, error: "" });
});
