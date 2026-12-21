# Architecture and source map

The React client sends validated requests to an Express server. Downloads,
extraction and media preparation run in the background while users browse ready
sessions. HTTP downloads and torrents keep metadata and payloads across restarts. See [storage](../guides/storage.md) for lifecycle rules.

## Request flow

```mermaid
flowchart LR
  UI[React workspace] --> Contract[Shared contracts]
  Contract --> RPC[RPC and HTTP handlers]
  RPC --> App[Application workflows]
  App --> Domain[Domain models]
  App --> IO[Files, downloads and media processes]
  UI --> Media[HTTP media routes]
  Media --> IO
```

### What the contract checks

**At compile time**, the [RPC client](../../client/src/services/orpcClient.ts)
derives its call signatures from `ContractRouterClient<typeof serverContract>`.
The [server router](../../server/rpc/serverRouter.ts) implements the same
[shared contract](../../shared/contracts.ts). For `jobs.reorder`, TypeScript
checks that `jobIds` is a string array. The Zod input schema checks at runtime
that the array is nonempty and each string is a UUID.

Keep schemas and transport types in `shared/`. Use `import type` for types
and import runtime schemas directly from shared modules. Importing the server
router into client code can pull Node.js dependencies into the browser bundle.

**At runtime**, treat external data as `unknown` until validation succeeds.
The RPC link uses the shared contract to validate responses before they reach
TanStack Query. HTTP session trees, polling responses and WebSocket job updates
also pass through shared schemas. SSE progress carries the same job data as polling. For example, the
[local import workflow](../../server/application/jobs/localImports.ts) calls
`localImportInputSchema.safeParse` on request metadata. The
[upload client](../../client/src/services/localImports.ts) checks the job
response with `jobSchema.parse`. The file itself travels as raw bytes.

**In a real browser**, the [PDF preview test](../../tests/e2e/pdf-preview.spec.ts)
selects a local ZIP, reviews and extracts its contents, opens the session and
checks a pixel on the rendered PDF canvas. This verifies that the pieces work
together for that flow. Test malformed payloads separately at the boundary
that receives them. See [browser checks](testing.md#browser-checks).

## Client

| Path under `client/src/`                       | Responsibility                                                  |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `pages/`                                       | App composition.                                                |
| `features/workspace/`                          | Queue state, layout, sessions and dialogs.                      |
| `features/player/`                             | Audio queues, video quality, seeking and HLS playback.          |
| `components/Workspace/`, `components/Preview/` | Workspace and media views.                                      |
| `hooks/`                                       | Selection, keyboard behavior, caching and playback controllers. |
| `services/`                                    | Validated HTTP and typed RPC clients.                           |
| `styles/`                                      | Theme tokens and shared styles. `styles.css` imports them.      |

TanStack Query owns server state. The file tree renders a window of rows for
large collections. Resizable panels compose the desktop workspace.

`workspaceLocation.ts` validates the address fragment through shared contracts.
History records session, file and nested-parent transitions; edits to search,
media filters and sort replace the current entry. Downloads preserves the
current preview, and parent breadcrumbs restore its selected archive and filters.
Early torrent previews record their job and file identity. Route restoration
only reads existing content and never enqueues downloads. Page-link discovery
lives in Add downloads and submits reviewed URLs through the existing queue.
A future separate discovery workspace must preserve its return location when
opening a preview, using the same history boundary.

## Server

| Path under `server/`                | Responsibility                                        |
| ----------------------------------- | ----------------------------------------------------- |
| `index.ts`, `runtimeComposition.ts` | Process entry and dependency wiring.                  |
| `bootstrap/`                        | Express setup, startup restoration and shutdown.      |
| `domain/`                           | Job, session, file-tree and error models.             |
| `application/`                      | Download, torrent, extraction and session workflows.  |
| `handlers/`, `rpc/`                 | HTTP media routes and RPC adapters.                   |
| `infrastructure/`                   | File, archive, network and media operations.          |
| `media/`                            | Rendition, playlist and process-limiting helpers.     |
| `repositories/`                     | In-memory state and SQLite retained-download storage. |
| `services/`, `realtime/`            | Segmented transfers and progress delivery.            |
| `tui/`                              | Interactive terminal dashboard.                       |

Archive password retries use a separate in-memory job map and pass the secret to
7zip through stdin for one attempt. They reuse retained HTTP sources or complete
torrent files. Public job serialization and SQLite snapshots contain only the
password-protected flag. Nested inspection and extraction receive independent
transient passwords.

Numbered archive parts share a source identity in `shared/archiveVolumes.ts`.
HTTP multipart jobs retain independent verified transfer checkpoints per URL.
Archive preflight checks volume gaps, source ownership and portable path
collisions before publishing staged output. Nested fingerprints include every
volume so changing a sibling invalidates the cached manifest.

Selection export planning expands only indexed session entries and checks torrent
availability and export budgets. Infrastructure adapters inspect source ownership
and file identity, then stream ZIP64 Store with backpressure. Exports share the
session's abortable operations so deletion drains active readers before cleanup.

Local import handlers accept validated metadata and a raw streamed body.
`application/jobs/localImports.ts` owns stable import IDs, transfer admission and
queue transitions. `infrastructure/downloads/localUpload.ts` checks source
ownership, reserves disk, hashes bounded streams and removes partial files.
Completed local sources enter the existing inspection and staged extraction
workflow. Browser File handles stay outside Query caches, and XMLHttpRequest
sends the Blob directly while reporting upload progress.

Domain code has no HTTP or filesystem dependencies. Application workflows use
typed dependencies; adapters handle I/O. Fallow checks these import boundaries.

## Media and storage

Direct playback serves the original file. Remuxing changes its container;
transcoding creates HLS renditions. Long videos use eight-second windows with
four-second segments. Requests for the same window share work, and obsolete
requests release their consumers without stopping other viewers.

Media work shares a bounded process pool. Retained videos prepare in the
background while interactive requests receive priority. Generated media has a
cross-session cache budget; cleanup protects active readers and drains jobs.
File routes validate paths against their owning session, including real paths.

## Tests and delivery

`tests/` contains unit, component, integration, UI, E2E and benchmark
suites plus fixtures, with client/server paths mirrored inside each suite. The [testing guide](testing.md)
lists commands. Production output is `dist/` for the client and `build/` for
server and shared modules. Neither output belongs in Git.
