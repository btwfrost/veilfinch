VEILFINCH 0.4.20 for Windows - "Firefox engine" prototype
========================================================

Everyday browsing, with a Private window that leaves nothing.

Veilfinch runs on the official Firefox ESR 153.9.0 engine (Gecko 153). The engine
binaries firefox.exe, plugin-container.exe and xul.dll are unmodified Mozilla
builds with valid VMP signatures, which Netflix and other Widevine services
require. Veilfinch runs a branded copy of firefox.exe (veilfinch-engine.exe)
with the bird icon and Veilfinch name and version info, so Windows Task Manager
shows Veilfinch. Normal windows behave like a fast everyday
browser: history, cookies, site logins, saved passwords, bookmarks, search
suggestions and the disk cache are kept between restarts. Private windows
(Ctrl+Shift+P) keep no history, no search or form history, no cookies and no site
data, and uBlock Origin and the Veilfinch start page still protect them.

Veilfinch adds its own name and icon to the window, taskbar, Start pin,
Private windows, About window and Task Manager. Netflix playback with a real
account is confirmed working (maintainer report, 1 January 2027). It adds Light
and Dark themes, a clean
start page, a launcher with an updater (Check for Updates, Restart to update), a
single-file installer, and privacy defaults on top of the engine.

This is an unsigned early build, not a finished product. Read the whole file and
veilfinch.com/legal before you use it with anything important.


INSTALLING
----------
Single file: run Veilfinch-Setup-0.4.20.exe. It installs to
%LOCALAPPDATA%\Veilfinch (or the folder you choose), makes Desktop and Start menu
shortcuts, shows a short "installed" message, and then opens Veilfinch by itself.
Silent installs (--silent) also start Veilfinch unless you add --no-launch. Your
profile stays in that folder and is kept when you run the installer again. No
administrator rights are needed. Setup checks the SHA-256 of its own payload
before it extracts anything: a damaged Setup stops with exit code 3 and changes
nothing. It also stops before copying if Veilfinch is running from the target
folder or a file there is locked (exit code 1). `Veilfinch-Setup.exe
--self-check` verifies the payload without installing.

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
  - uBlock Origin and the Veilfinch start page run there too, so ads and trackers
    are blocked the same way as in normal windows.
  - Saved passwords and bookmarks (stored on this PC) are still available when you
    ask for them; nothing from the Private window is saved back.
  - Add-ons you install yourself: uBlock Origin and Veilfinch Start always run in
    Private windows. Since 0.4.7 every other add-on you install also runs in
    Private windows at once, as in Firefox: you do not need to download it again
    in a Private window or tick a box. The Run in Private Windows switch still
    works: open menu > Add-ons and themes > the add-on > Run in Private Windows
    and choose Don't Allow to keep that add-on out of Private windows. Veilfinch
    remembers the choice after a restart. If an add-on still seems missing in a
    Private window that was already open, reload the page once. The icon of a
    new add-on sits in the Extensions menu (puzzle-piece icon on the toolbar)
    until you pin it: right-click the icon > Pin to Toolbar.
  - Checked in 0.4.3 with "I still don't care about cookies" 1.1.9: it runs in a
    real Private window and handles a cookie banner there. The bundled "Forget
    this site" button in a Private window now clears that window's cookies at
    once; Firefox does not let extensions clear private localStorage or
    IndexedDB before the window closes, so the popup says the storage clears
    when you close the window.
  - Checked in 0.4.4: any user-installed add-on works this way. verify-gecko
    installs a synthetic unsigned add-on, allows it in Private windows, and
    confirms that its content script runs in a real Private window. Before
    0.4.4 only the bundled cookie extension was tested there.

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

Encrypted DNS, HTTPS-Only mode and baseline fingerprinting protection still apply
in both kinds of window. Enhanced Tracking Protection uses the Standard
category; in this engine build the tracking-protection lists are off, so uBlock
Origin does the list-based blocking (see HARDENING below).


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
  quick links, your latest 8 bookmarks (updated live), a small theme button, a Private window
  button and a "What you get" strip (uBlock Origin on, Encrypted DNS (Quad9), No tracking,
  no telemetry, Private window keeps nothing). On first start it shows a welcome card with
  three steps: bring your bookmarks (Chrome, Edge or Firefox import), make Veilfinch your default
  browser, try a Private window. "Got it, hide this" hides the card for good. The toolbar
  button "Forget this site" clears cookies, site storage and cache for the site in the
  active tab only (other sites stay signed in; history, downloads and saved passwords are
  not touched). The theme button cycles Auto > Light > Dark (Auto follows Windows). The
  choice is saved on this PC. The page uses Windows system fonts and loads nothing from
  the internet; it shows a "Private window" badge in Private windows. Press / to jump to
  the search box.
- The start page and the browser theme are separate: the page button changes only
  the page; the browser chrome follows the theme chosen on that page.


WHAT WORKS (AND HOW IT WAS CHECKED)
-----------------------------------
- Branding: the browser says Veilfinch in the title bar, taskbar/Start pin, Private
  windows, Settings, the About window, the about page, error pages, the start page
  and Windows Task Manager. Since 0.4.16 the launcher runs the branded engine copy
  veilfinch-engine.exe (bird icon, Veilfinch name and version info via rcedit), so
  Task Manager shows Veilfinch with the bird logo. The original Mozilla-signed
  firefox.exe, plugin-container.exe, xul.dll and their .sig files stay unmodified
  in engine\ for the Widevine VMP check (Netflix); a Details-list look at those
  signed helpers keeps their Mozilla build info. No "LibreWolf" or "Firefox" name
  is left in the en-US browser/toolkit UI text files, and the logos, wordmark and
  private-window pictures are Veilfinch art. The engine makes no Start menu
  shortcuts on first start; the installer creates the Veilfinch shortcuts. The
  user agent is the standard Firefox ESR 153 one, with no extra token, so services
  treat Veilfinch exactly like Firefox ESR 153:
    Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0
  Pages that show the browser name from the user agent therefore say Firefox; the
  window title, taskbar/Start pin, About window and Task Manager say Veilfinch.
  Internal engine names (librewolf.* prefs from the settings base; the settings
  layer itself is veilfinch.cfg) and the LibreWolf/Firefox credits
  (LICENSE-NOTICES.txt, about:buildconfig, DevTools credits) stay, because this is
  Firefox (MPL-2.0) underneath with a LibreWolf settings base.
