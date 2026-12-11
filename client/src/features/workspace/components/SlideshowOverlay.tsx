import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { CustomDropdown } from "../../../components/Common/CustomDropdown";
import { ImageThumbnails } from "../../../components/Preview/ImageThumbnails";
import { PreviewImage } from "../../../components/Preview/PreviewImage";
import { useModalDialog } from "../../../hooks/useModalDialog";
import { SLIDESHOW_FIT_OPTIONS } from "../../../lib/appConstants";
import type { ThumbnailItem } from "../types";

const DIRECTIONS = [
  { value: "ltr", label: "Left to right" },
  { value: "rtl", label: "Right to left" },
];

type ImageNode = { modifiedAt?: number; name: string; size?: number };

export type SlideshowOverlayProps = {
  currentFolderImages: readonly string[];
  currentFolderImageItems: ThumbnailItem[];
  currentImageIndex: number;
  formatBytes: (value: number) => string;
  formatDate: (value: number) => string;
  nextImageName: string;
  nextImagePath: string;
  onCloseSlideshow: () => void;
  onSelectPath: (path: string) => void;
  previousImageName: string;
  previousImagePath: string;
  readingRtl: boolean;
  selectedImagePreviewUrl: string;
  selectedImageUrl: string;
  selectedNode: ImageNode;
  selectedPath: string;
  setReadingRtl: (value: boolean) => void;
  setSlideshowChromeHidden: (value: boolean) => void;
  setSlideshowFitMode: (value: string) => void;
  slideshowChromeHidden: boolean;
  slideshowFitMode: string;
};

function panImagePage(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.target !== event.currentTarget ||
    !event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
  )
    return;
  const stage = event.currentTarget;
  if (stage.scrollWidth <= stage.clientWidth) return;
  event.preventDefault();
  const direction = event.key === "ArrowRight" ? 1 : -1;
  stage.scrollLeft += direction * Math.max(1, Math.round(stage.clientWidth / 3));
}

