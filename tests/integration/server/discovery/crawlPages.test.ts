import { createServer } from "node:http";
import type { LookupFunction } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vite-plus/test";
import { crawlPages } from "../../../../server/infrastructure/discovery/crawlPages.js";

const requests: string[] = [];
let onSlowRequest: (() => void) | undefined;
const server = createServer((req, res) => {
  const path = req.url ?? "/";
  requests.push(path);
  if (path === "/robots.txt")
    return res
      .writeHead(200, { "content-type": "text/plain" })
      .end("User-agent: *\nDisallow: /blocked*\nAllow: /blocked/allow$\n");
  if (path === "/jump")
    return res.writeHead(302, { location: "http://different.example.com/offsite" }).end();
  if (path === "/rate") return res.writeHead(429, { "retry-after": "10" }).end();
  if (path === "/slow") {
    onSlowRequest?.();
    return;
  }
  const nextRedirect = /^\/redirect-(\d+)-(\d+)$/.exec(path);
  if (nextRedirect && Number(nextRedirect[2]) < 3)
    return res
      .writeHead(302, {
        location: `/redirect-${nextRedirect[1]}-${Number(nextRedirect[2]) + 1}`,
      })
      .end();
  res.setHeader("content-type", "text/html; charset=utf-8");
  if (path === "/root")
    return res.end(`
      <a href="/first">first</a><a href="/second">second</a><a href="/root#top">self</a>
      <a href="/blocked-no">blocked</a><a href="/blocked/allow">allow</a>
      <a href="http://different.example.com/outside">outside</a><a href="/jump">jump</a>
      <a href="/root.pdf">root file</a>
    `);
  if (path === "/first")
    return res.end(
      '<a href="/second#repeat">second</a><a href="/deep">deep</a><a href="/first.zip">file</a>',
    );
  if (path === "/second")
    return res.end('<a href="/first.zip">same file</a><a href="/second.zip">file</a>');
  if (path === "/file-candidates")
    return res.end(
      '<a href="/hints">hints</a><a href="/resource?id=1">link</a><a href="/second-review">more</a>',
    );
  if (path === "/hints")
    return res.end(
      '<a href="/resource?id=1" download="first.pdf">file</a><a href="/resource?id=2" type="application/pdf">file</a>',
    );
  if (path === "/second-review") return res.end('<a href="/resource?id=2">known file</a>');
  if (path === "/redirect-known") return res.writeHead(302, { location: "/resource?id=2" }).end();
  if (path === "/redirect-to-file")
    return res.end(
      '<a href="/resource?id=2" download="known.pdf">file</a><a href="/redirect-known">link</a>',
    );
  if (path === "/start-rate")
    return res.end('<a href="/rate">limited</a><a href="/never">later</a>');
  if (path === "/redirect-list")
    return res.end(
      '<a href="/redirect-1-0">first</a><a href="/redirect-2-0">second</a><a href="/never">extra</a>',
    );
  if (path === "/many")
    return res.end(
      Array.from({ length: 25 }, (_, i) => `<a href="/query?offset=${i}">page</a>`).join(""),
    );
  return res.end("<p>end</p>");
});
let origin: string;
const lookup: LookupFunction = (_hostname, options, callback) =>
  options.all
    ? callback(null, [{ address: "127.0.0.1", family: 4 }])
    : callback(null, "127.0.0.1", 4);

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  origin = `http://fixture.example.com:${address.port}`;
});
beforeEach(() => (requests.length = 0));
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

it("discovers and deduplicates files in breadth-first order, respecting origin, robots and depth", async () => {
  const result = await crawlPages(`${origin}/root`, 1, { lookup });
  expect(result.items).toEqual([
    expect.objectContaining({ url: `${origin}/root.pdf`, sourcePage: `${origin}/root` }),
    expect.objectContaining({ url: `${origin}/first.zip`, sourcePage: `${origin}/first` }),
    expect.objectContaining({ url: `${origin}/second.zip`, sourcePage: `${origin}/second` }),
  ]);
  expect(result.pagesInspected).toBe(4);
  expect(requests).toEqual([
    "/robots.txt",
    "/root",
    "/first",
    "/second",
    "/blocked/allow",
    "/jump",
  ]);
  expect(result.truncated).toBe(true);
});

it("ends an inspection on rate limiting, and never enqueues or fetches candidates", async () => {
  const result = await crawlPages(`${origin}/start-rate`, 2, { lookup });
  expect(result.stopReason).toBe("rate-limited");
  expect(requests).toEqual(["/robots.txt", "/start-rate", "/rate"]);
});

it("applies fixed crawl budgets to lists of distinct query links", async () => {
  const result = await crawlPages(`${origin}/many`, 2, { lookup });
  expect(result.stopReason).toBe("budget");
  expect(result.pagesInspected).toBe(6);
  expect(requests).toHaveLength(7);
  expect(requests.at(-1)).toBe("/query?offset=4");
});

it("honors cancellation and refuses a root excluded by robots", async () => {
  await expect(crawlPages(`${origin}/blocked-no`, 1, { lookup })).rejects.toThrow();
  expect(requests).toEqual(["/robots.txt"]);
  const controller = new AbortController();
  onSlowRequest = () => controller.abort();
  try {
    await expect(
      crawlPages(`${origin}/slow`, 1, { lookup, signal: controller.signal }),
    ).rejects.toThrow();
  } finally {
    onSlowRequest = undefined;
  }
  expect(requests.at(-1)).toBe("/slow");
});

it("counts robots and every redirect against the network request limit", async () => {
  const result = await crawlPages(`${origin}/redirect-list`, 1, { lookup });
  expect(result.stopReason).toBe("budget");
  expect(result.pagesInspected).toBe(3);
  expect(requests).toHaveLength(10);
  expect(requests.at(-1)).toBe("/redirect-2-3");
  expect(requests).not.toContain("/never");
});

it("does not request candidates recognized as files after they were encountered without hints", async () => {
  const result = await crawlPages(`${origin}/file-candidates`, 2, { lookup });
  expect(result.items.map(({ url }) => url)).toEqual([
    `${origin}/resource?id=1`,
    `${origin}/resource?id=2`,
  ]);
  expect(requests).toEqual(["/robots.txt", "/file-candidates", "/hints", "/second-review"]);
  expect(result.pagesInspected).toBe(3);
  expect(result.truncated).toBe(false);
});

it("does not follow a page redirect to an already recognized file candidate", async () => {
  const result = await crawlPages(`${origin}/redirect-to-file`, 1, { lookup });
  expect(result.items.map(({ url }) => url)).toEqual([`${origin}/resource?id=2`]);
  expect(requests).toEqual(["/robots.txt", "/redirect-to-file", "/redirect-known"]);
  expect(result.pagesInspected).toBe(1);
  expect(result.truncated).toBe(true);
});
