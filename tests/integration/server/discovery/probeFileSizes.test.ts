import { createServer } from "node:http";
import type { LookupFunction } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vite-plus/test";
import { probeFileSizes } from "../../../../server/infrastructure/discovery/probeFileSizes.js";

let origin: string;
const requests: string[] = [];
const lookup: LookupFunction = (_hostname, options, callback) =>
  options.all
    ? callback(null, [{ address: "127.0.0.1", family: 4 }], 4)
    : callback(null, "127.0.0.1", 4);
const server = createServer((request, response) => {
  requests.push(`${request.method} ${request.url}`);
  if (request.url === "/redirect")
    return response.writeHead(302, { location: "/redirected" }).end();
  if (request.url === "/throttle") return response.writeHead(429, { "retry-after": "30" }).end();
  if (request.url === "/encoded")
    return response.writeHead(200, { "content-length": "8", "content-encoding": "gzip" }).end();
  if (request.url === "/login")
    return response.writeHead(200, { "content-length": "8", "content-type": "text/html" }).end();
  if (request.url === "/unsupported") return response.writeHead(405).end();
  return response
    .writeHead(200, { "content-length": request.url === "/zero" ? "0" : "1200" })
    .end();
});

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const endpoint = server.address();
  if (!endpoint || typeof endpoint === "string") throw new Error("Missing fixture port.");
  origin = `http://fixture.example.com:${endpoint.port}`;
});
beforeEach(() => {
  requests.length = 0;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

it("checks only HEAD and reports only usable identity lengths", async () => {
  const paths = [
    "/archive?token=kept",
    "/archive?token=kept",
    "/zero",
    "/redirect",
    "/encoded",
    "/unsupported",
    "/login",
  ];
  const urls = paths.map((path) => origin + path);
  const result = await probeFileSizes(urls, { lookup });
  expect(result.items.map((item) => item.sizeBytes)).toEqual([1200, 0, null, null, null, null]);
  expect(requests).toEqual([...new Set(paths)].map((path) => `HEAD ${path}`));
  expect(result.incomplete).toBe(false);
});

it("stops making requests after a rate limit", async () => {
  const result = await probeFileSizes([origin + "/first", origin + "/throttle", origin + "/last"], {
    lookup,
  });
  expect(requests).toEqual(["HEAD /first", "HEAD /throttle"]);
  expect(result).toEqual({
    items: [{ url: origin + "/first", sizeBytes: 1200 }],
    incomplete: true,
  });
});

it("does not start requests after user cancellation", async () => {
  await expect(
    probeFileSizes([origin + "/first"], { lookup, signal: AbortSignal.abort() }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});
