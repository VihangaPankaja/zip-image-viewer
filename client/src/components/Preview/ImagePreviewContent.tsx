import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Play,
  Maximize,
  SlidersHorizontal,
} from "lucide-react";

import type { ImagePreviewProps } from "../../features/workspace/types";
import { ImageThumbnails } from "./ImageThumbnails";
import { PreviewImage } from "./PreviewImage";

function ImagePreviewToolbar({
  props,
  zoom,
  setZoom,
}: {
  props: ImagePreviewProps;
  zoom: number;
  setZoom: (value: number) => void;
}) {
  const count = props.currentFolderImages.length;
  const move = (step: number) =>
    props.setSelectedPath(
      props.currentFolderImages[(props.currentImageIndex + step + count) % count],
    );
  return (
    <div className="image-controls">
      {count > 1 && props.currentImageIndex >= 0 ? (
        <div>
          <button
            type="button"
            title="Previous image"
            aria-label="Previous image"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <span>
            {props.currentImageIndex + 1} / {count}
          </span>
          <button type="button" title="Next image" aria-label="Next image" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      ) : null}
      <div>
        <button
          type="button"
          title="Zoom out"
          aria-label="Zoom out"
          disabled={zoom === 1}
          onClick={() => setZoom(zoom - 0.25)}
        >
          <Minus />
        </button>
        <button type="button" aria-label="Fit image" onClick={() => setZoom(1)}>
          <span aria-live="polite">{zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}</span>
        </button>
        <button
          type="button"
          title="Zoom in"
          aria-label="Zoom in"
          disabled={zoom === 4}
          onClick={() => setZoom(zoom + 0.25)}
        >
          <Plus />
        </button>
      </div>
      <ImageOptions {...props} />
    </div>
  );
}

function ImageOptions(props: ImagePreviewProps) {
  return (
    <div className="image-view-options">
      <label className="tree-tool" title="Preview quality">
        <SlidersHorizontal size={16} aria-hidden="true" />
        <select
          aria-label="Preview quality"
          value={props.previewQuality}
          onChange={(event) => props.setPreviewQuality(event.currentTarget.value)}
        >
          {props.previewQualityOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {props.setSlideshowOpen ? (
        <button
          type="button"
          title="Slideshow"
          aria-label="Slideshow"
          onClick={(event) => {
            event.currentTarget.focus();
            props.setSlideshowOpen?.(true);
          }}
        >
          <Play size={17} />
        </button>
      ) : null}
      <button
        type="button"
        title="Maximize preview"
        aria-label="Maximize preview"
        onClick={(event) =>
          void (
            event.currentTarget.closest(".preview-panel") as {
              requestFullscreen?: () => Promise<void>;
            } | null
          )?.requestFullscreen?.()
        }
      >
        <Maximize size={17} />
      </button>
    </div>
  );
}
function ZoomableImage(props: ImagePreviewProps) {
  const [scale, setScale] = useState({ path: props.selectedPath, value: 1 });
  const zoom = scale.path === props.selectedPath ? scale.value : 1;
  const setZoom = (value: number) => setScale({ path: props.selectedPath, value });
  return (
    <>
      <div
        key={props.selectedPath}
        className="image-frame"
        data-preview-scroll={zoom > 1 ? true : undefined}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Zoomed images need a keyboard scroll target.
        tabIndex={zoom > 1 ? 0 : undefined}
        role="group"
        aria-label="Image preview"
      >
        <div style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          <PreviewImage
            name={props.selectedNode.name}
            url={props.selectedImagePreviewUrl}
            cachedUrl={props.selectedImageSrc}
          />
        </div>
      </div>
      <ImagePreviewToolbar props={props} zoom={zoom} setZoom={setZoom} />
    </>
  );
}

export function ImagePreviewContent(props: ImagePreviewProps) {
  return (
    <div className="preview-stage image-stage">
      <ZoomableImage {...props} />
      <ImageThumbnails
        defaultOpen
        items={props.currentFolderImageItems}
        count={props.currentFolderImages.length}
        selectedPath={props.selectedPath}
        onSelectPath={props.setSelectedPath}
      />
    </div>
  );
}
