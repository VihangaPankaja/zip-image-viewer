import "zod/compile";
import { oc } from "@orpc/contract";
import { z } from "zod";
import { isPublicHttpUrl } from "./publicUrl.js";

export const hlsIndexSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative())
  .default(0);

export const TEXT_PREVIEW_BYTES = 128 * 1024;
export const textPreviewInputSchema = z.object({
  offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
});
export const textPreviewSchema = z
  .object({
    text: z.string().max(TEXT_PREVIEW_BYTES),
    offset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    nextOffset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    totalBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    encoding: z.enum(["utf-8", "utf-16le", "utf-16be"]),
    binary: z.boolean(),
    replacementCharacters: z.boolean(),
  })
  .refine(
    (value) =>
      value.offset <= value.nextOffset &&
      value.nextOffset <= value.totalBytes &&
      value.nextOffset - value.offset <= TEXT_PREVIEW_BYTES &&
      (value.nextOffset > value.offset || value.nextOffset === value.totalBytes),
    "Invalid text byte range.",
  );
export type TextPreviewChunk = z.infer<typeof textPreviewSchema>;

export const selectionExportInputSchema = z.object({
  paths: z
    .array(
      z
        .string()
        .min(1)
        .max(4096)
        .refine(
          (name) =>
            name === "." ||
            (!/[\\:\p{Cc}]/u.test(name) &&
              name.split("/").every((part) => part !== "" && part !== "." && part !== "..")),
          "A canonical relative path is required.",
        ),
    )
    .min(1)
    .max(10_000),
  confirmed: z.boolean().default(false),
});
export const selectionExportPlanSchema = z.object({
  entries: z.number().int().min(1).max(10_000),
  bytes: z
    .number()
    .int()
    .nonnegative()
    .max(10 * 1024 ** 3),
  requiresConfirmation: z.boolean(),
});
export const selectionExportErrorSchema = z.object({ error: z.string().max(1000) });

export const publicHttpUrlSchema = z
  .url()
  .max(2_048)
  .superRefine((value, context) => {
    if (!URL.canParse(value)) {
      return;
    }
    if (!isPublicHttpUrl(value)) {
      context.addIssue({
        code: "custom",
        message: "A public HTTP(S) URL is required.",
      });
    }
  });

const magnetUrlSchema = z
  .string()
  .max(8_192)
  .refine((value) => {
    if (!value.startsWith("magnet:") || !URL.canParse(value)) return false;
    return new URL(value).searchParams
      .getAll("xt")
      .some((item) => /^urn:btih:(?:[a-f\d]{40}|[a-z2-7]{32})$/i.test(item));
  }, "A valid BitTorrent magnet link is required.");

const downloadSourceSchema = z.union([publicHttpUrlSchema, magnetUrlSchema]);
export const LOCAL_IMPORT_LIMIT_GIB = 10;
export const MAX_LOCAL_IMPORT_BYTES = LOCAL_IMPORT_LIMIT_GIB * 1024 ** 3;
export const localImportInputSchema = z.object({
  id: z.uuid(),
  name: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[^/\\:<>"|?*\p{Cc}]+$/u, "Use a portable filename without path separators.")
    .refine(
      (name) => !/[. ]$/.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name),
      "Use a portable filename.",
    ),
  size: z.number().int().nonnegative().max(MAX_LOCAL_IMPORT_BYTES),
});
export type LocalImportInput = z.infer<typeof localImportInputSchema>;
export const localSourceSchema = localImportInputSchema.omit({ id: true }).extend({
  sha256: z
    .string()
    .regex(/^[a-f\d]{64}$/)
    .or(z.literal("")),
});
const sourcePreferenceSchema = z.enum(["auto", "http", "torrent"]);

const safeRelativePathSchema = z
  .string()
  .min(1)
  .max(4_096)
  .refine((value) => {
    const normalized = value.replace(/\\/g, "/");
    return (
      !normalized.startsWith("/") &&
      !/^[a-zA-Z]:/.test(normalized) &&
      normalized.split("/").every((part) => part !== ".." && part !== "")
    );
  }, "A safe relative path is required.");

