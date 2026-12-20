import { expect, it, vi } from "vite-plus/test";
import type { Response } from "express";
import { createJobManager } from "../../../../../server/application/jobs/jobManager.js";
import { jobPayloadSchema } from "../../../../../shared/contracts.js";

it("keeps SSE cancellation readable by cached clients and ends the stream", () => {
  const manager = createJobManager(new Map(), vi.fn());
  const job = manager.createJob("https://example.com/file.zip");
  const write = vi.fn<(_data: string) => void>();
  const end = vi.fn();
  job.subscribers.add({ write, end } as unknown as Response);
  manager.emitJob(job, { status: "cancelled", phase: "cancelled" }, "cancelled");
  const frame = write.mock.calls[0][0];
  expect(frame).toMatch(/^event: cancelled\ndata: .+\n\n$/);
  const data: unknown = JSON.parse(frame.split("data: ")[1]);
  expect(data).toMatchObject({
    id: job.id,
    status: "cancelled",
    phase: "cancelled",
    downloadOptions: { request: { headers: {} } },
  });
  expect(jobPayloadSchema.parse(data).id).toBe(job.id);
  expect(end).toHaveBeenCalledOnce();
  expect(job.subscribers.size).toBe(0);
});

it("closes a malformed stream without writing an invalid event or stopping the job", () => {
  const manager = createJobManager(new Map(), vi.fn());
  const job = manager.createJob("https://example.com/file.zip");
  const write = vi.fn();
  const end = vi.fn();
  job.subscribers.add({ write, end } as unknown as Response);
  manager.emitJob(job, {}, "progress\ndata: unexpected");
  expect(write).not.toHaveBeenCalled();
  expect(end).toHaveBeenCalledOnce();
  expect(job.subscribers.size).toBe(0);
  expect(job.status).toBe("queued");
});
