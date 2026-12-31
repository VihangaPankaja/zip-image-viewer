import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  buildTextRows,
  findTextRows,
  type TextHighlight,
} from "../../features/workspace/textPreviewFormats";

function SearchText({ text, highlights }: { text: string; highlights?: TextHighlight[] }) {
  if (!highlights) return text;
  const parts = [];
  let cursor = 0;
  for (const { start, end, startsMatch } of highlights) {
    if (cursor < start) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={start} data-match-start={startsMatch || undefined}>
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  parts.push(text.slice(cursor));
  return parts;
}

function useTextWindow(text: string, wrap: boolean) {
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(80);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(480);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => {
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize) || 13;
      setWidth(Math.max(8, Math.floor((element.clientWidth - 80) / (fontSize * 0.61))));
      setHeight(element.clientHeight || 480);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const rows = useMemo(() => buildTextRows(text, wrap ? width : 4096, wrap), [text, wrap, width]);
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
    setTop(0);
  }, [text, wrap, width]);
  const start = Math.max(0, Math.min(rows.length - 1, Math.floor(top / 24) - 5));
  const end = Math.min(rows.length, start + Math.ceil(height / 24) + 10);
  function reveal(index: number) {
    const element = viewport.current;
    if (!element) return;
    element.scrollTop = index * 24;
    // Mount the target virtual row before locating its highlight.
    flushSync(() => setTop(element.scrollTop));
    element.focus();
    element
      .querySelector(`[data-row-index="${index}"] mark[data-match-start]`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  const cursor = useRef<{ matches: number[]; scrollTop: number; next: number } | null>(null);
  function findNext(matches: number[]) {
    const element = viewport.current;
    if (!element || !matches.length) return;
    // Several rows can share the same scrollTop when the browser clamps at the bottom.
    const previous = cursor.current;
    const position =
      previous?.matches === matches && previous.scrollTop === element.scrollTop
        ? previous.next
        : Math.max(
            0,
            matches.findIndex((index) => index * 24 > element.scrollTop + 1),
          );
    reveal(matches[position]);
    cursor.current = {
      matches,
      scrollTop: element.scrollTop,
      next: (position + 1) % matches.length,
    };
  }
  return { viewport, rows, start, end, setTop, findNext };
}

export function TextPreviewRows({
  text,
  wrap,
  query,
}: {
  text: string;
  wrap: boolean;
  query: string;
}) {
  const { viewport, rows, start, end, setTop, findNext } = useTextWindow(text, wrap);
  const { matches, highlights } = useMemo(
    () => findTextRows(text, rows, query),
    [text, rows, query],
  );
  return (
    <>
      {query && (
        <div className="text-search-results">
          <span>{matches.length} matching display rows</span>
          <button
            type="button"
            className="ghost-button"
            disabled={!matches.length}
            onClick={() => findNext(matches)}
          >
            Find next
          </button>
        </div>
      )}
      {/* Keyboard users must be able to scroll the virtual content. */}
      <div
        ref={viewport}
        className="text-lines"
        data-preview-scroll
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The text viewport must support keyboard scrolling.
        tabIndex={0}
        role="region"
        aria-label="Text content"
        onScroll={(event) => setTop(event.currentTarget.scrollTop)}
      >
        <div className="text-lines-canvas" style={{ height: rows.length * 24 }}>
          <div className="text-lines-window" style={{ transform: `translateY(${start * 24}px)` }}>
            {rows.slice(start, end).map((row, index) => (
              <div className="text-line" key={start + index} data-row-index={start + index}>
                <span
                  className="text-line-number"
                  aria-label={row.continued ? `Line ${row.line} continued` : `Line ${row.line}`}
                >
                  {row.continued ? "↳" : row.line}
                </span>
                <span className="text-line-code">
                  <SearchText text={row.text} highlights={highlights.get(start + index)} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="text-preview-note">
        Line numbers restart in each chunk; total lines unknown for truncated previews. Long lines
        use continuation rows. Copy includes the loaded text.
      </p>
    </>
  );
}
