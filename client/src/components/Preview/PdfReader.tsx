import { useEffect, useId, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { CustomDropdown } from "../Common/CustomDropdown";

export const PDF_WORK_TIMEOUT_MS = 15_000;

const PDF_ZOOM = [
  { value: 100, label: "Fit width" },
  { value: 125, label: "125% of fit" },
  { value: 150, label: "150% of fit" },
  { value: 200, label: "200% of fit" },
];

async function findPage(
  document: PDFDocumentProxy,
  start: number,
  query: string,
  signal: AbortSignal,
) {
  let remaining = 1_000_000;
  for (let index = 0; index < document.numPages; index++) {
    signal.throwIfAborted();
    const number = ((start - 1 + index) % document.numPages) + 1;
    const page = await document.getPage(number);
    let tail = "";
    type TextContent = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;
    signal.throwIfAborted();
    const reader = (page.streamTextContent() as ReadableStream<TextContent>).getReader();
    let matched = false;
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        signal.throwIfAborted();
        for (const item of chunk.value.items) {
          if (matched || remaining < 0) break;
          if (!("str" in item)) continue;
          const text = item.str.toLowerCase() + (item.hasEOL ? " " : "");
          remaining -= text.length;
          if (remaining < 0) break;
          const combined = tail + text;
          matched = combined.includes(query);
          tail = combined.slice(-query.length);
        }
      }
    } finally {
      // Let PDF.js finish the page stream to avoid racing its worker's close message.
      reader.releaseLock();
    }
    if (matched) return number;
    if (remaining < 0) throw new Error("PDF search reached its text limit.");
  }
  return null;
}

function PdfPage({
  document,
  pageNumber,
  zoom,
  onTimeout,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  onTimeout: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"rendering" | "ready" | "failed">("rendering");

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const controller = new AbortController();
    const { signal } = controller;
    let render: RenderTask | undefined;
    let page: PDFPageProxy | undefined;
    const timer = window.setTimeout(onTimeout, PDF_WORK_TIMEOUT_MS);
    void Promise.all([document.getPage(pageNumber), import("../../features/workspace/pdfDocument")])
      .then(([current, { renderPdfPage }]) => {
        if (signal.aborted) return;
        page = current;
        render = renderPdfPage(page, element);
        return render.promise;
      })
      .then(() => {
        if (!signal.aborted) setStatus("ready");
      })
      .catch(() => {
        if (!signal.aborted) setStatus("failed");
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      render?.cancel();
      page?.cleanup();
      element.width = 0;
      element.height = 0;
    };
  }, [document, pageNumber, onTimeout]);

  return (
    <div
      className="pdf-page-scroll"
      role="region"
      aria-label="PDF page view"
      data-preview-scroll
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The zoomed page must support keyboard scrolling.
      tabIndex={0}
    >
      {status === "rendering" ? <p role="status">Rendering page…</p> : null}
      {status === "failed" ? <p role="alert">This page could not be rendered.</p> : null}
      <canvas
        ref={canvas}
        hidden={status !== "ready"}
        role="img"
        aria-label={`PDF page ${pageNumber} of ${document.numPages}`}
        style={{ width: `min(${zoom}%, ${zoom * 9}px)` }}
      />
    </div>
  );
}

function PdfPageNavigation({
  page,
  count,
  busy,
  onNavigate,
}: {
  page: number;
  count: number;
  busy: boolean;
  onNavigate: (page: number) => void;
}) {
  return (
    <nav className="pdf-page-controls" aria-label="PDF pages">
      <button
        type="button"
        className="ghost-button"
        disabled={page === 1 || busy}
        onClick={() => onNavigate(page - 1)}
      >
        Previous page
      </button>
      <output aria-live="polite">
        Page {page} of {count}
      </output>
      <button
        type="button"
        className="ghost-button"
        disabled={page === count || busy}
        onClick={() => onNavigate(page + 1)}
      >
        Next page
      </button>
    </nav>
  );
}

function PdfSearch({
  search,
  onSearch,
}: {
  search: { busy: boolean; result: string };
  onSearch: (query: string) => void;
}) {
  return (
    <>
      <form
        className="pdf-search"
        role="search"
        aria-label="PDF text"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("query");
          if (typeof value === "string") onSearch(value);
        }}
      >
        <input
          type="search"
          name="query"
          aria-label="Find text in PDF"
          placeholder="Find text in PDF"
          maxLength={120}
          required
        />
        <button className="ghost-button" type="submit" disabled={search.busy}>
          Find page
        </button>
      </form>
      <output aria-live="polite" className="pdf-search-result">
        {search.result}
      </output>
    </>
  );
}

export function PdfReader({
  document,
  onTimeout,
}: {
  document: PDFDocumentProxy;
  onTimeout: () => void;
}) {
  const zoomId = useId();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [search, setSearch] = useState({ busy: false, query: "", result: "" });
  const activeSearch = useRef<AbortController | null>(null);
  useEffect(() => () => activeSearch.current?.abort(), []);

  function goTo(number: number) {
    setPage(number);
    setSearch({ busy: false, query: "", result: "" });
  }

  async function searchPdf(value: string) {
    const query = value.trim().toLowerCase();
    if (!query || activeSearch.current) return;
    const controller = new AbortController();
    activeSearch.current = controller;
    const timer = window.setTimeout(onTimeout, PDF_WORK_TIMEOUT_MS);
    controller.signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    setSearch({ busy: true, query, result: "Searching PDF…" });
    try {
      const start = query === search.query ? (page % document.numPages) + 1 : page;
      const match = await findPage(document, start, query, controller.signal);
      if (controller.signal.aborted) return;
      if (match !== null) goTo(match);
      setSearch({
        busy: false,
        query,
        result: match === null ? "No matching text found." : `Match on page ${match}.`,
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        setSearch({
          busy: false,
          query: "",
          result: error instanceof Error ? error.message : "PDF search failed.",
        });
      }
    } finally {
      activeSearch.current = null;
      window.clearTimeout(timer);
    }
  }

  return (
    <section className="pdf-preview" aria-label="PDF preview">
      <div className="preview-toolbar">
        <PdfPageNavigation
          page={page}
          count={document.numPages}
          busy={search.busy}
          onNavigate={goTo}
        />
        <CustomDropdown
          id={zoomId}
          label="Zoom"
          value={zoom}
          options={PDF_ZOOM}
          onChange={(value) => setZoom(Number(value))}
        />
        <PdfSearch search={search} onSearch={(query) => void searchPdf(query)} />
      </div>
      <PdfPage key={page} document={document} pageNumber={page} zoom={zoom} onTimeout={onTimeout} />
    </section>
  );
}
