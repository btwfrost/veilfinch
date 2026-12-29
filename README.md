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
| `Veilfinch-Setup.exe` | `547979878208aecc2c4dbd778be4ce18927f190dbb9eb73981a9631a3e37f23f` |
| `Veilfinch-Portable.zip` | `279791d7e1650d0aee059ab46a13adc09583dce60178a4de4f4b3d34b4b46c8c` |
| `Veilfinch-Update.zip` | `1ac3b464f6bb04c3310d1d3ab62bad8ad8eba288beafa9715d569f1e81b9dcc9` |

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
  - Firefox: bookmarks, browsing history, cookies, saved passwords, form data and
    open windows/tabs.
  - Chrome: bookmarks, history, form data, payment methods and matched add-ons;
    passwords only through Chrome's CSV export (the wizard guides you, and
    Passwords has Import from CSV). Chrome cookies are not imported.
  - Edge: bookmarks, history and reading list (plus legacy Edge passwords from
    Windows Vault); modern Edge passwords and cookies are not offered.
  - Other browsers and the HTML bookmarks file vary by what Firefox supports.
  Firefox's migrators are built into the engine and already enabled by default;
  Veilfinch only had to unblock the wizard in its policy.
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

## What works (checked in `scripts/verify-gecko.mjs`)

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

- **Paid DRM streaming (Netflix, Spotify, Disney+) does NOT work in 0.3.**
  `media.eme.enabled` and Widevine are switched on, but
  `requestMediaKeySystemAccess('com.widevine.alpha')` fails with "Timed out while
  waiting for a CDM update": the profile has no `gmp-widevinecdm`, Mozilla's GMP
  manifest (`aus5.mozilla.org`) returned no update for this build, and Google's
  CRX endpoint returned HTTP 204. This is reported as an INFO note in the check
  (60/60 checks passed, 1 note).
- **Not "faster than Firefox" by measurement.** It is the same Gecko 162 engine
  with tuned preferences. No benchmark was run; the site and README do not claim
  a speed win.
- Import from Chrome/Firefox/Edge: the migration wizard is unblocked by policy
  and Firefox's migrators are present, but an actual import from a second browser
  profile was not exercised end to end. Firefox brings cookies and open tabs;
  Chrome brings passwords only via its CSV export and no cookies; Edge offers
  bookmarks, history and reading list (legacy Edge passwords only).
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
node scripts/verify-gecko.mjs            # 60 checks + 1 INFO note (Widevine)
node scripts/verify-site.mjs http://127.0.0.1:5179   # against `npm run dev` or preview
```

`verify-gecko.mjs` prepares a fresh profile with the real launcher
(`Veilfinch.exe --prepare-only`), drives the built engine through geckodriver
0.36.0, and needs internet for adblock-tester.com, example.com and YouTube.
`verify-site.mjs` uses Playwright with an installed Chrome/Edge and also checks
that the GitHub Release assets are reachable.

## Repository layout

```
src/                  website source (React + Vite)
public/               static site assets: brand/, images/, legal/, updates/, downloads/brand-kit
gecko/launcher/       VeilfinchLauncher.cs (start, prepare, updater, tray)
gecko/installer/      VeilfinchSetup.cs (single-file installer)
gecko/overlay/        veilfinch.cfg, policies.template.json, userChrome.css, primer, docs
gecko/extension/      Veilfinch Start new-tab page extension
scripts/              build-gecko.ps1, build-installer.ps1, gecko_tools.py, verify-gecko.mjs, verify-site.mjs
docs/                 brand kit notes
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
