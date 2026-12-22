import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { path7za } from "7zip-bin";
import { expect, it } from "vite-plus/test";
import { runCommandCapture } from "../../server/infrastructure/process/commandRunner.js";
import {
  startHttpRestartServer,
  stopHttpRestartServer,
  startRestartableHttpFixture,
  selectAllZipFiles,
} from "../fixtures/httpRestartServer.js";
import { zipBytes } from "../fixtures/zipBytes.js";
import type { Job } from "../../shared/contracts.js";

async function upload(origin: string, name: string, contents: Buffer) {
  const input = { id: randomUUID(), name, size: contents.length };
  const initialized = await fetch(`${origin}/api/local-imports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  expect(initialized.status).toBe(201);
  expect(((await initialized.json()) as Job).localFile).toMatchObject({
    name,
    size: contents.length,
    complete: false,
  });
  const sent = await fetch(`${origin}/api/local-imports/${input.id}/content`, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array(contents),
  });
  expect(sent.status).toBe(200);
  return input;
}

it("imports local text and encrypted ZIP through real jobs, selection, password retry, restart and session reuse", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "local-flow-"));
  const api = await startRestartableHttpFixture(directory);
  const getJob = async (id: string) =>
    (await api.client.jobs.list()).items.find((job) => job.id === id) as Job;

  try {
    const text = await upload(
      api.apiOrigin(),
      "日本語 notes.txt",
      Buffer.from("Original local text."),
    );
    await expect.poll(async () => (await getJob(text.id)).status).toBe("ready");
    const first = await getJob(text.id);
    expect(
      await readFile(
        path.join(directory, "sessions", text.id, "extracted", "direct", text.name),
        "utf8",
      ),
    ).toBe("Original local text.");
    const contents = path.join(directory, "contents");
    await mkdir(contents);
    await writeFile(path.join(contents, "secret.txt"), "Encrypted local contents");
    const archive = path.join(directory, "protected.zip");
    await runCommandCapture(path7za, ["a", "-tzip", "-p", archive, "."], {
      cwd: contents,
      stdin: "local-password\nlocal-password\n",
    });
    const zipped = await upload(api.apiOrigin(), "protected.zip", await readFile(archive));
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("awaiting_selection");
    await selectAllZipFiles(api.client, zipped.id);
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("awaiting_password");
    await api.client.jobs.password({ id: zipped.id, password: "wrong" });
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("awaiting_password");
    await api.client.jobs.password({ id: zipped.id, password: "local-password" });
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("ready");
    const ready = await getJob(zipped.id);
    expect(
      await readFile(
        path.join(directory, "sessions", zipped.id, "extracted", "secret.txt"),
        "utf8",
      ),
    ).toBe("Encrypted local contents");
    const pending = { id: randomUUID(), name: "interrupted.txt", size: 8 };
    await fetch(`${api.apiOrigin()}/api/local-imports`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(pending),
    });
    const partial = path.join(directory, "sessions", pending.id, ".uploading");
    await writeFile(partial, "partial");
    await api.restart();
    await expect.poll(async () => (await getJob(text.id)).status).toBe("ready");
    expect((await getJob(text.id)).sessionId).toBe(first.sessionId);
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("awaiting_password");
    await api.client.jobs.password({ id: zipped.id, password: "local-password" });
    await expect.poll(async () => (await getJob(zipped.id)).status).toBe("ready");
    expect((await getJob(zipped.id)).sessionId).toBe(ready.sessionId);
    expect((await api.client.sessions.list()).items).toHaveLength(2);
    expect(JSON.stringify(await api.client.jobs.list())).not.toContain("local-password");
    expect((await getJob(pending.id)).status).toBe("cancelled");
    expect(await readdir(path.join(directory, "sessions", pending.id, "source"))).toEqual([]);
    await expect(readFile(partial)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await api.stop();
    await rm(directory, { recursive: true, force: true });
  }
}, 45_000);

it("requires a new password after restarting a cancelled encrypted ZIP selection", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "local-encrypted-cancelled-"));
  const api = await startRestartableHttpFixture(directory);
  try {
    const contents = path.join(directory, "contents");
    await mkdir(contents);
    await writeFile(path.join(contents, "one.txt"), "Previously published");
    await writeFile(path.join(contents, "two.txt"), "Pending extraction");
    const archive = path.join(directory, "protected.zip");
    await runCommandCapture(path7za, ["a", "-tzip", "-p", archive, "."], {
      cwd: contents,
      stdin: "local-password\nlocal-password\n",
    });
    const { id } = await upload(api.apiOrigin(), "protected.zip", await readFile(archive));
    const job = async () => (await api.client.jobs.list()).items.find((item) => item.id === id);
    const status = async () => (await job())?.status;
    await expect.poll(status).toBe("awaiting_selection");
    const manifest = await api.client.archives.get({ id });
    const [first, second] = manifest.entries;
    await api.client.archives.select({
      id,
      fingerprint: manifest.fingerprint,
      fileIds: [first.id],
    });
    await expect.poll(status).toBe("awaiting_password");
    await api.client.jobs.password({ id, password: "local-password" });
    await expect.poll(status).toBe("ready");
    expect((await api.client.sessions.list()).items).toHaveLength(1);

    await api.client.archives.select({
      id,
      fingerprint: manifest.fingerprint,
      fileIds: [second.id],
    });
    await expect.poll(status).toBe("awaiting_password");
    await api.client.jobs.cancel({ id });
    await expect.poll(status).toBe("cancelled");
    await api.restart();

    expect(await job()).toMatchObject({ status: "cancelled", passwordProtected: true });
    expect((await api.client.sessions.list()).items).toEqual([]);
    await api.client.jobs.retry({ id });
    await expect.poll(status).toBe("awaiting_password");
    expect((await api.client.sessions.list()).items).toEqual([]);
    await api.client.jobs.password({ id, password: "local-password" });
    await expect.poll(status).toBe("ready");
    expect((await api.client.sessions.list()).items).toHaveLength(1);
    expect(await readdir(path.join(directory, "sessions", id, "extracted"))).toEqual([
      "one.txt",
      "two.txt",
    ]);
  } finally {
    await api.stop();
    await rm(directory, { recursive: true, force: true });
  }
}, 45_000);

it("rejects corrupt, escaping, colliding and oversized local ZIPs before publishing a session", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "local-invalid-"));
  const api = await startRestartableHttpFixture(directory);
  try {
    const sources = [
      { name: "corrupt.zip", bytes: Buffer.from("PK damaged archive") },
      {
        name: "escape.zip",
        bytes: zipBytes([{ name: "../escape.txt", data: Buffer.from("escape") }]),
      },
      { name: "collision.zip", bytes: zipBytes([{ name: "A.txt" }, { name: "a.txt" }]) },
      {
        name: "oversized.zip",
        bytes: zipBytes(
          [1, 2, 3].map((index) => ({ name: `huge-${index}.txt`, size: 4 * 1024 ** 3 - 1 })),
        ),
      },
    ];
    for (const { name, bytes } of sources) {
      const input = await upload(api.apiOrigin(), name, bytes);
      await expect
        .poll(
          async () =>
            (await api.client.jobs.list()).items.find((job) => job.id === input.id)?.status,
        )
        .toBe("error");
    }
    expect((await api.client.sessions.list()).items).toEqual([]);
    await expect(readFile(path.join(directory, "sessions", "escape.txt"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  } finally {
    await api.stop();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);

it("restores a retained import from an offline sessions backup without the original directory", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "local-backup-"));
  const original = path.join(root, "original");
  const restored = path.join(root, "restored");
  const bytes = Buffer.from("Retained notes\r\n");
  let server: Awaited<ReturnType<typeof startHttpRestartServer>> | undefined;
  try {
    await mkdir(original);
    server = await startHttpRestartServer(original);
    const { id, name } = await upload(server.origin, "notes.txt", bytes);
    const { client } = server;
    await expect.poll(async () => (await client.jobs.list()).items[0]?.status).toBe("ready");
    const { sessionId } = (await client.jobs.list()).items[0];
    expect(sessionId).toBeTruthy();
    await stopHttpRestartServer(server.child);

    await cp(path.join(original, "sessions"), path.join(restored, "sessions"), { recursive: true });
    await rm(original, { recursive: true });

    server = await startHttpRestartServer(restored);
    expect((await server.client.jobs.list()).items).toMatchObject([
      { id, sessionId, status: "ready" },
    ]);
    expect(await readFile(path.join(restored, "sessions", id, "source", name))).toEqual(bytes);
    const response = await fetch(
      `${server.origin}/api/sessions/${sessionId}/file?path=direct/${name}`,
    );
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
  } finally {
    if (server) await stopHttpRestartServer(server.child);
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);

it("reconciles pins, separate expiries, cache and deletion across restarts", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "library-policy-"));
  const api = await startRestartableHttpFixture(directory);
  const jobs = async () => (await api.client.jobs.list()).items;
  const get = async (id: string) => (await jobs()).find((j) => j.id === id);
  const bytes = Buffer.from("Published contents");
  const source = createServer((_req, res) =>
    res.writeHead(200, { "content-length": bytes.length, etag: '"test"' }).end(bytes),
  );
  try {
    const archive = await upload(
      api.apiOrigin(),
      "library.zip",
      zipBytes([{ name: "chapter.txt", data: bytes }]),
    );
    await expect
      .poll(async () => (await get(archive.id))?.status, { timeout: 20000 })
      .toBe("awaiting_selection");
    await selectAllZipFiles(api.client, archive.id);
    const direct = await upload(api.apiOrigin(), "notes.txt", bytes);
    const expired = await upload(api.apiOrigin(), "remove.txt", bytes);
    await expect
      .poll(async () => (await jobs()).filter((j) => j.status === "ready").length, {
        timeout: 20000,
      })
      .toBe(3);
    await new Promise<void>((resolve) => source.listen(0, "127.0.0.1", resolve));
    const address = source.address();
    if (!address || typeof address === "string") throw new Error("No fixture port");
    const {
      items: [http],
    } = await api.client.jobs.enqueue({
      items: [{ url: `http://download.example:${address.port}/notes.txt` }],
    });
    await expect.poll(async () => (await get(http.id))?.status, { timeout: 20000 }).toBe("ready");
    const session = async (id: string) => ({ id: (await get(id))?.sessionId ?? "" });
    const zip = await session(archive.id);
    const text = await session(direct.id);
    const policy = {
      name: "Reading list",
      pinned: true,
      expiresAt: 1,
      expire: "original" as const,
    };
    const remote = await session(http.id);
    await api.client.storage.save({
      ...remote,
      policy: { ...policy, name: "Remote notes", pinned: false },
    });
    const previous = (await api.client.storage.get(zip)).library;
    await api.client.storage.save({ ...zip, policy, expected: previous });
    await expect(
      api.client.storage.save({ ...zip, policy: { ...policy, pinned: false }, expected: previous }),
    ).rejects.toThrow("Library settings changed");
    await api.client.storage.save({
      ...text,
      policy: { ...policy, pinned: false, expire: "extracted" },
    });
    await api.client.storage.save({
      ...(await session(expired.id)),
      policy: { ...policy, pinned: false, expire: "both" },
    });
    const root = (id: string) => path.join(directory, "sessions", id);
    const protectedZip = path.join(directory, "encrypted.zip");
    await writeFile(path.join(directory, "secret.txt"), bytes);
    await writeFile(path.join(directory, "pending.txt"), bytes);
    await runCommandCapture(
      path7za,
      ["a", "-tzip", "-p", protectedZip, "secret.txt", "pending.txt"],
      {
        cwd: directory,
        stdin: "unlock\nunlock\n",
      },
    );
    const locked = await upload(api.apiOrigin(), "encrypted.zip", await readFile(protectedZip));
    const lockedStatus = async () => (await get(locked.id))?.status;
    await expect.poll(lockedStatus, { timeout: 20000 }).toBe("awaiting_selection");
    const manifest = await api.client.archives.get({ id: locked.id });
    const choose = (index: number) =>
      api.client.archives.select({
        id: locked.id,
        fingerprint: manifest.fingerprint,
        fileIds: [manifest.entries[index].id],
      });
    await choose(0);
    await expect.poll(lockedStatus, { timeout: 20000 }).toBe("awaiting_password");
    await api.client.jobs.password({ id: locked.id, password: "unlock" });
    await expect.poll(lockedStatus, { timeout: 20000 }).toBe("ready");
    await api.client.storage.save({
      ...(await session(locked.id)),
      policy: { ...policy, expire: "extracted", pinned: false },
    });
    await choose(1);
    await expect.poll(lockedStatus, { timeout: 20000 }).toBe("awaiting_password");
    await api.client.jobs.cancel({ id: locked.id });
    await expect.poll(lockedStatus, { timeout: 20000 }).toBe("cancelled");
    expect(await readdir(path.join(root(locked.id), "extracted"))).toHaveLength(1);
    const other = path.join(root(expired.id), "unrelated.txt");
    await writeFile(other, "keep");
    await api.restart();
    expect(await get(expired.id)).toBeUndefined();
    expect(await lockedStatus()).toBe("cancelled");
    await expect(readdir(path.join(root(locked.id), "extracted"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await readFile(path.join(root(locked.id), "source", locked.name))).toEqual(
      await readFile(protectedZip),
    );
    expect(await api.client.storage.get(remote)).toMatchObject({
      originalExpired: true,
      originalsBytes: 0,
      extractedBytes: bytes.length,
    });
    expect(await readFile(other, "utf8")).toBe("keep");
    expect(await get(direct.id)).toMatchObject({ status: "cancelled", sessionId: "" });
    expect(await readFile(path.join(root(direct.id), "source", direct.name))).toEqual(bytes);
    await expect(readdir(path.join(root(direct.id), "extracted"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await api.client.jobs.retry({ id: direct.id });
    await expect.poll(async () => (await get(direct.id))?.status, { timeout: 20000 }).toBe("ready");
    expect(await api.client.storage.get(zip)).toMatchObject({
      library: policy,
      pinned: true,
      originalsBytes: archive.size,
      extractedBytes: bytes.length,
    });
    await api.client.storage.clear(zip);
    await api.client.storage.pin({ ...zip, pinned: false });
    await api.restart();
    expect(await api.client.storage.get(zip)).toMatchObject({
      originalExpired: true,
      originalsBytes: 0,
      extractedBytes: bytes.length,
    });
    await api.restart();
    expect(await get(archive.id)).toMatchObject({
      sessionId: zip.id,
      libraryName: "Reading list",
      status: "ready",
    });
    expect(await readFile(path.join(root(archive.id), "extracted", "chapter.txt"))).toEqual(bytes);
    await api.client.sessions.remove(zip);
    expect(await get(archive.id)).toBeUndefined();
    await expect(readdir(root(archive.id))).rejects.toMatchObject({ code: "ENOENT" });
    expect((await get(direct.id))?.status).toBe("ready");
    expect(await get(http.id)).toMatchObject({ status: "ready", libraryName: "Remote notes" });
  } finally {
    source.close();
    await api.stop();
    await rm(directory, { recursive: true, force: true, maxRetries: 10 });
  }
}, 240_000);