- Firefox add-ons: add-ons from addons.mozilla.org install and run as in Firefox.
  uBlock Origin and Veilfinch Start come bundled; since 0.3.10 the build check
  also installs "I still don't care about cookies" from addons.mozilla.org with
  the "Allow this extension to run in private windows" box ticked and checks it
  in a real Private window (since 0.3.11 the check also clicks the real Allow /
  Don't Allow control on the add-on's about:addons page). Since 0.4.17 Private
  windows run only the add-ons you allow for Private windows: the install panel
  box "Allow this extension to run in private windows", or Add-ons and themes
  (Ctrl+Shift+A) > the add-on > Run in Private Windows > Allow. Add-ons you do
  not allow stay off in Private windows; builds 0.4.7 to 0.4.16 auto-allowed
  every installed add-on, and 0.4.17 removes that automatic grant once on the
  first start. Open menu
  (three lines) > Add-ons and themes, or Ctrl+Shift+A. Bundled:
    * uBlock Origin 1.78.2 - blocks ads, trackers and malware hosts. Installed
      enabled and pinned on the toolbar by default; scored 100/100 on
      adblock-tester.com in the live check. Runs in Private windows too.
      (The uBlock button looks grey/dim on the Veilfinch start page and on other
      browsers' protected pages: Firefox does not let extensions run on its own
      local pages. On normal websites it is active and shows its normal badge.)
    * Veilfinch Start 0.4.20 - the local start page (search, customizable quick
      links and sections via the Customize button, your bookmarks with a working
      Manage bookmarks button, Auto/Light/Dark theme, welcome card, Private
      window button, an optional free hide.me VPN card with setup steps) and the
      "Forget this site" toolbar button. Managed by policy; stays installed.
  ClearURLs, bundled up to 0.3.7, is no longer included: its Netflix rule removed
  the jbv, tctx and trackId parameters from Netflix links and requests, so
  episode and season links on show pages lost their target. Since 0.3.9 Veilfinch
  also removes the old bundled ClearURLs add-on from existing profiles: on the
  first start the hidden primer uninstalls it (the 0.3.8 update no longer
  installed it, but Firefox keeps an add-on that is already installed) and the
  leftover clearurls.xpi is deleted from the engine folder. The cleanup runs once
  only: a ClearURLs you install yourself later from addons.mozilla.org stays
  installed like any other Firefox add-on.
  Chrome extensions do not run on the Firefox engine.
- Bookmarks: Ctrl+D to bookmark (star turns yellow), Ctrl+Shift+O for the library,
  Ctrl+B for the toolbar. Your latest bookmarks appear on the start page.
- Saved passwords and autofill: built-in Firefox password manager is ON. Save when
  asked (key icon in the address bar); saved logins fill in automatically. Manager:
  menu > Passwords, or about:logins. (Ctrl+Shift+B toggles the bookmarks toolbar.)
  Password generator, address autofill and credit-card autofill are enabled (check
  card autofill before relying on it). Logins are stored only on this PC in
  logins.db and key4.db; Mozilla breach-alert lookups are off.
- Import from other browsers: Settings > Account and sync > Import browser data
  (Settings > General > Import browser data in the old layout) opens
  Firefox's built-in migration wizard (Veilfinch's policies.json sets
  DisableProfileImport = false). Since 0.4.4 the wizard also lists Firefox. In the
  end-to-end check (scripts\verify-import.mjs, 27/27 checks) the real wizard
  imported:
    * Chrome (Windows): bookmarks and history. Passwords are offered through
      Chrome's CSV export flow (not tested). Chrome cookies and open tabs are not
      offered; form data, payment methods and matched add-ons only appear when the
      profile has them.
    * Edge: favorites (bookmarks) and history. Cookies and open tabs are not
      offered.
    * Firefox: bookmarks, history and form history, merged into existing
      Veilfinch data. Cookies, saved passwords and open tabs are NOT imported.
    * Other Chromium browsers use the same engine code but were not tested.
      LibreWolf is not listed separately by the wizard.
  Chrome extensions do not run on the Firefox engine.
- Video: MP4 (H.264/AAC) and WebM (VP9/Opus) play with hardware acceleration;
  AV1 codec support is reported (no AV1 file was played in the check). YouTube
  uses these formats and plays. Hardware video decoding is a user pref since
  0.3.10 (media.hardware-video-decoding.enabled) so an old profile cannot leave
  it off; Firefox falls back to software decoding when a GPU or driver cannot
  decode. The media memory cache is 256 MB (128 MB before 0.3.10), which
  matters in Private windows because their media cache lives in memory only.
  Checked in 0.3.10 with local files in a normal window and in a real Private
  window: 960x540 MP4 and WebM and 1920x1080 H.264 MP4 played with 0 dropped
  frames (getVideoPlaybackQuality: 119, 119 and 268 frames). That check ran
  headless; smooth playback on a screen with a GPU and DRM video with a real
  streaming account were not measured.
  Widevine DRM is switched on and works in our tests:
  the engine downloaded the Widevine component on demand (version 4.10.3112.0) and
  played an encrypted Shaka Player demo stream (license acquired, 6.82 s, 164 frames; built 0.4.7 engine, CDM 4.10.3112.0).
