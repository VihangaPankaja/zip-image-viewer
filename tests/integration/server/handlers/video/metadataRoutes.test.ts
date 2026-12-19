import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { videoHlsStatusSchema } from "../../../../../shared/contracts.js";
import type { Session } from "../../../../../server/domain/models.js";
import { sanitizeEntryPath } from "../../../../../server/infrastructure/runtime/runtimePrimitives.js";
import {
  getVideoQualities,
  registerVideoMetadataRoutes,
} from "../../../../../server/handlers/video/metadataRoutes.js";
import type { VideoRouteDependencies } from "../../../../../server/handlers/video/types.js";

let directory = "";
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

it("shares quality metadata and file validation with the legacy HTTP endpoint", async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "video-metadata-"));
  await writeFile(path.join(directory, "clip.mp4"), "video fixture");
  await writeFile(path.join(directory, "notes.txt"), "text fixture");
  const session = {
    id: "2bf886fc-65bf-4e2f-b973-b607766b3131",
    extractDir: directory,
    selectedVideoQuality: "720p",
  } as Session;
  const deps = {
    touchSession: (id: string) => (id === session.id ? session : undefined),
    sanitizeEntryPath,
    VIDEO_EXTENSIONS: new Set(["mp4"]),
    getVideoMetadata: vi.fn(() =>
      Promise.resolve({
        width: 640,
        height: 360,
        durationSeconds: 10,
      }),
    ),
    buildVideoQualityOptions: () => ({
      options: [
        { id: "source", label: "Original", height: null },
        { id: "360p", label: "360p", height: 360 },
      ],
      defaultQuality: "360p",
    }),
  };
  const input = { sessionId: session.id, path: "clip.mp4" };
  expect(await getVideoQualities(input, deps)).toMatchObject({
    path: "clip.mp4",
    defaultQuality: "360p",
    source: { height: 360 },
  });
  session.selectedVideoQuality = "source";
  expect(await getVideoQualities(input, deps)).toMatchObject({
    defaultQuality: "source",
  });
  const app = express();
  registerVideoMetadataRoutes(app, deps as unknown as VideoRouteDependencies);
  const url = "/api/sessions/" + session.id + "/video/qualities";
  const legacy = await request(app).get(url).query({ path: "clip.mp4" }).expect(200);
  expect(legacy.body).toEqual(await getVideoQualities(input, deps));
  for (const [file, status] of [
    ["../secret.mp4", 400],
    [".", 400],
    ["missing.mp4", 404],
    ["notes.txt", 400],
  ] as const) {
    await expect(getVideoQualities({ ...input, path: file }, deps)).rejects.toMatchObject({
      status,
    });
    await request(app).get(url).query({ path: file }).expect(status);
  }
  await expect(getVideoQualities({ ...input, sessionId: "missing" }, deps)).rejects.toMatchObject({
    status: 404,
  });
});

it("reports queued encoder time", async () => {
  vi.spyOn(Date, "now").mockReturnValue(1_000);
  const app = express();
  registerVideoMetadataRoutes(app, {
    touchSession: () => ({ id: "session" }),
    sanitizeEntryPath: (path: string) => path,
    getVideoTranscodeKey: () => "key",
    videoTranscodeStore: new Map([
      [
        "key",
        {
          durationSeconds: 12,
          renditions: new Map([
            [
              "720p",
              {
                status: "queued",
                queuedAt: 900,
                expectedSegments: 3,
              },
            ],
          ]),
        },
      ],
    ]),
    refreshRenditionAvailability: () => Promise.resolve(0),
  } as unknown as VideoRouteDependencies);

  const response = await request(app).get(
    "/api/sessions/session/video/hls/status?path=private/video.mp4",
  );
  expect(response.status).toBe(200);
  const body = videoHlsStatusSchema.parse(response.body);
  expect(body.status).toBe("queued");
  expect(body.renditions[0].encoderWaitMs).toBe(100);
  expect(body.renditions[0].status).toBe("queued");
  vi.restoreAllMocks();
});

it("prefers the probed playback mode and still offers a transcode fallback", async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "video-modes-"));
  await writeFile(path.join(directory, "clip.mp4"), "fixture");
  const session = {
    id: "2bf886fc-65bf-4e2f-b973-b607766b3131",
    extractDir: directory,
    selectedVideoQuality: "720p",
  } as Session;
  const metadata = {
    width: 1280,
    height: 720,
    durationSeconds: 10,
    playbackMode: "direct" as "direct" | "remux" | "transcode",
  };
  const deps = {
    touchSession: () => session,
    sanitizeEntryPath,
    VIDEO_EXTENSIONS: new Set(["mp4"]),
    getVideoMetadata: () => Promise.resolve(metadata),
    buildVideoQualityOptions: () => ({
      options: [
        { id: "source", label: "Original", height: 720 },
        { id: "auto", label: "Auto", height: null },
      ],
      defaultQuality: "auto",
    }),
  };
  const input = { sessionId: session.id, path: "clip.mp4" };
  expect(await getVideoQualities(input, deps)).toMatchObject({
    defaultQuality: "source",
  });
  metadata.playbackMode = "remux";
  expect(await getVideoQualities(input, deps)).toMatchObject({
    defaultQuality: "remux",
    options: [{ id: "source" }, { id: "remux", label: "Remuxed MP4" }, { id: "auto" }],
  });
  metadata.playbackMode = "transcode";
  expect(await getVideoQualities(input, deps)).toMatchObject({
    defaultQuality: "auto",
  });
});

it("exposes track choices and starts multi-audio media in adaptive playback", async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "video-tracks-"));
  await writeFile(path.join(directory, "clip.mp4"), "fixture");
  const tracks = [
    {
      id: "audio-1",
      index: 1,
      language: "eng",
      label: "English",
      isDefault: true,
    },
    {
      id: "audio-2",
      index: 2,
      language: "jpn",
      label: "Japanese",
      isDefault: false,
    },
  ];
  const subtitleTracks = [
    {
      id: "subtitle-3",
      index: 3,
      language: "eng",
      label: "English captions",
      isDefault: false,
    },
  ];
  const source = {
    width: 640,
    height: 360,
    durationSeconds: 8,
    playbackMode: "direct" as const,
    audioTracks: tracks,
    subtitleTracks,
  };
  const result = await getVideoQualities(
    { sessionId: "session", path: "clip.mp4" },
    {
      touchSession: () => ({ id: "session", extractDir: directory }) as Session,
      sanitizeEntryPath,
      VIDEO_EXTENSIONS: new Set(["mp4"]),
      getVideoMetadata: () => Promise.resolve(source),
      buildVideoQualityOptions: () => ({
        options: [
          { id: "source", label: "Original", height: 360 },
          { id: "auto", label: "Auto", height: null },
        ],
        defaultQuality: "source",
      }),
    },
  );
  expect(result).toMatchObject({
    defaultQuality: "auto",
    audioTracks: tracks,
    subtitleTracks,
  });
  expect(result.source).toEqual({
    width: 640,
    height: 360,
    durationSeconds: 8,
    playbackMode: "direct",
  });
});
