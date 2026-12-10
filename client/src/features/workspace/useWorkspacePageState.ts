import { useEffect, useState } from "react";
import { readStoredSetting, writeStoredSetting } from "./settingsStorage";
import {
  SORT_OPTIONS,
  PREVIEW_QUALITY_OPTIONS,
  SLIDESHOW_FIT_OPTIONS,
} from "../../lib/appConstants";
import type { WorkspaceView } from "./components/WorkspaceAppBar";
import type { JobPayload, OversizePrompt, SessionPayload } from "./sessionSchemas";
import { readWorkspaceLocation } from "./workspaceLocation";
import type { WorkspaceLocation } from "../../../../shared/contracts";

function readSortMode() {
  const stored = readStoredSetting("zip-explorer-sort");
  return SORT_OPTIONS.find(({ value }) => value === stored)?.value ?? "natural-tail";
}

function readPreviewQuality() {
  const stored = readStoredSetting("zip-preview-quality");
  return PREVIEW_QUALITY_OPTIONS.find(({ value }) => value === stored)?.value ?? "balanced";
}

function useWorkspaceRouteState() {
  const [initialLocation] = useState(() => readWorkspaceLocation(window.location.hash));
  const [navigationSessionId, setNavigationSessionId] = useState(initialLocation.sessionId);
  const [livePreview, setLivePreview] = useState(initialLocation.live ?? null);
  const [parents, setParents] = useState(initialLocation.parents);
  const [search, setSearch] = useState(initialLocation.search);
  const [mediaType, setMediaType] = useState<WorkspaceLocation["media"]>(initialLocation.media);
  const [activeView, setActiveView] = useState<WorkspaceView>(initialLocation.view);
  const [selectedPath, setSelectedPath] = useState(initialLocation.path);
  const [defaultSortMode, setDefaultSortMode] = useState(readSortMode);
  const [sortMode, restoreSortMode] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).has("workspace")
      ? initialLocation.sort
      : defaultSortMode,
  );
  const setSortMode = (mode: string) => {
    setDefaultSortMode(mode);
    restoreSortMode(mode);
  };
  return {
    livePreview,
    setLivePreview,
    navigationSessionId,
    setNavigationSessionId,
    parents,
    setParents,
    search,
    setSearch,
    mediaType,
    setMediaType,
    activeView,
    setActiveView,
    selectedPath,
    setSelectedPath,
    sortMode,
    defaultSortMode,
    restoreSortMode,
    setSortMode,
  };
}

export function useWorkspacePageState() {
  const navigation = useWorkspaceRouteState();
  const [helpOpen, setHelpOpen] = useState(false);
  const [zipUrl, setZipUrl] = useState("");
  const [mobilePane, setMobilePane] = useState<"files" | "preview">("files");
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [previewQuality, setPreviewQuality] = useState(readPreviewQuality);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [, setOversizePrompt] = useState<OversizePrompt | null>(null);
  const [slideshowOpen, setSlideshowOpen] = useState(false);
  const [explorerModalOpen, setExplorerModalOpen] = useState(false);
  const [slideshowFitMode, setSlideshowFitMode] = useState(() => {
    const value = readStoredSetting("zip-reading-fit");
    return SLIDESHOW_FIT_OPTIONS.find((option) => option.value === value)?.value ?? "best-fit";
  });
  const [readingRtl, setReadingRtl] = useState(
    () => readStoredSetting("zip-reading-rtl") === "true",
  );
  const [slideshowChromeHidden, setSlideshowChromeHidden] = useState(false);
  const [activeJob, setActiveJob] = useState<JobPayload | null>(null);

  useEffect(() => {
    writeStoredSetting("zip-explorer-sort", navigation.defaultSortMode);
  }, [navigation.defaultSortMode]);
  useEffect(() => {
    writeStoredSetting("zip-preview-quality", previewQuality);
  }, [previewQuality]);
  useEffect(() => {
    writeStoredSetting("zip-reading-fit", slideshowFitMode);
    writeStoredSetting("zip-reading-rtl", String(readingRtl));
  }, [slideshowFitMode, readingRtl]);

  return {
    ...navigation,
    helpOpen,
    setHelpOpen,
    activeJob,
    mobilePane,
    setMobilePane,
    downloadDialogOpen,
    error,
    explorerModalOpen,
    isLoading,
    previewQuality,
    readingRtl,
    setReadingRtl,
    session,
    settingsOpen,
    setActiveJob,
    setDownloadDialogOpen,
    setError,
    setExplorerModalOpen,
    setIsLoading,
    setOversizePrompt,
    setPreviewQuality,
    setSession,
    setSettingsOpen,
    setSlideshowChromeHidden,
    setSlideshowFitMode,
    setSlideshowOpen,
    setZipUrl,
    slideshowChromeHidden,
    slideshowFitMode,
    slideshowOpen,
    zipUrl,
  };
}

export type WorkspacePageState = ReturnType<typeof useWorkspacePageState>;
