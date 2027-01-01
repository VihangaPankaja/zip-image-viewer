# Downloads and archives

Use **Filter downloads** to show active, paused, ready or cancelled transfers.
**Needs attention** includes errors and items waiting for confirmation, files,
passwords or missing volumes. Filtered rows keep their position in the full queue.

## Add a download

1. Open **Add downloads** and paste public HTTP links or magnets, one per line.
2. Leave the input to review the entries and adjust per-download settings.
3. Choose **Add to queue**.

A batch accepts up to 50 entries. The queue shows progress, speed, retries and
available actions. Use the arrows or drag a row to change priority. Confirm a
large download when prompted. Failed downloads offer **Retry**.

**Pause all** shows how many active transfers can pause across all filters.
Jobs already waiting in the queue can still start. To resume several paused
downloads, check **Select** on each row and choose **Resume selected**.
The count includes selections hidden by the current filter. Downloads resume
in queue priority order and keep their verified data and file selections.
The result counts finished and ineligible jobs separately. Failed requests
show the affected names, and failed resumes stay selected while still eligible.

Use **Retry failed HTTP downloads** to requeue eligible HTTP failures across the
current Downloads queue. The button shows the eligible count. Cancelled
downloads, torrents and local imports are excluded. If a retry request is
rejected, Downloads names that file and continues with the other eligible items.

Settings controls simultaneous downloads and HTTP threading. At most two HTTP
jobs with the same original source hostname can run at once. If more jobs are
waiting for that hostname, jobs from other sources can take available slots.
This limits jobs, not individual HTTP connections or redirect destinations.
Torrent bandwidth limits apply across active torrents; HTTP thread settings do
not affect peers.

To reuse a URL list, choose **Import URL list**, then **Review imported URLs**.
The file stays in your browser. Use plain UTF-8 text with one public download
or magnet link per line. Review keeps existing drafts and reports skipped
duplicate URLs. Nothing starts until you choose **Add to queue**. From page
discovery, choose **Export URL list** to save selected links in this format.
The exported list preserves complete URLs, including query strings. Signed links
may contain private access tokens. Keep this unredacted local file private.

## Find downloads on a page

In **Add downloads**, choose **From a page**, paste a public page URL and choose
**Inspect page**. Review names, file types, source page and confidence, then select
up to 50 files and choose **Add selected**. Nothing is queued while inspecting.
**Direct links** returns to the ordinary URL composer.

Filter the results by filename or detected file type. **Select all matching**
includes every matching file candidate from the inspection, even on other result
pages, as long as the selection stays within 50. Unconfirmed page links are never
selected. Files you selected before changing the filters remain selected; the
results show how many are hidden. **Clear selection** clears the entire batch.

Under **File size options**, choose **Check up to 20 sizes** to ask the server
for size estimates for more matches. A check sends HEAD requests without
downloading files or following redirects. Sizes remain unknown if a host
doesn't provide a usable size. Set a minimum or maximum in MiB. Files with
unknown sizes stay visible by default. Clear **Include unknown sizes** to
limit the results to files with estimates in that range.

Inspection reads one HTML page, follows up to five public redirects, and resolves
relative links using the page's first base URL. This is the default single-page mode.
Duplicate links share one row, and different query strings stay distinct.
Download attributes and MIME hints can identify extensionless files. Types and
confidence are hints about the destination.
Unconfirmed page links are shown separately from selectable file candidates.

Each inspection has a 10-second and 2 MiB decoded HTML limit. At most two pages
can be inspected at once. Results contain at most 500 distinct public links,
with a notice when more were found. Cancel inspection or close the dialog to
stop waiting. Malformed HTML uses ordinary browser parsing recovery; broken
links are ignored. Single-page inspection does not run scripts, sign in, fetch
linked files or follow linked pages.

Text decoding uses the byte-order mark first, then the HTTP charset, then HTML
encoding declarations in the first 1024 bytes. Undeclared pages default to UTF-8.

To inspect multiple pages, set **Follow same-site links** to one or two levels.
The app groups linked file candidates by the page where they were first found.
It stays on the starting site, respects its robots policy, and stops at limits
on time, pages and requests. You can review any partial results without
downloading them. Nothing is queued until you choose **Add selected**.

HTTP downloads probe a single byte when an origin does not support HEAD. They
validate ranged responses before reusing retained bytes. If ranges, encoding or
source identity change, they discard the partial transfer and restart with one
fresh stream. A fresh GET establishes its own size and validators.

Transient failures use exponential delay with jitter, capped at 30 seconds per
wait and two minutes of waiting per run. HTTP retries stop at the configured
count, with an eight-attempt ceiling including the first request, even for older
unlimited settings. This permits at most seven retries. A valid
Retry-After controls the wait; a value beyond either wait limit stops automatic
retry. Cancel interrupts probing, streaming and retry waits.

Authorization failures, missing files and detected login or error pages stop
without automatic retry. For an expired or private link, add a fresh public
download link. Ordinary HTML documents remain supported.

## Select torrent files

Review the torrent's file list before starting the transfer. Search or filter
by media type, then select the files you want. Folder selection includes matching
files across pages. Hidden selections remain selected.

Use **View files** to check available, downloading and skipped files. File
priority controls which selected files peers supply first. **Download skipped
files** adds files without discarding the existing download.

For early video playback and its limits, see [media playback](playback.md).

## Browse an archive

