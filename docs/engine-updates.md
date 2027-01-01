# Engine security updates: plan for Veilfinch

Status: **automated detection, manual update**. A scheduled check
(`scripts/check-engine-updates.mjs`, run daily by
`.github/workflows/engine-update-check.yml`) compares the pinned engine with the
latest Firefox ESR release and the latest Mozilla Firefox ESR security advisories.
It fails (sending a GitHub e-mail and opening a reminder issue) when an engine
update is due. Rebuilding, verifying and publishing stay manual for one maintainer.

## What Veilfinch ships

- The engine is a pinned **official Mozilla Firefox ESR build** for Windows x64
  en-US (currently `153.9.0esr`). `scripts/build-gecko.ps1` downloads one exact
  installer URL and checks a pinned SHA-256 before unpacking.
- The signed engine binaries (`firefox.exe`, `plugin-container.exe`, `xul.dll`)
  and their `.sig` files are not changed. They keep Mozilla's VMP signatures for
  Widevine and Netflix. UI branding and settings come from `browser/omni.ja`,
  `omni.ja`, `application.ini`, `veilfinch.cfg` and `distribution/`.
- Veilfinch uses the LibreWolf settings base only for preference defaults
  (`gecko/overlay/veilfinch-base.cfg`). No LibreWolf binaries are bundled.
- Veilfinch's own updater (`Veilfinch.exe` → `public/updates/stable.json`) ships
  **Veilfinch builds only**. Firefox's own updater stays off (policy).

## Where security fixes come from

Mozilla publishes Firefox releases and security advisories (MFSA):
<https://www.mozilla.org/security/advisories/>. ESR builds bundle security fixes
for the ESR line. Veilfinch does not patch Gecko source code and does not backport
security fixes itself.

## The gap we must be honest about

Between a Firefox ESR fix and a Veilfinch update there are two waits: Veilfinch's
rebuild and checks, and the user restarting to install the update (there is no
silent background update while the browser stays open). A future signed
auto-update path can shorten the last step, but it cannot make the gap zero.

## Automated update check

`scripts/check-engine-updates.mjs` (also `npm run engine:check`) reads
`$EngineVersion` and `$firefoxSha` from `scripts/build-gecko.ps1` and compares
them with:

- the latest Firefox ESR version (`https://product-details.mozilla.org/1.0/firefox_versions.json`);
- the published SHA-256 of its Windows en-US installer
  (`https://archive.mozilla.org/pub/firefox/releases/<version>esr/SHA256SUMS`);
- the newest Firefox ESR advisory title on
  `https://www.mozilla.org/en-US/security/advisories/`.

Exit codes: `0` engine current, `1` update due (newer Firefox ESR version, pinned
SHA-256 does not match, or a newer Firefox ESR advisory than the bundled engine),
`2` the check could not reach or parse a source and no update was confirmed.

The job runs every day at 06:17 UTC and on demand in GitHub Actions
(`.github/workflows/engine-update-check.yml`). Exit `1` fails the run and opens or
comments on an issue titled "Engine security update due"; exit `2` fails the run
and opens or comments on an issue titled "Engine update check failed". GitHub also
sends the owner a failure e-mail for the failed run.

Limits of the check: it compares version numbers, the installer hash and the
advisory list only. It does not rebuild or publish anything.

## Update procedure

1. **Confirm the fix is in the new ESR build.** Read the Mozilla advisory and
   release notes for the new Firefox ESR version.
2. **Bump the pinned engine in `scripts/build-gecko.ps1`.**
   - Set `$EngineVersion` (for example `153.10.0esr`).
   - Set `$firefoxSha` to the SHA-256 from the release `SHA256SUMS`.
3. **Review the engine diff for Veilfinch's overlay.**
   - Run the build; `patch-omni` must find every expected string in `omni.ja`.
   - Check that `gecko/overlay/veilfinch.cfg` still applies its prefs and that
     `policies.template.json` keys are supported.
4. **Rebuild.** Run `scripts/build-gecko.ps1`. It downloads the installer into
   `%TEMP%\vf-gecko-cache`, checks the pinned SHA-256, stages, brands, compiles
   the launcher and builds the installer, portable ZIP and update payload.
5. **Run the checks.** `verify-gecko.mjs`, `verify-import.mjs`,
   `verify-installer.mjs`, `verify-site.mjs` (against local preview),
   `verify-update-lib.mjs`, plus `npm run typecheck` and `npm run build`.
   Fix any failure before publishing.
6. **Version, hashes and notes.** Bump `AppVersion`, copy the three outputs to
   `release-assets/`, update `public/updates/stable.json`, README hashes,
   `bucket/veilfinch.json`, winget manifests, overlay README and site text.
7. **Publish.** Create or update the GitHub release with the three fixed asset
   names, push `main`, confirm Cloudflare Pages deploys, and check the live site,
   update feed and release assets.

## Known limits

- Updates are user-driven: `Restart to update` and the next-start install.
- The build is unsigned; users see a SmartScreen warning on first download.
- Windows 10, ARM64 and other configurations are not part of the current checks.
