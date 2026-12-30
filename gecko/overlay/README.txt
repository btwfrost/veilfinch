VEILFINCH 0.3.3 for Windows - "Firefox engine" prototype
========================================================

Everyday browsing, with a Private window that leaves nothing.

Veilfinch runs on a real Firefox engine (Gecko 162, through the open-source
LibreWolf 162.0.1-1 hardened build). Normal windows behave like a fast everyday
browser: history, cookies, site logins, saved passwords, bookmarks, search
suggestions and the disk cache are kept between restarts. Private windows
(Ctrl+Shift+P) keep no history, no search or form history, no cookies and no site
data, and uBlock Origin, ClearURLs and the Veilfinch start page still protect them.

Veilfinch adds its own name and icon everywhere (window, taskbar and Start pin,
Private windows, About window, Task Manager), Light and Dark themes, a clean
start page, a launcher with an updater ("Restart to update"), a single-file
installer, and privacy defaults on top of the engine.

This is an unsigned early build, not a finished product. Read the whole file and
veilfinch.com/legal before you use it with anything important.


INSTALLING
----------
Single file: run Veilfinch-Setup-0.3.3.exe. It installs to
%LOCALAPPDATA%\Veilfinch (or the folder you choose), makes Desktop and Start menu
shortcuts, and starts Veilfinch. Your profile stays in that folder and is kept when
you run the installer again. No administrator rights are needed.

Portable ZIP: extract the whole folder to a place you can write to (Documents or
Desktop, not Program Files) and run Veilfinch.exe. The profile is in
Profiles\Default inside that folder.

Already pinned LibreWolf or an older Veilfinch to the taskbar? On start Veilfinch
keeps your pin working: an old "LibreWolf.lnk" taskbar or Start pin that starts
this app is replaced by a "Veilfinch.lnk" pin for Veilfinch.exe in the same folder
(a pin of a separate LibreWolf install, or of Firefox, is left alone). A
"Veilfinch.lnk" pin is kept as it is; it is repaired only if it points at an old
name or a temporary folder. Updates replace files in place, so Veilfinch.exe never
moves and your pin stays across updates - you do not have to pin it again.

On the very first start the launcher prepares the profile hidden for a few seconds
(installs the bundled add-ons, sets the start page as homepage), then the browser
window opens on the Veilfinch start page. Later starts open the window straight away.

Windows warns ("Windows protected your PC") because the build is not code-signed
yet. Choose "More info" then "Run anyway" only if you trust where you got the file.

Requirements: Windows 10 or 11, 64-bit; the .NET Framework 4.x that ships with
Windows; internet access for websites (uBlock Origin downloads its filter lists on
first run).


NORMAL WINDOWS AND PRIVATE WINDOWS
----------------------------------
Normal windows (default):
  - History works and is kept when you close Veilfinch (browser history page:
    Ctrl+H). Search and form history work too.
  - Cookies, site logins, bookmarks, saved passwords, add-on data, settings and the
    disk cache are kept. Search suggestions from DuckDuckGo are on.
  - Delete anything you want at any time from Settings > Privacy & Security or with
    Ctrl+Shift+Del.

Private windows (Ctrl+Shift+P, or menu > New private window):
  - No history is recorded. Nothing you type in the address bar or search box is
    saved as search or form history. No cookies, site data or cache are kept after
    the window closes. Search suggestions are off in Private windows, so what you
    type is not sent to the search engine as you type.
  - uBlock Origin, ClearURLs and the Veilfinch start page run there too, so ads and
    trackers are blocked the same way as in normal windows.
  - Saved passwords and bookmarks (stored on this PC) are still available when you
    ask for them; nothing from the Private window is saved back.

"Clear history and data when Veilfinch closes" and LibreWolf's old clear-on-shutdown
defaults are switched off on every start (also in profiles made by older builds),
so normal windows always keep cookies and history. Only Private windows keep
nothing.