export function SlideshowOverlay(props: SlideshowOverlayProps) {
  const dialogRef = useModalDialog();
  const stageRef = useRef<HTMLDivElement>(null);
  const panHintId = useId();
  const fitHeight = props.slideshowFitMode === "fit-height";
  useEffect(() => stageRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const stage = stageRef.current;
    if (stage) {
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
    }
  }, [props.selectedPath, props.slideshowFitMode]);
  const showControls = (visible: boolean) => {
    props.setSlideshowChromeHidden(!visible);
    stageRef.current?.focus({ preventScroll: true });
  };
  return (
    <dialog
      ref={dialogRef}
      className={`slideshow-overlay ${props.slideshowChromeHidden ? "chrome-hidden" : ""}`}
      aria-label="Image slideshow"
      onClose={props.onCloseSlideshow}
    >
      <div className="slideshow-viewport">
        <SlideshowToolbar {...props} onHide={() => showControls(false)} panHintId={panHintId} />
        {/* oxlint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions -- The scrollable page needs keyboard focus. The toolbar also provides Hide UI. */}
        <div
          ref={stageRef}
          role="region"
          aria-label="Image page"
          aria-describedby={fitHeight ? panHintId : undefined}
          aria-keyshortcuts={fitHeight ? "Shift+ArrowLeft Shift+ArrowRight" : undefined}
          onKeyDown={fitHeight ? panImagePage : undefined}
          tabIndex={0}
          className={`slideshow-stage slideshow-fit-${props.slideshowFitMode}`}
          onDoubleClick={() => showControls(props.slideshowChromeHidden)}
        >
          <PreviewImage
            key={props.selectedImagePreviewUrl}
            name={props.selectedNode.name}
            url={props.selectedImagePreviewUrl}
            cachedUrl={props.selectedImageUrl}
          />
        </div>
        {/* oxlint-enable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
        <SlideshowNavigation {...props} />
        {props.slideshowChromeHidden ? (
          <button
            className="slideshow-reveal-button"
            type="button"
            onClick={() => showControls(true)}
          >
            Show UI
          </button>
        ) : null}
      </div>
    </dialog>
  );
}

function SlideshowToolbar(
  props: Pick<
    SlideshowOverlayProps,
    | "currentFolderImages"
    | "currentImageIndex"
    | "formatBytes"
    | "formatDate"
    | "onCloseSlideshow"
    | "readingRtl"
    | "selectedNode"
    | "setReadingRtl"
    | "setSlideshowFitMode"
    | "slideshowFitMode"
  > & { onHide: () => void; panHintId: string },
) {
  const node = props.selectedNode;
  return (
    <header className="slideshow-toolbar">
      <div className="slideshow-page-info" aria-live="polite" aria-atomic="true">
        <h2 title={node.name}>{node.name}</h2>
        <p>
          {props.currentImageIndex + 1} / {props.currentFolderImages.length}
          {` · ${props.formatBytes(node.size ?? 0)} · ${props.formatDate(node.modifiedAt ?? 0)}`}
        </p>
      </div>
      <div className="slideshow-settings">
        <CustomDropdown
          id="slideshow-fit-mode"
          label="Fit mode"
          value={props.slideshowFitMode}
          options={SLIDESHOW_FIT_OPTIONS}
          onChange={(value) => props.setSlideshowFitMode(String(value))}
        />
        <CustomDropdown
          id="slideshow-direction"
          label="Reading direction"
          value={props.readingRtl ? "rtl" : "ltr"}
          options={DIRECTIONS}
          onChange={(value) => props.setReadingRtl(value === "rtl")}
        />
      </div>
      <div className="slideshow-actions">
        <button className="ghost-button" type="button" onClick={props.onHide}>
          Hide UI
        </button>
        <button className="ghost-button" type="button" onClick={props.onCloseSlideshow}>
          Close
        </button>
      </div>
      {props.slideshowFitMode === "fit-height" ? (
        <p className="slideshow-pan-hint" id={props.panHintId}>
          Focus the image and press Shift + Left or Right Arrow to pan wide pages.
        </p>
      ) : null}
    </header>
  );
}

function SlideshowNavigation(
  props: Pick<
    SlideshowOverlayProps,
    | "currentFolderImages"
    | "currentFolderImageItems"
    | "nextImageName"
    | "nextImagePath"
    | "onSelectPath"
    | "previousImageName"
    | "previousImagePath"
    | "readingRtl"
    | "selectedPath"
  >,
) {
  const { currentFolderImages: pages, readingRtl, onSelectPath } = props;
  if (pages.length <= 1) return null;
  return (
    <footer className="slideshow-footer">
      <div
        className="slideshow-navigation"
        role="group"
        aria-label="Image navigation"
        dir={readingRtl ? "rtl" : "ltr"}
      >
        <button
          className="ghost-button"
          type="button"
          data-image-navigation
          aria-keyshortcuts="Home"
          onClick={() => onSelectPath(pages[0])}
        >
          First
        </button>
        <button
          className="ghost-button"
          type="button"
          data-image-navigation
          aria-label="Previous image"
          aria-keyshortcuts={readingRtl ? "ArrowRight" : "ArrowLeft"}
          title={props.previousImageName}
          onClick={() => onSelectPath(props.previousImagePath)}
        >
          Previous
        </button>
        <button
          className="ghost-button"
          type="button"
          data-image-navigation
          aria-label="Next image"
          aria-keyshortcuts={readingRtl ? "ArrowLeft" : "ArrowRight"}
          title={props.nextImageName}
          onClick={() => onSelectPath(props.nextImagePath)}
        >
          Next
        </button>
        <button
          className="ghost-button"
          type="button"
          data-image-navigation
          aria-keyshortcuts="End"
          onClick={() => onSelectPath(pages[pages.length - 1])}
        >
          Last
        </button>
      </div>
      <ImageThumbnails
        items={props.currentFolderImageItems}
        count={pages.length}
        readingRtl={readingRtl}
        selectedPath={props.selectedPath}
        onSelectPath={onSelectPath}
      />
    </footer>
  );
}
