import { workspaceRpcClient } from "../../../services/orpcClient";
import { WorkspaceStatus, SidebarActions, sizeOfTree } from "./WorkspaceStatus";
import { WorkspaceFiles, WorkspacePreview, WorkspaceMetadata } from "./WorkspacePanels";
import { WorkspaceSettings } from "./WorkspaceSettings";
import { useEffect, useMemo, useState } from "react";
import { SessionStorageDialog } from "./SessionStorageDialog";
import { SessionRail } from "../../../components/Workspace/SessionRail";
import { formatBytes, formatDate } from "../../../lib/formatterUtils";
import type { WorkspacePageController } from "../useWorkspacePageController";
import { useDownloadListStatus } from "../useWorkspaceQueue";
import { WorkspaceAppBar } from "./WorkspaceAppBar";
import { WorkspaceLayout } from "./WorkspaceLayout";
import { WorkspaceOverlays } from "./WorkspaceOverlays";
import { DownloadDialog, DownloadManager } from "./DownloadManager";
import { AudioPlayerProvider } from "../../player/AudioPlayerProvider";
import { WorkspaceBreadcrumbs } from "./WorkspaceBreadcrumbs";
import { WorkspaceHelp } from "./WorkspaceHelp";
import { LocalImportPanel } from "./LocalImportPanel";

type ViewProps = { controller: WorkspacePageController };

export function WorkspacePageView({ controller }: ViewProps) {
  const { queue, state } = controller;
  const [storageOpen, setStorageOpen] = useState(false);
  useWorkspaceNavigation(controller);
  useViewerActivity(
    state.activeView === "explore" ? (state.parents[0]?.sessionId ?? state.session?.id) : undefined,
  );
  const sessionAvailable =
    !queue.sessionsLoaded ||
    controller.railItems.some(
      (item) =>
        item.id === (state.parents[0]?.sessionId ?? state.session?.id) && item.state === "ready",
    );
  return (
    <AudioPlayerProvider
      sessionId={sessionAvailable ? state.session?.id || "" : ""}
      files={controller.media.selection.explorerRows}
      selectedPath={state.selectedPath}
      filesVisible={state.mobilePane === "files"}
      videoVisible={
        state.activeView === "explore" &&
        !controller.actions.error &&
        (controller.media.selection.selectedKind === "video" ||
          Boolean(controller.actions.livePreview))
      }
      visible={
        state.activeView === "explore" &&
        controller.media.selection.selectedKind === "audio" &&
        !controller.actions.livePreview &&
        !controller.actions.error
      }
      onSelect={state.setSelectedPath}
      onReveal={() => {
        state.setActiveView("explore");
        state.setMobilePane("preview");
      }}
    >
      <div className="app-shell">
        <main className="workspace">
          <section
            className={`unified-workspace ${state.activeView === "downloads" ? "downloads-workspace" : ""}`}
          >
            <header className="unified-workspace-header">
              <WorkspaceHeader controller={controller} onOpenStorage={() => setStorageOpen(true)} />
              {state.activeView === "explore" && state.parents.length > 0 ? (
                <WorkspaceBreadcrumbs controller={controller} />
              ) : null}
            </header>
            <WorkspaceTabPanels controller={controller} onStorage={() => setStorageOpen(true)} />
            {state.activeView === "explore" ? <WorkspaceStatus controller={controller} /> : null}
          </section>
        </main>
        <WorkspaceSettings controller={controller} />
        {state.helpOpen ? <WorkspaceHelp onClose={() => state.setHelpOpen(false)} /> : null}
        <WorkspaceDownloadEntry controller={controller} />
        {state.activeView === "explore" ? <WorkspacePageOverlays controller={controller} /> : null}
        {storageOpen && state.session?.id ? (
          <SessionStorageDialog
            id={state.session.id}
            onClose={() => setStorageOpen(false)}
            onDeleted={async () => {
              state.setNavigationSessionId(undefined);
              state.setParents([]);
              await controller.lifecycle.clearArchive(false);
            }}
          />
        ) : null}
      </div>
    </AudioPlayerProvider>
  );
}