Tabs and session logins come back after a crash or forced close
(browser.sessionstore.resume_from_crash = true; LibreWolf had this off), also for
HTTPS sites, because the session store keeps all session data again
(browser.sessionstore.privacy_level = 0, the Firefox default; LibreWolf used 2 and
0.3.1 used 1, which skipped HTTPS session cookies). A website login stored in a
cookie with its own expiry date (Netflix, banks, shops, mail) stays until that
date; a site that keeps the login only in the session still signs you out when
you close the browser normally, as in Firefox.

Encrypted DNS, strict tracking protection, HTTPS-Only mode, targeted Fingerprinting
Protection and the rest of the hardening still apply in both kinds of window.


THEMES AND START PAGE
---------------------
- Browser chrome: open menu > Add-ons and themes (Ctrl+Shift+A) > Themes and
  choose System (Default), Light or Dark; Settings > Appearance has a "Manage
  Veilfinch themes" link to that page. Veilfinch's own colours follow the
  choice: Night Ink (dark green, cream text, lime accent) in dark mode, Warm Paper
  (warm off-white, dark green text) in light mode. If a future engine version
  changes its internal selectors, the browser still works; only the colours fall
  back to the standard theme.
- Start page: a clean, local page with one search box (DuckDuckGo), six compact
  quick links, your latest 8 bookmarks (updated live) and a small theme button
  (Auto > Light > Dark). The choice is saved on this PC. The page uses Windows
  system fonts and loads nothing from the internet; it shows a "Private window"
  badge in Private windows. Press / to jump to the search box.
- The start page and the browser theme are separate: the page button changes only
  the page; the browser chrome follows the theme chosen on that page.


WHAT WORKS (AND HOW IT WAS CHECKED)
-----------------------------------
- Branding: the browser says Veilfinch in the title bar, taskbar/Start pin, Private
  windows, Settings, the About window, the about:librewolf page (now an about
  Veilfinch page), error pages, Task Manager (Services.appinfo.name) and the start
  page. No "LibreWolf" or "Firefox" name is left in the en-US browser/toolkit UI
  text files, and the logos, wordmark and private-window pictures are Veilfinch
  art. The helper programs in the engine folder (plugin-container.exe,
  nmhproxy.exe, notification-helper.exe, desktop-launcher.exe, uninstall\helper.exe)
  also carry Veilfinch version info, so Task Manager's Details list does not say
  LibreWolf. The engine makes no Start menu shortcuts on first start; the
  installer creates the Veilfinch shortcuts. The user agent is the standard
  Firefox 162 one, with no extra token, so services treat Veilfinch exactly like
  Firefox:
    Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0
  Pages that show the browser name from the user agent therefore say Firefox; the
  window title, taskbar/Start pin and About window say Veilfinch.
  Internal engine names (librewolf.cfg, librewolf.* prefs) and the
  LibreWolf/Firefox credits (LICENSE-NOTICES.txt, about:buildconfig, DevTools
  credits) stay, because this is LibreWolf and Firefox (MPL-2.0) underneath.
- Firefox add-ons: add-ons from addons.mozilla.org install and run as in Firefox
  (only the three bundled add-ons were exercised in the build check). Open menu
  (three lines) > Add-ons and themes, or Ctrl+Shift+A. Bundled:
    * uBlock Origin 1.78.2 - blocks ads, trackers and malware hosts. Installed
      enabled and pinned on the toolbar by default; scored 100/100 on
      adblock-tester.com in the live check. Runs in Private windows too.
      (The uBlock button looks grey/dim on the Veilfinch start page and on other
      browsers' protected pages: Firefox does not let extensions run on its own
      local pages. On normal websites it is active and shows its normal badge.)
    * ClearURLs 1.28.0 - removes tracking parameters (utm_*, fbclid, ...) from links.
    * Veilfinch Start 0.3.3 - the local start page (search, quick links, your
      bookmarks, Auto/Light/Dark theme). Managed by policy; stays installed.
  Chrome extensions do not run on the Firefox engine.
