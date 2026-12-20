import { describe, expect, it } from "vite-plus/test";
import {
  createSessionInputSchema,
  enqueueSessionsInputSchema,
  jobSchema,
  mediaPathQuerySchema,
  serverContract,
  videoHlsStatusSchema,
} from "../../../../shared/contracts.js";

describe("server contracts", () => {
  it.each([
    "127.0.0.1:80",
    "10.1.2.3:80",
    "169.254.169.254:80",
    "[::1]:80",
    "seed.example.com:6881",
    "8.8.8.8:6881",
  ])("rejects caller-supplied direct peer hint %s", (hint) => {
    const url = `magnet:?xt=urn:btih:${"a".repeat(40)}&x.pe=${encodeURIComponent(hint)}`;
    const result = enqueueSessionsInputSchema.safeParse({ items: [{ url }] });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some(({ message }) => message.includes("Direct peer hints"))).toBe(
        true,
      );
  });
  it("rejects malformed magnets without throwing from direct hint validation", () => {
    expect(enqueueSessionsInputSchema.safeParse({ items: [{ url: "magnet://[" }] }).success).toBe(
      false,
    );
  });
  it("accepts a public HTTP archive URL and normalizes defaults", () => {
    const input = createSessionInputSchema.parse({
      url: "https://example.com/photos.zip",
    });

    expect(input).toEqual({
      url: "https://example.com/photos.zip",
      confirmOversize: false,
    });
  });

  it.each([
    "file:///tmp/archive.zip",
    "ftp://example.com/archive.zip",
    "https://user:secret@example.com/archive.zip",
    "http://localhost/archive.zip",
    "http://media.localhost/archive.zip",
    "http://127.0.0.1/archive.zip",
    "http://0.0.0.0/archive.zip",
    "http://10.1.2.3/archive.zip",
    "http://172.16.0.1/archive.zip",
    "http://172.31.255.255/archive.zip",
    "http://192.168.1.1/archive.zip",
    "http://169.254.169.254/latest/meta-data",
    "http://224.0.0.1/archive.zip",
    "http://[::1]/archive.zip",
    "http://[fc00::1]/archive.zip",
    "http://[fd00::1]/archive.zip",
    "http://[fe80::1]/archive.zip",
    "not a url",
  ])("rejects unsafe download URL %s", (url) => {
    expect(createSessionInputSchema.safeParse({ url }).success).toBe(false);
  });

  it.each(["../secret", "/absolute", "folder/../../secret", "C:\\secret"])(
    "rejects unsafe media path %s",
    (path) => {
      expect(mediaPathQuerySchema.safeParse({ path }).success).toBe(false);
    },
  );

  it("accepts public hosts, public IPv4, and safe relative media paths", () => {
    expect(
      createSessionInputSchema.safeParse({
        url: "http://172.32.0.1/archive.zip",
      }).success,
    ).toBe(true);
    expect(
      createSessionInputSchema.safeParse({
        url: "https://cdn.example.com/archive.zip",
      }).success,
    ).toBe(true);
    expect(mediaPathQuerySchema.safeParse({ path: "folder/image.jpg" }).success).toBe(true);
  });

  it("rejects impossible job progress", () => {
    expect(
      jobSchema.safeParse({
        id: crypto.randomUUID(),
        url: "https://example.com/photos.zip",
        status: "queued",
        phase: "queued",
        percent: 101,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).success,
    ).toBe(false);
  });

  it("accepts paused jobs with queue controls", () => {
    expect(
      jobSchema.parse({
        id: crypto.randomUUID(),
        url: "https://example.com/photos.zip",
        status: "paused",
        phase: "paused",
        percent: 40,
        canPause: true,
        queuePosition: 2,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    ).toMatchObject({ status: "paused", canPause: true, queuePosition: 2 });
  });

  it("exports oRPC contract procedures backed by the schemas", () => {
    expect(serverContract.sessions.create["~orpc"]).toBeDefined();
  });

  it("accepts batches of one to fifty public URLs", () => {
    const items = Array.from({ length: 50 }, (_, index) => ({
      url: `https://example.com/archive-${String(index)}.zip`,
      downloadOptions: { transport: { threads: (index % 8) + 1 } },
    }));
    expect(enqueueSessionsInputSchema.parse({ items }).items).toHaveLength(50);
  });

  it("accepts valid magnets and rejects malformed info hashes", () => {
    const valid = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567";
    expect(enqueueSessionsInputSchema.parse({ items: [{ url: valid }] }).items[0]).toMatchObject({
      url: valid,
      sourcePreference: "auto",
    });
    expect(
      enqueueSessionsInputSchema.safeParse({
        items: [{ url: "magnet:?xt=urn:btih:nope" }],
      }).success,
    ).toBe(false);
  });

  it.each([[], Array.from({ length: 51 }, () => ({ url: "https://example.com/a.zip" }))])(
    "rejects a batch outside the supported bounds",
    (items) => {
      expect(enqueueSessionsInputSchema.safeParse({ items }).success).toBe(false);
    },
  );
});

describe("HLS status", () => {
  const rendition = {
    quality: "720p",
    status: "done",
    availableSegments: 3,
    expectedSegments: 3,
    encoderWaitMs: null,
  };
  const ready = { path: "clip.mp4", durationSeconds: 12, status: "ready", renditions: [rendition] };

  it("accepts completed renditions without encoder timing", () => {
    expect(videoHlsStatusSchema.parse(ready)).toEqual(ready);
  });

  it.each([
    { path: "../clip.mp4" },
    { status: "done" },
    { renditions: {} },
    { renditions: [{ ...rendition, status: "ready" }] },
    { renditions: [{ ...rendition, availableSegments: "3" }] },
    { renditions: [{ ...rendition, expectedSegments: -1 }] },
    { renditions: [{ ...rendition, encoderWaitMs: "unknown" }] },
  ])("rejects malformed status fields %j", (fields) => {
    expect(videoHlsStatusSchema.safeParse({ ...ready, ...fields }).success).toBe(false);
  });
});
