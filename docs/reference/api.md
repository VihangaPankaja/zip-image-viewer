# API

The client uses oRPC for queue, archive, torrent, settings, storage and video-quality
operations. `shared/contracts.ts` defines validated inputs, results and errors;
`server/rpc/serverRouter.ts` implements them. Use these definitions when adding
client calls rather than duplicating request types.

RPC requests use `/rpc`. Raw files and media use HTTP routes so browsers can
request byte ranges, playlists and segments.

## Local file import

`POST /api/local-imports` accepts `{ id, name, size }` through
`localImportInputSchema`. The caller generates a UUID and supplies a portable
basename and exact byte count. It returns the job with `sourceKind: "local"` and
`localFile: { name, size, complete }`. Repeating matching metadata reuses that job;
reusing its ID for another name or size returns 409. Local identifiers cannot be
submitted through the URL download API.

`PUT /api/local-imports/:id/content` streams the raw file using
`Content-Type: application/octet-stream`, without content encoding. The server
reserves storage, enforces declared and actual size, hashes the source and queues
existing inspection/extraction work only after publication. Repeating a completed
upload returns its job without creating another session or scheduling extraction
again. Concurrent writers for one ID return 409; excess active uploads return 429;
insufficient storage returns 507. Errors return `{ error: string }`.

