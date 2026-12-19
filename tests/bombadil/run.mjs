import { createServer } from "vite-plus";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, appendFileSync } from "node:fs";

const version = "0.9.0";
if (execFileSync("bombadil", ["--version"], { encoding: "utf8" }).trim() !== "bombadil " + version)
  throw Error("Install Bombadil " + version);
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
  server: { host: "127.0.0.1", port: 48175, strictPort: true, hmr: false, open: false },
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
      "http://127.0.0.1:48175",
      "tests/bombadil/properties.js",
      "--headless",
      "--instrument-javascript",
      "inline",
      "--output-path",
      dir + "/trace.bin",
      ...(replay ? ["--reproduce", replay] : ["--exit-on-violation", "--time-limit", "30s"]),
    ],
    { timeout: 90000 },
  );
  child.stdout.on("data", log);
  child.stderr.on("data", log);
  const code = await new Promise((resolve) => child.on("close", resolve));
  if (code !== 0 || !completed.has("complete")) throw Error("Failed or incomplete pilot: " + dir);
} finally {
  await server.close();
}
