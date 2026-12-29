# Veilfinch 0.3 — Firefox-engine prototype

**Normal browsing that remembers what you expect. Private windows that keep nothing. uBlock Origin in both.**

- Website: <https://veilfinch.com>
- Download (single `.exe` installer): <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Setup.exe>
- Portable ZIP: <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Portable.zip>
- Update payload: <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Update.zip>
- Update feed: <https://veilfinch.com/updates/stable.json>
- Terms: <https://veilfinch.com/legal/terms.html> · Privacy: <https://veilfinch.com/legal/privacy.html>

Veilfinch runs on a real Firefox engine (Gecko 162, through the open-source
LibreWolf 162.0.1-1 hardened build). Veilfinch adds a branded launcher with an
updater ("Restart to update"), a single-file installer, preferences for normal
and Private browsing, Veilfinch branding in the engine UI, a Night Ink theme, a
local start page and a static website. It is an **unsigned early build**, not a
finished product. It has had no independent security audit.

The latest release assets were published on 29 December 2026 with these SHA-256
checksums:

| Asset | SHA-256 |
| --- | --- |
| `Veilfinch-Setup.exe` | `e3545a5aef4fd0bafd99e55ee21a3dbf204b09a01775358ae0260aab2b89d169` |
| `Veilfinch-Portable.zip` | `f652bd344b416c2bd1d0f289ce1d6220c90916e6407c78ea4685427233b02913` |
| `Veilfinch-Update.zip` | `ffed9e3299c059d3c379da1f472a061966efda79cd39c002cf7546b2ea4b9a4f` |

## What is new in 0.3

- **Normal windows** work like an everyday browser: browsing history, cookies,
  site logins, saved passwords, bookmarks, search and form history, and the disk
  cache are kept between restarts. Search suggestions are on.
- **Private windows** (Ctrl+Shift+P) keep no history, no search or form history
  and no cookies or site data. Search suggestions are off there, so nothing you
  type is sent to the search engine as you type. uBlock Origin, ClearURLs and the
  Veilfinch start page are allowed in Private windows (`private_browsing: true`
  in the extension policy).
- **Import from other browsers**: Settings > General > Import browser data opens
  Firefox's built-in migration wizard (policy `DisableProfileImport: false`). What
  is offered depends on Firefox's migrator for each browser:
  - The wizard does **not** offer Firefox or LibreWolf profiles: Firefox's own
    profile migrator only runs during a Firefox profile refresh, and Veilfinch
    has no profile-refresh screen.
  - Chrome (Windows): bookmarks, history, and passwords through Chrome's CSV
    export flow. Cookies and open tabs are not offered; form data, payment
    methods and matched add-ons only appear when the profile has them.
  - Edge: favorites (bookmarks) and history. Cookies and open tabs are not
    offered.
  - Other Chromium browsers use the same engine code, but were not tested.
  End-to-end result (`scripts/verify-import.mjs`, 18/18 checks): bookmarks and
  history came across from a Chrome fixture, favorites and history from an Edge
  fixture. Firefox's startup-migration path (profile refresh, not exposed in
  Veilfinch's UI) copied bookmarks, history, saved passwords, form data and
  cookies; it does not copy open tabs unless `MOZ_RESET_PROFILE_SESSION=1`.
- **Branding**: "LibreWolf" is replaced by "Veilfinch" in the en-US user-interface
  text of both `browser/omni.ja` and the toolkit `omni.ja` (Settings, About
  dialog, error pages, titles, app strings), alongside the existing icons, start
  page, theme and window title.
- **Single-file installer**: `Veilfinch-Setup.exe` embeds the whole app as
  `payload.zip`. It installs to `%LOCALAPPDATA%\Veilfinch` (or `--dir`), creates
  Desktop and Start menu shortcuts, and keeps an existing `Profiles` folder.
  Silent mode for tests/scripts: `--silent --dir <folder> --no-launch`.
