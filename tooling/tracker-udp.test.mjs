import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { pathToFileURL } from "node:url";
import { test } from "vite-plus/test";

test("the installed tracker reads IPv4 octets in network order and falls back to the sender", async () => {
  let manifest = import.meta.url;
  for (const name of ["webtorrent", "torrent-discovery", "bittorrent-tracker"]) {
    manifest = pathToFileURL(realpathSync(findPackageJSON(name, manifest))).href;
  }
  const { default: parse } = await import(new URL("lib/server/parse-udp.js", manifest).href);
  const packet = Buffer.alloc(98);
  packet.writeBigUInt64BE(0x41727101980n); // Tracker connection ID
  packet.writeUInt32BE(1, 8); // Announce
  const sender = { address: "198.51.100.2", port: 6881 };
  assert.equal(parse(packet, sender).ip, sender.address);
  packet.set([192, 0, 2, 255], 84);
  assert.equal(parse(packet, sender).ip, "192.0.2.255");
});