const jobStatusSchema = z.enum([
  "uploading",
  "queued",
  "downloading",
  "extracting",
  "awaiting_confirmation",
  "awaiting_selection",
  "awaiting_password",
  "awaiting_volumes",
  "paused",
  "ready",
  "cancelled",
  "error",
]);

const jobPhaseSchema = z.enum([
  "uploading",
  "queued",
  "resolving",
  "downloading",
  "indexing",
  "extracting",
  "confirm",
  "selecting",
  "password",
  "volumes",
  "paused",
  "ready",
  "cancelled",
  "error",
]);

const torrentFileSchema = z.object({
  id: z.string().min(1),
  path: safeRelativePathSchema,
  size: z.number().int().nonnegative(),
  selected: z.boolean(),
  downloadedBytes: z.number().nonnegative(),
  complete: z.boolean(),
  priority: z.enum(["low", "normal", "high"]).optional(),
});
export type TorrentFile = z.infer<typeof torrentFileSchema>;
export type TorrentPriority = NonNullable<TorrentFile["priority"]>;

export const httpDownloadStateSchema = z.object({
  originalUrl: publicHttpUrlSchema,
  resolvedUrl: publicHttpUrlSchema,
  size: z.number().int().nonnegative(),
  validator: z.string().max(512),
  files: z
    .array(
      z.object({
        index: z.number().int().min(-1).max(7),
        start: z.number().int().nonnegative(),
        end: z.number().int().nonnegative().nullable(),
        bytes: z.number().int().nonnegative(),
        sha256: z
          .string()
          .regex(/^[a-f\d]{64}$/)
          .or(z.literal("")),
      }),
    )
    .min(1)
    .max(8),
  completedSha256: z
    .string()
    .regex(/^[a-f\d]{64}$/)
    .or(z.literal("")),
});
export type HttpDownloadState = z.infer<typeof httpDownloadStateSchema>;
export const archiveVolumeSourcesSchema = z
  .array(
    z.object({
      url: publicHttpUrlSchema,
      name: z
        .string()
        .min(1)
        .max(255)
        .regex(/^[^/\\:\p{Cc}]+$/u)
        .refine(
          (name) => !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name),
          "Use a portable archive filename.",
        ),
      checkpoint: httpDownloadStateSchema.optional(),
    }),
  )
  .min(1)
  .max(10_000);
export type ArchiveVolumeSource = z.infer<typeof archiveVolumeSourcesSchema>[number];

export const torrentVideoInfoSchema = z.object({
  state: z.enum(["ready", "download-first"]),
  message: z.string(),
});
export type TorrentVideoInfo = z.infer<typeof torrentVideoInfoSchema>;

export const zipSelectionSchema = z.object({
  fingerprint: z.string().regex(/^[a-f\d]{64}$/),
  selectedIds: z.array(z.string().min(1)).max(10_000),
  extractedIds: z.array(z.string().min(1)).max(10_000),
});
export type ZipSelection = z.infer<typeof zipSelectionSchema>;

const archiveSummarySchema = z.object({
  fingerprint: z.string().regex(/^[a-f\d]{64}$/),
  sourceBytes: z.number().int().nonnegative(),
  compressedBytes: z.number().int().nonnegative(),
  expandedBytes: z.number().int().nonnegative(),
  fileCount: z.number().int().nonnegative().max(10_000),
  extractedCount: z.number().int().nonnegative(),
});
const diskPlanningSchema = z.object({
  reservedBytes: z.number().int().nonnegative(),
  headroomBytes: z.number().int().nonnegative(),
  mediaBudgetBytes: z.number().int().nonnegative(),
});

const archiveManifestSchema = archiveSummarySchema.extend({
  disk: diskPlanningSchema.optional(),
  passwordProtected: z.boolean().optional(),
  entries: z
    .array(
      z.object({
        id: z.string().min(1),
        path: safeRelativePathSchema,
        type: z.enum(["file", "directory"]),
        compressedBytes: z.number().int().nonnegative(),
        expandedBytes: z.number().int().nonnegative(),
        extracted: z.boolean(),
      }),
    )
    .max(10_000),
});
export type ArchiveManifest = z.infer<typeof archiveManifestSchema>;

