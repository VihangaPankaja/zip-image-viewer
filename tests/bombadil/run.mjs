import { createServer } from "vite-plus";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, appendFileSync } from "node:fs";

import { chromium } from "@playwright/test";
import config from "./config.json" with { type: "json" };
if (process.platform === "win32")
  throw Error(
    "Bombadil requires Linux (including WSL) or Apple Silicon macOS. Install dependencies there.",
  );
const root = "test-results/bombadil/";
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(root + "run-");
console.log(dir);
const log = (data) => {
  process.stdout.write(data);
  appendFileSync(dir + "/run.log", data);
};
const completed = new Set();
const server = await createServer({
  configFile: false,
  envDir: false,
  root: "client",
  cacheDir: "../.vite-cache/bombadil",
  server: { host: "127.0.0.1", port: config.port, strictPort: true, hmr: false, open: false },
  plugins: [
    {
      name: "pilot",
      transformIndexHtml() {
        return [{ tag: "script", attrs: { src: "/pilot.js" }, injectTo: "head-prepend" }];
      },
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          res.setHeader(
            "Content-Security-Policy",
            "default-src 'self' blob: data: 'unsafe-inline' 'unsafe-eval'",
          );
          if (req.url === "/pilot.js") {
            res.setHeader("Content-Type", "application/javascript");
            res.end(readFileSync("tests/bombadil/fixture.js"));
            return;
          }
          if (req.url.startsWith("/step/")) {
            const step = req.url.slice(6);
            log(decodeURIComponent(step) + "\n");
            completed.add(step);
            res.end();
            return;
          }
          next();
        });
      },
    },
  ],
});
try {
  await server.listen();
  const replay = process.argv[2];
  const child = spawn(
    "bombadil",
    [
      "browser",
      "test",
      "http://127.0.0.1:" + config.port,
      "tests/bombadil/properties.js",
      "--headless",
      "--width",
      String(config.width),
      "--height",
      String(config.height),
      "--instrument-javascript",
      "inline",
      "--output-path",
      dir + "/trace.bin",
      ...(replay
        ? ["--reproduce", replay]
        : ["--exit-on-violation", "--time-limit", config.seconds + "s"]),
    ],
    {
      env: { ...process.env, CHROME: process.env.CHROME || chromium.executablePath() },
      timeout: (config.seconds + 60) * 1000,
    },
  );
  child.stdout.on("data", log);
  child.stderr.on("data", log);
  const code = await new Promise((resolve) => child.on("close", resolve));
  const missing = config.required.filter((step) => !completed.has(step));
  if (missing.length) log("Missing coverage: " + missing.join(", ") + "\n");
  if (code !== 0 || missing.length) throw Error("Failed or incomplete pilot: " + dir);
} finally {
  await server.close();
}