function useViewerActivity(id?: string) {
  useEffect(() => {
    if (!id) return;
    const touch = () => {
      if (document.visibilityState === "visible")
        void workspaceRpcClient.sessions.get({ id }).catch(() => undefined);
    };
    const timer = window.setInterval(touch, 15000);
    document.addEventListener("visibilitychange", touch);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", touch);
    };
  }, [id]);
}

function WorkspaceTabPanels({ controller, onStorage }: ViewProps & { onStorage: () => void }) {
  const { state } = controller;
  const file = controller.media.selection.selectedNode;
  return (
    <>
      <div
        className="workspace-downloads-content"
        id="workspace-tabpanel-downloads"
        role="tabpanel"
        aria-labelledby="workspace-tab-downloads"
        hidden={state.activeView !== "downloads"}
      >
        {state.activeView === "downloads" ? <WorkspaceDownloads controller={controller} /> : null}
      </div>
      <div
        className="workspace-explore-content"
        id="workspace-tabpanel-explore"
        role="tabpanel"
        aria-labelledby="workspace-tab-explore"
        hidden={state.activeView !== "explore"}
      >
        <WorkspaceLayout
          mobilePane={state.mobilePane}
          onMobilePaneChange={state.setMobilePane}
          onOpenDownloads={() => state.setActiveView("downloads")}
          footer={
            <SidebarActions
              onStorage={state.session && !state.parents.length ? onStorage : undefined}
              onHelp={() => state.setHelpOpen(true)}
            />
          }
          sessions={<WorkspaceSessions controller={controller} />}
          files={<WorkspaceFiles controller={controller} />}
          preview={<WorkspacePreview controller={controller} />}
          metadata={<WorkspaceMetadata controller={controller} />}
          fileSummary={file?.type === "file" ? formatBytes(file.size ?? 0) : undefined}
        />
      </div>
    </>
  );
}

function WorkspaceDownloads({ controller }: ViewProps) {
  const { queue } = controller;
  const list = useDownloadListStatus();
  return (
    <>
      <LocalImportPanel imports={controller.localImports} />
      <DownloadManager
        jobs={queue.jobs}
        listStatus={list.status}
        listRefreshing={list.refreshing}
        onRefresh={() => void list.refresh()}
        onCancel={(id) => {
          if (!controller.localImports.cancel(id)) void queue.cancel(id);
        }}
        onSelectFiles={(id, fileIds) => queue.selectFiles(id, fileIds).then(() => undefined)}
        onFilePriority={(id, fileId, priority) =>
          queue.setFilePriority(id, fileId, priority).then(() => undefined)
        }
        onConfirm={(id) => queue.confirm(id).then(() => undefined)}
        onOpenSession={(jobId) => {
          const sessionId = queue.jobs.find(({ id }) => id === jobId)?.sessionId;
          if (sessionId) void controller.actions.openSession(sessionId, { fromDownloads: true });
        }}
        onPause={(id) => void queue.pause(id)}
        onRemove={(id) => void queue.remove(id)}
        onReorder={queue.reorder}
        onResume={(id) => void queue.resume(id)}
        retry={queue.retry}
      />
    </>
  );
}

function WorkspaceHeader({ controller, onOpenStorage }: ViewProps & { onOpenStorage: () => void }) {
  const { state } = controller;
  return (
    <WorkspaceAppBar
      activeView={state.activeView}
      onAddDownloads={() => state.setDownloadDialogOpen(true)}
      onOpenSettings={() => state.setSettingsOpen(true)}
      onOpenHelp={() => state.setHelpOpen(true)}
      onSelectView={state.setActiveView}
      onOpenStorage={state.session && !state.parents.length ? onOpenStorage : undefined}
    />
  );
}