ZIP downloads pause at **Review ZIP contents** after their source finishes
downloading. Inspect the file list, search by path, and choose files or folders.
Folder choices include matching files across pages. **Select all** and **Select
none** include files hidden by search. Nothing is extracted until you choose
**Extract selected files**.

The dialog separates retained source bytes, compressed and expanded contents,
and free space needed for a staged extraction. The source already occupies disk;
staging needs space for the complete selected output plus the safety margin.
Existing extracted files remain available while a new selection is prepared.

During extraction, Downloads separates indexing and checking from streamed
output. It shows verified files against the selected total, expanded bytes and
the current path. Gzip expanded totals stay unknown when the archive listing
cannot provide a reliable size. Network speed and ETA give way to extraction
details. Progress stays below 100% until checked output is published.

**Cancel** stops extraction and removes its staging files before **Retry** becomes
available. Cancellation survives a restart during cleanup. ZIP and other archive
formats publish staged output together; incomplete output is never a ready library.

Use **Extract more** in Downloads to add skipped ZIP files. The server reuses the
verified source and keeps earlier selections. Selection survives restart.
Cancellation, corrupt entries or insufficient storage leave the last published
selection intact; **Retry** retries the pending selection. Deleting the download
removes its source and extracted files together.

Other supported archives still extract in full after download. Solid 7z/RAR
archives may require reading data before the desired entry. Open the completed session in **Explore**, search by filename or
path, and filter by media type. Matching folders keep their surrounding path
visible. Arrow keys move through files; selecting a file opens its preview.

Choose **Compact** or **Comfortable** row density beside the media filter. Touch
targets stay at least 44px in either mode. Long names truncate to one line; hover
for the full path or select a file to read its path in **File details**. File-type
badges appear on hover, keyboard focus or selection, and stay visible on touch.

Drag the desktop sidebar separator, or focus it and use arrow keys, Home or End,
to resize between 260px and 480px. On smaller screens, **Files** opens the
scrollable file drawer. Selecting a file, **Close files** or Escape returns to
**Preview**. **Back to files** reopens it with its filters and selection intact.
The image slideshow supports previous and next controls and keyboard navigation.

When a torrent contains archives, the first selected archive keeps its extracted
paths when you add more files. Added sibling files appear under **Torrent files**.

See [storage and retention](storage.md) before closing or deleting a session.

## Password-protected archives

For supported formats and multipart recovery, see [archive formats and volumes](archives.md).

Encrypted ZIP and 7z archives, including 7z with encrypted filenames, pause at
**Enter password**. ZIP files keep the same contents-selection step first.
Enter the password and choose **Unlock archive**. A rejected password returns to
entry; the server retries against the downloaded source without another transfer.
This also works for archives downloaded in torrents.

Passwords are used for one attempt and cleared from the field on submission.
They are sent in POST bodies and an anonymous pipe to 7zip, never command-line
arguments, environment variables or files. They are not saved in jobs, logs,
events, URLs, browser storage or exports. A server restart asks again before
reopening an encrypted library. Use HTTPS when accessing the app over a network.

For nested archives, enter the password to inspect the contents, then enter it
again to open the selected files. Closing the dialog cancels pending work.
Cancelling extraction removes its partial output. Existing published files and
the source remain available under the normal retained-download rules.

Definite corruption produces a download-recovery error. Some encrypted formats
report the same failure for a wrong password and damaged ciphertext. In that
case the message explains both possibilities and lets you try another password.
If the password is known to be correct, obtain a new source.

## Open an archive inside an archive

Select an extracted archive in Explore and choose **Open archive**. Inspect its
file list, search and select files or folders, then choose **Open selected files**.
Files left unchecked stay compressed. Folder choices include matching files
across pages; **Select all** and **Select none** also include hidden files.
Solid 7z/RAR sources may need to read preceding data to reach a selected entry.

The archive breadcrumbs return to the selected archive file in its parent,
including that parent's filters. Open the same archive again to add files.
Previously extracted files remain available, and reopening an unchanged
selection reuses its existing output.

Nested archives share their parent's limits: 10 GiB of expanded output, 10,000
indexed entries including implied folders, eight nested levels and five minutes
of archive processing. Extraction also checks free disk space and keeps a
64 MiB safety margin. Unsafe paths, links and changed sources are
rejected. Closing the review cancels pending inspection or extraction.

Child contents belong to their parent session. Deleting the parent removes
its nested indexes and files too. **Extract more** on the root archive clears
its nested indexes and child sessions before preparing the replacement selection;
reopen nested archives from that root afterward. A server restart expires child session IDs;
use the parent breadcrumb to reopen the archive from the retained source.

## Return to a preview

Browser Back and Forward restore the selected session, file, sort order and
explorer filters. The address can also restore an available session after a
reload. It contains session IDs, paths and filters, so share it only when you
intend to share those names. Opening an address never adds a download.

Press **F6** or **Shift+F6** to move between visible workspace regions. Tab and
Shift+Tab move through controls. Use Left and Right to switch workspace tabs.
Press **A** to add downloads or **/** to search the open archive. Down Arrow
moves from search into the file tree. Press **?** for **Help and shortcuts**.
These character commands stay out of text fields and dialogs. Escape closes a
dialog and returns focus to its opener. Failed previews offer a retry, and
**Download original** saves the selected file without preview conversion.

Settings separates server transfer limits from browser defaults. **Reset browser
preferences** resets appearance, download defaults, shortcuts and explorer
preferences. It preserves downloaded files, playback positions and server limits.
