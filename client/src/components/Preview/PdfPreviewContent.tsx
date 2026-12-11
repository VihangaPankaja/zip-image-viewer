import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfReader, PDF_WORK_TIMEOUT_MS } from "./PdfReader";

type PdfState =
  | { kind: "loading" }
  | { kind: "password"; incorrect: boolean; submit: (password: string) => void }
  | { kind: "ready"; document: PDFDocumentProxy; stop: () => void }
  | { kind: "error"; message: string };

export function PdfPreviewContent({ url, compact }: { url: string; compact: boolean }) {
  const [state, setState] = useState<PdfState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    function fail(message: string) {
      if (signal.aborted) return;
      controller.abort();
      setState({ kind: "error", message });
    }

    function startTimer() {
      return window.setTimeout(stop, PDF_WORK_TIMEOUT_MS);
    }

    function stop() {
      fail("PDF preview exceeded the processing time limit.");
    }

    let timer = startTimer();
    void import("../../features/workspace/pdfDocument")
      .then(({ openPdfDocument }) =>
        openPdfDocument(url, signal, (submit, incorrect) => {
          window.clearTimeout(timer);
          setState({
            kind: "password",
            incorrect,
            submit: (password) => {
              timer = startTimer();
              setState({ kind: "loading" });
              submit(password);
            },
          });
        }),
      )
      .then((document) => {
        if (!signal.aborted) setState({ kind: "ready", document, stop });
      })
      .catch((error: unknown) =>
        fail(error instanceof Error ? error.message : "This PDF could not be opened."),
      )
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [url]);

  if (state.kind === "ready") {
    return <PdfReader document={state.document} onTimeout={state.stop} compact={compact} />;
  }

  return (
    <section className="empty-card preview-empty" aria-label="PDF preview">
      {state.kind === "loading" ? <p role="status">Loading PDF preview…</p> : null}
      {state.kind === "error" ? (
        <div role="alert">
          <strong>PDF preview unavailable</strong>
          <p>{state.message} Use Download original to keep the file.</p>
        </div>
      ) : null}
      {state.kind === "password" ? (
        <form
          className="pdf-password"
          onSubmit={(event) => {
            event.preventDefault();
            const password = new FormData(event.currentTarget).get("password");
            if (typeof password === "string" && password) state.submit(password);
          }}
        >
          <strong>PDF password required</strong>
          {state.incorrect ? <p role="alert">Incorrect PDF password. Try again.</p> : null}
          <label>
            PDF password
            <input type="password" name="password" autoComplete="off" required />
          </label>
          <button className="ghost-button" type="submit">
            Unlock PDF
          </button>
        </form>
      ) : null}
    </section>
  );
}