- Streaming sites such as Netflix: LibreWolf turns Resist Fingerprinting (RFP) on.
  RFP makes the browser report rounded screen sizes, a fake timezone and blocked
  APIs, and streaming sites then reject the session ("session expired", automatic
  sign-out). Veilfinch leaves RFP OFF, keeps Firefox's Standard fingerprinting
  defaults (baseline protection on, full FPP off), forces DRM on every start (media.eme.enabled,
  media.gmp-widevinecdm.enabled, media.gmp-manager.updateEnabled and
  media.eme.require-app-approval=false; Widevine and its updates come from Mozilla
  as in Firefox), sends the standard Firefox user agent and allows autoplay so
  players can start the next episode (Firefox blocks audio by default; change it
  in Settings > Privacy).
  Since 0.3.4 web pages use the engine's Standard content settings instead of
  LibreWolf's extra restrictions: Enhanced Tracking Protection category is
  Standard (not Strict, not Custom). In this engine build the tracking-protection
  lists are off at that category, as the LibreWolf base sets them; Total Cookie
  Protection and bounce tracking protection mode 3 are on. Third-party cookies
  are stored partitioned to the top-level site, as in Firefox: LibreWolf's
  network.cookie.cookieBehavior.optInPartitioning=true rejected every foreign
  cookie without the Partitioned attribute (on netflix.com it rejected Google
  reCAPTCHA's _GRECAPTCHA cookie on the sign-in page); since 0.3.11 both
  optInPartitioning prefs are false again (Firefox default), checked on the live
  netflix.com/login page.
  Since 0.3.12 the TLS handshake and the network prefs match stock Firefox too:
  security.tls.enable_mlkem1024 and security.tls.enable_mldsa are false again
  (LibreWolf's CNSA 2.0 extras added an ML-KEM-1024 key share and ML-DSA
  signatures to the ClientHello). Measured with tls.peet.ws on the same PC
  against stock Firefox 162.0.2: JA3 9d42e90b0225e779f03141ddcd699df2, JA4
  t13d1517h2_8daaf6152771_3cbfd9057e0d, peetprint a4bbbc7e3adf3db97d276fd0adb1efc4
  = the values of stock Firefox (before: JA3 1125367924f16778a24046f3a1723df3,
  JA4 t13d1517h2_8daaf6152771_3e75d33ae6cf, peetprint
  b6894ca054916871f723a16c5b65f62a). HTTP/2 fingerprint and headers already
  matched. network.dns.preferIPv6 is false again (Firefox default): LibreWolf
  preferred IPv6, and on a PC where IPv6 does not work netflix.com connections
  start on the dead path first. network.http.max-persistent-connections-per-server
  is 6 again (Firefox default; 8 before). DNS-over-HTTPS to Quad9, no DNS/link
  prefetch, no captive-portal or connectivity checks to Mozilla and 0-RTT off
  stay different on purpose: they do not change cookies, the ClientHello or
  logins. Since 0.3.13 DoH uses GET as in Firefox (network.trr.useGET), and
  Private windows send the Sec-GPC header as in Firefox (normal windows send
  none). HTTP/3 is on as in Firefox. OCSP stays off (LibreWolf) while
  revocation checking uses CRLite mode 2 and OCSP stapling as in Firefox, so
  certificate authorities get no query for each site you visit. HTTPS-Only
  mode, strict certificate pinning, punycode host names and no auto-trusted
  MITM roots are as strict as Firefox or stricter. Custom
  query-parameter stripping is not set; uBlock Origin's default filters remove
  tracking parameters such as utm_*, tctx and trackId from many links,
  including netflix.com, and keep Netflix's jbv (checked in 0.3.10 with uBlock
  on and off: with uBlock off the same netflix.com link kept every parameter,
  and the engine's own list does not touch Netflix parameters). Referer is
  sent as in Firefox (XOriginTrimmingPolicy 0), sendBeacon works, temporary
  redirects open without a prompt and subresource HTTP auth is allowed. uBlock Origin blocks ads and trackers in normal and
  Private windows. No bundled add-on rewrites links: ClearURLs (bundled up to
  0.3.7) stripped Netflix's jbv, tctx and trackId and is gone since 0.3.8, so
  episode and season links on streaming sites open as they were written.
  Normal windows keep cookies with their expiry date (also HttpOnly cookies) and
  local storage across restarts; the launcher writes
  privacy.clearOnShutdown_v2.cookiesAndStorage=false as well, and nothing is
  cleared on close. The check saves a login-style HttpOnly cookie, a script
  cookie and localStorage, closes the browser, and after the restart confirms that
  the HttpOnly cookie is still in cookies.sqlite with its expiry date and is sent to
  the local test server again, and that the script cookie and localStorage are
  still readable.
  Since 0.3.6 WebGL works like Firefox: LibreWolf's per-site WebGL permission
  prompt (librewolf.webgl.prompt) is off, so pages no longer say "WebGL is
  currently disabled." until you click Allow.
  Since 0.3.8 the ClearURLs extension is no longer bundled (see the add-on list
  above), and since 0.3.9 it is also uninstalled once from existing profiles on
  start: 0.3.8 updates left ClearURLs active, which kept breaking Netflix links.
  Netflix episode and season links keep their jbv parameter again (uBlock
  Origin's default filters still drop the tracking tags tctx, trackId and utm_*
  from netflix.com URLs; jbv stays, checked in 0.3.10).
  The Netflix playback error (the play request answered UNAUTHENTICATED, then
  "session expired" and the sign-in page) still has no proven browser-side
  cause for playback. Veilfinch sends the same cookies and headers as Firefox
  in our checks, DRM/WebGL/UA are standard, and the link rewriting that broke
  show-page episodes is gone.
  For the "Something's not quite right" profile error, Netflix's help says to
  clear the Netflix cookie and site data, and Netflix moved its profile-switch
  path on 23 December 2026 (the old path returns 404). Versions 0.4.2 to 0.4.5
  cleared netflix.com cookies, site storage, service workers, plugin data and
  the HTTP cache once after an update (the HTTP cache step cleared all sites
  because Firefox cannot limit it to one host). 0.4.6 and 0.4.7 removed that
  version-keyed cleanup because it signed everyone out after every update.
  0.4.9 clears the old netflix.com data ONE time per profile with a fixed mark
  (Q7111, the Netflix error code) instead of the app version: after updating
  to 0.4.9 sign in once, and later updates never clear it again. If the error
  still appears, clear Netflix by hand with "Forget this site" or Settings >
  Privacy & Security. Netflix playback with a real account is confirmed working
  since the 0.4.11 switch to the official Firefox ESR 153 engine with Mozilla's
  Widevine VMP signatures (maintainer report, 1 January 2027). Our automated
  checks cover the VMP signature files and Widevine, not a paid account.
  Since 0.4.4 the uBlock Origin policy adds netflix.com to
  trustedSiteDirectives, so uBlock no longer blocks logs.netflix.com or
  netflix.com/log/ during sign-in. The installed policy and a live request to
  logs.netflix.com (HTTP 200) are checked.
  Resist Fingerprinting can be turned on in about:config - some sites, including
  streaming services, may then sign you out again.
- Speed: the Firefox multi-process engine with the disk cache ON (500 MB cap),
  memory media cache, 6 connections per server (Firefox default; 8 up to 0.3.11)
  and session saving once a minute.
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
downloads the update ZIP, checks its SHA-256 and marks it pending. Since 0.3.6 the launcher saves that
checksum and checks the zip again before unpacking; a missing, altered or corrupt
zip is refused and dropped, archive paths that try to leave the unpack folder are
rejected, and update requests that redirect away from HTTPS fail. Since 0.3.7 the
launcher checks every redirect target before it contacts it (no plain http and no
URL with a user name), the in-browser update UI offers "Restart to Update" only
when pending.sha256 is present as well, and a successful apply sets status.txt to
uptodate:<version>. An interrupted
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
reopened. Since 0.3.8 the tray icon never closes the browser when you close it
yourself, and the tray icon and the browser menu start the same restart helper
(one restart, one new window). A helper that finds no pending update leaves a
running browser open and returns at once, and a helper whose start time is older
than the last restart marker (updates\restart.marker) exits without applying or
starting anything again. A start waits for an engine that is still opening
or closing before it forwards to it or starts a new one, and after an update is
applied on start the new launcher takes over the session. The same fix applies
to the next update only after 0.3.8 is installed (older builds still have the old
tray and helper code; the 0.3.7 -> 0.3.8 update on 30 December at 10:49 UTC
showed both restart paths in updates\apply.log, which started Veilfinch twice).
The 0.3.8 build installed on the test PC is the first 0.3.8 build, without the
late-helper guards: for the one update from it to 0.3.9, close the Veilfinch
window yourself when the update is ready instead of clicking Restart to
update, then open Veilfinch again. From 0.3.9 on, Restart to update uses the
fixed helper.
Updates in the browser window (since 0.3.4):
  - Menu > Help > Check for Updates... (also in the application menu > Help)
    checks at once. A small window shows whether Veilfinch is up to date, the
    version and what is new. When an update is downloaded the item changes to
    "Restart to Update to X": click it and Veilfinch closes, installs the update
    and starts again; open tabs and sessions come back.
  - Since 0.4.2 the application menu has a visible "Check for Updates..." item
    above Help without opening a submenu. While an update is ready, the
    application menu shows a normal labelled "Restart to update to X" menu
    item, and Help shows "Restart to Update to X". (0.4.1's banner had no text
    and showed as a blank purple bar.)
  - Since 0.4.2, Restart to Update waits for the restart helper to accept the
    request, asks Firefox whether a close is cancelled (for example unsaved
    work), commits only after that check, restores the last session on the
    next start, and quits cleanly. A cancelled close keeps Veilfinch open and
    the update pending. The helper never force-closes the browser; if the
    browser is still open it leaves the update pending.
  - Settings > About Veilfinch has a "Veilfinch Updates" section with the
    version, what is new in it, Check for Updates and (when ready) Restart to
    Update. Since 0.4.2 this card loads again (0.4.1 imported a missing engine
    module). (The new Settings layout has no General pane; if the old General
    pane is turned on, the section appears there instead.)
  - The first launch after setup opens Veilfinch by itself (the installer shows a
    short message, then starts it).
  - One update helper runs per app folder. Since 0.4.4 a second helper waits
    only 1.5 seconds for the lock, then exits quietly instead of saying
    "already running". The active helper writes checking, then
    downloading:<version>:<percent>, then the final status. Check for Updates
    in Settings and the update dialog poll that status and follow an active
    download for up to 15 minutes, showing the download percent. A pending
    update that is not newer than the installed version is dropped, never
    applied.
Safer applying: the launcher no longer applies an update in a start that finds
Veilfinch already running from the same folder, and a helper that finds a
running browser or a locked engine file (for example xul.dll) defers instead of
half-replacing files. A deferred apply is written to updates\apply.log, removes
the unpack folder, keeps pending.zip for a retry and reports failure. Only
--restart-to-update (used by the Restart buttons) closes the browser, waits for
it, then applies.
The running Veilfinch.exe cannot be overwritten on Windows, so the launcher
renames itself to Veilfinch.exe.old, puts the new launcher in place, and deletes
the .old file on the next start. Profiles (your data) are never touched by
updates; the update ZIP is not allowed to replace the root Profiles or updates
folders. If applying fails, the failure is written to updates\apply.log, the
pending update stays for a later retry, and the browser reopens with the old
files.

Important for old builds: 0.3.0 and 0.3.1 could not download updates at all. Their
updater used .NET Framework's default old TLS settings, which veilfinch.com
refuses ("Could not create SSL/TLS secure channel"). 0.3.2 is the first build
whose update check works over HTTPS. If you run 0.3.0 or 0.3.1, install 0.3.2 once
by hand with the Setup EXE or the Portable ZIP; updates work on their own after
that. The check is not code-signed, so HTTPS plus the SHA-256 in the manifest is
the integrity check. Without internet, Veilfinch starts normally and the helper
exits quietly.

Engine security updates (Firefox ESR): an automated check
(scripts\check-engine-updates.mjs, run daily by the GitHub workflow
.github\workflows\engine-update-check.yml and by "npm run engine:check") compares
the bundled engine with the latest Firefox ESR release and its SHA-256, the latest
Firefox release and the newest Mozilla security advisories. When an update is due
the workflow fails (GitHub sends a failure e-mail and the job opens a reminder
issue); the maintainer then follows docs\engine-updates.md. The check only tells
the maintainer; it does not change your browser.


UPGRADE NOTES (read first)
--------------------------
- From 0.4.3 or older: if Check for Updates does not finish (the 0.4.3 updater
  can stop with a second helper), run the current Veilfinch-Setup once by hand.
  Your Profiles folder, bookmarks and settings stay. Updates work on their own
  after that.
- Widevine: the 180 s wait and 120 s retry belong only to the test script
  scripts\verify-drm-play.mjs. Normal startup does not wait for Widevine.
- One profile (0.4.8): builds up to 0.4.7 could open a second, empty profile
  from the Windows taskbar jump list (New tab, New window, New private window,
  recent pages), which looked like a fresh account with no bookmarks, logins,
  add-ons or Netflix session. 0.4.8 fixes this. The old empty folder under
  %APPDATA%\veilfinch is left on disk but no longer used.
- Netflix: 0.4.9 clears the netflix.com cookies, site storage, service worker
  and cached files ONE time per profile (fixed mark Q7111, not the app
  version), following Netflix's own help for the "Something's not quite
  right" / Q7111 session error: the error happens when data stored on the
  device is broken. Sign in once after updating to 0.4.9. Later starts and
  updates never clear it again, so the session stays (verified with synthetic
  netflix.com data: kept with the mark, cleared once without it). netflix.com
  stays a trusted site for uBlock Origin. Real account sign-in and playback
  are still not tested here (no account is used).
- Firefox import: Settings > General > Import browser data > Firefox. Real
  Windows profiles.ini paths with forward slashes are fixed in 0.4.5. Bookmarks
  imported from HTML appear on the start page at once and in the Library under
  Bookmarks Menu > Bookmarks bar (or the folder names in the HTML file).

WHAT IS NEW IN 0.4.20
---------------------
- Security hardening. The updater now refuses update zip entries that use
  Windows path tricks: a path segment with trailing dots or spaces (Windows
  ignores them, so ".. " acts as ".."), a reserved device name (CON, NUL,
  COM1...), an invalid character, a drive letter or an alternate data stream.
  It also writes each unpacked file itself instead of trusting the archive
  layout, on top of the existing SHA-256 check, zip-slip check and "never
  touch Profiles or updates" rule. The installer uses the same stricter path
  checks. The internal helper that opens Settings, Library or Add-ons now
  accepts only the bundled Veilfinch Start page (its extension UUID), not
  another add-on's go.html page. No visible change to normal or Private
  browsing; bookmarks, logins, settings and add-ons stay.

WHAT IS NEW IN 0.4.19
---------------------
- Optional free VPN card on the start page for the free hide.me Firefox add-on:
  install link, Setup steps (install, allow in Private windows, connect, turn on
  WebRTC protection), Open Add-ons button and a Customize switch to hide it.
  Help menu and application menu have a Free VPN (hide.me) item that opens
  https://veilfinch.com/vpn.html. Veilfinch does not bundle a VPN, does not
  install the add-on and does not run VPN servers; hide.me is a separate service
  with its own terms and privacy policy, covers browser traffic only, and its
  free plan has no data cap, slower speeds and a few locations (not for
  streaming). The hide.me add-on was not installed or tested here for
  connection, speed, locations or WebRTC leaks.
- Terms, Privacy Policy, README and veilfinch.com describe the optional
  third-party add-on and explain that Veilfinch may earn a commission on a paid
  hide.me plan only through a marked partner link (current links are ordinary
  links and earn nothing).

WHAT IS NEW IN 0.4.18
---------------------
- Private windows hide the personal bookmarks toolbar. Firefox's "Show on
  New Tab" setting counts the Private start page as a new tab, so the bookmarks
  bar with your personal bookmarks appeared under the address bar in Private
  windows. A Private window now never shows the bookmarks toolbar; the Private
  start page hides the bookmarks section and welcome card and loads no bookmark
  cards, and address-bar bookmark suggestions stay off. Normal windows keep the
  bookmarks toolbar and bookmarks on the start page and new tabs. Bookmarks
  saved on this PC stay in the Library when you open it.

WHAT IS NEW IN 0.4.17
---------------------
- Start page customization: the Customize button opens a panel to add or remove
  quick links, reset the defaults, and hide or show the "What you get" badges,
  quick links, bookmarks section and privacy note. Saved on this PC.
- Manage bookmarks on the start page now opens the Library window instead of
  doing nothing (about:bookmarks does not exist in this engine).
- Taskbar jump list New tab opens the Veilfinch start page with your quick links
  and bookmarks, and New private window opens the same start page as the menu.
- Private windows run only the add-ons you allow for Private windows (uBlock
  Origin and Veilfinch Start stay allowed). A one-time upgrade step removes the
  automatic Private window grant that 0.4.7 to 0.4.16 gave to personal add-ons.
- The update window shows the Veilfinch bird in its corner and taskbar, not the
  Firefox logo or a plain box.

WHAT IS NEW IN 0.4.16
---------------------
- Task Manager shows Veilfinch with the bird logo, and no Firefox process: the
  launcher runs the branded engine copy veilfinch-engine.exe (bird icon,
  Veilfinch name, version and description via rcedit). The original
  Mozilla-signed firefox.exe, plugin-container.exe, xul.dll and their .sig
  files stay byte-identical in engine\ for the Widevine VMP check (Netflix).
- Taskbar right-click menu restored: right-click on the taskbar button shows New
  tab, New window, New private window and recent pages again. The launcher
  writes Veilfinch.Browser to HKCU\Software\Mozilla\Veilfinch\TaskBarIDs (and
  the Firefox key fallback) for the engine folder, matching the Veilfinch
  taskbar group. Jump-list items still start Veilfinch.exe (real profile).
- Netflix playback with a real account is confirmed working (maintainer
  report, 1 January 2027) on the VMP-signed official Firefox ESR engine.
- Terms, Privacy Policy, README and veilfinch.com updated: Netflix working,
  security and encryption wording (HTTPS-Only, TLS, Quad9 DNS-over-HTTPS,
  SHA-256 updates, no VPN, local profile not encrypted by Veilfinch, BitLocker
  advice, unsigned build), current 0.4.16 copy, Firefox ESR 153 user agent and
  Effective date 1 January 2027.

WHAT IS NEW IN 0.4.15
---------------------
- Address bar colours fixed: Firefox 153 changed the address bar selectors and
  colour tokens, so the focused address bar and its identity/search buttons
  stayed gray-purple instead of the Veilfinch theme. They now use Night Ink
  green (dark mode) and Warm Paper white (light mode) in normal, focused and
  open states.
- Private browsing indicator fixed: the purple Firefox mask next to "Private
  browsing" and on about:addons private badges is now the Veilfinch bird.
- Taskbar tooltip and icon fixed again after updates: the launcher now sets the
  Veilfinch taskbar identity on itself and stamps every browser window with the
  Veilfinch group id, relaunch name and bird icon. Update restarts or an old
  engine group can no longer leave the Firefox logo or "Firefox" tooltip in
  the taskbar, even if the in-window brand helper does not run.
- Real Netflix playback with a paid account is still not tested here.

WHAT IS NEW IN 0.4.14
---------------------
- Firefox icon fixed everywhere: every Veilfinch window, including Private
  windows and the notification area, now uses one stable taskbar group
  (Veilfinch.Browser) and the Veilfinch bird icon. The icon and group are
  applied again after startup so the engine's private-window setup cannot
  put the Firefox logo back. Taskbar and Start menu Veilfinch.lnk shortcuts
  are refreshed with the same app id and bird icon. The signed engine files
  stay unchanged for Netflix Widevine.
- Extensions fixed in normal and Private windows: profiles carried over from
  a newer Firefox had storage.sqlite schema 131076, IndexedDB schema 27 and a
  newer structured-clone format that Firefox ESR 153 cannot read, so
  extension storage and site localStorage failed for every add-on. The
  launcher now converts those files in place before the browser starts and
  keeps a full backup in storage-backup-YYYYMMDD-HHMMSS inside the profile.
  Bookmarks, cookies, logins, history, extension settings and the one-time
  Netflix mark Q7111 stay. Incompatible Cache API caches are cleared and
  rebuilt by sites. If conversion fails, incompatible storage is moved aside
  and rebuilt.
- Bookmarks toolbar matches the theme: Night Ink dark green in dark mode,
  Warm Paper in light mode and Night Ink green in Private windows, with
  matching labels and hover colours instead of the stock gray bar.
- Real Netflix playback with a paid account is still not tested here.

WHAT IS NEW IN 0.4.13
---------------------
- Last Firefox names fixed: engine short brand names (window title, menus,
  Settings, About), toolbar feature labels (Veilfinch View, Veilfinch Suggest,
  Veilfinch Labs, Veilfinch Home), support pages and extension messages now say
  Veilfinch. Mozilla's trademark line, the import source "Firefox" and the
  "Firefox ESR 153 engine" notes stay.
- Taskbar window icon fixed on Windows: every Veilfinch window now sets the
  Veilfinch bird icon for the taskbar, Alt-Tab and window switcher, instead of
  the icon of the signed firefox.exe. The tray icon and shortcuts already use
  the bird. The signed engine file keeps its internal name and icon for
  Netflix Widevine.
- Private windows are green, not purple: the Private window background and the
  Private page use Veilfinch Night Ink green and lime accents.
- Welcome card stays hidden: "Got it, hide this" now saves in local storage
  first, so the card stays hidden on a new tab or reload, also in older
  profiles where extension storage fails to read. If the card shows once after
  this update, click "Got it, hide this" one time.

WHAT IS NEW IN 0.4.12
---------------------
- Upgrade warning fixed: 0.4.11 used Firefox ESR 153.9.0, which is older than
  the Firefox 162 profile from Veilfinch 0.4.10. Firefox showed "Using an older
  version of Firefox can corrupt bookmarks and browsing history" and offered
  only a new profile, so the browser opened without the Veilfinch start page,
  theme or logo. 0.4.12 starts the ESR 153 engine with Firefox's
  -allow-downgrade flag when compatibility.ini names a newer engine version.
  The existing profile opens again with bookmarks, logins, start page and
  Veilfinch look. If 0.4.11 made a new empty profile, the old data is still in
  Profiles\Default.
- The signed engine files firefox.exe, plugin-container.exe, xul.dll and their
  .sig files stay unmodified for Netflix Widevine.

WHAT IS NEW IN 0.4.11
---------------------
- Netflix playback fixed: the engine is the official Firefox VMP-signed build,
  which keeps Mozilla's Widevine VMP signatures. Before, Veilfinch used
  LibreWolf files that have no VMP signature, so Netflix on Windows refused the
  Widevine license and showed "Your Netflix session has expired" (error
  F7111-1957-205064) even after sign-out, sign-in and in Private windows.
  Sign-out and sign-in cannot fix a browser binary that the license server does
  not accept.
- The engine binaries (firefox.exe, plugin-container.exe, xul.dll) and their
  .sig files are not renamed or modified. Veilfinch branding, the start page,
  uBlock Origin, privacy defaults, the launcher and the updater stay.
- Not tested here: real Netflix playback with a paid account. The checks cover
  VMP signature files, Widevine EME/CDM startup and the full-screen API.
- Full-screen click: the engine full-screen API works in a live check. Netflix
  full-screen is not tested here without an account.

WHAT IS NEW IN 0.4.10
---------------------
- Start page loads again after Restart to update. 0.4.9 kept the window open,
  but the start page stayed blank. While the old bundled extension version shut
  down, the page-shutdown handler reloaded the extension's tab and the reload
  left a tab with no page; a later reload could not bring it back. The engine
  patch now waits for the new extension version, opens the same page in a fresh
  tab and closes the dead tab. Checked on the built engine with a profile whose
  start extension version was bumped to one release newer: the start page shows
  again.
- Netflix play and full-screen click: not fixed. The "session expired" message
  on Play while still signed in and the full-screen click still have no proven
  browser-side cause. Real Netflix playback with an account is not tested here.

WHAT IS NEW IN 0.4.9
---------------------
- Restart to update keeps the browser open. Every release bumps the version of
  the bundled start extension, so Firefox upgrades it at startup while the
  start page is open. During the old version's shutdown Firefox's
  page-shutdown handler removed the extension's tab. When that was the only
  tab in the window the window closed and the browser quit. gecko_tools.py now
  patches chrome/browser/content/browser/parent/ext-browser.js: when the
  extension's tab is the only tab in the window it is reloaded, not removed.
  Checked with a 0.4.8 profile opened by the 0.4.9 engine: the window stays.
- New tab, New window and New private window open quickly again. The launcher
  ran the 10-second WaitForNoEngine after PrimeProfileIfNeeded on every start,
  also when the browser was already running and the primer had not run at all.
  It now waits only when the primer actually ran.
- Private windows are private again. The start page showed your bookmark cards
  (and the recently used bookmarks) and the welcome card in Private windows,
  and the address bar offered history, bookmarks, open tabs, top sites and
  earlier searches from normal windows. Now the Private start page loads no
  bookmarks, hides the bookmarks section and the welcome card, and
  veilfinch-private.js switches those address-bar suggestions off (default
  branch) while a Private window is the active window; a normal window gets
  the normal values back when it is activated.
- Netflix: one-time data reset (see above). The error Q7111 / sign-out loop on
  refresh comes from broken data stored on the device for netflix.com; 0.4.9
  clears it once per profile and never again on later updates.
- Not tested here: real Netflix sign-in, refresh and playback (no account).

WHAT IS NEW IN 0.4.8
---------------------
- One profile for every window. The taskbar jump list (New tab, New window,
  New private window, recent pages) started veilfinch-engine.exe without
  -profile, so the engine opened its own default profile in
  %APPDATA%\veilfinch: a second, empty profile with no bookmarks, logins,
  add-ons or Netflix session. Those items now start Veilfinch.exe, which
  passes your real profile, and the launcher points the engine's default
  profile store at your real profile too. An old jump list entry still opens
  the real browser.
- Add-ons in Private windows: after the automatic grant the add-on is
  reloaded, as about:addons does, so it also appears in Private windows that
  were already open before the install.
- Not tested here: real Netflix sign-in, refresh and playback (no account).

WHAT IS NEW IN 0.4.7
---------------------
- Netflix no longer logs you out after an update. The bundled background
  script (netflix-refresh.js) deleted netflix.com cookies, site data, service
  workers and cached files once after every version update. That forced sign-out
  after each update and looked like a logout on refresh. Veilfinch Start has no
  background script now and never clears Netflix data automatically. Use
  "Forget this site" or Settings > Privacy & Security when you want to clear it
  by hand. netflix.com stays a trusted site for uBlock Origin, so Netflix's log
  endpoints are not blocked. Real account sign-in, refresh and playback are
  still not tested here (no account is used).
- The automated check seeds a synthetic netflix.com cookie, a localStorage item
  and an IndexedDB entry (no Netflix account, no real cookies), restarts the
  browser and confirms that all three stay and no cleanup flag is written.

WHAT IS NEW IN 0.4.5
---------------------
- Firefox import finds real Firefox profiles on Windows again. profiles.ini
  paths with forward slashes (Path=Profiles/...) no longer fail in
  PathUtils.join; each profile line is handled separately, the Install default
  profile is first, and a Profiles folder scan is the fallback. Source database
  copies include WAL/SHM sidecars whenever either exists.
- Bookmarks imported from an HTML file appear on an already open start page:
  start.js listens for bookmark add/change/move/remove/import events, shows up
  to 12 bookmarks newest first and puts newly imported bookmarks first even with
  old ADD_DATE values or existing bookmarks.
- Private-window add-ons: the check now proves a real cookie-banner script
  (/cookie/onetrust/) is blocked by "I still don't care about cookies" in a real
  Private window (zero server hits). The permission checks stay too.
- Update status: a terminal line written before the click is ignored; only a
  write made after the helper starts is accepted. A stale active line (>30 s)
  is still followed while another helper owns the update lock.
- Setup test: scripts\verify-installer.mjs covers self-check, corrupt copy,
  running engine, locked xul.dll, clean install, reinstall and a synthetic 0.4.3
  folder upgrade that replaces the launcher/engine and keeps Profiles and
  updates.
- Netflix: the one-time cleanup flag version is 0.4.5 again, so stale
  netflix.com data clears once after this update. Real account sign-in and
  playback are still not tested here.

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
    agent: the standard Firefox ESR 153 one, without an extra token).