- Bookmarks: Ctrl+D to bookmark (star turns yellow), Ctrl+Shift+O for the library,
  Ctrl+B for the toolbar. Your latest bookmarks appear on the start page.
- Saved passwords and autofill: built-in Firefox password manager is ON. Save when
  asked (key icon in the address bar); saved logins fill in automatically. Manager:
  menu > Passwords, or about:logins. (Ctrl+Shift+B toggles the bookmarks toolbar.)
  Password generator, address autofill and credit-card autofill are enabled (check
  card autofill before relying on it). Logins are stored only on this PC in
  logins.db and key4.db; Mozilla breach-alert lookups are off.
- Import from other browsers: Settings > General > Import browser data opens
  Firefox's built-in migration wizard (Veilfinch's policies.json sets
  DisableProfileImport = false). In the 0.3 end-to-end check
  (scripts\verify-import.mjs, 18/18 checks) the real wizard imported:
    * Chrome (Windows): bookmarks and history. Passwords are offered through
      Chrome's CSV export flow (not tested). Chrome cookies and open tabs are not
      offered; form data, payment methods and matched add-ons only appear when the
      profile has them.
    * Edge: favorites (bookmarks) and history. Cookies and open tabs are not
      offered.
    * Other Chromium browsers use the same engine code but were not tested.
  Firefox and LibreWolf profiles are NOT offered in this wizard: Firefox's own
  profile migrator only runs during a profile refresh, and Veilfinch has no
  profile-refresh screen. (In the test, that startup-migration path copied
  bookmarks, history, saved passwords, form data and cookies, and did not copy
  open tabs.)
  Chrome extensions do not run on the Firefox engine.
- Video: MP4 (H.264/AAC) and WebM (VP9/Opus) play with hardware acceleration; AV1
  codec support is reported (no AV1 file was played in the check). YouTube uses
  these formats and plays. Widevine DRM is switched on and works in our tests:
  the engine downloaded the Widevine component on demand (version 4.10.3112.0) and
  played an encrypted Shaka Player demo stream (license acquired, 6.78 s played).
- Streaming sites such as Netflix: LibreWolf turns Resist Fingerprinting (RFP) on.
  RFP makes the browser report rounded screen sizes, a fake timezone and blocked
  APIs, and streaming sites then reject the session ("session expired", automatic
  sign-out). Veilfinch leaves RFP OFF, keeps Firefox's targeted Fingerprinting
  Protection (FPP), forces DRM on every start (media.eme.enabled,
  media.gmp-widevinecdm.enabled, media.gmp-manager.updateEnabled and
  media.eme.require-app-approval=false; Widevine and its updates come from Mozilla
  as in Firefox), sends the standard Firefox user agent and allows autoplay so
  players can start the next episode (Firefox blocks audio by default; change it
  in Settings > Privacy). Normal windows keep cookies with their expiry
  date (also HttpOnly cookies) and local storage across restarts, and they do not
  clear anything on close. The check saves a login-style HttpOnly cookie, a script
  cookie and localStorage, closes the browser, and after the restart confirms that
  the HttpOnly cookie is still in cookies.sqlite with its expiry date and is sent to
  the local test server again, and that the script cookie and localStorage are
  still readable. Netflix was not tested with an account in this build (no test
  account); on our test PC Netflix's server had already stopped accepting the
  saved Netflix cookies (it sent the browser back to the sign-in page), so sign in
  again after updating. Account playback itself is unverified. Resist
  Fingerprinting can be turned on in about:config - some sites, including
  streaming services, may then sign you out again.
- Speed: the Firefox multi-process engine with the disk cache ON (500 MB cap),
  memory media cache, 8 connections per server and session saving once a minute.
  A small headless benchmark against stock Firefox 162 on one PC
  (scripts\benchmark.mjs, results in docs\benchmark.md) found startup (1481 vs
  1545 ms), JavaScript (50 vs 59 ms) and DOM work (50 vs 45 ms) about equal;
  Firefox loaded the test pages faster (local page 100 vs 68 ms, YouTube home
  1050 vs 710 ms); Veilfinch used less memory after the local page (455 vs 668 MB).
  This is not a speed win and "faster" remains a goal, not a measured fact.
