# Engine security updates: plan for Veilfinch

Status: **automated detection, manual update**. A scheduled check
(`scripts/check-engine-updates.mjs`, run daily by
`.github/workflows/engine-update-check.yml`) compares the pinned engine with the
latest LibreWolf release and the latest Mozilla Firefox security advisories, and
fails (sending a GitHub e-mail and opening a reminder issue) when an engine update
is due. Rebuilding, verifying and publishing stay manual for one maintainer. This
page says how a Firefox security fix reaches Veilfinch, what to do step by step,
what targets to aim for, and what is still missing.

## What Veilfinch ships

- The engine is a pinned **LibreWolf portable build** (currently
  `162.0.1-1`, which tracks Mozilla Firefox 162). `scripts/build-gecko.ps1`
  downloads one exact ZIP URL and checks a pinned SHA-256 before unpacking.
- On top of it, Veilfinch adds `gecko/overlay/veilfinch.cfg` (appended to
  `librewolf.cfg`), `policies.template.json`, `userChrome.css`, branding patches
  for `omni.ja` and the bundled start page extension.
- LibreWolf already ships Mozilla's security fixes and hardening, plus its own
  release build. Veilfinch does not patch Gecko source code and does not
  backport security fixes itself.
- Veilfinch's own updater (`Veilfinch.exe` → `public/updates/stable.json`)
  ships **Veilfinch builds only**. It does not pull Firefox, LibreWolf or engine
  files from Mozilla or LibreWolf. Firefox's own updater stays off (policy).

## Where security fixes come from

1. **Mozilla** publishes Firefox releases and security advisories (MFSA):
   - Regular Firefox releases roughly every 4 weeks.
   - Out-of-band "chemspill" releases for critical issues, sometimes within
     hours or days.
   - ESR branches (for example 140 ESR) for older lines.
   - Advisories: <https://www.mozilla.org/security/advisories/>
   - Release notes: <https://www.mozilla.org/firefox/releases/>
2. **LibreWolf** follows Firefox: it merges the new upstream release, builds
   new portable ZIPs and publishes a GitHub release (and its own security
   advisory page). LibreWolf usually ships within hours to a few days of a
   Firefox release. Some LibreWolf releases also contain LibreWolf-specific
   fixes or preference changes.
3. **Veilfinch** follows LibreWolf. A daily automated check watches both upstream
   sources (see "Automated update check" below); the rebuild itself is manual.

## The gap we must be honest about