- **Restart to update**: the launcher checks
  `https://veilfinch.com/updates/stable.json`, downloads a newer `Veilfinch-Update.zip`,
  verifies its SHA-256, shows a notification-area icon ("Restart to update to X")
  and applies the update on restart or on the next start. Profiles are never
  touched by updates.
- **Tuning**: disk cache re-enabled (500 MB cap), session state saved once a
  minute instead of every 15 s, 128 MB media memory cache, 8 persistent
  connections per server, DRM/GMP update manager enabled.
- **Legal pages**: `/legal/terms.html` and `/legal/privacy.html` on the site
  (plain-language templates, **not legal advice**), MIT `LICENSE` and `NOTICE.md`.

## Install and run

1. Download `Veilfinch-Setup.exe` from the release link above.
2. Windows shows "Windows protected your PC" because the build is not
   code-signed. Use "More info" > "Run anyway" only if you trust the download.
3. The installer extracts to `%LOCALAPPDATA%\Veilfinch`, creates shortcuts and
   starts Veilfinch. No administrator rights are needed.

Portable: extract `Veilfinch-Portable.zip` and run `Veilfinch.exe` from the
`Veilfinch` folder. The profile lives in `Profiles\Default` next to it.

On first start the launcher prepares the profile hidden for a few seconds
(installs the bundled add-ons, sets the start page as homepage), then opens the
Veilfinch start page. Requirements: Windows 10/11 x64, .NET Framework 4.x
(built into Windows), internet access. uBlock Origin downloads its filter lists
on first run.

## Normal windows vs Private windows

| | Normal windows | Private windows |
| --- | --- | --- |
| History, search and form history | Kept on this PC | Not recorded |
| Cookies, site logins, site data | Kept | Discarded when the window closes |
| Disk cache | On (500 MB) | Memory only |
| Saved passwords / bookmarks | Kept | Kept, available on request |
| Search suggestions | On (DuckDuckGo) | Off |
| uBlock Origin, ClearURLs, Veilfinch Start | Active | Active |
| Strict ETP, HTTPS-Only, DoH (Quad9), RFP | On | On |

Delete normal-window data any time in Settings > Privacy & Security or with
Ctrl+Shift+Delete.

## What works (checked by the scripts in `scripts/`)

- Bundled add-ons active: uBlock Origin 1.78.2, ClearURLs 1.28.0, Veilfinch Start
  0.3.0. uBlock Origin, ClearURLs and Veilfinch Start are all allowed in Private
  windows (`privateBrowsingAllowed === true`); the browser starts in normal mode.
- Veilfinch start page as new tab and homepage; Night Ink `userChrome.css` theme
  applied; hidden first-run preparation runs once and is idempotent.
- Hardening prefs: DNS-over-HTTPS to Quad9 (mode 2), Resist Fingerprinting,
  Enhanced Tracking Protection Strict, HTTPS-Only, unsigned add-ons allowed, no
  Firefox Account / telemetry / studies.
- Normal mode: no clear-on-shutdown; history, form history, search suggestions
  on; address-bar search suggestions on in the shipped config; Private search
  suggestions off; disk cache on (512000 KB); migration prefs on.