Other settings you change in Settings or about:config are not touched. Editing
user.js or the theme by hand lasts until the next start.
Command-line helpers (for testers): --prepare-only, --check-update, --apply-update,
--download-update, --restart-to-update.
Environment variables: VEILFINCH_PROFILE_DIR (profile folder), VEILFINCH_UPDATE_URL
(update manifest), VEILFINCH_NO_UPDATE_CHECK=1, VEILFINCH_NO_TRAY=1,
VEILFINCH_NO_RELAUNCH=1 (with --restart-to-update: apply, but do not start the
launcher again; used by the checks).


HARDENING (kept on top of LibreWolf's privacy base)
---------------------------------------------------
- Enhanced Tracking Protection: Standard category. The content-blocking prefs
  stay at this engine's defaults for Standard: tracking-protection lists off
  (the LibreWolf base disables them; uBlock Origin is the list blocker), Total
  Cookie Protection, bounce tracking protection mode 3, baseline fingerprinting
  protection. Query-parameter stripping is the engine's own default (no custom
  strip list); Referer is sent as in
  Firefox (XOriginTrimmingPolicy 0); WebRTC local-IP protection; session store
  keeps all session data, HTTPS included (browser.sessionstore.privacy_level =
  0, the Firefox default).
- Fingerprinting protection follows Firefox Standard: baseline fingerprinting
  protection on, full Fingerprinting Protection (FPP) off; Resist Fingerprinting
  off by default (see "Streaming sites such as Netflix" above).
  Telemetry, studies, Firefox Home / sponsored content, Pocket, Mozilla
  suggestions, "More from Mozilla", AI chat and smart features are off (many locked
  by policy); Firefox Accounts / Sync off.
