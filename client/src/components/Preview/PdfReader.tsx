import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { CustomDropdown } from "../Common/CustomDropdown";

export const PDF_WORK_TIMEOUT_MS = 15_000;

const PDF_ZOOM = [
  { value: 100, label: "Fit width" },
  { value: 125, label: "125% of fit" },
  { value: 150, label: "150% of fit" },
  { value: 200, label: "200% of fit" },
];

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
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- The focusable PDF viewport handles keyboard panning.
    <div
      className="pdf-page-scroll"
      role="region"
      aria-label="PDF page view"
      data-preview-scroll
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The zoomed page must support keyboard scrolling.
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const viewport = event.currentTarget;
        if (viewport.scrollWidth <= viewport.clientWidth) return;
        event.preventDefault();
        viewport.scrollLeft += event.key === "ArrowLeft" ? -48 : 48;
      }}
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
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const focusAfterNavigation = useRef<"previous" | "next" | null>(null);

  useLayoutEffect(() => {
    const direction = focusAfterNavigation.current;
    focusAfterNavigation.current = null;
    if (direction === "previous") previous.current?.focus();
    if (direction === "next") next.current?.focus();
  }, [page]);

  function navigate(target: number, control: HTMLButtonElement) {
    if (control.ownerDocument.activeElement === control) {
      if (target === 1) focusAfterNavigation.current = "next";
      if (target === count) focusAfterNavigation.current = "previous";
    }
    onNavigate(target);
  }

  return (
    <nav className="pdf-page-controls" aria-label="PDF pages">
      <button
        type="button"
        className="ghost-button"
        ref={previous}
        disabled={page === 1 || busy}
        onClick={(event) => navigate(page - 1, event.currentTarget)}
      >
        Previous page
      </button>
      <output aria-live="polite">
        Page {page} of {count}
      </output>
      <button
        type="button"
        className="ghost-button"
        ref={next}
        disabled={page === count || busy}
        onClick={(event) => navigate(page + 1, event.currentTarget)}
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
  compact,
}: {
  document: PDFDocumentProxy;
  onTimeout: () => void;
  compact: boolean;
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
    const query = value.trim().toLowerCase().normalize();
    if (!query || activeSearch.current) return;
    const controller = new AbortController();
    activeSearch.current = controller;
    const timer = window.setTimeout(onTimeout, PDF_WORK_TIMEOUT_MS);
    controller.signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    setSearch({ busy: true, query, result: "Searching PDF…" });
    try {
      const { findPdfPage } = await import("../../features/workspace/pdfDocument");
      const start = query === search.query ? (page % document.numPages) + 1 : page;
      const match = await findPdfPage(document, start, query, controller.signal);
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

  const navigation = (
    <PdfPageNavigation page={page} count={document.numPages} busy={search.busy} onNavigate={goTo} />
  );
  const sheet = (
    <PdfPage key={page} document={document} pageNumber={page} zoom={zoom} onTimeout={onTimeout} />
  );

  return (
    <section className="pdf-preview" aria-label="PDF preview">
      {compact ? <div className="preview-toolbar pdf-mobile-navigation">{navigation}</div> : null}
      {compact ? sheet : null}
      <div className="preview-toolbar">
        {!compact ? navigation : null}
        <CustomDropdown
          id={zoomId}
          label="Zoom"
          value={zoom}
          options={PDF_ZOOM}
          onChange={(value) => setZoom(Number(value))}
        />
        <PdfSearch search={search} onSearch={(query) => void searchPdf(query)} />
      </div>
      {!compact ? sheet : null}
    </section>
  );
}
