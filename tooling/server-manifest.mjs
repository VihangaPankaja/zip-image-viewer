import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { dump, load } from "js-yaml";

// Vite bundles these libraries into dist. Keep them in the source production
// audit while excluding their redundant Node installations from the image.
const bundled = [
  "@fontsource-variable/manrope",
  "@orpc/react-query",
  "@tanstack/react-query",
  "hls.js",
  "lucide-react",
  "pdfjs-dist",
  "react",
  "react-dom",
  "react-resizable-panels",
];

const directory = process.argv[2];
const manifest = JSON.parse(await readFile("package.json", "utf8"));
const lock = load(await readFile("pnpm-lock.yaml", "utf8"));
const importer = lock.importers["."];
for (const name of bundled) {
  if (
    !manifest.dependencies[name] ||
    manifest.dependencies[name] !== importer.dependencies[name]?.specifier
  )
    throw new Error(`Check bundled dependency ${name} against the lockfile`);
}
for (const target of [manifest, importer]) {
  target.dependencies = Object.fromEntries(
    Object.entries(target.dependencies).filter(([name]) => !bundled.includes(name)),
  );
}
await mkdir(directory);
await writeFile(path.join(directory, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
await writeFile(path.join(directory, "pnpm-lock.yaml"), dump(lock, { lineWidth: -1 }));