const workspaceMediaSchema = z.enum(["all", "image", "video", "audio", "text", "pdf", "binary"]);
export const workspaceLocationSchema = z.object({
  live: z
    .object({ jobId: z.string().min(1).max(200), fileId: z.string().min(1).max(200) })
    .optional(),
  view: z.enum(["downloads", "explore"]).default("downloads"),
  sessionId: z.uuid().optional(),
  path: z.string().max(4_096).default(""),
  search: z.string().max(200).default(""),
  media: workspaceMediaSchema.default("all"),
  sort: z.string().max(40).default("natural-tail"),
  parents: z
    .array(
      z.object({
        sessionId: z.uuid(),
        path: z.string().max(4_096),
        name: z.string().max(4_096),
        search: z.string().max(200).default(""),
        media: workspaceMediaSchema.default("all"),
        sort: z.string().max(40).default("natural-tail"),
      }),
    )
    .max(8)
    .default([]),
});
export type WorkspaceLocation = z.infer<typeof workspaceLocationSchema>;

const extractionProgressSchema = z.object({
  stage: z.enum(["indexing", "checking", "extracting", "publishing", "cancelling"]),
  completedEntries: z.number().int().nonnegative(),
  totalEntries: z.number().int().nonnegative().nullable(),
  expandedBytes: z.number().int().nonnegative(),
  totalExpandedBytes: z.number().int().nonnegative().nullable(),
  currentEntry: safeRelativePathSchema.or(z.literal("")),
});
export type ExtractionProgress = z.infer<typeof extractionProgressSchema>;

