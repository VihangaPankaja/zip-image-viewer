# Bombadil browser properties

Run this optional suite locally alongside [Playwright](testing.md) or use the
[Bombadil advisory workflow](../../.github/workflows/bombadil.yml).
The project pins the [Bombadil CLI and specification API](https://github.com/antithesishq/bombadil/blob/v0.9.0/docs/manual/src/02-getting-started.md)
in the development dependencies and lockfile.

## Run

Use Linux x64, Linux arm64 or Apple Silicon macOS. On Windows, use a separate
checkout inside WSL with Linux dependencies. Follow the [project setup](../../README.md#get-started)
and run from the repository root.

```sh
vp install --frozen-lockfile
vp exec playwright install chromium
vpr test:bombadil
```

Use `CHROME` to override the Playwright Chromium executable with a compatible
local browser. The native Windows CLI is unsupported.

[`bombadilConfig` in the project configuration](../../vite.config.ts) sets the loopback port,
viewport, exploration time and required coverage. Leave the port free. The
[runner](../../tests/bombadil/run.mjs) starts its own Vite client without the app
proxy or environment files. Each run uses a fresh browser and resets the
[in-memory fixtures](../../tests/bombadil/fixture.js). The fixtures intercept RPC
and reject unknown requests. Example URLs are data only. No Express server,
saved sessions, real transfers or extraction are involved.

## Advisory runs

The workflow runs on Mondays at 04:37 UTC. To start it manually, select
**Actions → Bombadil advisory → Run workflow**. It has a 15-minute job limit
and runs independently of required pull request checks.

The job explores once and replays the resulting nonempty trace once, even
after an exploration failure. The run summary records each outcome and elapsed
time. A replay passes when the runner exits successfully with all required
coverage. This does not prove identical action timing. Track successful
replays of passing explorations separately from failures that reproduce the
same property and action. Count unavailable traces separately.

Either failure or an unavailable replay marks the advisory run failed. Download
the seven-day failure artifact for the commit, browser version and available
logs and traces. Use the trace under `exploration/` as the replay input.
The `bombadil/` directory contains replay output. Treat screenshots and state
in traces as sensitive and review them before sharing.

## What the suite checks

The [specification](../../tests/bombadil/properties.js) offers visible controls
as native browser clicks. A custom action replaces the page URL in one edit.
Bombadil chooses the next action from the current state. The generator prioritizes
unvisited scenarios before opening up repeated navigation and discovery edits.
After RPC actions the browser waits up to five seconds for the corresponding
UI state, such as the candidate list or retry report. The time budget bounds the number of actions, which varies by machine. The
process timeout allows one extra minute. On timeout or interruption, the
runner uses the system `ps` command to find and stop the process groups
started for this run, including during replay. Missing required coverage fails a run
even if no property failed.

- Exactly one selected workspace tab controls the visible panel.
- The ZIP count and submit button agree with checked files. Extraction must
  send exactly those IDs for the reviewed job and fingerprint.
- Changing an inspected URL invalidates old candidates. Enqueue must match
  the checked links from the current inspection. Duplicate or unrequested
  submissions fail the request checks.
- Only the failed job can be retried. After the first rejection, Downloads
  must show the expected file-specific error and an enabled retry button
  together. A successful retry must then produce the success report.
- Uncaught exceptions, unhandled rejections and unexpected RPC calls fail the run.

See the [specification language](https://github.com/antithesishq/bombadil/blob/v0.9.0/docs/manual/src/03-specification-language.md)
for action templates, extractors and temporal properties.

## Investigate and replay

Each run prints a directory under ignored `test-results/bombadil/`. Keep
`run.log`, `trace.bin`, the commit and Chromium version together. The trace
contains actions, states and screenshots. The CLI uses trace replay and
exposes no numeric seed option.

```sh
trace=test-results/bombadil/run-XXXXXX/trace.bin
vp exec bombadil trace "$trace" --json
vpr test:bombadil "$trace"
```

Use the original run directory in place of the example. Replay writes a fresh
trace. Timing or layout changes can cause divergence. Compare the first failing
property and action in both logs. Check the fixture against the shared contracts
before attributing a failure to the app. Reduce a confirmed sequence to a
focused case under `tests/e2e/` with local route fixtures. Assert the visible
state and submitted request, verify failure before the fix and rerun after it.
Share only sanitized steps and evidence.