function WorkspaceSessions({ controller }: ViewProps) {
  const { actions, railItems, state } = controller;
  const tree = controller.media.selection.sortedTree;
  const size = useMemo(() => sizeOfTree(tree), [tree]);
  return (
    <SessionRail
      activeId={
        actions.livePreview
          ? controller.queue.sessions.find(
              ({ jobId, fileCount }) => fileCount > 0 && jobId === actions.livePreview?.jobId,
            )?.id ||
            controller.queue.jobs.find(({ id }) => id === actions.livePreview?.jobId)?.sessionId ||
            actions.livePreview.jobId
          : state.parents[0]?.sessionId || state.session?.id || ""
      }
      sessions={railItems}
      total={size && !state.parents.length ? formatBytes(size) : undefined}
      onSelect={actions.selectPreview}
      onOpenDownloads={() => state.setActiveView("downloads")}
    />
  );
}

function WorkspacePageOverlays({ controller }: ViewProps) {
  const { image, selection } = controller.media;
  const { state } = controller;
  return (
    <WorkspaceOverlays
      sessionId={state.session?.id}
      exportSelection={controller.exportSelection}
      {...selection}
      {...state}
      currentFolderImages={selection.currentFolderImages}
      formatBytes={formatBytes}
      formatDate={formatDate}
      onCloseExplorer={() => state.setExplorerModalOpen(false)}
      onCloseSlideshow={() => state.setSlideshowOpen(false)}
      onSelectPath={state.setSelectedPath}
      selectedImageUrl={image.selectedImageSrc}
    />
  );
}

function WorkspaceDownloadEntry({ controller }: ViewProps) {
  const { settings, state, queue } = controller;
  return (
    <DownloadDialog
      defaultOptions={settings.downloadOptions}
      open={state.downloadDialogOpen}
      onClose={() => state.setDownloadDialogOpen(false)}
      onSubmit={async (items) => {
        await queue.enqueue(items);
        state.setDownloadDialogOpen(false);
      }}
    />
  );
}

function useWorkspaceNavigation({ state, settings }: WorkspacePageController) {
  const { setDownloadDialogOpen, setHelpOpen, setMobilePane, setActiveView } = state;
  const { singleKeys } = settings.keyboardSettings;
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.fullscreenElement ||
        document.querySelector("dialog[open]")
      )
        return;
      if (event.key === "F6") {
        cycleWorkspace(event);
        return;
      }
      if (
        singleKeys === false ||
        event.repeat ||
        (event.target instanceof Element &&
          event.target.closest(
            "input,textarea,select,[contenteditable],video,audio,[role=combobox]",
          ))
      )
        return;
      switch (event.key) {
        case "?":
          setHelpOpen(true);
          break;
        case "a":
          setDownloadDialogOpen(true);
          break;
        case "/":
          if (!document.querySelector(".explorer-search input")) return;
          setActiveView("explore");
          setMobilePane("files");
          requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>(".explorer-search input");
            input?.focus();
            input?.select();
          });
          break;
        default:
          return;
      }
      event.preventDefault();
    }
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [setDownloadDialogOpen, setHelpOpen, setMobilePane, setActiveView, singleKeys]);
}

function cycleWorkspace(event: KeyboardEvent) {
  const regions = Array.from(
    document.querySelectorAll<HTMLElement>(
      ".workspace-appbar, .workspace-downloads-content, .unified-workspace-sessions, .unified-workspace-files, .unified-workspace-preview, .workspace-mobile-nav, .audio-dock",
    ),
  ).filter((region) => region.getClientRects().length);
  if (event.shiftKey) regions.reverse();
  const current = regions.findIndex((region) => region.contains(document.activeElement));
  for (let offset = 1; offset <= regions.length; offset++) {
    const next = regions[(current + offset) % regions.length];
    if (focusWorkspaceRegion(next)) {
      event.preventDefault();
      return;
    }
  }
}

function focusWorkspaceRegion(region: HTMLElement) {
  if (region.matches("[tabindex]")) {
    region.focus();
    if (document.activeElement === region) return true;
  }
  for (const target of region.querySelectorAll<HTMLElement>(
    'button:not(:disabled,[tabindex="-1"]),input:not(:disabled,[type="hidden"],[tabindex="-1"]),[tabindex="0"]',
  )) {
    if (!target.getClientRects().length) continue;
    target.focus();
    if (document.activeElement === target) return true;
  }
  return false;
}
