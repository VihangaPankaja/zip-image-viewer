# Dependency and release maintenance

Dependabot checks runtime, development and Actions dependencies weekly.
It checks Docker bases on weekdays. Both Debian stages use the same pinned
image digest. The Vite+ builder also uses a pinned digest.
Major updates remain separate for compatibility review. When enabled
in repository settings, security updates use separate runtime/development groups
and do not wait for the weekly version-update schedule. The npm updater uses the repository's pnpm manifest,
lockfile and workspace catalogs. Keep Vite+ and its Docker base aligned, and keep
Vitest and coverage versions compatible with Vite+.

## Review an update

Review the manifest and lockfile together, including transitive changes,
registry sources, integrity hashes, lifecycle scripts, overrides and local
patches. Use the `lockfile-review.diff` artifact from Dependency maintenance for
the exact base-to-head comparison. Reproduce with `vp install --frozen-lockfile`.
Do not hand-edit resolutions or discard a patch without checking why it exists.
Update `tooling/dependency-purposes.json` when adding or removing a direct
dependency; the report rejects missing or stale purposes.

Run `vpr dependencies:report` after installing. It writes an exact installed
version/license inventory, direct dependency purposes, the production pnpm audit
and a triage summary under `test-results/dependency-maintenance/`. This includes
development licenses because build and test tools also need review. Unknown
license metadata needs investigation; an inventory is not a license approval.
Machine paths are omitted from the inventory. Do not commit generated reports.

Dependency PRs use the same version validation, quality, coverage, browser and
production-container gates as application PRs. The existing HTTP, archive and
contract suites run on every update. The release regression fixture follows an
HTTP URL with a signed query, confirms the download through RPC and checks
exact ZIP content plus Unicode entry paths across the shared contract.
Add a focused real fixture when an update changes behavior; crawler fixtures belong with the proposed discovery feature,
which is not implemented yet. Never replace a failing real flow with mocks or
lower timing, coverage or browser gates. Benchmark measurements remain evidence
for review; existing correctness and resource-budget assertions still apply.

## Triage vulnerabilities

Quality calls dependency maintenance on PRs and master pushes; it also runs
daily and on demand against the locked production dependency graph. CI passes
the UTC date as `APT_REFRESH` so the runtime stage refreshes Debian packages
each day while Node installs stay cached. Scheduled
and manual maintenance calls the reusable container verification workflow, builds
the current production image, and retains its BuildKit SPDX package/license SBOM plus a
Grype JSON vulnerability reports. The image gate fails container verification
and prevents publication for medium, high or critical findings with an available
fix according to Grype's package and distribution advisories. A separate full
report retains all findings, including unfixed advisories;
the gate's filtered report is retained alongside it. Both reports remain available
when the gate fails. Tool crashes, invalid audit output, registry failures and
missing artifacts also fail the job. The separate npm runtime audit remains a
triage report. A green gate does not mean the app is free of vulnerabilities.

For each finding, record the advisory, package and installed/fixed versions,
dependency path, reachable input and affected app behavior in the PR or tracking
issue. Separate build-only exposure from deployed runtime and OS packages. For
a deferred finding, include the reason, owner and next review date. Recheck it
when a fixed upstream release appears. Do not add blanket ignores or mark a
finding unreachable based only on its severity or package name. Use the runtime
audit's dependency paths and the image SBOM to distinguish scanner differences.
Use the upstream advisory and release notes to select a fix, then run the real
affected flow and all existing gates before merging.

## Image provenance and licenses

Master pushes attach maximum BuildKit provenance and an SBOM to the published
image digest. Inspect these with `docker buildx imagetools inspect IMAGE@DIGEST`
and its `--format '{{json .Provenance}}'` or `--format '{{json .SBOM}}'` options.
The digest in the build output identifies the image to verify; a mutable tag
alone does not. See [Docker's attestation guide](https://docs.docker.com/build/ci/github-actions/attestations/).
The containerd image store retains attestations while the Docker driver builds
the candidate locally. Every candidate passes real playback/retention and HLS
checks. Dependency/container, patch, toolchain and CI/tooling PRs also produce
an SBOM and vulnerability report; optional version-only manifest changes do
not trigger the audit. All master and daily/manual maintenance candidates are
audited. Buildx extracts the SBOM from the exact local build record so the
scanner uses the same inventory attached to the candidate, without generating
a second SBOM or inspecting the published `latest` tag.
Only verified master pushes log in and push the same candidate; no rebuild
occurs between testing and publication. Audited PR and scheduled/on-demand
runs retain image reports without publishing images or using registry credentials.

Package license fields do not fully describe bundled executables. Review the
FFmpeg build configuration and applicable GPL/LGPL terms, 7-Zip notices, native
image libraries and Debian package licenses before redistributing an image.
The npm inventory and image SBOM are complementary evidence; retain required
notices and source offers according to the components actually shipped.

The production container uses Debian's FFmpeg package and checksum-pinned
official 7-Zip binaries, including RAR support. The existing npm executable
wrappers select these tools through `FFMPEG_BIN` and `USE_SYSTEM_7ZA`; their old
bundled executables are removed from production dependencies. Local development
continues to use the npm bundles unless those environment settings are supplied.
The declared 7-Zip component in `tooling/7zip.cdx.json` supplements binary
detection through BuildKit's SBOM cataloger. Keep its version and identifiers
aligned with the pinned executable. The container smoke verifies the declared
version, and CI requires both native tools in the attached SBOM.

PR screenshots are direct PR attachments, separate from releases and image
provenance. Follow the [screenshot skill](../../.agents/skills/pr-screenshots/SKILL.md)
when a change affects the displayed UI.
