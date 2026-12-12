import type { RefObject } from "react";
import type Hls from "hls.js";
import type { VideoMediaTrack } from "../../../../shared/contracts";
import type { VideoAudioMode, VideoAudioOption } from "../player/useVideoAudioTracks";

export type PreviewNode = {
  extension?: string;
  modifiedAt?: number;
  name: string;
  path: string;
  size?: number;
  type: "file" | "directory";
};

export type PreviewFileNode = PreviewNode & { type: "file" };

type PreviewOption = { id: string; label: string };
type SelectOption = { label: string; value: string };
export type ThumbnailItem = {
  name: string;
  path: string;
  thumbnailUrl: string;
};
type KeyboardSettings = { jumpSeconds: number; rateStep: number };
type VideoJob = {
  phase?: string;
  peerCount?: number;
  sourceKind?: string;
  status?: string;
  sessionId?: string;
  totalTranscodeEntries?: number;
  transcodedEntries?: number;
  videoQuality?: string;
};
type VideoHlsStatus = {
  status: string;
  renditions: {
    quality: string;
    status: string;
    availableSegments?: number;
    expectedSegments?: number;
    encoderWaitMs?: number;
  }[];
};

export type ImagePreviewProps = {
  setSlideshowOpen?: (value: boolean) => void;
  currentFolderImageItems: ThumbnailItem[];
  currentFolderImages: string[];
  currentImageIndex: number;
  formatBytes: (value: number) => string;
  formatDate: (value: number) => string;
  previewQuality: string;
  previewQualityOptions: SelectOption[];
  selectedImagePreviewUrl: string;
  selectedImageSrc: string;
  selectedNode: PreviewFileNode;
  selectedPath: string;
  setPreviewQuality: (value: string) => void;
  setSelectedPath: (value: string) => void;
};

export type VideoPreviewProps = {
  audioTracks?: VideoMediaTrack[];
  subtitleTracks?: VideoMediaTrack[];
  videoAudioTracks?: VideoAudioOption[];
  selectedVideoAudioTrack?: string;
  videoAudioMode?: VideoAudioMode;
  setSelectedVideoAudioTrack?: (id: string) => void;
  activeJob: VideoJob | null;
  onOpenDownloads: () => void;
  formatBytes: (value: number) => string;
  formatDate: (value: number) => string;
  keyboardSettings: KeyboardSettings;
  selectedNode: PreviewFileNode;
  selectedVideoQuality: string;
  setSelectedVideoQuality: (value: string) => void;
  videoPlaybackError: string;
  videoPlaybackStatus: "loading" | "buffering" | "ready";
  videoHlsStatus: VideoHlsStatus | null;
  hlsRef: RefObject<Hls | null>;
  retryVideoPlayback: () => void;
  sessionId: string;
  videoHeight: number | null;
  videoQualityOptions: PreviewOption[];
  videoRef: RefObject<HTMLVideoElement | null>;
  videoShellRef: RefObject<HTMLDivElement | null>;
};