- HTTPS-Only mode; encrypted DNS (DNS-over-HTTPS) to Quad9 with system fallback
  (network.trr.mode = 2) - changeable in Settings.
- Protection layers: uBlock Origin (blocking lists in both window types).
  Firefox's own tracking-protection lists stay off, the Sec-GPC header is sent
  only in Private windows (since 0.3.13, as Firefox does), no
  bundled add-on rewrites links (ClearURLs is gone since 0.3.8); uBlock
  Origin's default filters drop tracking tags such as utm_*, tctx and trackId
  and keep Netflix's jbv, and the engine's own query-parameter stripping list
  does not touch Netflix parameters, so normal websites, players, sign-in flows
  and episode/season links get the requests they need.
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
- Paid DRM streaming: Netflix playback with a real account is confirmed working
  (maintainer report, 1 January 2027) since the 0.4.11 switch to the official
  Firefox ESR 153 engine with Mozilla's VMP signatures. Other paid services
  (Spotify, Disney+ and similar) were not tested with an account. Widevine works
  in our tests: RFP is off, DRM is forced on, Widevine updates are on, WebGL
  works like Firefox, content settings match Firefox defaults, the user agent is
  the standard Firefox 153 one, cookies are persistent, and uBlock Origin keeps
  Netflix's jbv parameter. Our automated checks cover the VMP signature files
  and Widevine, not a paid account. DNS-over-HTTPS to Quad9 stays on; if a video
  buffers, try changing Secure DNS in Settings > Privacy & Security to Off for a
  test, to see whether your provider's DNS picks a faster server.