export const jobSchema = z.object({
  volumes: z.object({ names: z.array(z.string()), missing: z.array(z.string()) }).optional(),
  passwordProtected: z.boolean().optional(),
  id: z.uuid(),
  url: z.union([downloadSourceSchema, z.string().regex(/^local:[a-f\d-]{36}$/)]),
  sourceKind: z.enum(["http", "torrent", "local"]).default("http"),
  localFile: localImportInputSchema.omit({ id: true }).extend({ complete: z.boolean() }).optional(),
  canRetry: z.boolean().optional(),
  libraryName: z.string().max(120).optional(),
  retained: z.boolean().optional(),
  sourcePreference: sourcePreferenceSchema.default("auto"),
  status: jobStatusSchema,
  torrentFiles: z.array(torrentFileSchema).default([]),
  archive: archiveSummarySchema.optional(),
  extraction: extractionProgressSchema.optional(),
  archiveFailure: z
    .enum(["incomplete_archive", "checksum_mismatch", "unsupported_compression"])
    .optional(),
  phase: jobPhaseSchema,
  percent: z.number().min(0).max(100).nullable(),
  downloadedBytes: z.number().nonnegative().default(0),
  reportedSize: z.number().nonnegative().default(0),
  downloadSpeedBytesPerSec: z.number().nonnegative().default(0),
  averageSpeedBytesPerSec: z.number().nonnegative().default(0),
  isStalled: z.boolean().optional(),
  etaSeconds: z.number().nonnegative().nullable().default(null),
  retryCount: z.number().int().nonnegative().default(0),
  maxRetries: z.number().int().min(-1).max(8).default(3),
  canResume: z.boolean().default(false),
  canPause: z.boolean().default(false),
  queuePosition: z.number().int().nonnegative().default(0),
  threadMode: z.enum(["single", "segmented", "auto"]).default("auto"),
  threadCount: z.number().int().min(1).max(8).default(1),
  peerCount: z.number().int().nonnegative().default(0),
  verifiedBytes: z.number().nonnegative().default(0),
  uploadedBytes: z.number().nonnegative().default(0),
  uploadSpeedBytesPerSec: z.number().nonnegative().default(0),
  message: z.string().default(""),
  error: z.string().default(""),
  sessionId: z.uuid().or(z.literal("")).default(""),
  requiresConfirmation: z.boolean().default(false),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

const sessionSchema = z.object({
  id: z.uuid(),
  jobId: z.uuid().optional(),
  firstFilePath: safeRelativePathSchema.or(z.literal("")),
  fileCount: z.number().int().nonnegative(),
  lastAccessedAt: z.number().int().nonnegative(),
});

type SessionTree = {
  children?: SessionTree[];
  extension?: string;
  modifiedAt?: number;
  name: string;
  parentPath?: string;
  path: string;
  size?: number;
  type: "file" | "directory";
};

const sessionTreeSchema: z.ZodType<SessionTree> = z.object({
  children: z.lazy(() => z.array(sessionTreeSchema)).optional(),
  extension: z.string().optional(),
  modifiedAt: z.number().optional(),
  name: z.string(),
  parentPath: safeRelativePathSchema.or(z.literal("")).optional(),
  path: safeRelativePathSchema.or(z.literal("")),
  size: z.number().int().nonnegative().optional(),
  type: z.enum(["file", "directory"]),
});

export const sessionPayloadSchema = z.object({
  id: sessionSchema.shape.id,
  firstFilePath: sessionSchema.shape.firstFilePath.optional(),
  tree: sessionTreeSchema,
});

export const jobPayloadSchema = jobSchema.extend({
  totalTranscodeEntries: z.number().int().nonnegative().optional(),
  transcodedEntries: z.number().int().nonnegative().optional(),
});

export const jobUpdateSchema = z.object({
  type: z.enum([
    "snapshot",
    "progress",
    "confirmation",
    "paused",
    "ready",
    "cancelled",
    "job-error",
  ]),
  job: jobPayloadSchema,
});

export const jobSocketPacketSchema = z.discriminatedUnion("type", [
  jobUpdateSchema,
  z.object({ type: z.literal("error"), error: z.string().min(1) }),
]);

export const playbackErrorSchema = z.union([
  z.object({ error: z.string() }),
  z.object({ message: z.string() }),
]);

export const sessionRequestErrorSchema = z.object({
  error: z.union([z.string(), z.object({ code: z.literal("INVALID_INPUT"), message: z.string() })]),
});

export const createSessionInputSchema = z.object({
  url: publicHttpUrlSchema,
  confirmOversize: z.boolean().default(false),
  downloadOptions: z.unknown().optional(),
  downloadSettings: z.unknown().optional(),
});

export const enqueueSessionsInputSchema = z.object({
  items: z
    .array(
      z.object({
        url: downloadSourceSchema.refine(
          (value) =>
            !value.startsWith("magnet:") ||
            !URL.canParse(value) ||
            !new URL(value).searchParams.has("x.pe"),
          "Direct peer hints (x.pe) are not supported. Use tracker or DHT discovery.",
        ),
        sourcePreference: sourcePreferenceSchema.default("auto"),
        downloadOptions: z.unknown().optional(),
      }),
    )
    .min(1)
    .max(50),
  confirmOversize: z.boolean().default(false),
});

export const mediaPathQuerySchema = z.object({
  sessionId: z.uuid().optional(),
  path: safeRelativePathSchema,
});

const videoQualitiesInputSchema = mediaPathQuerySchema.extend({
  sessionId: z.uuid(),
});
const videoMediaTrackSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  language: z.string(),
  label: z.string().min(1),
  isDefault: z.boolean(),
});
export type VideoMediaTrack = z.infer<typeof videoMediaTrackSchema>;

export const videoHlsStatusSchema = z.object({
  path: safeRelativePathSchema,
  status: z.enum(["idle", "queued", "running", "ready"]),
  durationSeconds: z.number().nonnegative(),
  renditions: z.array(
    z.object({
      quality: z.string().min(1),
      status: z.enum(["idle", "queued", "running", "done", "error"]),
      availableSegments: z.number().int().nonnegative(),
      expectedSegments: z.number().int().nonnegative(),
      encoderWaitMs: z.number().int().nonnegative().nullable(),
    }),
  ),
});
export type VideoHlsStatus = z.infer<typeof videoHlsStatusSchema>;

const videoQualitiesSchema = z.object({
  path: safeRelativePathSchema,
  source: z.object({
    width: z.number().nonnegative(),
    height: z.number().nonnegative(),
    durationSeconds: z.number().nonnegative(),
  }),
  options: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      height: z.number().nonnegative().nullable(),
    }),
  ),
  defaultQuality: z.string().min(1),
  audioTracks: z.array(videoMediaTrackSchema).optional(),
  subtitleTracks: z.array(videoMediaTrackSchema).optional(),
});
export type VideoQualitiesInput = z.infer<typeof videoQualitiesInputSchema>;
export type VideoQualities = z.infer<typeof videoQualitiesSchema>;