- Standard browser features: tabs, downloads, print, PDF viewer, reader mode,
  DuckDuckGo search, translator, bookmarks, history, zoom, developer tools.
- Settings: every Firefox setting works (Ctrl+,). The Settings page, the About
  window and the theme picker carry the Veilfinch name and icons.


UPDATES ("RESTART TO UPDATE")
----------------------------
At every start Veilfinch.exe starts a small helper process (Veilfinch.exe
--download-update) that checks https://veilfinch.com/updates/stable.json. The
request contains no browsing data, only an IP address and a Veilfinch-Updater user
agent. The manifest must name an https:// URL and a 64-character SHA-256
checksum; anything else is rejected as bad-manifest. The connection uses TLS 1.2
or 1.3 with normal certificate checks. If a newer version exists the helper
downloads the update ZIP, checks its SHA-256 and marks it pending. An interrupted
download continues from the partial file on the next start (HTTP Range), so a slow
line does not start again from zero. The helper keeps going if you close the
browser early and the next start installs the finished update automatically.
The launcher stays with the browser for the whole session (only one launcher per
app folder owns the update session, so a second launch opens another window in
the same browser without a second tray icon or apply attempt) and checks again
every 6 hours while the browser stays open, as Firefox does. While the browser runs and
the update is ready, a notification-area icon says "Restart to update to X". Click
it (or the tray menu) to close Veilfinch, install the update and start
Veilfinch.exe again; choose "Later" and it is installed on the next start. If you
close the browser while an update is ready, it is applied at once and nothing is
reopened.
The running Veilfinch.exe cannot be overwritten on Windows, so the launcher
renames itself to Veilfinch.exe.old, puts the new launcher in place, and deletes
the .old file on the next start. Profiles (your data) are never touched by
updates; the update ZIP is not allowed to replace the root Profiles or updates
folders. If applying fails, the failure is written to updates\apply.log and the
browser reopens with the old files.

Important for old builds: 0.3.0 and 0.3.1 could not download updates at all. Their
updater used .NET Framework's default old TLS settings, which veilfinch.com
refuses ("Could not create SSL/TLS secure channel"). 0.3.2 is the first build
whose update check works over HTTPS. If you run 0.3.0 or 0.3.1, install 0.3.2 once
by hand with the Setup EXE or the Portable ZIP; updates work on their own after
that. The check is not code-signed, so HTTPS plus the SHA-256 in the manifest is
the integrity check. Without internet, Veilfinch starts normally and the helper
exits quietly.

Engine security updates (Firefox/LibreWolf): an automated check
(scripts\check-engine-updates.mjs, run daily by the GitHub workflow
.github\workflows\engine-update-check.yml and by "npm run engine:check") compares
the bundled engine with the latest LibreWolf release and its SHA-256, the latest
Firefox release and the newest Mozilla security advisories. When an update is due
the workflow fails (GitHub sends a failure e-mail and the job opens a reminder
issue); the maintainer then follows docs\engine-updates.md. The check only tells
the maintainer; it does not change your browser.


WHAT THE LAUNCHER MANAGES
-------------------------
On every start Veilfinch.exe:
  - applies a pending update (if one was downloaded);
  - removes leftovers of LibreWolf-branded builds: engine\librewolf.ico, an old
    engine\librewolf.exe, and shortcuts named "LibreWolf.lnk" or "LibreWolf Private
    Browsing.lnk" on the Desktop, in the Start menu and in the taskbar / Start pins
    ("User Pinned") that point at this app or an old build folder in %TEMP%
    (shortcuts of a separate LibreWolf or Firefox install are left alone);
  - writes engine\distribution\policies.json so the bundled add-ons load from this
    folder (move or rename the folder freely);
  - copies the theme (distribution\veilfinch\chrome\userChrome.css) into the
    profile's chrome folder (Night Ink in dark mode, Warm Paper in light mode);
  - rewrites the profile's user.js (browser.newtab.preload=false,
    browser.startup.page=1, browser.startup.homepage = Veilfinch start page,
    clear-on-shutdown off, cookies kept until their own expiry date, and the user
    agent: the standard Firefox 162 one, without an extra token).
