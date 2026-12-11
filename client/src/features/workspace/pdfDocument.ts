import {
  AnnotationMode,
  getDocument,
  PasswordResponses,
  PDFWorker,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

const MAX_BYTES = 24 * 1024 * 1024;
const MAX_PAGES = 200;
const MAX_PIXELS = 4_000_000;
const MAX_IMAGE_PIXELS = 16_000_000;
const MAX_SIDE = 4096;
const PDF_RESOURCES = import.meta.glob<string>(
  [
    "../../../../node_modules/pdfjs-dist/cmaps/*.bcmap",
    "../../../../node_modules/pdfjs-dist/wasm/{openjpeg,jbig2}.wasm",
  ],
  { eager: true, import: "default", query: "?url&no-inline" },
);

export async function findPdfPage(
  document: PDFDocumentProxy,
  start: number,
  query: string,
  signal: AbortSignal,
) {
  let remaining = 1_000_000;
  const target = query.normalize();
  for (let index = 0; index < document.numPages; index++) {
    signal.throwIfAborted();
    const number = ((start - 1 + index) % document.numPages) + 1;
    const page = await document.getPage(number);
    const fragments: string[] = [];
    type TextContent = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;
    signal.throwIfAborted();
    const reader = (page.streamTextContent() as ReadableStream<TextContent>).getReader();
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        signal.throwIfAborted();
        for (const item of chunk.value.items) {
          if (remaining < 0) break;
          if (!("str" in item)) continue;
          const text = item.str.toLowerCase() + (item.hasEOL ? " " : "");
          remaining -= text.length;
          if (remaining < 0) break;
          if (text) fragments.push(text);
        }
      }
    } finally {
      // Let PDF.js finish the page stream to avoid racing its worker's close message.
      reader.releaseLock();
    }
    // Combine text items before normalization: a base character and combining mark can straddle items.
    if (fragments.join("").normalize().includes(target)) return number;
    if (remaining < 0) throw new Error("PDF search reached its text limit.");
  }
  return null;
}

async function readPdf(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, redirect: "error", mode: "same-origin" });
  if (!response.ok || !response.body) throw new Error("Could not read this PDF.");
  const length = Number(response.headers.get("Content-Length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_BYTES) {
    await response.body.cancel();
    throw new Error("PDF preview requires a file up to 24 MiB.");
  }

  const bytes = new Uint8Array(length);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (offset + chunk.value.byteLength > length) throw new Error("PDF file size changed.");
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
    if (offset !== length) throw new Error("PDF file size changed.");
    return bytes;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function openPdfDocument(
  url: string,
  signal: AbortSignal,
  requestPassword: (submit: (password: string) => void, incorrect: boolean) => void,
) {
  const data = await readPdf(url, signal);
  signal.throwIfAborted();
  const port = new Worker(workerUrl, { type: "module" });
  const worker = PDFWorker.create({ port });
  const task = getDocument({
    data,
    worker,
    maxImageSize: MAX_IMAGE_PIXELS,
    canvasMaxAreaInBytes: MAX_PIXELS * 4,
    disableWorkerRendering: true,
    stopAtErrors: true,
    useWorkerFetch: false,
    BinaryDataFactory: class {
      async fetch({ kind, filename }: { kind: string; filename: string }) {
        const directory = kind === "cMapUrl" ? "cmaps" : kind === "wasmUrl" ? "wasm" : null;
        const asset =
          directory &&
          PDF_RESOURCES[`../../../../node_modules/pdfjs-dist/${directory}/${filename}`];
        if (!asset) throw new Error("PDF resource is unavailable.");
        const response = await fetch(asset, { signal, redirect: "error", mode: "same-origin" });
        if (!response.ok) throw new Error("Could not load the PDF resource.");
        return new Uint8Array(await response.arrayBuffer());
      }
    },
  });
  const dispose = () => {
    // A parser occupied by a malformed document may never acknowledge destruction.
    const terminate = () => {
      worker.destroy();
      port.terminate();
    };
    const timer = window.setTimeout(terminate, 250);
    void task
      .destroy()
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(timer);
        terminate();
      });
  };
  signal.addEventListener("abort", dispose, { once: true });
  task.onPassword = (submit: (password: string) => void, reason: number) => {
    if (!signal.aborted) requestPassword(submit, reason === PasswordResponses.INCORRECT_PASSWORD);
  };

  let document;
  try {
    document = await task.promise;
  } catch {
    throw new Error("This PDF could not be opened.");
  }
  if (document.numPages < 1 || document.numPages > MAX_PAGES) {
    throw new Error("PDF preview supports up to 200 pages.");
  }
  return document;
}

export function renderPdfPage(page: PDFPageProxy, canvas: HTMLCanvasElement) {
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(
    3,
    MAX_SIDE / width,
    MAX_SIDE / height,
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  const viewport = page.getViewport({ scale });
  if (
    !Number.isFinite(viewport.width + viewport.height) ||
    viewport.width < 1 ||
    viewport.height < 1
  ) {
    throw new Error("Page dimensions exceed the preview limits.");
  }
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  return page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE });
}
