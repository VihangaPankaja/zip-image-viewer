import { CustomDropdown } from "../Common/CustomDropdown";
import type { ImagePreviewProps } from "../../features/workspace/types";
import { ImageThumbnails } from "./ImageThumbnails";
import { PreviewImage } from "./PreviewImage";

function ImagePreviewToolbar(props: ImagePreviewProps) {
  return (
    <div className="preview-toolbar">
      <span>{props.formatBytes(props.selectedNode.size ?? 0)}</span>
      <span>
        {props.currentImageIndex >= 0
          ? `${props.currentImageIndex + 1} / ${props.currentFolderImages.length} in folder`
          : "Single image"}
      </span>
      <CustomDropdown
        id="preview-quality"
        label="Preview quality"
        value={props.previewQuality}
        options={props.previewQualityOptions}
        onChange={(value) => props.setPreviewQuality(String(value))}
      />
      <span>{props.formatDate(props.selectedNode.modifiedAt ?? 0)}</span>
    </div>
  );
}

export function ImagePreviewContent(props: ImagePreviewProps) {
  return (
    <div className="preview-stage">
      <ImagePreviewToolbar {...props} />
      <div className="image-frame">
        <PreviewImage
          key={props.selectedImagePreviewUrl}
          name={props.selectedNode.name}
          url={props.selectedImagePreviewUrl}
          cachedUrl={props.selectedImageSrc}
        />
      </div>
      <ImageThumbnails
        items={props.currentFolderImageItems}
        count={props.currentFolderImages.length}
        selectedPath={props.selectedPath}
        onSelectPath={props.setSelectedPath}
      />
      <div className="navigation-hint">
        Use left and right arrow keys to move through sibling images in the active sort order.
      </div>
    </div>
  );
}
