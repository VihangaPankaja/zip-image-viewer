import { useState } from "react";
import type { ThumbnailItem } from "../../features/workspace/types";

type ImageThumbnailsProps = {
  items: ThumbnailItem[];
  count: number;
  readingRtl?: boolean;
  selectedPath: string;
  onSelectPath: (path: string) => void;
};

export function ImageThumbnails({
  items,
  count,
  readingRtl,
  selectedPath,
  onSelectPath,
}: ImageThumbnailsProps) {
  const [open, setOpen] = useState(false);
  if (count <= 1) return null;
  return (
    <details
      className="thumbnail-strip-shell"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="thumbnail-strip-header" aria-label={`Folder thumbnails ${count} images`}>
        <span>
          <strong>Folder thumbnails</strong>{" "}
          <span className="thumbnail-strip-copy">{count} images</span>
        </span>
      </summary>
      {open ? (
        <div
          className="thumbnail-strip"
          role="group"
          aria-label="Nearby images"
          dir={readingRtl ? "rtl" : "ltr"}
        >
          {items.map((item) => (
            <button
              key={item.path}
              type="button"
              className={`thumbnail-card ${item.path === selectedPath ? "active" : ""}`}
              aria-current={item.path === selectedPath ? "true" : undefined}
              title={item.name}
              onClick={() => onSelectPath(item.path)}
            >
              <img src={item.thumbnailUrl} alt="" loading="lazy" />
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </details>
  );
}