- It does not hide your IP address. No VPN or relay is built in. The optional
  free hide.me Firefox add-on (start page card, Help and application menu,
  veilfinch.com/vpn.html) can hide your IP address for browser traffic only when
  you install it and turn it on; it is a separate service, is not bundled and
  was not tested by us for connection, speed, locations or WebRTC leaks.
- Chrome extensions do not run (Firefox engine).
- Official Mozilla Firefox ESR 153.9.0 engine with Veilfinch's launcher,
  branding, prefs, themes, policies, installer, updater and start page. Deeper
  engine work and Veilfinch encrypted sync are future work.
- No independent security audit; unsigned; no Microsoft Store listing. Firefox's
  own updater is off (policies); Veilfinch's updater only fetches Veilfinch builds.
- Windows 10, ARM64, touch, screen readers and multi-monitor setups were not tested.
- Internal engine identifiers still use some upstream names (librewolf.*
  preferences from the settings base and a few fallback strings). Credits:
  LICENSE-NOTICES.txt.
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
- Security and encryption: HTTPS-Only mode and TLS under the official Firefox ESR
  153 engine protect pages in transit, and DNS queries go to Quad9 over encrypted
  DNS (DNS-over-HTTPS) by default. Update checks and downloads use HTTPS and are
  verified with SHA-256. Veilfinch does not encrypt the local profile: anyone who
  can use your Windows account can read it, so use a strong Windows sign-in and
  turn on BitLocker or Windows device encryption if your PC can be lost or shared.
  The build is unsigned, allows unsigned add-ons and has no independent security
  audit yet. No VPN or relay is built in; websites still see your IP address
  unless you install and turn on the optional hide.me add-on.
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
title, password and DRM config defaults, hardware video decoding and the 256 MB
media cache (config and runtime), codecs and real MP4/WebM playback with 0 dropped
frames in a normal window and in a live Private window, uBlock Origin on
adblock-tester.com, a link with jbv and keep=1 keeping both (no bundled add-on
rewrites links; uBlock Origin's own filters remove utm_* and tctx on many links, the
engine's list does not touch Netflix parameters), a user add-on from
addons.mozilla.org installed with "Allow this extension to run in private windows"
(off by default, allowed at once, runs in a real Private window, the about:addons
Allow/Don't Allow toggle, allowed again after a restart), saved-login storage and form
autofill, bookmarks, history kept after a clean shutdown, data persisted across a
restart (saved login, bookmark, HttpOnly login cookie with expiry, script cookie
and localStorage), a live Private window opened through the browser that leaves no
history or cookies, the updater (check -> download -> apply, HTTPS Range resume,
and a real HTTPS request to the live veilfinch.com update feed),
a profile with ClearURLs installed losing that add-on on the next launcher start
(hidden primer, then later starts skip it; a ClearURLs the user installs later
stays installed), the stale clearurls.xpi being deleted from the engine folder, the automated engine security update check
(scripts\check-engine-updates.mjs), the
update UI in the browser (Help and application-menu item, app-menu "Restart to
update" banner, update window with a live check, Settings > About Veilfinch version and
What's new card), startup and locked-file deferral of updates, --restart-to-update
(including a helper with nothing pending leaving a running browser open, and a helper
older than the last restart marker doing nothing), and Widevine DRM with a direct
launch (no WebDriver): the CDM downloads and the key
system is granted. The updater hardening is tested too (tampered pending zip,
zip-slip archive, redirects to plain http, manifest URL with a user name). Import
is tested separately by scripts\verify-import.mjs (real
wizard against synthetic Chrome, Edge and Firefox profiles) and speed by
scripts\benchmark.mjs; results are in the project README.md.


CREDITS, LICENCE AND STATUS
---------------------------
Engine: official Mozilla Firefox ESR 153.9.0 (MPL-2.0). Hardening settings base: LibreWolf settings 8.6 (MPL-2.0).
Add-ons: uBlock Origin 1.78.2 (GPL-3.0-or-later, unmodified signed XPI from
addons.mozilla.org).
The start page uses Windows system fonts only; no web fonts are bundled.
Veilfinch's own code is MIT-licensed (see the GitHub repo
github.com/btwfrost/veilfinch). See LICENSE-NOTICES.txt for engine changes.

"Veilfinch" and veilfinch.com: the domain veilfinch.com is registered and serves
this project. No formal trademark search has been done. Veilfinch is not affiliated
with Mozilla or LibreWolf.

Prototype 0.4.20 (Firefox engine), January 2027. Free prototype.
There is no paid plan for now. No ads, no data sale, no account.