- Real Private window (opened through the browser's own `OpenBrowserWindow`):
  `isWindowPrivate === true`; pages visited there added no history rows and its
  cookie was not written to `cookies.sqlite`.
- Real playback of MP4 (H.264/AAC) and WebM (VP9/Opus); AV1 codec reported;
  **YouTube plays** (a live video played on youtube.com in the headless check).
- Widevine DRM (direct launch, `verify-gecko.mjs`): the engine downloads the
  Widevine CDM on demand (4.10.3112.0, about 5 s) and `com.widevine.alpha` is
  granted. The playback probe (`scripts/verify-drm-play.mjs`) played an
  encrypted Shaka Player demo stream (`sintel-widevine`) for 6.78 s (203
  frames) with a license. WebDriver
  automation cannot test the download because geckodriver forces
  `media.gmp-manager.updateEnabled=false` (stock Firefox fails the same way).
- Import browser data, end to end (`scripts/verify-import.mjs`, 18/18 checks):
  the real wizard window imported a Chrome fixture's bookmark and history page
  and an Edge fixture's favorite and history page into fresh profiles (checked
  in `places.sqlite`). The wizard offered Bookmarks/Passwords/History for Chrome
  and Favorites/History for Edge, never cookies or open tabs. A Firefox fixture
  imported through the startup-migration path (not exposed in Veilfinch's UI)
  copied bookmarks, history, saved logins, form data and cookies.
- uBlock Origin scored 100/100 on adblock-tester.com; ClearURLs stripped tracking
  parameters from a link.
- Password manager stores a login and autofills the login form; bookmark saved
  and survives restart; saved login survives restart; history and cookies are
  kept after a clean shutdown; profile keeps `logins.db` and `key4.db`.
- Branding scan: in the en-US UI text files of `browser/omni.ja` and the toolkit
  `omni.ja` there are **0** "LibreWolf" strings left; Veilfinch appears in both.
- Start page copy in `gecko/extension/start.html` says normal + Private, not the
  0.2 "history cleared on exit" text.
- Updater CLI against a local test server, using a payload that contains a real
  `Veilfinch.exe` at its root like the shipped update: `uptodate`; missing or
  malformed `sha256` and non-https URLs rejected as `bad-manifest`; wrong SHA-256
  rejected (`sha-mismatch`); newer version downloaded and marked pending; applied
  over the app files including the **running** `Veilfinch.exe` (renamed to
  `Veilfinch.exe.old`, replaced, and the replaced launcher still runs afterwards);
  `Profiles/` inside the payload ignored; second apply reports `none`.

### What does not work, or was not verified

- **Paid streaming services were not tested with an account.** Widevine works in
  our tests (see above), but no Netflix, Spotify or Disney+ account was used, so
  playback on those services is unverified.
- **Not faster than Firefox in our benchmark.** `scripts/benchmark.mjs` ran
  headless against stock Firefox 162.0.2 on one PC: startup (1481 vs 1545 ms),
  JavaScript (50 vs 59 ms) and DOM work (50 vs 45 ms) were about equal; Firefox
  loaded our test pages faster (local 700 KB page 68 vs 100 ms, Wikipedia 113 vs
  167 ms, GitHub 328 vs 367 ms, YouTube home 710 vs 1050 ms); Veilfinch used less
  memory after the local page (455 vs 668 MB). Small single-PC test, no general
  speed claim. Details: `docs/benchmark.md`.
- Import limits: Chrome passwords need the CSV export flow (not tested);
  Chrome form data, payment methods and matched add-ons were not tested (absent
  from the fixture); other Chromium browsers and the HTML bookmarks file were not
  tested; cookies and open tabs are never imported by the wizard; Firefox and
  LibreWolf profiles are not offered in the wizard, and Veilfinch has no
  profile-refresh screen.
- Chrome extensions do not run (Firefox engine).
- No VPN/relay; your IP is visible to sites. No Veilfinch account or sync.
- No Safe Browsing lookups (LibreWolf base): phishing warnings are off.
- Some LibreWolf credits/links remain in Help-menu links and the LibreWolf FAQ
  page (credited in `NOTICE.md`); internal app name `Services.appinfo.name` is
  still "LibreWolf" (it is why geckodriver's "new window" call is unavailable in
  automation).
- The website's demo is a static simulation, not the browser.
- Windows 10, ARM64, touch, screen readers, multi-monitor and code-signing were
  not tested. The build is unsigned.
- The legal pages are templates, not legal advice; they do not guarantee legal
  protection.

## Updates and releases

`public/updates/stable.json` is served at `https://veilfinch.com/updates/stable.json`:

```json
{
  "version": "0.3.0",
  "url": "https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Update.zip",
  "sha256": "<sha256 of the update payload zip>",
  "notes": "..."
}
```

- The launcher compares `version` with its own version (0.3.0). The manifest must
  contain a version, an `https://` URL (plain http is accepted only for loopback
  addresses in tests) and a 64-character hex `sha256`; anything else is rejected
  as `error:bad-manifest`. If newer, it downloads `url` into
  `<app>\updates\pending.zip`, requires the SHA-256 to match, and shows the tray
  icon. "Restart to update" closes the browser, extracts the zip over the app
  folder (skipping root `Profiles` and `updates`), and reopens.
- The running `Veilfinch.exe` cannot be overwritten on Windows. When the update zip
  contains a new `Veilfinch.exe`, the launcher renames the running one to
  `Veilfinch.exe.old`, copies the new launcher into place, and deletes the `.old`
  file at the next start. If applying fails, the failure is written to
  `updates\apply.log`, the browser reopens with the old files, and the pending zip
  stays for a later retry.
- Launcher helper modes: `--check-update` (writes `updates\status.txt`:
  `uptodate:<v>`, `pending:<v>` or `error:<reason>`; exit 2 on error) and
  `--apply-update` (writes `updates\apply-status.txt`: `applied:<v>`, `none`,
  `failed`). Environment overrides: `VEILFINCH_UPDATE_URL`,
  `VEILFINCH_PROFILE_DIR`, `VEILFINCH_NO_UPDATE_CHECK=1`, `VEILFINCH_NO_TRAY=1`.
- **Engine security updates** are a manual process today: when LibreWolf publishes
  a build with Firefox security fixes, bump the pinned version/SHA-256 in
  `scripts/build-gecko.ps1`, rebuild, rerun the checks and publish. Plan, targets
  and automation ideas: `docs/engine-updates.md`.
- To ship a new version: build, upload the three assets to a GitHub release with
  the fixed asset names `Veilfinch-Setup.exe`, `Veilfinch-Portable.zip`,
  `Veilfinch-Update.zip` (the update zip is the payload zip = app files without
  `Profiles`/`updates`), then update `public/updates/stable.json` (version, URL,
  sha256) and redeploy the site. `/releases/latest/download/...` resolves to the
  latest non-prerelease, non-draft release, so do not mark the release as a
  pre-release.

## Website, GitHub and hosting

- `src/` + `public/` is a Vite + React + TypeScript single page. `npm run build`
  outputs `dist/` (about 2.6 MB: static files, brand assets, legal pages, update
  feed, brand-kit ZIP). Big binaries are **not** in the repository or in `dist`.
- **No GitHub Actions** are used. The repository has no `.github/workflows`.
- Cloudflare Pages project `veilfinch` is connected to this GitHub repository
  (production branch `main`). Cloudflare's own builder runs `npm run build` and
  publishes `dist` on pushes to `main`; the repo contains no workflows. A manual
  deploy is also possible with
  `npx wrangler pages deploy dist --project-name veilfinch --branch main`
  (needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`).
- Custom domains `veilfinch.com` and `www.veilfinch.com` are attached to the
  Pages project; DNS in the `veilfinch.com` zone has proxied CNAME records for
  `@` and `www` pointing at `veilfinch.pages.dev`.
- Big binaries (`Veilfinch-Setup.exe`, `Veilfinch-Portable.zip`,
  `Veilfinch-Update.zip`, about 185 MB each) live only as GitHub Release assets.
  The Pages build only publishes `dist/` (about 2.6 MB), because
  `public/downloads` holds just the small brand-kit ZIP and `.gitignore` excludes
  `release-assets/`. Cloudflare Pages' 25 MiB per-file limit is therefore never
  hit.

## Build from source

Requirements: Windows 10/11 x64, Node.js 22+, Python 3, .NET Framework
`csc.exe` (built into Windows), internet access for the first build (cached in
`%TEMP%\vf-gecko-cache`).

```powershell
npm install
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-gecko.ps1
```

`build-gecko.ps1` downloads the LibreWolf portable ZIP (SHA-256 checked) plus
signed uBlock Origin / ClearURLs XPIs, stages the engine in
`%TEMP%\vf-gecko-build\Veilfinch`, brands it (icons, version strings, en-US UI
strings in both `omni.ja` files), writes prefs/policies/theme/start page, compiles
the launcher with `csc`, then calls `scripts/build-installer.ps1` (payload zip +
`Veilfinch-Setup-0.3.0.exe`) and packs `Veilfinch-Portable-0.3.0.zip` into
`public\downloads\`. Use `-SkipZip` / `-SkipInstaller` for a faster stage-only
build. Move the large outputs out of `public\` (they are gitignored / not
published) before building the site: the site links to GitHub Releases.

Checks:

```bash
node scripts/verify-gecko.mjs            # 65 checks (engine, DRM, updater, Private window)
node scripts/verify-drm-play.mjs         # Widevine demo stream playback (needs internet)
node scripts/verify-import.mjs           # 18 checks (import wizard end to end)
node scripts/benchmark.mjs               # headless benchmark against stock Firefox
node scripts/verify-site.mjs http://127.0.0.1:5179   # against `npm run dev` or preview
```

`verify-gecko.mjs` prepares a fresh profile with the real launcher
(`Veilfinch.exe --prepare-only`), drives the built engine through geckodriver
0.36.0, and needs internet for adblock-tester.com, example.com, YouTube and the
Widevine CDM download (checked by direct launch, without WebDriver).
`verify-drm-play.mjs` also launches the engine without WebDriver and plays
the Shaka Player 4.7.11 `sintel-widevine` demo stream via the public Shaka
license proxy (the library is cached in `%TEMP%\vf-shaka`, downloaded from
jsDelivr if missing). `verify-import.mjs` drives the real migration wizard against synthetic Chrome,
Edge and Firefox fixtures in `%TEMP%` (your real browser profiles are not read)
and needs geckodriver. `benchmark.mjs` needs stock Firefox 162 installed
(`C:\Program Files\Mozilla Firefox\firefox.exe`). `verify-site.mjs` uses
Playwright with an installed Chrome/Edge and also checks that the GitHub Release
assets are reachable.

## Repository layout

```
src/                  website source (React + Vite)
public/               static site assets: brand/, images/, legal/, updates/, downloads/brand-kit
gecko/launcher/       VeilfinchLauncher.cs (start, prepare, updater, tray)
gecko/installer/      VeilfinchSetup.cs (single-file installer)
gecko/overlay/        veilfinch.cfg, policies.template.json, userChrome.css, primer, docs
gecko/extension/      Veilfinch Start new-tab page extension
scripts/              build-gecko.ps1, build-installer.ps1, gecko_tools.py, verify-gecko.mjs, verify-drm-play.mjs, verify-import.mjs, benchmark.mjs, verify-site.mjs
docs/                 brand kit notes, benchmark.md (benchmark method + results), engine-updates.md (security update plan)
```

## Your data and uninstall

- Installed build: `%LOCALAPPDATA%\Veilfinch` (`Profiles\Default` inside).
  Portable build: `Profiles\Default` next to `Veilfinch.exe`.
- Saved passwords live in `logins.db` and `key4.db` in the profile; they are not
  plain text but are readable by anyone who can use your Windows account.
- Updates live in `<app folder>\updates`.
- Uninstall: close Veilfinch, delete the app folder. That removes the profile too.
  Shortcuts on the Desktop and in the Start menu can be deleted separately.

## Legal and license

- Website terms and privacy policy: `public/legal/terms.html`,
  `public/legal/privacy.html` (served at `/legal/...`). They are plain-language
  templates for an early prototype and are **not legal advice**; have a lawyer
  review them before any commercial launch.
- Veilfinch's own code: MIT (`LICENSE`). Engine and engine changes: MPL-2.0;
  bundled add-ons and fonts keep their licenses. See `NOTICE.md` and
  `gecko/overlay/LICENSE-NOTICES.txt`.
