import React, { useSyncExternalStore } from "react";
import { FileImage, FolderOpen, Maximize, Play, Download, ExternalLink } from "lucide-react";
import { ImagePreviewContent } from "./ImagePreviewContent";
import { TextPreviewContent } from "./TextPreviewContent";
import { VideoPreviewContent } from "./VideoPreviewContent";
import { AudioPreviewContent } from "./AudioPreviewContent";
import { BinaryPreviewContent } from "./BinaryPreviewContent";
import { PdfPreviewContent } from "./PdfPreviewContent";
import type {
  ImagePreviewProps,
  PreviewFileNode,
  PreviewNode,
  VideoPreviewProps,
} from "../../features/workspace/types";
import type { AudioPreviewContentProps } from "./AudioPreviewContent";
import type { TextPreviewContentProps } from "./TextPreviewContent";
import type { PreviewKind } from "../../types/preview";
import { useAudioPlayer } from "../../features/player/audioContext";

export type PreviewContentProps = Omit<ImagePreviewProps, "selectedNode"> &
  Omit<VideoPreviewProps, "selectedNode"> &
  Omit<AudioPreviewContentProps, "selectedNode"> &
  Omit<TextPreviewContentProps, "selectedNode"> & {
    selectedKind: PreviewKind;
    selectedFileUrl: string;
    selectedNode: PreviewNode | null;
    setExplorerModalOpen: (value: boolean) => void;
    setSlideshowOpen: (value: boolean) => void;
  };

function isPreviewFileNode(node: PreviewNode | null): node is PreviewFileNode {
  return node?.type === "file";
}

function PreviewHeader({
  selectedNode,
  selectedFile,
  selectedKind,
  selectedFileUrl,
  setExplorerModalOpen,
  setSlideshowOpen,
}: Pick<
  PreviewContentProps,
  "selectedNode" | "selectedKind" | "selectedFileUrl" | "setExplorerModalOpen" | "setSlideshowOpen"
> & { selectedFile: PreviewFileNode | null }) {
  return (
    <div className="panel-header">
      <div className="panel-title-group">
        <h2 aria-live="polite" title={selectedNode?.name || "Select a file"}>
          {selectedNode?.name || "Select a file"}
        </h2>
      </div>
      {selectedFile ? (
        <PreviewActions
          selectedKind={selectedKind}
          selectedFileUrl={selectedFileUrl}
          setExplorerModalOpen={setExplorerModalOpen}
          setSlideshowOpen={setSlideshowOpen}
        />
      ) : null}
    </div>
  );
}

function PreviewActions({
  selectedKind,
  selectedFileUrl,
  setExplorerModalOpen,
  setSlideshowOpen,
}: Pick<
  PreviewContentProps,
  "selectedKind" | "selectedFileUrl" | "setExplorerModalOpen" | "setSlideshowOpen"
>) {
  const audio = useAudioPlayer();
  return (
    <div className="panel-actions preview-actions">
      <button
        className="ghost-button"
        title="Open explorer"
        type="button"
        onClick={(event) => {
          event.currentTarget.focus();
          setExplorerModalOpen(true);
        }}
      >
        <FolderOpen aria-hidden="true" size={18} />
        <span className="visually-hidden">Open explorer</span>
      </button>
      {selectedKind !== "binary" && selectedKind !== "directory" ? (
        <button
          className="ghost-button"
          type="button"
          disabled={selectedKind === "audio" && audio?.native}
          title={
            selectedKind === "audio" && audio?.native
              ? "Use custom audio controls to maximize preview"
              : "Maximize preview"
          }
          onClick={(event) =>
            void (
              event.currentTarget.closest<HTMLElement>(".preview-panel") as {
                requestFullscreen?: () => Promise<void>;
              } | null
            )?.requestFullscreen?.()
          }
        >
          <Maximize aria-hidden="true" size={18} />
          <span className="visually-hidden">Maximize preview</span>
        </button>
      ) : null}
      {selectedKind === "image" ? (
        <button
          className="ghost-button"
          type="button"
          title="Slideshow"
          onClick={(event) => {
            event.currentTarget.focus();
            setSlideshowOpen(true);
          }}
        >
          <Play aria-hidden="true" size={18} />
          <span className="visually-hidden">Slideshow</span>
        </button>
      ) : null}
      <OriginalLinks selectedFileUrl={selectedFileUrl} />
    </div>
  );
}

