import { useMemo } from "react";
import { useImagePreviewCache } from "../../hooks/useImagePreviewCache";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { useLocalStorageSettings } from "../../hooks/useLocalStorageSettings";
import { usePreviewSelection } from "../../hooks/usePreviewSelection";
import { useSessionLifecycle } from "../../hooks/useSessionLifecycle";
import { useTextPreview } from "../../hooks/useTextPreview";
import { useVideoPlaybackController } from "../../hooks/useVideoPlaybackController";
import { downloadOptionsToLegacySettings } from "../../lib/downloadOptions";
import { useWorkspacePageEffects } from "./useWorkspacePageEffects";
import { useWorkspacePageState, type WorkspacePageState } from "./useWorkspacePageState";
import { useWorkspaceQueue } from "./useWorkspaceQueue";
import { buildWorkspaceRailItems } from "./workspaceRail";
import { useWorkspaceLivePreviews } from "./useWorkspaceLivePreviews";
import { useWorkspacePreviewNavigation } from "./useWorkspacePreviewNavigation";
import { useWorkspaceHistory } from "./useWorkspaceHistory";
import { useSelectionExport } from "./useSelectionExport";
import { useLocalImports } from "./useLocalImports";

function useWorkspaceMedia(state: WorkspacePageState) {
  const selection = usePreviewSelection({
    previewQuality: state.previewQuality,
    selectedPath: state.selectedPath,
    session: state.session,
    slideshowOpen: state.slideshowOpen,
    sortMode: state.sortMode,
  });
  const text = useTextPreview({
    selectedKind: selection.selectedKind,
    selectedNode: selection.selectedNode,
    selectedPreviewUrl: selection.selectedPreviewUrl,
    sessionId: state.session?.id || "",
  });
  const image = useImagePreviewCache({
    previewQuality: state.previewQuality,
    selectedImagePreviewUrl: selection.selectedImagePreviewUrl,
    selectedKind: selection.selectedKind,
    selectedNode: selection.selectedNode,
    sessionId: state.session?.id || "",
  });
  const video = useVideoPlaybackController({
    selectedKind: selection.selectedKind,
    selectedNode: selection.selectedNode,
    session: state.session,
  });
  return { image, selection, text, video };
}

type WorkspaceMedia = ReturnType<typeof useWorkspaceMedia>;
type WorkspaceSettings = ReturnType<typeof useLocalStorageSettings>;

function useWorkspaceLifecycle(
  state: WorkspacePageState,
  settings: WorkspaceSettings,
  media: WorkspaceMedia,
  downloadSettings: ReturnType<typeof downloadOptionsToLegacySettings>,
) {
  return useSessionLifecycle({
    activeJob: state.activeJob,
    clearImagePreviewCache: media.image.clearImagePreviewCache,
    clearTextPreviewCache: media.text.clearTextPreviewCache,
    downloadOptions: settings.downloadOptions,
    downloadSettings,
    resetSelectedImageSrc: media.image.resetSelectedImageSrc,
    resetTextPreview: media.text.resetTextPreview,
    session: state.session,
    setActiveJob: state.setActiveJob,
    setError: state.setError,
    setIsLoading: state.setIsLoading,
    setOversizePrompt: state.setOversizePrompt,
    setSelectedPath: state.setSelectedPath,
    setSession: state.setSession,
    setSlideshowOpen: state.setSlideshowOpen,
    setZipUrl: state.setZipUrl,
    zipUrl: state.zipUrl,
  });
}

function useWorkspaceKeyboard(
  state: WorkspacePageState,
  settings: WorkspaceSettings,
  media: WorkspaceMedia,
): void {
  const { selection } = media;
  const reading = state.slideshowOpen && selection.selectedKind === "image";
  useKeyboardShortcuts({
    currentFolderImages: reading
      ? selection.currentFolderImages
      : selection.currentFolderPreviewables,
    currentImageIndex:
      state.activeView === "explore"
        ? reading
          ? selection.currentImageIndex
          : selection.currentPreviewIndex
        : -1,
    keyboardSettings: settings.keyboardSettings,
    nextImagePath: reading
      ? state.readingRtl
        ? selection.previousImagePath
        : selection.nextImagePath
      : selection.nextPreviewPath,
    previousImagePath: reading
      ? state.readingRtl
        ? selection.nextImagePath
        : selection.previousImagePath
      : selection.previousPreviewPath,
    selectedKind: state.activeView === "explore" ? selection.selectedKind : "",
    setSelectedPath: state.setSelectedPath,
    setSlideshowOpen: state.setSlideshowOpen,
    setVideoPlaybackRate: media.video.setVideoPlaybackRate,
    setVideoVolume: media.video.setVideoVolume,
    slideshowOpen: reading,
    videoRef: media.video.videoRef,
    videoShellRef: media.video.videoShellRef,
  });
}

export function useWorkspacePageController() {
  const state = useWorkspacePageState();
  const settings = useLocalStorageSettings();
  const downloadSettings = useMemo(
    () => downloadOptionsToLegacySettings(settings.downloadOptions),
    [settings.downloadOptions],
  );
  const media = useWorkspaceMedia(state);
  const exportSelection = useSelectionExport(state.session?.id, media.selection.sortedTree);
  const lifecycle = useWorkspaceLifecycle(state, settings, media, downloadSettings);
  const queue = useWorkspaceQueue();
  const localImports = useLocalImports();
  useWorkspacePageEffects(state, media.selection, media.image.loadImagePreview);
  useWorkspaceKeyboard(state, settings, media);
  const livePreviews = useWorkspaceLivePreviews(queue.jobs, queue.sessions);
  const railItems = buildWorkspaceRailItems(queue.jobs, queue.sessions, livePreviews);
  const actions = useWorkspacePreviewNavigation(state, railItems);
  useWorkspaceHistory(state, actions);
  return {
    localImports,
    exportSelection,
    actions,
    downloadSettings,
    lifecycle,
    media,
    queue,
    railItems,
    settings,
    state,
  };
}

export type WorkspacePageController = ReturnType<typeof useWorkspacePageController>;