Cancel with `jobs.cancel({ id })`. Upload progress uses the `uploading` status and
phase; extraction retains its independent progress fields. Incomplete imports
must be uploaded again, while completed ones use the usual extraction Retry and
ZIP selection RPCs. Source paths and SHA-256 checkpoints stay private. See
[local import limits](../guides/archives.md#import-files-from-your-device).

## Page link discovery

`discovery.inspect({ url })` reads one public HTML page and returns its resolved
`sourcePage`, `items` and a `truncated` flag. Each item has its URL, name, type,
file/page classification, confidence, source page and nullable size. The client
submits reviewed file URLs through the existing `jobs.enqueue` contract.
Inspection never creates jobs. Initial URLs, redirects and socket DNS results
must use public addresses. The bounded request follows the caller's abort signal;
see [page inspection limits](../guides/downloads.md#find-downloads-on-a-page).

`discovery.crawl({ url, maxDepth })` is an opt-in API for following HTML links
one or two levels deep. It visits only the original URL's origin (including
redirects), checks that origin's robots policy, and stops at rate limiting.
It never intentionally requests recognized file links or queues downloads.
It reports deduplicated file candidates with the first source page where each
was found, the number of pages inspected, whether results are incomplete and a
stop reason. In **Add downloads → From a page**, set **Follow same-site links**
to opt in. Results are grouped by source, and only **Add selected** queues files.

One crawl runs at a time and does not share its slot with ordinary inspections.
It is capped at six successfully inspected HTML pages, ten requests including
robots and redirects, three redirects per link, ten seconds, 500 file results,
2 MiB per page and 4 MiB total decoded response bytes. Requests are sequential
and start at least 200 ms apart, or longer if robots specifies `Crawl-delay`.
A missing robots file (404 or 410) permits crawling; a robots response that
cannot be read safely blocks it. Policies with over 256 relevant rules or an
overlong rule are rejected rather than partially applied. Cancellation stops
pending work.

## ZIP selection

`archives.get({ id })` returns the retained job's validated ZIP manifest, stable
entry IDs, compressed/expanded sizes and previously extracted entries.
`archives.select({ id, fingerprint, fileIds })` accepts file IDs from that current
manifest while the job awaits selection or is ready. It keeps previously
published files and queues extraction of the combined selection. Directory
choices expand to their matching file IDs in the client. See
[Downloads and archives](../guides/downloads.md#browse-an-archive) for the user flow.

## Selection export

`POST /api/sessions/:id/export/plan` accepts JSON `{ paths, confirmed? }` and returns
`{ entries, bytes, requiresConfirmation }`. Paths name indexed files, folders or
`.` for the complete session. `shared/contracts.ts` validates both request and
plan. Unavailable torrent files, unindexed sources, unsafe paths and portable
collisions are rejected; folder/file overlap is deduplicated.

`POST /api/sessions/:id/export` accepts that JSON body or one URL-encoded
`selection` field containing it. It returns a streamed `application/zip` attachment
named `selection.zip`, with `Cache-Control: no-store`. Large exports require
`confirmed: true`. The UI uses a native POST download instead of buffering a Blob.
These routes do not accept passwords or source URLs. Export slots, backpressure,
disconnect and session deletion bound work; see [export limits](../guides/archives.md#download-selected-files-and-folders).

## Archive passwords

`jobs.password({ id, password })` accepts a single-line password of 1-1024
characters only while the job is `awaiting_password`. It queues extraction from
the retained source and returns the public job without its password. Passwords
are transient and must be supplied again after a restart. See
[password-protected archives](../guides/downloads.md#password-protected-archives).

## Archive volumes

`jobs.enqueue` groups compatible numbered HTTP volume URLs into one job.
`jobs.volumes({ id, urls })` accepts 1-50 public HTTP(S) URLs only while that HTTP
job is `awaiting_volumes`. Filenames must match the existing set; supplied parts
replace URLs of the same name or add missing parts. It queues verification and
returns the public job, whose `volumes` field lists supplied and missing names.
Per-volume transfer checkpoints are private retained state. Torrent selection
expands to all matching numbered parts. See [multipart archives](../guides/archives.md#open-a-multipart-set).

## Nested archives

`nestedArchives.inspect({ id, path, password? })` inspects an archive file owned by a parent
session and returns its manifest without extracting it. `nestedArchives.open({
id, path, fingerprint, fileIds, password? })` extracts selected file IDs and returns the
child session ID. Existing child contents are kept when adding selections.
`nestedArchives.cancel({ id, path })` aborts and drains that archive's pending work.

Child sessions use the usual tree, file and media routes. They stay out of the
top-level session list and belong to the parent that owns their archive source.
Their IDs expire on server restart; reopening from a retained parent rebuilds
the child. Nested limits apply across the owning chain, rather than independently
at each level. See [nested archive browsing](../guides/downloads.md#open-an-archive-inside-an-archive).

## HTTP routes

| Route                                               | Purpose                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /health`                                       | Liveness, readiness and job/session counts.                       |
| `GET /api/session-jobs`                             | Queue snapshot.                                                   |
| `GET /api/session-jobs/:id`                         | One job's state.                                                  |
| `GET /api/session-jobs/:id/events`                  | Server-sent job events.                                           |
| `POST /api/session-jobs/:id/confirm`                | Confirm a large download.                                         |
| `GET /api/session-jobs/:id/video/info?fileId=...`   | Early torrent playback eligibility.                               |
| `GET /api/session-jobs/:id/video/stream?fileId=...` | Verified torrent video byte ranges.                               |
| `GET /api/sessions`                                 | Ready session summaries.                                          |
| `POST /api/sessions`                                | Single-download compatibility endpoint.                           |
| `GET /api/sessions/:id/tree`                        | Session file tree.                                                |
| `GET /api/sessions/:id/file?path=...`               | Original file, including byte ranges.                             |
| `DELETE /api/sessions/:id`                          | Close the viewer session. Retained and pinned files stay on disk. |
| `GET /api/sessions/:id/video/hls/master?path=...`   | Adaptive HLS master playlist.                                     |
| `GET /api/sessions/:id/video/hls/status?path=...`   | Media preparation status.                                         |
| `WS /ws/jobs?jobId=...`                             | Job progress updates.                                             |

Video handlers also serve playlists, initialization files, segments, thumbnails,
storyboard sheets and subtitles. See `server/handlers/videoHlsRoutes.ts` and
`server/handlers/video/` for query schemas and response behavior.

## Validation and streaming

Public URL checks apply to HTTP downloads and redirects. File paths must remain
inside their owning session, including after resolving links. The
[configuration reference](configuration.md#resource-limits) lists resource limits.

During HLS preparation, the app player sends `X-HLS-Preparation-Retry: 1` and
retries HTTP 425 responses. Clients without that header wait for output or
completion. Failed preparation returns HTTP 503. Disconnecting releases the
request's media consumer.

For startup readiness and network access, see [deployment](deployment.md#readiness-and-access).

Password-related RPC calls require POST bodies. Nested inspection and extraction
return `PASSWORD_REQUIRED` when entry or retry is needed; encrypted-data damage
can be indistinguishable from a wrong password. Do not put passwords in query
keys, cached mutations or URL parameters.
