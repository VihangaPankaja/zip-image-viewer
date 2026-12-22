# Storage and retention

## What stays on disk by default

| Download type | Retention                                                                      |
| ------------- | ------------------------------------------------------------------------------ |
| HTTP download | Kept across viewer close, expiry and server restarts until explicitly deleted. |
| Torrent       | Kept across viewer close, expiry and server restarts until explicitly deleted. |

Completed local imports follow the HTTP default. Open **Storage** to see the
space used by originals, extracted files (including standalone preview copies),
previews and thumbnails, and transcodes and remuxes. Totals count hardlinked
files once and exclude symbolic links.

## Manage a library

In **Explore**, open a ready HTTP download or local import and select **Storage**.
Changing **Library name** changes the name in Sessions and Downloads without
moving files. **Keep library indefinitely** is on by default. Turn it off to
choose a local date and time, then choose what to delete and save the schedule.

- **Entire library** removes the source, extracted files, generated media and queue entry.
- **Extracted files only** clears the published copy and generated media. Use
  **Retry** in Downloads to rebuild from the saved original.
- **Original only** leaves the published files available. You cannot extract
  more files afterwards. Encrypted archives require their source for password
  checks, so this option is unavailable for them.

**Pin library** suspends expiry and automatic cache eviction across restarts.
Unpinning reactivates any saved schedule, including an overdue one. Manual
deletion and cache clearing are still available. Save changes before closing.
The server checks libraries at startup and every five minutes. Scheduled removal
of previously extracted files also runs while an archive is locked. It defers
cleanup for active viewers, playback, archive operations and nested sessions.
Partial expiry runs once. Remaining files stay until you schedule another
expiry or delete them.

## Clear generated media

**Clear preview & transcode cache** removes generated files and keeps originals.
Previews regenerate when needed. Active media jobs and recently used HLS playback
can block clearing. Stop playback and wait before trying again.

The server also evicts idle generated media when it exceeds the configured
[cache budget](../reference/configuration.md). Active playback can temporarily
exceed that budget.

## Keep or delete a session

Downloads remain available after closing their viewer. Removing a retained item
from the queue deletes its session files as well.

**Delete session files** explains what will be removed before confirmation.
Deletion removes the retained download, its source, derived files and queue
entry. Pause or cancel an active transfer before deleting its files.

## Restart and backup

HTTP downloads and torrents store their metadata and payloads together under
`sessions/`. SQLite commits source metadata, download options, ownership,
confirmation and partial-file checkpoints together.

Completed local imports also retain their source and SHA-256 identity in
`sessions/`. Restart verifies those bytes and rebuilds the same session. Archive
passwords must be entered again. Incomplete uploads have no resumable byte
checkpoint; restart removes their partial payloads and asks you to choose the file
again. See [local import](archives.md#import-files-from-your-device) for limits and
retry behavior.

After restart, unfinished HTTP downloads return paused. Resume rechecks the
original and resolved URLs, size and a strong ETag or valid Last-Modified date
before sending If-Range requests. Weak or missing validators, changed identities
and damaged partial files cause a fresh download. Checkpoint hashes reject
corrupt prefixes; bytes written after the last checkpoint are discarded.

Interrupted segment assembly rebuilds from verified parts. A completed source
is retained while extraction runs, so extraction can restart without fetching
the source again. Ready HTTP sessions with originals rebuild their extracted files from the
verified source before the server becomes ready. Torrents verify existing pieces
before restoring their sessions. Pause and size-confirmation decisions survive
restart; confirmation is still required for an oversized unconfirmed download.
After original-only expiry the server verifies the stored file paths and hashes
before reopening the library. Restore a backup if verification fails.

ZIP contents wait for explicit file selection before extraction. The ZIP source,
chosen files and last published selection are retained together. **Extract more**
reuses that source. If adding files fails or is cancelled, restart restores the
previously published library independently of the pending request.

### Back up and restore retained sessions

1. Stop the server cleanly and wait for it to exit. Copy the entire `sessions/`
   directory, including the SQLite database and all session files. Metadata
   alone cannot restore the original bytes.
2. With the destination server stopped, restore the copy into an empty
   `sessions/` directory. Keep the directory structure intact and give the
   server read and write access. In Docker, mount it at
   [`/app/sessions`](../reference/deployment.md).
3. Start the server and wait for `/health` to report `ready: true`. Open a
   retained session and check a file before discarding the old copy.

## Reading disk estimates

ZIP selection estimates the space for the retained source, the expanded files
you keep or select, and the full shared media cache budget. The budget is a
server-wide allowance. Adding estimates from multiple ZIPs would count it
more than once. During extraction, staging needs space for the complete new
selection while the previous output remains available.

Session storage adds originals, extracted files and derived media. Reservations on the same volume are shown separately
because they can overlap files already written. The free space margin stays
unused. Network ETA covers only the transfer. Indexing, extraction and media
preparation take additional time.