Between a Firefox fix and a Veilfinch update there are three waits:
Mozilla → LibreWolf (LibreWolf's build and test time), LibreWolf → Veilfinch
(our rebuild and checks), and Veilfinch → user (the user must restart and
install the update; there is no silent background update while the browser
stays open). For a critical, actively exploited bug this gap can be days. A
future version can shorten the last step (see "Automation options") but cannot
make it zero without a signed auto-update path or a different engine-update
design.

## Automated update check (built)

`scripts/check-engine-updates.mjs` (also `npm run engine:check`) reads
`$EngineVersion` and `$lwSha` from `scripts/build-gecko.ps1` and compares them with:

- the latest LibreWolf release tag (`https://librewolf.dev/api/v1/repos/librewolf/bsys6/releases/latest`)
  and the published SHA-256 of its Windows portable ZIP
  (`https://dl.librewolf.net/librewolf/<tag>/librewolf-<tag>-windows-x86_64-portable.zip.sha256sum`);
- the latest stable Firefox release (`https://product-details.mozilla.org/1.0/firefox_versions.json`)
  and its `is_security_driven` flag (`https://product-details.mozilla.org/1.0/firefox.json`);
- the newest stable Firefox advisory title on
  `https://www.mozilla.org/en-US/security/advisories/` ("Security Vulnerabilities
  fixed in Firefox X"; ESR and Thunderbird advisories are ignored).

Exit codes: `0` engine current (a newer Firefox release without a newer security
advisory is reported as a note, not a failure), `1` update due (newer LibreWolf tag,
pinned SHA-256 does not match the published one, or a newer Firefox security
advisory than the bundled Firefox version; a confirmed update wins over a failed
source), `2` the check could not reach or parse a source and no update was
confirmed.

The job runs every day at 06:17 UTC and on demand in GitHub Actions
(`.github/workflows/engine-update-check.yml`). Exit `1` fails the run and opens or
comments on an issue titled "Engine security update due"; exit `2` fails the run
and opens or comments on a separate issue titled "Engine update check failed" (a
check outage is not reported as an update). GitHub also sends the owner a failure
e-mail for the failed run. The issue text includes the check output and a run
link.

Limits of the check: it compares version numbers and the advisory list only; it does
not read the LibreWolf release notes, does not track LibreWolf-specific advisories,
does not watch ESR lines, and does not rebuild or publish anything. As soon as a
new Firefox advisory is listed, exit `1` fires even if LibreWolf has not shipped a
build with it yet - that is the period when the fix exists upstream but is not yet
available to Veilfinch. The only notification is the GitHub workflow: scheduled
workflows are paused by GitHub after 60 days without repository activity (a push,
manual run or workflow edit turns the schedule back on), and the failure-issue
branch was not exercised against a real failing run in CI; the exit-1 path was
tested locally with a simulated newer pin.

## Update procedure (manual, today)

When LibreWolf publishes a new build (or when a Firefox security release is
out and LibreWolf has merged it):

1. **Confirm the fix is in the new engine.** Read the LibreWolf release notes
   and the Firefox 162 (or current line) security advisories. Check that the
   new LibreWolf version contains the fixed Firefox version and lists the
   relevant MFSA/CVE entries.
2. **Bump the pinned engine in `scripts/build-gecko.ps1`.**
   - Set `$EngineVersion` (for example `162.0.2-1`).
   - Set `$lwSha` to the SHA-256 published for the new LibreWolf portable ZIP.
   - Also check `$geckodriverVersion` and `$geckodriverUrl` if a newer
     geckodriver is needed (test-only dependency).
3. **Review the engine diff for Veilfinch's overlay.**
   - Diff LibreWolf's `librewolf.cfg` against the previous version; look for
     changed or renamed prefs, new hardened defaults, or new policies.
   - Check `gecko/overlay/veilfinch.cfg` still overrides what Veilfinch needs
     (normal-window persistence, Widevine, password manager, disk cache, DoH
     to Quad9) and that no pref name changed.
   - Check `policies.template.json` keys against the new engine's policy
     support (`DisableProfileImport`, extension installation modes, etc.).
   - Check the branding patch (`scripts/gecko_tools.py patch-omni`) still
     finds its strings in the new `omni.ja` files (0 "LibreWolf" strings in
     the en-US UI text is checked by `verify-gecko.mjs`).
   - Check the migration/DRM prefs and start page extension still load.
4. **Rebuild.** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File
   scripts/build-gecko.ps1` (downloads the new LibreWolf ZIP into
   `%TEMP%\vf-gecko-cache`, checks the pinned SHA-256, stages, brands,
   compiles the launcher, builds installer, portable ZIP and update payload).
5. **Run the checks.**
   - `node scripts/verify-gecko.mjs` (engine, prefs, add-ons, media, Widevine
     direct-launch download, saved logins, history/cookies persistence,
     Private window, branding, updater; needs internet).
   - `node scripts/verify-import.mjs` (real import wizard against synthetic
     Chrome/Edge fixtures plus Firefox startup migration).
   - `node scripts/benchmark.mjs` (record any large change in
     `docs/benchmark.md`).
   - `npm run build` and `node scripts/verify-site.mjs` against the local
     preview.
   - If a check fails, fix it before publishing. Do not skip a failing check.
6. **Version, hashes and notes.**
   - Decide the Veilfinch version. A security-only engine refresh can be a
     patch release (for example `0.3.2`); bump `AppVersion` in the build
     script and check the launcher's version string.
   - Move the three build outputs to `release-assets/` and compute SHA-256
     for `Veilfinch-Setup.exe`, `Veilfinch-Portable.zip` and
     `Veilfinch-Update.zip`.
   - Update `public/updates/stable.json` (`version`, `url`, `sha256`, `notes`
     naming the engine/Firefox version and security fixes), the README hash
     table and settings text that names the engine version
     (`gecko/overlay/README.txt`, site copy such as "Firefox 162").
   - Rebuild the site.
7. **Publish.**
   - Create/update the GitHub release with the three fixed asset names, not as
     a pre-release; replace old assets.
   - Push the repository; Cloudflare Pages rebuilds and deploys `dist/`
     automatically.
   - Check `https://veilfinch.com`, `/updates/stable.json` and the release
     assets live. The launcher shows "Restart to update to X".
   - Write a short release note: which Firefox version and security fixes
     are included, any pref/policy changes, and any known regressions.
8. **If LibreWolf has not shipped yet:** do not hot-patch the engine casually.
   A security-only emergency build (cherry-picking Mozilla patches) is possible
   because the source is MPL-2.0, but it needs a Windows Gecko build
   environment that this project does not have yet. The honest fallback is to
   tell users in the README/release page that fixes are pending upstream and
   recommend the current Firefox/LibreWolf build for high-risk browsing.

## Target times (best effort, no SLA)

| Situation | Start the rebuild | Publish the Veilfinch build |
| --- | --- | --- |
| Critical / actively exploited Firefox bug with a LibreWolf build available | Within 24 hours | Within 48 hours |
| Regular Firefox security release with a LibreWolf build available | Within 3 days | Within 7 days |
| LibreWolf-only security fix | Within 3 days | Within 7 days |

These are goals for a single-maintainer prototype, not a promise. If a release
slips, say so in the release notes.

## Automation options for later

These are listed in the order that gives the most value for the least risk:

1. **Watch and notify (built, see "Automated update check").** The daily GitHub
   Actions job compares the LibreWolf latest release and SHA-256 plus the Mozilla
   security advisories with the pinned engine and opens a reminder issue. Removes
   the "we did not notice" gap. Still open: a notification outside GitHub (for
   example an e-mail to another address) and watching LibreWolf's own advisories.
2. **Hash and version check in the build script (small).** When a version is
   bumped, have the script fail if the LibreWolf SHA-256 is not the one fetched
   from LibreWolf's release metadata (manual copy/paste errors).
3. **Reproducible build + automated checks (medium).** A CI job on Windows
   (for example GitHub Actions) that runs `build-gecko.ps1 -SkipInstaller`,
   then `verify-gecko`, `verify-import` and `benchmark`, and stores the results.
   Publication stays manual or requires a protected tag. The repository uses
   no GitHub Actions today; adding them needs a deliberate decision about
   secrets and supply chain.
4. **Signed update metadata (medium).** Today the update manifest is HTTPS +
   SHA-256 only. A minisign/Ed25519 signature over the update zip hash, checked
   by the launcher, would give integrity even if GitHub or the site is
   compromised. This pairs with code signing, which is deferred for now.
5. **Signed installer and binaries (deferred).** Code signing (OV/EV
   certificate or Azure Trusted Signing) removes the SmartScreen warning and
   makes silent/auto updates reasonable. The user asked to leave code signing
   for later; this plan does not implement it.

## Disclosure and reports

- Security reports: open a private report through GitHub's security advisory
  feature on <https://github.com/btwfrost/veilfinch> (or open an issue that
  contains no exploit details).
- No bug bounty and no security team. State this honestly in `SECURITY` notes
  or the README when such a file is added.
- Advisories for released Veilfinch builds should name the upstream CVE/MFSA
  entries, the fixed Veilfinch version, and any mitigation (for example
  disabling a feature until updated).

## Known limits of this plan

- It depends on LibreWolf shipping the fix. A LibreWolf delay is a Veilfinch
  delay.
- Updates are user-driven: `Restart to update` and the next-start install.
  There is no background update while the browser stays open.
- The build is unsigned; users see a SmartScreen warning on first download.
- Windows 10, ARM64 and other configurations are not part of the current
  checks.
- This plan changes when the engine line changes (for example Firefox 162 →
  163 or ESR). Update the version text in this file, README, overlay README
  and site copy at the same time.