const videoQualitiesContract = oc
  .route({ method: "GET", path: "/sessions/{sessionId}/video/qualities" })
  .input(videoQualitiesInputSchema)
  .output(videoQualitiesSchema);

const createSessionContract = oc
  .route({ method: "POST", path: "/sessions" })
  .input(createSessionInputSchema)
  .output(jobSchema);

const getSessionContract = oc
  .route({ method: "GET", path: "/sessions/{id}" })
  .input(z.object({ id: z.uuid() }))
  .output(sessionSchema);

const listJobsContract = oc
  .route({ method: "GET", path: "/session-jobs" })
  .output(z.object({ items: z.array(jobSchema) }));

const listSessionsContract = oc
  .route({ method: "GET", path: "/sessions" })
  .output(z.object({ items: z.array(sessionSchema) }));

const enqueueSessionsContract = oc
  .route({ method: "POST", path: "/session-jobs/batch" })
  .input(enqueueSessionsInputSchema)
  .output(z.object({ items: z.array(jobSchema) }));

const jobControlInputSchema = z.object({ id: z.uuid() });
export const supplyVolumesInputSchema = jobControlInputSchema.extend({
  urls: z.array(publicHttpUrlSchema).min(1).max(50),
});
const supplyVolumesContract = oc
  .route({ method: "POST", path: "/session-jobs/{id}/volumes" })
  .input(supplyVolumesInputSchema)
  .output(jobSchema);
export const archivePasswordSchema = z
  .string()
  .min(1)
  .max(1024)
  .regex(/^[^\r\n\0]+$/, "Use a single-line password.");
const selectTorrentFilesInputSchema = jobControlInputSchema.extend({
  fileIds: z
    .array(z.string().min(1))
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length, "File IDs must be unique."),
});
const selectTorrentFilesContract = oc
  .route({ method: "POST", path: "/session-jobs/{id}/files" })
  .input(selectTorrentFilesInputSchema)
  .output(jobSchema);
const setTorrentFilePriorityContract = oc
  .route({
    method: "PATCH",
    path: "/session-jobs/{id}/files/{fileId}/priority",
  })
  .input(
    jobControlInputSchema.extend({
      fileId: z.string().min(1),
      priority: z.enum(["low", "normal", "high"]),
    }),
  )
  .output(jobSchema);
const cancelJobContract = oc
  .route({ method: "POST", path: "/session-jobs/{id}/cancel" })
  .input(jobControlInputSchema)
  .output(jobSchema);
const confirmJobContract = oc
  .route({ method: "POST", path: "/session-jobs/{id}/confirm" })
  .input(jobControlInputSchema)
  .output(jobSchema);
const retryJobContract = oc
  .route({ method: "POST", path: "/session-jobs/{id}/retry" })
  .input(
    jobControlInputSchema.extend({ expectedFailureAt: z.number().int().nonnegative().optional() }),
  )
  .output(jobSchema);
const transferContract = oc.errors({
  ALREADY_FINISHED: { status: 409, message: "Download already finished." },
  INELIGIBLE: { status: 409, message: "Download is no longer eligible." },
});
const pauseJobContract = transferContract
  .route({ method: "POST", path: "/session-jobs/{id}/pause" })
  .input(jobControlInputSchema)
  .output(jobSchema);
const resumeJobContract = transferContract
  .route({ method: "POST", path: "/session-jobs/{id}/resume" })
  .input(jobControlInputSchema)
  .output(jobSchema);
const removeJobContract = oc
  .route({ method: "DELETE", path: "/session-jobs/{id}" })
  .input(jobControlInputSchema)
  .output(z.void());