function OriginalLinks({ selectedFileUrl }: { selectedFileUrl: string }) {
  return (
    <>
      {" "}
      <a
        className="ghost-button inline-link"
        title="Download original"
        href={selectedFileUrl}
        download
      >
        <Download aria-hidden="true" size={18} />
        <span className="visually-hidden">Download original</span>
      </a>
      <a
        className="ghost-button inline-link"
        href={selectedFileUrl}
        title="Open raw"
        target="_blank"
        rel="noreferrer"
      >
        <ExternalLink aria-hidden="true" size={18} />
        <span className="visually-hidden">Open raw</span>
      </a>
    </>
  );
}

function SelectedPreview({
  props,
  selectedFile,
}: {
  props: PreviewContentProps;
  selectedFile: PreviewFileNode;
}) {
  const { selectedKind, formatBytes, formatDate, textPreview } = props;
  if (selectedKind === "image") {
    return <ImagePreviewContent {...props} selectedNode={selectedFile} />;
  }
  if (selectedKind === "text") {
    return (
      <TextPreviewContent
        key={props.selectedFileUrl}
        selectedNode={selectedFile}
        formatBytes={formatBytes}
        formatDate={formatDate}
        textPreview={textPreview}
      />
    );
  }
  if (selectedKind === "video") {
    return <VideoPreviewContent {...props} selectedNode={selectedFile} />;
  }
  if (selectedKind === "audio") {
    return (
      <AudioPreviewContent
        selectedNode={selectedFile}
        formatBytes={formatBytes}
        formatDate={formatDate}
      />
    );
  }
  return selectedKind === "binary" ? <BinaryPreviewContent /> : null;
}

const compactPdfQuery = "(width <= 760px), (width <= 960px) and (height <= 500px)";
function subscribeToPdfLayout(onChange: () => void) {
  const query = window.matchMedia(compactPdfQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function PdfFilePreview({ props, file }: { props: PreviewContentProps; file: PreviewFileNode }) {
  const compact = useSyncExternalStore(
    subscribeToPdfLayout,
    () => window.matchMedia(compactPdfQuery).matches,
    () => false,
  );
  return (
    <section className={compact ? "preview-panel pdf-document-panel-compact" : "preview-panel"}>
      <PreviewHeader {...props} selectedFile={compact ? null : file} />
      <PdfPreviewContent
        key={props.selectedFileUrl}
        url={props.selectedFileUrl}
        compact={compact}
      />
      {compact ? (
        <details className="pdf-file-actions">
          <summary>File actions</summary>
          <PreviewActions {...props} />
        </details>
      ) : null}
    </section>
  );
}

export function PreviewContent(props: PreviewContentProps) {
  const selectedFile = isPreviewFileNode(props.selectedNode) ? props.selectedNode : null;
  if (selectedFile && props.selectedKind === "pdf")
    return <PdfFilePreview props={props} file={selectedFile} />;

  return (
    <section className="preview-panel">
      <PreviewHeader {...props} selectedFile={selectedFile} />

      {!selectedFile ? (
        <div className="empty-card preview-empty">
          <span className="empty-state-icon" aria-hidden="true">
            <FileImage size={28} strokeWidth={1.5} />
          </span>
          <strong>Nothing selected</strong>
          <p>Choose a file from the sidebar to start previewing its contents.</p>
          <button className="ghost-button" type="button" onClick={props.onOpenDownloads}>
            View downloads
          </button>
        </div>
      ) : null}

      {selectedFile ? <SelectedPreview props={props} selectedFile={selectedFile} /> : null}
    </section>
  );
}
