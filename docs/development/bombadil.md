# Local Bombadil pilot

Use this optional browser test alongside [Playwright](testing.md). It runs locally only.
There is no scheduled run or CI gate.

## Run

Start with the [project install](../../README.md#get-started). Use Linux or WSL with
Linux dependencies and a Linux Chromium executable. Set `CHROME` to its absolute
path if needed. Native Windows has no binary in the pinned release.

Install the matching [Bombadil release](https://github.com/antithesishq/bombadil/releases)
as `bombadil` on PATH. The [runner](../../tests/bombadil/run.mjs) checks the exact
version before starting. The executable supplies the specification imports, so
there is no separate npm install for Bombadil.

From the repository root, run `node tests/bombadil/run.mjs`. Keep loopback port
48175 free. Each invocation starts its own Vite client without the app proxy or
environment files. A fresh browser loads an in-memory ZIP manifest, a failed
HTTP job and two synthetic page listings. The fixture handles RPC in the browser,
rejects unknown requests and uses example URLs only as data. No Express server,
session directory, external downloads or real extraction are involved.
Rerun the command to reset the browser and fixtures.

Bombadil chooses among three actions at each step. The first three steps vary
the order of ZIP selection, retry and discovery. Later steps repeat discovery
with different candidate choices. The checks cover the active tab and panel,
checked files against counts and submitted IDs, a rejected retry followed by
navigation and a successful retry, and editing an inspected URL before submission.
The new inspection must enqueue exactly the chosen file from the new page.

After 12 steps the browser waits without further edits. Exploration lasts 30
seconds with a 90-second process timeout. A violation or missing completion
marker fails the run, including when startup consumes the budget.

## Investigate and replay

Keep the printed run directory under ignored `test-results/bombadil/`. It contains
`run.log` with the choices and errors and `trace.bin` with browser states and
screenshots. Keep the commit and Chromium version with it. The pinned CLI uses
trace replay and exposes no numeric seed option.

```sh
trace=test-results/bombadil/run-XXXXXX/trace.bin
bombadil trace "$trace" --json
node tests/bombadil/run.mjs "$trace"
```

Replace the example directory with the original run. Replay starts fresh and
writes a separate trace. It follows the recorded actions and may diverge on
timing. For a failure, compare the first failing step and message in both logs.
Check the fixture response against the shared contracts before attributing a
failure to the app. Reduce the sequence to the fewest clicks and edits that
still reproduce it. Add a focused case under `tests/e2e/` using Playwright
route fixtures and assert the visible state and captured request. Verify that
case fails before the fix and passes afterwards. Share only sanitized steps
and relevant evidence.