// Reordering sends the entire queue, which can contain many separate enqueue batches.
export const queueConflictMessage = "The download queue changed. Try moving the download again.";
const reorderJobsContract = oc
  .errors({ CONFLICT: { status: 409, message: queueConflictMessage } })
  .route({ method: "POST", path: "/session-jobs/reorder" })
  .input(z.object({ jobIds: z.array(z.uuid()).min(1) }))
  .output(z.array(jobSchema));
const schedulerSettingsSchema = z.object({
  activeCount: z.number().int().nonnegative(),
  maxConcurrent: z.number().int().min(1).max(8),
});
const getSchedulerContract = oc
  .route({ method: "GET", path: "/scheduler" })
  .output(schedulerSettingsSchema);
const updateSchedulerContract = oc
  .route({ method: "PATCH", path: "/scheduler" })
  .input(schedulerSettingsSchema.pick({ maxConcurrent: true }))
  .output(schedulerSettingsSchema);
const torrentLimitsSchema = z.object({
  downloadBytesPerSec: z.number().int().min(0).max(1_073_741_824),
  uploadBytesPerSec: z.number().int().min(0).max(1_073_741_824),
});
const getTorrentLimitsContract = oc
  .route({ method: "GET", path: "/torrent-limits" })
  .output(torrentLimitsSchema);
const updateTorrentLimitsContract = oc
  .route({ method: "PATCH", path: "/torrent-limits" })
  .input(torrentLimitsSchema)
  .output(torrentLimitsSchema);
const removeSessionContract = oc
  .route({ method: "DELETE", path: "/sessions/{id}" })
  .input(z.object({ id: z.uuid() }))
  .output(z.void());

export const libraryPolicySchema = z.object({
  name: z.string().trim().min(1).max(120),
  pinned: z.boolean(),
  expiresAt: z.number().int().positive().max(8640000000000000).nullable(),
  expire: z.enum(["both", "original", "extracted"]),
});
export type LibraryPolicy = z.infer<typeof libraryPolicySchema>;
const sessionStorageSchema = z.object({
  disk: diskPlanningSchema.optional(),
  library: libraryPolicySchema.optional(),
  originalExpired: z.boolean().optional(),
  passwordProtected: z.boolean().optional(),
  extractedBytes: z.number().nonnegative().optional(),
  originalsBytes: z.number().nonnegative(),
  previewsBytes: z.number().nonnegative(),
  transcodesBytes: z.number().nonnegative(),
  retained: z.boolean(),
  pinned: z.boolean(),
});
export type SessionStorage = z.infer<typeof sessionStorageSchema>;
const storageInputSchema = z.object({ id: z.uuid() });
const storageContract = {
  save: oc
    .input(
      storageInputSchema.extend({
        policy: libraryPolicySchema,
        expected: libraryPolicySchema.optional(),
      }),
    )
    .output(z.void()),
  get: oc.input(storageInputSchema).output(sessionStorageSchema),
  clear: oc.input(storageInputSchema).output(z.void()),
  pin: oc.input(storageInputSchema.extend({ pinned: z.boolean() })).output(z.void()),
};

const archiveSelectionFields = {
  fingerprint: zipSelectionSchema.shape.fingerprint,
  fileIds: z
    .array(z.string().min(1))
    .min(1)
    .max(10_000)
    .refine((ids) => new Set(ids).size === ids.length, "File IDs must be unique."),
};

export const pageDiscoverySchema = z.object({
  sourcePage: publicHttpUrlSchema,
  truncated: z.boolean(),
  items: z
    .array(
      z.object({
        url: publicHttpUrlSchema,
        name: z.string().min(1).max(300),
        type: z.string().min(1).max(100),
        kind: z.enum(["file", "page"]),
        confidence: z.enum(["high", "low"]),
        sizeBytes: z.number().int().nonnegative().nullable(),
        sourcePage: publicHttpUrlSchema,
      }),
    )
    .max(500),
});
export type PageDiscovery = z.infer<typeof pageDiscoverySchema>;
export const DISCOVERY_SIZE_BATCH_LIMIT = 20;
export const discoveredFileSizesSchema = z.object({
  items: z
    .array(
      z.object({
        url: publicHttpUrlSchema,
        sizeBytes: z.number().int().nonnegative().nullable(),
      }),
    )
    .max(DISCOVERY_SIZE_BATCH_LIMIT),
  incomplete: z.boolean(),
});
export type DiscoveredFileSizes = z.infer<typeof discoveredFileSizesSchema>;