Other settings you change in Settings or about:config are not touched. Editing
user.js or the theme by hand lasts until the next start.
Command-line helpers (for testers): --prepare-only, --check-update, --apply-update,
--download-update.
Environment variables: VEILFINCH_PROFILE_DIR (profile folder), VEILFINCH_UPDATE_URL
(update manifest), VEILFINCH_NO_UPDATE_CHECK=1, VEILFINCH_NO_TRAY=1.


HARDENING (kept on top of LibreWolf's privacy base)
---------------------------------------------------
- Enhanced Tracking Protection: Strict; total cookie protection; query-parameter
  stripping; trimmed Referer; WebRTC local-IP protection; session store keeps all
  session data, HTTPS included (browser.sessionstore.privacy_level = 0, the
  Firefox default).
- Targeted Fingerprinting Protection (FPP) on in normal and Private windows; Resist
  Fingerprinting off by default (see "Streaming sites such as Netflix" above).
  Telemetry, studies, Firefox Home / sponsored content, Pocket, Mozilla
  suggestions, "More from Mozilla", AI chat and smart features are off (many locked
  by policy); Firefox Accounts / Sync off.
- HTTPS-Only mode; encrypted DNS (DNS-over-HTTPS) to Quad9 with system fallback
  (network.trr.mode = 2) - changeable in Settings.
- Three protection layers: uBlock Origin, Firefox tracking protection (Strict) and
  ClearURLs + Firefox query stripping.
- Unsigned add-ons allowed (xpinstall.signatures.required = false); prefer
  addons.mozilla.org, and only install add-ons you trust.
- No Safe Browsing lookups (LibreWolf base), so addresses you visit are not sent to
  Google. Check links before you open them.
- Form history, search history and cookies are stored only on this PC (normal
  windows) and cleared when you delete them or use a Private window.

Note for testers: scripts injected by automation (WebDriver) and loopback
(127.0.0.1) pages are not filtered by uBlock Origin; stock LibreWolf behaves the
same. Use a normal website (adblock-tester.com) to see uBlock at work.


WHAT THIS BUILD DOES NOT DO
---------------------------
- Paid DRM streaming (Netflix, Spotify, Disney+ ...) was not tested with an
  account. Widevine works in our tests, RFP is off, DRM is forced on, Widevine
  updates are on and the user agent is the standard Firefox one, but account
  playback itself is unverified (after updating, sign in to Netflix again).
- It does not hide your IP address. No VPN or relay is included.
- Chrome extensions do not run (Firefox engine).
- Not a new engine: Firefox 162 via LibreWolf 162.0.1-1, with Veilfinch's launcher,
  branding, prefs, themes, policies, installer, updater and start page. Deeper
  engine work and Veilfinch encrypted sync are future work.
- No independent security audit; unsigned; no Microsoft Store listing. Firefox's
  own updater is off (policies); Veilfinch's updater only fetches Veilfinch builds.
- Windows 10, ARM64, touch, screen readers and multi-monitor setups were not tested.
- Internal engine identifiers still use the upstream name (librewolf.cfg,
  librewolf.* preferences, the about:librewolf protocol and a few fallback/error
  strings). Credits: LICENSE-NOTICES.txt.
- Windows shell surfaces (pinned taskbar tile, Start tile, toasts, and launching
  private_browsing.exe on its own) were not opened in a real desktop session by
  the automated checks. The launcher converts old LibreWolf pin shortcuts to
  Veilfinch pins on start and keeps or repairs Veilfinch pins; the shortcut files
  are checked, but how Windows redraws a pin after the conversion was not seen.
  The tray icon and its balloon were not seen, and a click on "Restart to update"
  (close, apply, relaunch) was not clicked in a real desktop session; the session
  code was exercised in windowed launches, including a staged pending update that
  was detected while running and applied when the window closed. If a taskbar
  button still shows the old name/icon, unpin it, sign out and in again, and pin
  the Veilfinch shortcut. If a pin is missing, pin Veilfinch once from the Start
  menu.
- Legal documents (veilfinch.com/legal/terms.html, privacy.html) are plain-language
  templates for an early prototype and are not legal advice.


WHERE YOUR DATA LIVES
---------------------
- Installed build: %LOCALAPPDATA%\Veilfinch\Profiles\Default. Portable build:
  Profiles\Default next to Veilfinch.exe. Delete that profile folder to reset
  Veilfinch (the next start runs the hidden first-run setup again).
- The install folder must be writable (policies.json and updates live there). The
  installer uses %LOCALAPPDATA% for that reason.
- Saved passwords: profile files logins.db and key4.db. They are not plain text but
  are readable by anyone who can use your Windows account. Use a Windows password
  and a dedicated password manager for high-value accounts.
- Updates: <install folder>\updates (pending.zip, pending.txt, applied.txt, apply.log).
- Set VEILFINCH_PROFILE_DIR to use a profile in another folder.


SMOKE TEST (for testers)
------------------------
scripts\verify-gecko.mjs prepares a fresh profile with the real launcher
(Veilfinch.exe --prepare-only), starts the engine through geckodriver and checks:
first-run add-on install, start page (copy, clean layout with no web fonts, theme
switch Auto/Light/Dark, private badge only in Private windows), uBlock Origin
enabled and pinned on the toolbar, browser theme switch with the Light and Dark
built-in themes (light + dark toolbar colours from userChrome.css), hardening prefs,
normal-mode settings (history kept, cookies kept, cookie lifetime, disk cache on,
search suggestions on, private search suggestions off), Resist Fingerprinting off
with FPP on, the standard Firefox user agent (no extra token), DRM forced on, branding scan (no LibreWolf or
Firefox names in en-US UI text, Veilfinch brand art, About dialog, about page,
AppConstants, application.ini, taskbar tile manifests), runtime app name and window
title, password and DRM config defaults, codecs and real MP4/WebM playback, uBlock
Origin on adblock-tester.com, ClearURLs stripping, saved-login storage and form
autofill, bookmarks, history kept after a clean shutdown, data persisted across a
restart (saved login, bookmark, HttpOnly login cookie with expiry, script cookie
and localStorage), a live Private window opened through the browser that leaves no
history or cookies, the updater (check -> download -> apply, HTTPS Range resume,
and a real HTTPS request to the live veilfinch.com update feed),
the automated engine security update check (scripts\check-engine-updates.mjs), and
Widevine DRM with a direct launch (no WebDriver): the CDM downloads and the key
system is granted. Import is tested separately by scripts\verify-import.mjs (real
wizard against synthetic Chrome and Edge profiles) and speed by
scripts\benchmark.mjs; results are in the project README.md.


CREDITS, LICENCE AND STATUS
---------------------------
Engine and hardening base: LibreWolf 162.0.1-1 and Mozilla Firefox 162 (MPL-2.0).
Add-ons: uBlock Origin 1.78.2 (GPL-3.0-or-later, unmodified signed XPI from
addons.mozilla.org), ClearURLs 1.28.0 (LGPL-3.0, unmodified signed XPI).
The start page uses Windows system fonts only; no web fonts are bundled.
Veilfinch's own code is MIT-licensed (see the GitHub repo
github.com/btwfrost/veilfinch). See LICENSE-NOTICES.txt for engine changes.

"Veilfinch" and veilfinch.com: the domain veilfinch.com is registered and serves
this project. No formal trademark search has been done. Veilfinch is not affiliated
with Mozilla or LibreWolf.

Prototype 0.3.3 (Firefox engine), December 2026. Free prototype.
There is no paid plan for now. No ads, no data sale, no account.
