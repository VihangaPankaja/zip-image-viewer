import type {
  LibraryPolicy,
  TorrentFile,
  VideoMediaTrack,
  HttpDownloadState,
  ZipSelection,
  Job,
  ArchiveVolumeSource,
} from "../../shared/contracts.js";
import type { Response } from "express";
import type { WebSocket } from "ws";
import type { ChildProcess } from "node:child_process";

type JobStatus =
  | "uploading"
  | "queued"
  | "downloading"
  | "extracting"
  | "awaiting_confirmation"
  | "awaiting_selection"
  | "awaiting_password"
  | "awaiting_volumes"
  | "paused"
  | "ready"
  | "cancelled"
  | "error";

type JobPhase =
  | "uploading"
  | "queued"
  | "resolving"
  | "downloading"
  | "indexing"
  | "extracting"
  | "confirm"
  | "selecting"
  | "password"
  | "volumes"
  | "paused"
  | "ready"
  | "cancelled"
  | "error";

export type ExplorerNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  parentPath?: string;
  extension?: string;
  size?: number;
  modifiedAt: number;
  children?: ExplorerNode[];
};

type ArchiveOperation = { controller: AbortController; done: Promise<unknown> };

export type Session = {
  expiring?: boolean;
  archiveRefreshing?: boolean;
  archiveLifecycle?: {
    remaining: (_processingMs: number) => number;
    invalidate: (_operation?: ArchiveOperation) => Promise<void>;
    admit: (_tree: ExplorerNode, _processingMs: number) => void;
    finish: (_processingMs: number) => void;
  };
  archiveProcessingMs?: number;
  parentSessionId?: string;
  archiveOperations?: Set<ArchiveOperation>;
  jobId?: string;
  retained?: boolean;
  pinned?: boolean;
  availablePaths?: Set<string>;
  id: string;
  workspaceDir: string;
  extractDir: string;
  tree: ExplorerNode;
  firstFilePath: string;
  stats: { fileCount: number };
  selectedVideoQuality: string;
  transcodeStatus: {
    quality: string;
    done: boolean;
    completed: number;
    total: number;
  };
  lastAccessedAt: number;
};

export type ThreadMode = "single" | "segmented" | "auto";
export type DownloadOptions = {
  transport: {
    mode: ThreadMode;
    threads: number;
    multithread: boolean;
    resume: boolean;
  };
  retry: { maxRetries: number; timeoutMs: number };
  media: { videoQuality: string };
  extraction: { enabled: boolean };
  request: { headers: Record<string, string> };
};

export type SessionJob = {
  library?: LibraryPolicy;
  publishedDigest?: string;
  cleanupToken?: string;
  originalExpired?: boolean;
  expiring?: boolean;
  volumeSources?: ArchiveVolumeSource[];
  volumes?: Job["volumes"];
  passwordProtected?: boolean;
  archiveProcessingMs?: number;
  id: string;
  url: string;
  sourceKind: "http" | "torrent" | "local";
  localSource?: { name: string; size: number; sha256: string };
  uploadOperation?: Promise<unknown>;
  sourcePreference: "auto" | "http" | "torrent";
  status: JobStatus;
  torrentFiles: TorrentFile[];
  torrentMetadata?: Uint8Array;
  torrentArchivePath?: string;
  archive?: Job["archive"];
  extraction?: Job["extraction"];
  archiveFailure?: Job["archiveFailure"];
  zipSelection?: ZipSelection;
  httpDownload?: HttpDownloadState;
  oversizeConfirmed?: boolean;
  storageRoot?: string;
  phase: JobPhase;
  percent: number | null;
  downloadedBytes: number;
  reportedSize: number;
  extractedEntries: number;
  totalEntries: number;
  downloadSpeedBytesPerSec: number;
  averageSpeedBytesPerSec: number;
  etaSeconds: number | null;
  isStalled: boolean;
  stallDurationMs: number;
  retryCount: number;
  maxRetries: number;
  canResume: boolean;
  canPause: boolean;
  queuePosition: number;
  pauseRequested: boolean;
  threadMode: ThreadMode;
  threadCount: number;
  peerCount: number;
  verifiedBytes: number;
  uploadedBytes: number;
  uploadSpeedBytesPerSec: number;
  enableMultithread: boolean;
  enableResume: boolean;
  message: string;
  error: string;
  transcodedEntries: number;
  totalTranscodeEntries: number;
  videoQuality: string;
  createdAt: number;
  updatedAt: number;
  zipPath: string;
  workspaceDir: string;
  sessionId: string;
  requiresConfirmation: boolean;
  cleanupAt: number;
  abortController: AbortController | null;
  extractDir: string;
  downloadOptions: DownloadOptions;
  subscribers: Set<Response>;
  socketSubscribers: Set<WebSocket>;
};

export type VideoQualityOption = {
  id: string;
  label: string;
  height: number | null;
};

export type VideoRendition = {
  completion?: Promise<void>;
  qualityId: string;
  selectedHeight: number;
  dir: string;
  playlistPath: string;
  status: "idle" | "queued" | "running" | "done" | "error";
  process: ChildProcess | null;
  availableSegments: number;
  expectedSegments: number;
  durationSeconds: number;
  priorityJobs: Map<number, Promise<void>>;
  queuedAt?: number;
  encoderWaitMs?: number;
  lastAccessedAt?: number;
};

export type VideoTranscodeEntry = {
  audioTracks?: VideoMediaTrack[];
  subtitleTracks?: VideoMediaTrack[];
  sessionId: string;
  targetPath: string;
  path: string;
  width: number;
  height: number;
  durationSeconds: number;
  expectedSegments: number;
  qualities: VideoQualityOption[];
  defaultQuality: string;
  renditions: Map<string, VideoRendition>;
};

type TypedErrorCode =
  | "ALREADY_FINISHED"
  | "INELIGIBLE"
  | "PASSWORD_REQUIRED"
  | "INVALID_INPUT"
  | "INVALID_JSON"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export class ApplicationError extends Error {
  readonly code: TypedErrorCode;
  readonly status: number;

  constructor(_code: TypedErrorCode, message: string, _status: number, options?: ErrorOptions) {
    super(message, options);
    this.name = "ApplicationError";
    this.code = _code;
    this.status = _status;
  }
}
