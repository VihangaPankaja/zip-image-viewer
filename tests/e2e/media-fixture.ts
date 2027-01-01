import express from "express";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { test as base } from "@playwright/test";
import { workerFixture } from "../review/workerFixture";
import { prepareMedia } from "../review/fixtures";
import { proxyApp } from "../fixtures/proxyApp";

const audioVideo = "sample-with-audio.mp4";
const prepareAudioVideo = workerFixture(async () => {
  const mediaDirectory = await prepareMedia();
  // Audible media follows WebKit's user-initiated background playback policy.
  execFileSync(
    createRequire(import.meta.url)("ffmpeg-static") as string,
    [
      "-y",
      "-loglevel",
      "error",
      "-i",
      path.join(mediaDirectory, "sample.mp4"),
      "-i",
      path.join(mediaDirectory, "sample.wav"),
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      "-shortest",
      path.join(mediaDirectory, audioVideo),
    ],
    { timeout: 30_000 },
  );
});

export const test = base.extend<{ appOrigin: string; withAudio: boolean }>({
  withAudio: [false, { option: true }],
  appOrigin: async ({ baseURL, withAudio }, provide) => {
    if (!baseURL) throw new Error("The app base URL is required.");
    const mediaDirectory = await prepareMedia();
    const filename = withAudio ? audioVideo : "sample.mp4";
    if (withAudio) await prepareAudioVideo();
    const app = express();
    app.get("/api/sessions/:id/file", (req, res, next) => {
      if (req.query.path === "invalid-audio.wav")
        res.type("audio/wav").send("Invalid audio fixture");
      else if (typeof req.query.path === "string" && req.query.path.endsWith(".wav"))
        res.sendFile(path.join(mediaDirectory, "sample.wav"));
      else next();
    });
    app.get("/api/sessions/:id/video/play", (_req, res) =>
      res.sendFile(path.join(mediaDirectory, filename)),
    );
    app.get("/api/session-jobs/:id/video/stream", (_req, res) =>
      res.sendFile(path.join(mediaDirectory, filename)),
    );
    app.use(proxyApp(baseURL));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Media fixture did not bind.");
      await provide("http://127.0.0.1:" + String(address.port));
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  },
});

export const audioTest = test.extend({ withAudio: true });
