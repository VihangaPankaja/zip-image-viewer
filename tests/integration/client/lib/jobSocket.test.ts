import { describe, expect, it } from "vite-plus/test";
import { parseJobSocketPacket } from "../../../../client/src/lib/jobSocket";

describe("parseJobSocketPacket", () => {
  const job = {
    id: "00000000-0000-4000-8000-000000000002",
    url: "https://example.com/file",
    status: "downloading",
    phase: "downloading",
    percent: null,
    createdAt: 1,
    updatedAt: 1,
    etaSeconds: null,
  };
  it("accepts additive fields and the job-not-found packet", () => {
    expect(
      parseJobSocketPacket(JSON.stringify({ type: "progress", job: { ...job, extra: true } })),
    ).toMatchObject({ type: "progress", job });
    expect(parseJobSocketPacket('{"type":"error","error":"Job not found."}')).toEqual({
      type: "error",
      error: "Job not found.",
    });
  });
  it.each([
    { status: "unknown" },
    { phase: "unknown" },
    { percent: 101 },
    { threadMode: "parallel" },
    { downloadedBytes: -1 },
  ])("rejects invalid progress %j", (patch) => {
    expect(() =>
      parseJobSocketPacket(JSON.stringify({ type: "progress", job: { ...job, ...patch } })),
    ).toThrow("Malformed job update");
  });
  it("rejects unknown events even with a valid job", () => {
    expect(() => parseJobSocketPacket(JSON.stringify({ type: "future", job }))).toThrow(
      "Malformed job update",
    );
  });
  it.each([
    "not json",
    "[]",
    "null",
    "42",
    "{}",
    '{"type":"progress"}',
    '{"type":"error","error":3}',
  ])("rejects malformed packet %s", (payload) => {
    expect(() => parseJobSocketPacket(payload)).toThrow("Malformed job update");
  });
});
