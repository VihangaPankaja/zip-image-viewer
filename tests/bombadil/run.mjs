import { createServer } from "vite-plus";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, appendFileSync } from "node:fs";

import { chromium } from "@playwright/test";
import { bombadilConfig as config } from "../../vite.config.ts";

// Chromium can create another process group inside the launcher's private
// session. Follow parent links, never process names or unrelated browser PIDs.
function stopTree(leader) {
  const groups = new Set([leader]);
  try {
    const rows = execFileSync("ps", ["-axo", "pid=,ppid=,pgid="], {
      encoding: "utf8",
      timeout: 5000,
    })
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/).map(Number));
    const owned = new Set([leader]);
    for (const parent of owned) {
      for (const [pid, ppid, group] of rows) {
        if (ppid !== parent) continue;
        owned.add(pid);
        if (group === pid) groups.add(group);
      }
    }
  } catch (error) {
    log("Could not enumerate browser process groups: " + error.message + "\n");
  }
  for (const group of [...groups].reverse()) {
    try {
      process.kill(-group, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH")
        log("Could not stop group " + group + ": " + error.message + "\n");
    }
  }
}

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
      // The npm launcher starts a native driver, which in turn starts Chromium.
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", log);
  child.stderr.on("data", log);
  let stopped = false;
  const stop = () => {
    if (!child.pid || stopped) return;
    stopped = true;
    stopTree(child.pid);
  };
  const deadline = setTimeout(
    () => {
      log("Bombadil exceeded the process timeout. Stopping its process tree.\n");
      stop();
    },
    (config.seconds + 60) * 1000,
  );
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let code;
  try {
    [code] = await once(child, "close");
  } finally {
    clearTimeout(deadline);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  const missing = config.required.filter((step) => !completed.has(step));
  if (missing.length) log("Missing coverage: " + missing.join(", ") + "\n");
  if (stopped || code !== 0 || missing.length) throw Error("Failed or incomplete pilot: " + dir);
} finally {
  await server.close();
}