export const pageCrawlSchema = pageDiscoverySchema.extend({
  pagesInspected: z.number().int().min(1).max(6),
  stopReason: z.enum(["complete", "budget", "rate-limited"]),
});
export type PageCrawl = z.infer<typeof pageCrawlSchema>;

export const serverContract = {
  discovery: {
    inspect: oc.input(z.object({ url: publicHttpUrlSchema })).output(pageDiscoverySchema),
    sizes: oc
      .input(
        z.object({
          urls: z.array(publicHttpUrlSchema).min(1).max(DISCOVERY_SIZE_BATCH_LIMIT),
        }),
      )
      .output(discoveredFileSizesSchema),
    crawl: oc
      .input(
        z.object({ url: publicHttpUrlSchema, maxDepth: z.union([z.literal(1), z.literal(2)]) }),
      )
      .output(pageCrawlSchema),
  },
  nestedArchives: {
    inspect: oc
      .input(
        z.object({
          id: z.uuid(),
          path: safeRelativePathSchema,
          password: archivePasswordSchema.optional(),
        }),
      )
      .output(archiveManifestSchema),
    open: oc
      .input(
        z.object({
          id: z.uuid(),
          path: safeRelativePathSchema,
          ...archiveSelectionFields,
          password: archivePasswordSchema.optional(),
        }),
      )
      .output(z.object({ id: z.uuid() })),
    cancel: oc.input(z.object({ id: z.uuid(), path: safeRelativePathSchema })).output(z.void()),
  },
  archives: {
    get: oc.input(jobControlInputSchema).output(archiveManifestSchema),
    select: oc.input(jobControlInputSchema.extend(archiveSelectionFields)).output(jobSchema),
  },
  storage: storageContract,
  video: { qualities: videoQualitiesContract },
  sessions: {
    create: createSessionContract,
    get: getSessionContract,
    list: listSessionsContract,
    remove: removeSessionContract,
  },
  jobs: {
    volumes: supplyVolumesContract,
    password: oc
      .route({ method: "POST", path: "/session-jobs/{id}/password" })
      .input(jobControlInputSchema.extend({ password: archivePasswordSchema }))
      .output(jobSchema),
    list: listJobsContract,
    enqueue: enqueueSessionsContract,
    cancel: cancelJobContract,
    confirm: confirmJobContract,
    selectFiles: selectTorrentFilesContract,
    setFilePriority: setTorrentFilePriorityContract,
    retry: retryJobContract,
    pause: pauseJobContract,
    resume: resumeJobContract,
    remove: removeJobContract,
    reorder: reorderJobsContract,
  },
  scheduler: {
    get: getSchedulerContract,
    update: updateSchedulerContract,
  },
  torrentLimits: {
    get: getTorrentLimitsContract,
    update: updateTorrentLimitsContract,
  },
};

export type CreateSessionInput = z.infer<typeof createSessionInputSchema>;
export type EnqueueSessionsInput = z.infer<typeof enqueueSessionsInputSchema>;
export type Job = z.infer<typeof jobSchema>;
export type SessionSummary = z.infer<typeof sessionSchema>;
export type SchedulerSettings = z.infer<typeof schedulerSettingsSchema>;
export type TorrentLimits = z.infer<typeof torrentLimitsSchema>;

export const videoStoryboardSchema = z
  .object({
    intervalSeconds: z.number().positive(),
    width: z.int().positive(),
    height: z.int().positive(),
    columns: z.int().positive(),
    rows: z.int().positive(),
    frames: z
      .array(
        z.object({
          time: z.number().nonnegative(),
          sheet: z.int().min(0).max(9),
          x: z.int().nonnegative(),
          y: z.int().nonnegative(),
        }),
      )
      .min(1)
      .max(240),
  })
  .refine(({ frames, width, height, columns, rows }) =>
    frames.every(({ x, y }) => x <= width * (columns - 1) && y <= height * (rows - 1)),
  );

export type VideoStoryboard = z.infer<typeof videoStoryboardSchema>;
