---
name: pr-screenshots
description: Use when a ZIP Image Viewer PR changes visible UI, including backend changes that alter displayed content, states or interactions.
---

# PR screenshots

Screenshots are local review evidence attached directly to a PR.

1. Read the diff and trace its user-visible effects. Backend changes need
   screenshots when they affect displayed data, loading/error states, controls
   or playback. If nothing visible changes, skip capture and explain why in
   the PR validation section. CI, docs and tooling changes alone need no images.
2. Identify the affected areas and the states needed to show the change.
   Capture those areas only. Use dark mode with the default surface and accent.
   For color/theme changes, include every affected theme, dark surface and
   accent on those same areas. Do not generate a full-app gallery.
3. Run the app in the background with `vpr dev`. Use the available browser
   tools to exercise the actual flow and capture it. Reuse an existing E2E
   fixture if the state needs deterministic data; shared fixtures live in
   `tests/review/fixtures.ts`. Label simulated progress or fixture data.
   Capture desktop and a narrow layout when the affected UI supports both;
   add tablet or ultrawide only when the change affects those layouts.
4. Show the changed interaction and its result where relevant. For a video
   seek change, show loaded video, the seek thumbnail/time, and playback after
   seeking. Check relevant keyboard, pointer and touch behavior, clipping,
   long text, status visibility and error states. Inspect every image selected
   for the PR at readable size. Fix defects and recapture after changes.
5. Keep captures in an ignored directory such as `test-results/pr-screenshots/`.
   They must match the final reviewed code.
6. Use authenticated GitHub CLI for uploads. Check `gh pr edit --help` for
   `--attach` and update the CLI if it is missing. Browser sign-in is unnecessary.
   Check the saved PR description for existing images before uploading.
   To append images while preserving the description, repeat `--attach`
   with a quoted path and descriptive alt text after `#`.

   ```sh
   gh pr edit 123 --attach './test-results/pr-screenshots/desktop.png#Download retry at 1440px in dark mode' --attach './test-results/pr-screenshots/mobile.png#Download retry at 390px in dark mode'
   ```

   For captions and placement, put Markdown such as `![Download retry](./desktop.png)`
   in a body file alongside the image. Pass the complete description with
   `--body-file` and attach each referenced file with `--attach`. GitHub CLI
   replaces local references with uploaded URLs. The same flags work with
   `gh pr create`. Preserve unrelated text and remove obsolete upload notices.

7. Read back the saved description even if the command fails. Some uploads
   can succeed before a nonzero exit. Retry only missing images on the existing
   PR. Verify every selected image renders in the saved PR description with
   the correct area, state, viewport and theme before marking delivery complete.

If authenticated attachment upload is unavailable, report the blocker and the
local capture paths and keep UI delivery unfinished until the images are
embedded and verified. Do not claim local paths are embedded PR images. Do not
use release assets, tags, asset branches, committed media or CI artifacts as
an attachment fallback.

Do not add screenshot package scripts, CI capture jobs, gallery manifests,
contact-sheet archives or release publishers. Existing E2E failure evidence
and container playback diagnostics are separate verification artifacts and
remain useful; they do not require a PR screenshot gallery.
