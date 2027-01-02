# Veilfinch 0.4 — Firefox-engine prototype

**Normal browsing that remembers what you expect. Private windows that keep nothing. uBlock Origin in both.**

- Website: <https://veilfinch.com>
- Download (single `.exe` installer): <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Setup.exe>
- Portable ZIP: <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Portable.zip>
- Update payload: <https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Update.zip>
- Update feed: <https://veilfinch.com/updates/stable.json>
- Terms: <https://veilfinch.com/legal/terms.html> · Privacy: <https://veilfinch.com/legal/privacy.html>

Veilfinch runs on the official Firefox ESR 153.9.0 engine (Gecko 153). The engine
binaries firefox.exe, plugin-container.exe and xul.dll are unmodified Mozilla
builds, so their Widevine VMP signatures stay valid for Netflix. Veilfinch adds a branded launcher with an
updater (Check for Updates, Restart to update), a single-file installer, preferences for normal
and Private browsing, complete Veilfinch branding (window, taskbar/Start pin,
Private windows, About window, app name), Light and Dark themes, a customizable
local start page, an automated engine security update check and a static website. It is
an **unsigned early build**, not a finished product. It has had no independent
security audit.

The latest release assets (Veilfinch 0.4.20) were published on 2 January 2027 with
these SHA-256 checksums:

| Asset | SHA-256 |
| --- | --- |
| `Veilfinch-Setup.exe` | `01aa4fe8d3180fafc08c03b608928740a464c18c8ff6e235ef8830a77af3ae75` |
| `Veilfinch-Portable.zip` | `0b5540c25b64c3b5a13e2b1827acfb0b3b69269f678a06f87ddc4f030c52efa1` |
| `Veilfinch-Update.zip` | `62949b2d283cd5a96dc2b7ff8dee4a4823ce26c592a8bfa88e808b99fc8b94c3` |

## Upgrade notes (read first)

- **Profile storage repair (0.4.14):** profiles whose storage came from a newer
  Firefox had a newer storage schema and structured-clone format that Firefox
  ESR 153 could not read, so extension storage and site localStorage failed.
  On the first start of 0.4.14 the launcher converts those files in place,
  keeps a full backup in `Profiles\Default\storage-backup-YYYYMMDD-HHMMSS`,
  and clears only the incompatible Cache API caches. Bookmarks, cookies,
  logins, history, extension settings and the Netflix mark Q7111 stay. If the
  conversion fails, incompatible site storage is moved aside and rebuilt.
- **From 0.4.3 or older:** the 0.4.3 updater can get stuck when a second
  helper runs during a check. If **Check for Updates** on 0.4.3 or older does
  not finish, download and run the current `Veilfinch-Setup.exe` (or the
  Portable ZIP) **once by hand**. Your `Profiles` folder, bookmarks and
  settings are kept. After that, the fixed updater in 0.4.4 and newer works on
  its own.
- **Widevine wait time:** the 180 s wait plus one 120 s retry is only in the
  separate test script `scripts/verify-drm-play.mjs`. Normal Veilfinch startup
  does not wait for Widevine. If a stream needs the CDM, Firefox downloads it
  in the background as usual.
- **Netflix in 0.4.9 (one-time data reset):** Netflix error Q7111 and the
  `/browse` to `/login` loop on refresh come from broken `netflix.com` data
  saved on the device; Netflix's own help says to clear the browser data.
  0.4.9 clears the `netflix.com` cookies, site storage, service worker and
  cached files **once per profile**, then writes a fixed mark (`Q7111`, never
  the app version) so later starts and updates keep the session. Sign in once
  after updating to 0.4.9. `netflix.com` stays a trusted site for uBlock
  Origin. Netflix playback with a real account is confirmed working since the
  0.4.11 engine switch (maintainer report, 1 January 2027).
- **Firefox bookmarks import:** open **Settings > General > Import browser
  data**, choose **Firefox** and pick your Firefox profile. 0.4.5 fixes profile
  discovery for real Windows `profiles.ini` files. The wizard merges bookmarks,
  history and form history; it does not import Firefox cookies, saved passwords
  or open tabs. Bookmarks imported from an HTML file appear on the start page at
  once; in the Library they are under **Bookmarks Menu > Bookmarks bar** (or
  the folder names from the HTML file).
- **Second profile after New tab (fixed in 0.4.8):** builds up to 0.4.7 could
  open a second, empty profile from the taskbar jump list (New tab, New window,
  New private window, recent pages). Bookmarks, logins, add-ons and the Netflix
  session stayed in the real profile. 0.4.8 sends those items through
  `Veilfinch.exe` and points the engine's default profile store at the real
  profile. The old empty folder under `%APPDATA%\veilfinch` is not deleted; it
  is simply no longer used.
- **Add-ons in Private windows (changed in 0.4.17):** Private windows run only
  the add-ons you allow for Private windows. uBlock Origin and Veilfinch Start
  are bundled and always allowed. For any other add-on, install it from
  addons.mozilla.org with **Allow this extension to run in private windows**
  ticked, or open **Add-ons and themes** (Ctrl+Shift+A) > the add-on >
  **Run in Private Windows** > **Allow**. Add-ons you did not allow stay off in
  Private windows. Builds 0.4.7 to 0.4.16 allowed every installed add-on in
  Private windows and listed those add-on ids; on the first start of 0.4.17
  Veilfinch removes that automatic permission once. Add-ons you allowed yourself
  in the install panel or in about:addons stay allowed. A Private page that was
  already open may need a reload. The add-on button may be in the Extensions
  (puzzle-piece) menu until you pin it.
- **Firefox Account and Sync:** **Settings > Account and sync** (and the
  Firefox Account toolbar button) now work with a standard Mozilla account.
  Nothing is sent until you sign in. Telemetry and studies stay off.

## What is new in 0.4.20

- **Security hardening release.** No browsing change: normal windows, Private
  windows, bookmarks, saved logins, settings, add-ons and the start page work
  as in 0.4.19. Signed engine files and their `.sig` files stay unchanged.
- **Update archives hardened.** The updater refuses update zip entries that use
  Windows path tricks: a path segment with trailing dots or spaces (Windows
  ignores them, so `.. ` acts as `..`), a reserved device name (CON, PRN, AUX,
  NUL, COM1-9, LPT1-9), an invalid character, a drive letter or an alternate
  data stream. It also unpacks each file itself (`ExtractToFile`) instead of
  calling `ZipFile.ExtractToDirectory`. The existing SHA-256 check, plain
  zip-slip refusal and the rule that an update never touches `Profiles` or
  `updates` stay.
- **Installer path checks match.** Veilfinch Setup applies the same stricter
  entry checks (`SafeEntryPath`) before extracting its payload.
- **Start page helper limited to Veilfinch Start.** The internal helper
  `veilfinch-open.js` that opens Settings, the bookmarks Library or Add-ons from
  the start page now accepts only the bundled `veilfinch-start@veilfinch.local`
  extension, checked by its moz-extension UUID from
  `extensions.webextensions.uuids`. A `go.html` page from another add-on is
  ignored. (Before, any add-on's `go.html` could trigger the same allowed
  targets.)
- **Checks:** `scripts/verify-gecko.mjs` checks the new refusal with an update
  archive that contains a `.. ` segment and a `CON.txt` entry, the start page
  helper source and the existing Private-window, add-on, updater, installer and
  Widevine checks. `verify-installer.mjs` checks the new installer path rules.

## What is new in 0.4.19

- **Optional free VPN (hide.me), not bundled.** The start page has a new
  **Optional free VPN** card for the free hide.me Firefox add-on. It links to the
  add-on on addons.mozilla.org, has a **Setup steps** panel (install, allow in
  Private windows, connect, turn on WebRTC protection, which is off by default),
  an **Open Add-ons** button that opens `about:addons` through the existing
  `veilfinch-open.js` helper, and a **Free VPN card** switch in Customize. A
  **Free VPN (hide.me)** item in the Help menu and at the top level of the
  application menu opens the guide at <https://veilfinch.com/vpn.html>. Veilfinch
  does not install the add-on, does not bundle a VPN, does not run VPN servers
  and does not change proxy or DNS prefs. The signed engine files are untouched.
- **What the free add-on does.** hide.me says the free plan has no data cap, no
  account for the browser proxy, 8 server locations (its Firefox add-on page
  names Canada, Germany and the Netherlands for the free proxy), slower speeds,
  one connection at a time, browser-only traffic and no streaming. hide.me is a
  separate company under its own terms and privacy policy.
- **Disclosure and legal copy.** Terms of Use, Privacy Policy, README and
  veilfinch.com now say Veilfinch itself includes no VPN, describe the optional
  third-party add-on, explain that it works in Private windows only after you
  set **Run in Private Windows > Allow**, and say Veilfinch may earn a
  commission on a paid hide.me plan only through a marked partner link (current
  links are ordinary links and earn nothing).
- **Checks:** `scripts/verify-gecko.mjs` checks the start-page card, the
  Customize switch, the Help and application menu items, the Add-ons helper,
  the Private-window hide/show behaviour and the existing add-on, updater and
  Widevine checks; `scripts/verify-site.mjs` checks the new `/vpn.html` guide
  and the updated copy. The hide.me add-on itself was not installed or tested
  here for connection, speed, locations or WebRTC leaks.

## What is new in 0.4.18

- **Private windows hide the personal bookmarks toolbar.** Firefox's **Show on
  New Tab** bookmarks toolbar setting counts the Private start page as a new
  tab, so the personal bookmarks bar with your bookmarks appeared under the
  address bar in Private windows. A Private window now never shows the
  bookmarks toolbar; its start page keeps the bookmarks section, welcome card
  and bookmark cards hidden, and address-bar bookmark suggestions stay off.
  Normal windows still show the bookmarks toolbar and bookmarks on the start
  page and new tabs. Bookmarks saved on this PC stay in the Library and menu
  when you open them.
- **Checks:** `scripts/verify-gecko.mjs` checks live in a real Private window
  that the bookmarks toolbar is hidden, the start page has no bookmark cards
  and the bookmark and history suggestions are off. It also checks that a
  normal start page still shows the bookmarks toolbar and bookmark cards, and
  checks version 0.4.18, the installer, the updater library and the site pages.

## What is new in 0.4.17

- **Customize the start page.** Click **Customize** on the Veilfinch start page
  to open a panel: add a quick link (name and address), remove a quick link,
  reset the defaults, or hide and show the "What you get" badges, the quick
  links, the bookmarks section and the privacy note. A bare domain gets
  `https://`; other schemes are refused. Up to 24 quick links. The choice stays
  on this PC (a Private window keeps bookmarks hidden).
- **Manage bookmarks button works.** The button under the start-page bookmarks
  called `about:bookmarks`, which this engine rejects, so nothing happened. It
  now asks the browser helper to open the Library window through
  `PlacesCommandHook.showPlacesOrganizer("AllBookmarks")`, the same window as
  the menu (Ctrl+Shift+O).
- **Taskbar jump list opens the real start page.** Right-click **New tab**
  opened `about:blank` and **New private window** opened the stock
  `about:privatebrowsing` page, so bookmarks and quick links were missing. The
  engine jump-list patch now uses `about:newtab` for New tab, and a new private
  window without an address opens `about:newtab` like menu > New private
  window. Both keep the real profile and show the same start page.
- **Private windows run only add-ons you allow.** The automatic
  `internal:privateBrowsingAllowed` grant for every installed add-on is gone.
  uBlock Origin and Veilfinch Start stay allowed through `policies.json`; other
  add-ons need **Allow this extension to run in private windows** in the install
  panel or **Run in Private Windows > Allow** in about:addons. A one-time upgrade
  step removes the automatic grants recorded by 0.4.7 to 0.4.16, so personal
  add-ons that were never chosen for Private windows stop running there.
- **Update window shows the Veilfinch bird.** The update window is a chrome HTML
  window; it now gets the Veilfinch window icon and the `Veilfinch.Browser`
  taskbar group id (`applyWindowBrand` in `veilfinch-update-lib.js`) and its
  corner mark is the real bird icon, not a plain box or the Firefox logo.
- **Checks:** `scripts/verify-gecko.mjs` checks the start page customization and
  Manage bookmarks live, the jump-list patch in the engine, the new Private
  window add-on default and migration, and the update window logo and version
  0.4.17.

## What is new in 0.4.16

- **Task Manager shows Veilfinch with the bird logo, no Firefox process.**
  Windows Task Manager shows the process name and icon from the running
  executable's own resources. The launcher now runs a branded copy,
  `engine\veilfinch-engine.exe`, stamped with rcedit: Veilfinch bird icon,
  FileDescription and ProductName `Veilfinch`, and Veilfinch version info.
  The original Mozilla-signed `firefox.exe`, `plugin-container.exe`, `xul.dll`
  and their `.sig` files stay byte-identical in `engine\` for the Widevine VMP
  check (Netflix).
- **Taskbar right-click menu restored.** Firefox builds its jump-list id from
  `Software\Mozilla\<app name>\TaskBarIDs\<engine folder>`, which did not match
  the `Veilfinch.Browser` taskbar group, so right-click showed no New tab, New
  window, New private window or recent pages. The launcher now writes
  `Veilfinch.Browser` to `HKCU\Software\Mozilla\Veilfinch\TaskBarIDs` and the
  `Firefox` key fallback for the engine folder. The jump-list items still start
  `Veilfinch.exe`, so they use the real profile.
- **Netflix confirmed working.** Playback with a real account is confirmed
  working (maintainer report, 1 January 2027) on the official Firefox ESR 153
  engine with Mozilla's VMP signatures. Automated checks still cover the VMP
  signature files and Widevine, not a paid account.
- **Docs and site updated.** Terms of Use and Privacy Policy now cover security
  and encryption: HTTPS-Only, TLS, Quad9 DNS-over-HTTPS, SHA-256 update checks,
  no built-in VPN (an optional hide.me add-on is linked, not bundled), local profile not encrypted by Veilfinch, unsigned build and add-ons,
  and BitLocker/device encryption advice. Both pages use the current copy, the
  Firefox ESR 153 user agent, `veilfinch.cfg` and an Effective date of
  1 January 2027. veilfinch.com no longer says 0.3 or that paid streaming was
  not tested.
- **Checks:** `scripts/verify-gecko.mjs` checks the branded `veilfinch-engine.exe`
  (bird icon, Veilfinch FileDescription and version info), untouched signed
  engine files with `.sig` files, the taskbar registry entry, both engine and
  launcher update flows, and version 0.4.16. `verify-installer.mjs` checks the
  new engine files in Setup; `verify-site.mjs` checks the new copy and legal
  pages.

## What is new in 0.4.15

- **Address bar uses the Veilfinch theme again.** Firefox 153 moved the address
  bar background to the `.urlbar-background` class and new `--toolbar-field-*`
  and `--urlbar-box-*` tokens. The old selectors left the focused address bar
  and the identity/search-mode button gray-purple (`#42414d`). The theme now
  sets the new tokens and selectors: Night Ink green (`#13241c`, focused
  `#182c22`, open `#10201a`, buttons `#1b3227`) in dark mode, Warm Paper white
  in light mode, in normal and Private windows.
- **Private browsing indicator uses the Veilfinch bird.** The purple Firefox
  mask icon (`indicator-private-browsing.svg`) that appeared next to "Private
  browsing" and on about:addons private badges is replaced with the Veilfinch
  bird.
- **Taskbar identity is enforced by the launcher.** The launcher now sets the
  stable `Veilfinch.Browser` AppUserModelID on itself and a background watcher
  stamps every engine window with that id plus the `Veilfinch` relaunch name,
  relaunch command, bird icon resource and window icon. The in-window brand
  helper still runs, but an update restart or an old engine group id can no
  longer leave the Firefox logo or "Firefox" tooltip in the taskbar. Tested on
  a build with the in-window brand helper removed: the taskbar button still
  showed the bird and the Veilfinch name.
- **Checks:** `scripts/verify-gecko.mjs` checks the URL bar theme tokens and
  selectors, the private indicator SVG, the launcher taskbar watcher, and
  version 0.4.15. Extensions, start page, legal pages, site checks and the
  update checks stay unchanged. Real Netflix playback with a paid account is
  still not tested here.

## What is new in 0.4.14

- **Firefox icon fixed in the taskbar, Private windows and tray area.** Every
  browser window now uses the stable Windows taskbar group
  `Veilfinch.Browser` and the Veilfinch bird icon. The icon and group are set
  again after engine startup and on focus, so Private windows no longer get
  Firefox's private icon or group. Existing taskbar and Start menu
  `Veilfinch.lnk` shortcuts are refreshed with the same app id and bird icon.
  The signed engine binaries stay unchanged for Netflix Widevine.
- **All extensions work again in normal and Private windows.** Profiles
  carried over from a newer Firefox had `storage.sqlite` schema 131076,
  IndexedDB schema 27 and structured-clone version 9. The ESR 153 engine could
  not open them, so `localStorage` and `browser.storage.local` failed for
  every add-on. The launcher now repairs these files before the browser
  starts: it converts the storage schema, downgrades IndexedDB blobs and their
  external Snappy-framed files to the ESR format, and clears only incompatible
  Cache API caches. A complete backup stays in
  `storage-backup-YYYYMMDD-HHMMSS` in the profile. Site and extension data and
  the Netflix reset mark `Q7111` are kept. If conversion fails, the
  incompatible storage is moved aside and rebuilt.
- **Bookmarks toolbar matches the theme.** The gray bookmarks bar is gone:
  it uses Night Ink dark green in dark mode, Warm Paper in light mode and
  Night Ink green in Private windows, with matching bookmark labels and hover
  colours.
- **Checks:** tested on a copy of an affected profile with the launcher:
  repair ran once, backup stayed, the Netflix mark survived, the start page
  localStorage and extension storage worked, and uBlock Origin loaded without
  storage errors. `scripts/verify-gecko.mjs` checks the new brand script
  markers, taskbar identity, theme CSS and version 0.4.14. Real Netflix
  playback with a paid account is still not tested here.

## What is new in 0.4.13

- **Last Firefox names fixed.** The engine's short brand names (window title,
  menus, Settings, About) now say Veilfinch. Toolbar labels such as Firefox
  View, Firefox Suggest, Firefox Labs and Firefox Home now say Veilfinch, and
  the support pages and extension messages that showed Firefox now say
  Veilfinch. Mozilla's legal trademark line, the migration wizard's Firefox
  source entry and the "Firefox ESR 153 engine" notes stay, because they must
  name Firefox.
- **Taskbar window icon fixed.** On Windows the taskbar, Alt-Tab and window
  switcher showed the Firefox icon of the signed `firefox.exe` for the running
  Veilfinch window. Each browser window now sets the Veilfinch bird icon from
  the branded icon files. The tray icon and shortcuts already use the bird.
  The signed engine file itself keeps its internal name and icon for Netflix
  Widevine.
- **Private windows are green, not purple.** The Private window background and
  the about:privatebrowsing page now use the Veilfinch Night Ink green colours
  and lime accents instead of Firefox's purple gradient.
- **Welcome card stays hidden.** "Welcome to Veilfinch / Three quick steps" and
  "Got it, hide this" now save in the start page's local storage first, so the
  card stays hidden when you open a new tab or reload. Older profiles where
  extension storage fails to read now keep the choice too. If an existing
  profile shows the card once after this update, click "Got it, hide this" one
  time.
- **Checks:** `verify-gecko.mjs` checks the brand names, brand art, private
  window green styles, window icon script, the welcome card after a new tab,
  and the existing profile, add-on, updater and Widevine checks. Real Netflix
  playback with a paid account is still not tested here.

## What is new in 0.4.12

- **Upgrade warning fixed.** 0.4.11 used Firefox ESR 153.9.0, which is older than
  the Firefox 162 profile used by Veilfinch 0.4.10. Firefox showed "Using an older
  version of Firefox can corrupt bookmarks and browsing history" and offered only
  a new profile, so the browser opened without the Veilfinch start page, theme or
  logo. 0.4.12 starts the ESR 153 engine with Firefox's `-allow-downgrade` flag
  when `compatibility.ini` names a newer engine version. The existing profile opens
  again with its bookmarks, logins, start page and Veilfinch look. If 0.4.11 made
  a new empty profile, the old data is still in `Profiles\Default`.
- **Netflix fix kept.** The signed engine files `firefox.exe`,
  `plugin-container.exe`, `xul.dll` and their `.sig` files stay unmodified for
  Widevine. The profile compatibility change does not touch them.
- **Checks:** `verify-gecko.mjs` runs the launcher on a profile marked as last
  used by Firefox 162.0.1 and confirms that the engine opens it and rewrites
  `compatibility.ini` to 153.9.0. Real Netflix playback with a paid account is
  still not tested here.

## What is new in 0.4.11

- **Netflix playback fixed.** The engine is now the official Firefox ESR 153.9.0
  build, which keeps Mozilla's Widevine VMP signatures. 0.4.10 was built from
  LibreWolf files that have no VMP signature; on Windows, Netflix refuses the
  Widevine license then and shows "Your Netflix session has expired" (error
  F7111-1957-205064), even after sign-out, sign-in and in Private windows.
  Sign-out and sign-in cannot fix a binary the license server does not accept.
- **Signed engine files stay unmodified.** `firefox.exe`, `plugin-container.exe`,
  `xul.dll` and their `.sig` files are not renamed, re-signed or patched. UI
  branding and settings come from `browser/omni.ja`, `omni.ja`, `veilfinch.cfg`,
  `application.ini` and `distribution/`. Some engine-level names still say
  Firefox (for example the Task Manager process and crash dialogs).
- **Full-screen:** the engine full-screen API works in a live check. Netflix
  full-screen is not tested here without an account.
- **Checks:** `verify-gecko.mjs` checks the VMP `.sig` files, Netflix test data
  handling, Widevine, the start page, update flow and full-screen API. Real
  Netflix playback with a paid account is not tested here.

## What is new in 0.4.10

- **Start page loads again after Restart to update.** 0.4.9 kept the window
  open, but the start page stayed blank: while the old bundled extension version
  shut down, `ext-browser.js` reloaded the extension's tab and the reload left a
  tab with no page, and a later `reloadTab()` could not bring it back.
  `gecko_tools.py` now patches the page-shutdown handler to keep the window:
  when the extension's page is the only tab, it waits until the new extension
  version is active, opens the same URL in a fresh tab and closes the dead tab.
  Checked on the built engine: a primed profile with the staged start extension
  version bumped to 0.5.0 shows the start page again (document complete, start
  page content).
- **Netflix play and full-screen click: not fixed.** The "sorry, session
  expired" message on Play while still signed in and the full-screen click still
  have no proven browser-side cause. The engine's full-screen API works in a live
  check (`document.fullscreenEnabled` is true and `requestFullscreen()` resolves
  on a real click). Real Netflix playback with an account is not tested here.
- **Checks:** `verify-gecko.mjs` checks the new ext-browser.js patch in the
  built engine; the start-page upgrade flow was checked with a separate live
  headless run (primed profile, staged XPI version bumped to 0.5.0).

## What is new in 0.4.9

- **Restart to update keeps the browser open.** Every release changes the
  version of the bundled start extension, so Firefox upgrades it at startup
  while the start page is open. In `ext-browser.js` the `page-shutdown` handler
  for the old extension version called `gBrowser.removeTab(nativeTab)` on the
  extension's page. When that page was the only tab in the window (the window
  "Restart to update" just opened), `#closeWindowForLastTabs` closed the window
  and the browser quit. `gecko_tools.py` now patches
  `chrome/browser/content/browser/parent/ext-browser.js`: when the extension
  tab is the only tab it calls `gBrowser.reloadTab(nativeTab)` instead of
  removing it. Verified with a 0.4.7-created profile opened by the patched
  0.4.9 engine: Firefox upgrades the extension, reloads the start page and the
  engine stays alive.
- **New tab, New window and New private window are fast again.** In `Run()`
  the launcher called `WaitForNoEngine(engineDir, 10000)` after
  `PrimeProfileIfNeeded` on every start. With the browser already running the
  primer does nothing, so the launcher waited the full 10 s before forwarding
  the request. `PrimeProfileIfNeeded` now returns whether the primer ran and
  the wait only happens then.
- **Private windows show no personal data.** `start.js` no longer loads
  bookmarks (cards, recently used bookmarks, bookmark listeners) in a Private
  window: the bookmarks section and the welcome card are hidden, the section
  is skipped on the start page, and the tagline says the Private window keeps
  no history, bookmarks or cookies. `veilfinch-private.js` turns the address
  bar history, bookmark, open-tab, recent-search and top-site suggestions off
  on the default branch while a Private window is active (handling the window
  `activate` event and private window startup); a normal window restores the
  normal values (and any user-set prefs) when it is activated.
- **Netflix one-time data reset.** `gecko/extension/netflix-reset.js`
  (background script of Veilfinch Start) clears `netflix.com` cookies,
  localStorage, IndexedDB, service worker, plugin data and the HTTP cache when
  the profile has no reset mark, then stores the fixed mark `Q7111` in
  extension storage. The mark is not the app version, so this never runs again
  on later updates. `verify-gecko.mjs` checks the fixed mark, that data seeded
  with the mark present survives a restart, and that data is cleared once
  when the mark is missing.
- **Checks:** `verify-gecko.mjs` checks the ext-browser.js patch in the built
  engine, the start-page/Private static rules, the one-time reset mark and the
  live reset/keep flows. Real Netflix sign-in, refresh and playback are still
  not tested here (no account is used).

## What is new in 0.4.8

- **New tab and every taskbar item use your real profile.** The Windows taskbar
  jump list (`New tab`, `New window`, `New private window`, recent pages) in
  `modules/WindowsJumpLists.sys.mjs` started `veilfinch-engine.exe` directly.
  The engine then had no `-profile` argument and opened its own default profile
  store in `%APPDATA%\veilfinch`: a second, empty profile with no bookmarks,
  logins, add-ons or Netflix session. `gecko_tools.py` now patches the jump
  list to start `Veilfinch.exe`, which adds the real profile. The launcher also
  rewrites the engine's default profile store (`%APPDATA%\veilfinch`
  `profiles.ini` and `installs.ini`) to point at the real profile, keeping the
  existing install hash entries, so even a direct engine start or an old jump
  list item opens the same browser. An absolute `Path`/`Default` was checked on
  the built engine.
- **Private-window add-on grant reloads the add-on.** After
  `ExtensionPermissions.add` the helper calls `addon.reload()`, as
  about:addons does. Before, an add-on allowed while a Private window was
  already open did not appear there until a reload or restart. The startup
  sweep timer now stores whole seconds (the millisecond value overflowed the
  32-bit int pref).
- **Checks:** verify-gecko checks the jump-list patch, the default-profile
  store rewrite (existing install hash kept) and that a new add-on runs in a
  Private window that was open before the install. Real Netflix sign-in,
  refresh and playback are still not tested here (no account is used).

## What is new in 0.4.7

- **Add-ons run in Private windows like Firefox.** A new chrome script
  (`overlay/veilfinch-private.js`, loaded in `browser.xhtml`) grants
  `internal:privateBrowsingAllowed` to every user-installed add-on after
  startup and when an add-on is installed; Firefox applies the change to new
  Private windows at once. An add-on the user turned off with **Don't Allow**
  is remembered in the `veilfinch.private.extensions.optedOut` pref and stays
  off. System, built-in and bundled add-ons are skipped, and so are add-ons
  whose manifest says `"incognito": "not_allowed"`.
- **Restart to update no longer closes the browser.** `PrimeProfileIfNeeded`
  now returns at once when an engine is already running. Before, the launcher
  started the headless primer against the running browser's profile; the primer
  attached to that browser and its quit closed the window right after the
  restart. The old tray icon also exits once the update is applied.
- **Settings links open real pages.** `app.support.baseURL` points to Mozilla
  Support again (`https://support.mozilla.org/1/firefox/%VERSION%/%OS%/%LOCALE%/`),
  `app.update.url.manual`, `app.update.url.details` and the release-notes URLs
  open `https://veilfinch.com/changelog.html`, the DRM warning link opens
  `https://support.mozilla.org/kb/enable-drm`, and the Support menu item says
  "Veilfinch changes and help".
- **Settings switches stay changed.** The LibreWolf base `librewolf.cfg` wrote
  several prefs with `pref()` on every start, which overwrote Settings choices
  (clear on close, tracking protection category, DRM, referrer trimming, WebGL
  prompt, safe negotiation and others). `build-gecko.ps1` now turns those base
  lines into `defaultPref()` before it appends `veilfinch.cfg`; all of
  `veilfinch.cfg` uses `defaultPref()`.
- **Firefox Account and Sync enabled.** `identity.fxaccounts.enabled` is
  `true` (default), so Mozilla's Sync works with a standard Firefox Account if
  the user signs in. Sign-in with a real account was not tested here.
- **Checks:** verify-gecko covers the config defaults, the new private-window
  helper and the restart flow; verify-site, verify-installer and
  verify-update-lib pass for 0.4.7.

## What is new in 0.4.6

- **Netflix sessions survive updates.** Veilfinch Start shipped a background
  cleanup script (`netflix-refresh.js`) that deleted `netflix.com` cookies,
  localStorage, IndexedDB, service workers, cache and plugin data once after
  every version update. Its flag value was the app version, so each update ran
  the cleanup again. That forced a sign-out after each update and could look
  like a logout on refresh. The script and the background entry are removed:
  Veilfinch never clears Netflix data on update or startup. `netflix.com`
  remains a trusted site for uBlock Origin, so Netflix log endpoints stay
  allowed. Clear data by hand with **Forget this site** or **Settings > Privacy
  & Security**. Real account sign-in, refresh and playback are still not tested
  here (no account is used).
- **Netflix data kept check.** `scripts/verify-gecko.mjs` seeds a synthetic
  `netflix.com` cookie, a localStorage item and an IndexedDB entry (no Netflix
  account, no real cookies), restarts the browser and checks that all three
  stay and that no cleanup flag is written.

## What is new in 0.4.5

- **Firefox import works with real Windows profiles.** Real Firefox
  `profiles.ini` files store relative paths with forward slashes
  (`Path=Profiles/abc.default-release`). `PathUtils.join` on Windows rejected
  those paths and the Firefox import source disappeared from **Settings >
  Import browser data**. Paths are now normalized, each profile line is
  handled on its own, the `Install` default profile is ranked first, and a
  `Profiles` folder scan is the fallback. `verify-import.mjs` now runs the real
  `profiles.ini` parser (with forward-slash paths, an empty legacy default
  profile, a broken entry and a real nested profile) instead of replacing
  profile discovery with a fixture. Opening a source database also copies its
  WAL/SHM sidecars whenever either exists, not only when the WAL is non-empty.
- **Bookmarks from an HTML file show up at once.** `BookmarksFileMigrator`
  imports the bookmarks into Places, but an open Veilfinch start page did not
  listen for bookmark changes, so the page still looked empty. The start page
  now listens to bookmarks created, changed, moved, removed and import events,
  reloads its list, shows up to 12 bookmarks (newest first) and keeps
  newly created or imported bookmarks first even when the HTML file has old
  `ADD_DATE` values and the profile already has many bookmarks.
  `verify-import.mjs` imports a Chrome-style HTML export into a profile with 9
  existing bookmarks, confirms both imported bookmarks are in Places, and sees
  them on the already-open start page and after reopening it.
- **Private-window add-ons checked by real behaviour.** In addition to the
  permission and content-script checks, `verify-gecko.mjs` now installs the
  real “I still don't care about cookies” add-on, allows it in Private windows
  and opens a real Private window on a page whose cookie-banner script matches
  the add-on's own `/cookie/onetrust/` rule. The add-on blocks the request
  (zero server hits, script not run); the test fails if the request reaches the
  server.
- **Stale update status fixed.** A terminal line left in `updates\status.txt`
  before a click (even up to 2 s before) could be shown as the answer to the
  new check. `checkForUpdates` now records the status and timestamp before it
  starts the helper and accepts a terminal result only from a write made after
  the helper started. An active status older than 30 s is still followed when
  the helper exits after waiting for the lock, because another helper still
  owns the download. `scripts/verify-update-lib.mjs` covers both cases.
- **Setup upgrade test added.** `scripts/verify-installer.mjs` checks a valid
  self-check, a corrupted copy (exit 3, nothing written), a running engine and
  a locked `xul.dll` (exit 1, nothing copied), a clean install, a reinstall and
  a synthetic 0.4.3 folder upgraded to the new build: the launcher, engine and
  `xul.dll` are replaced, `policies.json` gets the nested Netflix uBlock rule,
  and existing `Profiles` and `updates` files stay untouched.
- **Netflix refresh once more.** The one-time cleanup flag version is bumped
  from 0.4.2 to 0.4.5, so existing profiles clear stale `netflix.com` cookies
  and site data once after this update. Sign in to Netflix once after updating.
  Not tested with a real Netflix account.
- **Widevine playback verified.** `scripts/verify-drm-play.mjs` passed on the
  built 0.4.4 and 0.4.5 engines: Widevine CDM 4.10.3112.0 downloaded on
  demand, the license was acquired and the encrypted Shaka demo stream played
  (6.82 s, 164 frames, 1024x436 on 0.4.5). The 180 s / 120 s wait applies only
  to this direct probe, not to normal browser startup.

## What is new in 0.4.4

- **Updates no longer stop at "already running".** The update helper used one
  exclusive lock that stayed held for the whole check and download, so a second
  check (from Settings, the menu, or the automatic 6-hour check) showed
  "already running" and did nothing. The helper now waits 1.5 s for the lock,
  the active helper writes `checking`, then `downloading:<version>:<percent>`,
  then the final status, and the other check follows that status for up to 15
  minutes in Settings and the update dialog. Errors are shown as errors, never
  as a stale "already running" message. Checked with the built helper against a
  local slow download (status 0% → 37% → 71% → pending) and with the update
  dialog/UI against the live feed.
- **Installer integrity check fixed.** The payload SHA-256 is embedded in the
  Setup `.exe` and checked before any file is extracted. A damaged Setup now
  exits with code 3 and leaves the target folder untouched (exit 1 is used for
  other failures). Setup also rejects unsafe ZIP paths, checks for running
  Veilfinch processes from the target folder and locked files before copying,
  and supports `--self-check`. Checked on the built 0.4.4 Setup: valid
  `--self-check` exits 0; a copy with one changed payload byte exits 3 and
  writes nothing; a running engine or locked `engine/xul.dll` in the target
  makes Setup exit 1 without changing files; a clean install and a reinstall
  that keeps `Profiles` and `updates` both exit 0.
- **Any user-installed add-on can run in Private windows.** A user-installed
  extension now installs as a normal (non-temporary) add-on and is not marked
  Private-window allowed by default. When you enable the add-on's **Allow in
  Private Windows** option in Add-ons Manager, its content scripts run in real
  Private windows, the same as the bundled cookie extension. verify-gecko
  installs a synthetic unsigned add-on, clicks Allow in Private Windows, and
  checks that its script runs in a Private window.
- **Netflix sign-in error and refresh logout.** The bundled uBlock Origin was
  blocking Netflix's logging endpoints (`logs.netflix.com` and
  `netflix.com/log/`), so Netflix reported "Something went wrong" at sign-in
  and dropped the session on refresh. The uBlock policy now adds
  `trustedSiteDirectives: ["netflix.com"]`; verify-gecko checks the installed
  `policies.json`, the live `Services.policies` value and that a request to
  `logs.netflix.com` returns HTTP 200. **Not tested with a real Netflix
  account** (none is used here): sign-in and playback with a real account still
  need a manual check.
- **Firefox import in Settings (0.4.4 base; fixed for real Windows profiles in
  0.4.5).** The migration wizard now lists **Firefox** next to Chrome and Edge.
  A new in-session `FirefoxImportMigrator` merges bookmarks, history and form
  history from Mozilla Firefox profiles; it does not copy Firefox cookies,
  saved passwords or open tabs. `verify-import.mjs` passes 29/29 checks in
  0.4.4, including the real wizard window importing a Firefox fixture and
  keeping existing Veilfinch data. Firefox saved passwords are not imported.
- **Widevine probe waits longer (test script only).** The direct Widevine probe
  now waits 180 s on the first attempt and retries once for 120 s on the same
  profile; when the CDM was already downloaded by the first attempt, the retry
  returns quickly. Normal Veilfinch startup does not wait for Widevine. Run
  `scripts/verify-drm-play.mjs` on a machine with internet to check demo
  playback.
- **Engine update check and primer timing.** `scripts/check-engine-updates.mjs`
  retries transient HTTP 403/429/5xx responses and falls back from
  `librewolf.dev` to Codeberg's Gitea API; the live check now exits 0 with
  `ENGINE CURRENT`. The primer check now compares `prefs.js` content and
  modification time between two `--prepare-only` runs and allows up to 30 s.

## What is new in 0.4.3

- **"Forget this site" in Private windows fixed.** The popup sent
  `browsingData.remove` with a host name but did not name the private cookie
  store, and it claimed that site data was cleared. In a real Private window the
  private cookie stayed. It now passes `cookieStoreId: 'firefox-private'` for
  cookies, localStorage and IndexedDB, and clears cache, service workers and
  plugin data in a separate call (Firefox rejects `cache` together with
  `cookieStoreId`). Checked live in a real Private window: one click removes the
  private cookie. Firefox 162 does not let extensions clear private-window
  localStorage or IndexedDB before the window closes (`clearQuotaManager`
  ignores `firefox-private`), so the popup now says: "Cleared cookies for
  <host>. Private window site storage clears when you close the window." The page
  still reloads.
- **Extensions in Private windows.** A user-installed cookie extension
  (`idcac-pub@guus.ninja`, "I still don't care about cookies" 1.1.9) runs in a
  real Private window and handles a cookie banner there when Run in Private
  Windows is allowed; verify-gecko tests that live. Its toolbar button can sit
  in the Extensions (puzzle-piece) menu until you pin it: right-click the icon >
  Pin to Toolbar.
- **Netflix cleanup live check.** verify-gecko now seeds a synthetic netflix.com
  cookie (`vf_netflix_cookie`, `vf_netflix_js`), localStorage item
  (`vf_netflix_seed`) and IndexedDB database (`vf-netflix-seed`) through a local
  HTTP proxy on the real netflix.com origin (no Netflix account or real
  cookies), removes `veilfinch.start.netflixRefresh`, starts the browser again
  on the same profile, and checks that the background cleanup removed all three
  and restored the `0.4.2` flag. Profile selection with a real Netflix account
  is still not tested (no account here).
- No change to ad blocking, tracking protection, DNS or TLS settings.

## What is new in 0.4.2

- **Netflix profile error.** Netflix’s help for “Something’s not quite right.
  Please try that last step again.” says to clear the Netflix cookie and site
  data. Netflix also moved its web profile-switch path on 23 December 2026; the
  old path returns 404, so an old cached page can fail when a profile is chosen.
  Veilfinch Start now has a background script (`netflix-refresh.js`, manifest
  `background.scripts`). Once after updating to 0.4.2 it clears netflix.com
  cookies, site storage (localStorage, IndexedDB), service workers, plugin data
  and the HTTP cache with `browsingData.remove`, then writes the storage flag
  `veilfinch.start.netflixRefresh = "0.4.2"` so it never runs again. Firefox
  cannot clear the HTTP cache for one host, so that step clears the cache for
  all sites. **You sign in to Netflix again once** and pick your profile.
  verify-gecko checks the script’s permissions and options, and checks in the
  running browser that the background script ran and saved its flag (a fresh
  test profile has no Netflix cookies to clear). **Not tested:** profile
  selection with a real Netflix account (no account here).
- **Side menu update bar fixed.** The old app-menu banner used Firefox’s
  `panel-banner-item` classes with our own IDs, so the engine hid its text and
  left a blank purple bar. The banner is now a normal labelled menu item
  (“Restart to update to <version>”) and the app menu has a visible
  **Check for Updates…** item above Help. When an update is downloaded, that
  direct item hides and the banner and Help item offer the restart. The check
  measures the rendered label sizes, not only the DOM attributes.
- **Restart to update fixed.** The browser now waits for the restart helper to
  accept the request before it closes, asks Firefox whether a close is
  cancelled (unsaved work), commits only after that check, sets
  `browser.sessionstore.resume_session_once`, and quits cleanly. The helper
  never force-closes the browser; if the browser is still running it leaves the
  update pending. A normal close can no longer apply the update while the
  restart helper owns it. Isolated checks: a cancelled request and a cancelled
  browser quit both leave the browser open and the update pending; a confirmed
  restart applies a test update, reopens the browser and restores its tab.
- **Settings update card fixed.** `veilfinch-prefs-updates.mjs` imported
  `resource://gre/modules/Services.sys.mjs`, which this engine build does not
  contain, so the Veilfinch card in Settings did not render. The import is gone
  (`Services` is a chrome global there) and the live Settings check passes:
  version 0.4.2, What’s new, and Check for Updates works.
- **Upgrade from 0.4.1:** the 0.4.1 updater still runs the move to 0.4.2. If
  its Restart to update closes Veilfinch without reopening, open Veilfinch once
  from the shortcut; the new launcher and browser then run 0.4.2.
- No change to ad blocking, tracking protection, DNS or TLS settings.

## What is new in 0.4.1

- **Live browser checks for the 0.4.0 features.** verify-gecko now clicks the
  real parts in the running browser instead of only reading their files:
  - **Forget this site (live):** the real toolbar popup page
    (`moz-extension://<uuid>/popup.html`) opens in a background tab while a real
    site page (`http://127.0.0.1:<port>/whoami`) is the active tab. The check
    reads the popup: it names `127.0.0.1`, the Forget button is visible; one
    click gives "Cleared cookies and site data for 127.0.0.1." The cookie store
    then has no cookies for 127.0.0.1 (before: `vf_cookie`, `vf_js_cookie`) and
    still has `vf_keep` for `example.com`. The reloaded site page sends no
    Cookie header, `document.cookie` has no Veilfinch cookie and
    `localStorage.vf_login` is `null`.
  - **Welcome card steps 1 and 2 (live, and fixed):** 0.4.0 called
    `tabs.create({url: 'about:preferences#general'})`, but Firefox rejects
    `about:` URLs from extensions (`Illegal URL: about:preferences#general`), so
    those two buttons only showed a hint. Now the start page opens a small
    bundled helper page (`go.html#open=settings-<pane>`) in a background tab and
    a new engine script (`veilfinch-open.js`, loaded in browser windows next to
    `veilfinch-updates.js`) closes the helper tab and opens the real Settings
    page. The check clicks "Bring your bookmarks" and confirms Settings opens on
    the General page with the visible **Import browser data** group and its
    "Import data" button; it clicks "Make Veilfinch your default browser" and
    confirms Settings opens on the **Home and startup** page with the visible
    **Default browser** group (Firefox 162 Settings keeps that control there, so
    step 2 now opens `#home` instead of `#general`).
  - **Welcome card step 3 (live):** clicking "Try a Private window" opens a
    real Private window (`PrivateBrowsingUtils.isWindowPrivate`), which the
    check closes again.
- No change to how the rest of the browser works.

## What is new in 0.4.0

- **Welcome card on the start page (first start).** Three steps: bring your
  bookmarks from Chrome or Edge (opens Settings > General > Import browser
  data), make Veilfinch your default browser (opens Settings), try a Private
  window. "Got it, hide this" hides the card for good (extension storage).
  Checked live in verify-gecko: the card shows on first start with 3 steps,
  the button hides it, and it stays hidden after a reload.
- **"What you get" badges on the start page**: uBlock Origin on, Encrypted DNS
  (Quad9), No tracking, no telemetry, Private window keeps nothing; plus a
  Private window button in the start page header. Still no external requests.
- **Forget this site (toolbar button).** Click the Veilfinch button in the
  toolbar: a small popup names the site in the active tab. One click clears
  cookies, site storage (localStorage, IndexedDB), cache, service workers and
  plugin data for that site only, then reloads the page. Other sites stay
  signed in. History, downloads and saved passwords are not touched. Manifest
  permissions: `bookmarks`, `storage`, `tabs`, `browsingData` (assembly and
  JS of the popup are checked in verify-gecko).
- **Website:** new "Switch from Chrome or Edge" section with three steps and a
  Scoop command, a public changelog page (`/changelog.html`, footer link), and
  updated 0.4 copy. The site already had the interactive browser demo and the
  comparison table.
- **Scoop:** `scoop bucket add veilfinch https://github.com/btwfrost/veilfinch`
  then `scoop install veilfinch` (manifest `bucket/veilfinch.json`). winget
  manifests are in `packaging/winget/` but are **not yet submitted** to the
  winget catalog.
- **Not done yet (planned):** code signing of the installer and an independent
  security audit (item 9 from the growth list). Safe Browsing stays off.

## What is new in 0.3.13

- **Private windows send the Global Privacy Control header, as Firefox does.**
  Firefox 162 sends `Sec-GPC: 1` only in Private windows
  (`privacy.globalprivacycontrol.pbmode.enabled = true` in its `firefox.js`)
  and never in normal windows. The LibreWolf base turned it on in both window
  types; Veilfinch up to 0.3.12 turned it off in both. Now normal windows send
  no `Sec-GPC` header and Private windows send `Sec-GPC: 1`. verify-gecko
  measures this on real requests to the local test server from a normal window
  and from a Private window.
- **Encrypted DNS uses GET requests, as Firefox does.** `network.trr.useGET` is
  `true` again (Firefox default; the LibreWolf base sent POST). Quad9 answers
  GET on `https://dns.quad9.net/dns-query`; checked with DoH only (mode 3)
  before this build, where a name not in the cache resolved over Quad9.
- **Checked against stock Firefox 162.0.2 and left as is (same or stricter):**
  - HTTP/3: on in both (`network.http.http3.enable = true`). 0-RTT early data
    stays off (`security.tls.enable_0rtt_data=false`,
    `network.http.http3.enable_0rtt=false`; Firefox `true`). LibreWolf's
    anti-replay setting: a replayed early-data request could repeat a sign-in
    or form POST. It does not change the TLS ClientHello or HTTP/2.
  - OCSP: `security.OCSP.enabled` stays `0` (LibreWolf); Firefox 162 uses `2`
    (OCSP only for EV certificates). Revocation checking still matches Firefox:
    CRLite in enforce mode (`security.pki.crlite_mode = 2`, the Firefox
    default) plus OCSP stapling (`status_request` is in the ClientHello in
    both). With OCSP off, certificate authorities get no query for each site
    you visit.
  - Certificates and HTTPS: HTTPS-Only mode on (Firefox default off), strict
    certificate pinning (`security.cert_pinning.enforcement_level = 2`;
    Firefox `1`), no auto-trusted enterprise (MITM) roots, punycode host names
    always shown, no EU QWAC trust anchors (`security.qwacs.enabled = false`),
    CSP report sending off (enforcement unchanged), no captive-portal or
    connectivity checks to Mozilla, no DNS/link prefetch or speculative
    preconnect.
  - **Safe Browsing stays off** (LibreWolf; no Google or Mozilla list lookups).
    This is the one protection stock Firefox has and Veilfinch does not:
    phishing and malware warnings are off. It is written on the website
    ("Phishing reputation checks") and in README.txt; turning it on would send
    list updates to Mozilla/Google.
- **Full diff against stock Firefox:** the remaining set prefs that differ from
  Firefox 162.0.2 defaults are the ones above plus the privacy-only ones
  listed in 0.3.12 (no prefetch, captive-portal/connectivity checks off, region
  lookup off, tracking-protection lists off at Standard, RFP off, Firefox
  Standard baseline fingerprinting protection on). None touches cookies, TLS,
  HTTP, DNS answers for netflix.com beyond DoH itself (Quad9, mode 2, now GET).

## What is new in 0.3.12

- **The TLS handshake now matches stock Firefox.** Measured on the same PC
  against the installed Firefox 162.0.2 with `https://tls.peet.ws/api/all`
  (fresh profiles, headless, HTTP/2): LibreWolf's hardened base sets
  `security.tls.enable_mlkem1024 = true` (adds the ML-KEM-1024 key share and
  group 514 to the ClientHello) and `security.tls.enable_mldsa = true` (adds
  the ML-DSA signature schemes 0x0904, 0x0905, 0x0906 to `signature_algorithms`
  and `delegated_credentials`; Firefox 162 release does not send them —
  `@IS_NIGHTLY_BUILD@` in Firefox's `StaticPrefList.yaml`). Both are set back
  to `false` with `defaultPref()` in `veilfinch.cfg`. **Measured before (0.3.11
  engine):** JA3 `1125367924f16778a24046f3a1723df3`, JA4
  `t13d1517h2_8daaf6152771_3e75d33ae6cf`, peetprint
  `b6894ca054916871f723a16c5b65f62a`. **Measured after (0.3.12 engine):** JA3
  `9d42e90b0225e779f03141ddcd699df2`, JA4
  `t13d1517h2_8daaf6152771_3cbfd9057e0d`, peetprint
  `a4bbbc7e3adf3db97d276fd0adb1efc4` — the same values as stock Firefox
  162.0.2 (tested twice); the only remaining difference in the ClientHello is
  the per-connection random and the encrypted ECH payload. Cipher list,
  extension order, supported groups, signature algorithms, HTTP/2 fingerprint
  (`6ea73faa8fc5aac76bded7bd238f6433`), HTTP/2 settings and the user agent
  string were identical before and after. verify-gecko section 6d repeats the
  `tls.peet.ws` measurement as a best-effort check.
- **IPv6 is no longer preferred over IPv4.** `network.dns.preferIPv6` was
  `true` (LibreWolf; Firefox default is `false`). netflix.com publishes IPv6
  (AAAA) records; on a PC where IPv6 does not work (this test PC: no global
  IPv6 address, `curl -6` times out) sorting AAAA first starts every
  connection on the dead path before falling back. Set to `false` again.
- **6 persistent connections per server** instead of 8 (Firefox default, was a
  Veilfinch tuning choice since 0.3.x; measured identical HTTP/2 fingerprint
  either way).
- **Still different on purpose (checked, not logout factors):** DNS-over-HTTPS
  to Quad9 (mode 2 with system fallback; product feature, can be changed in
  Settings), no DNS prefetch / link prefetch / speculative preconnect
  (`network.dns.disablePrefetch`, `network.dns.disablePrefetchFromHTTPS`,
  `network.prefetch-next=false`, `network.http.speculative-parallel-limit=0`,
  `network.early-hints.preconnect.max_connections=0`; LibreWolf privacy
  extras), 0-RTT early data off (`security.tls.enable_0rtt_data=false`,
  `network.http.http3.enable_0rtt=false`; LibreWolf anti-replay setting, and
  it does not change the ClientHello — measured identical), and
  `security.OCSP.enabled=0`. Cookie handling has no other difference from
  Firefox (`network.cookie.cookieBehavior` 5 in both windows, cookie lifetime
  0, clear-on-shutdown off; third-party cookies partitioned since 0.3.11).
- **Netflix status:** these were the last differences found on netflix.com
  between Veilfinch and stock Firefox (cookies in 0.3.11; TLS, IPv6 and
  connections here). Sign-in and playback with a real account are still not
  tested here (no account). If Netflix still logs you out, sign in once more
  and report when it happens.

## What is new in 0.3.11

- **Netflix sign-in: third-party cookies are no longer rejected.**
  LibreWolf's base sets `network.cookie.cookieBehavior.optInPartitioning` (and
  `.pbmode`) to `true`. With that value the engine rejects every third-party
  cookie that does not carry the `Partitioned` attribute. Stock Firefox does
  not reject it: with Total Cookie Protection (dFPI) the cookie is stored in
  the top-level site's partition and the console only prints a warning. Seen
  in the built engine on the live `https://www.netflix.com/login` page: the
  sign-in page embeds Google reCAPTCHA Enterprise as a third-party frame, and
  the console showed
  `Cookie "_GRECAPTCHA" has been rejected because it is foreign and does not have the "Partitioned" attribute.`
  Other third-party sign-in and captcha cookies get the same rejection.
  `veilfinch.cfg` now sets both prefs to `false` with `defaultPref()` (not
  `pref()`: under the Standard category Firefox's `ContentBlockingPrefs`
  clears a user value of `network.cookie.cookieBehavior.optInPartitioning` on
  every start, so only a changed default sticks). Total Cookie Protection
  (`network.cookie.cookieBehavior` = 5) stays on, so third-party cookies are
  still partitioned to the site you are visiting. **Checked** on the live
  netflix.com/login page with the built engine: with the old value the console
  showed the rejection above; with the new value the same page prints only the
  "will soon be rejected" warning and stores `_GRECAPTCHA` under `google.com`
  partitioned to netflix.com (verify-gecko section 6c). **Not checked:**
  sign-in, playback or browsing with a real Netflix account (no account
  here). Sign in to Netflix once more after updating; whether this stops the
  logout is not confirmed yet.
- **"Run in Private Windows" in Settings > Extensions.**
  Checked in 0.3.11 on the real about:addons page: the add-on's detail page
  shows the Run in Private Windows row (Allow / Don't Allow; it is not hidden
  and the setting is not locked by policy), clicking Allow gives the add-on
  `internal:privateBrowsingAllowed` at once and a Private window can run it
  without a restart, and Don't Allow removes it again; the choice is written to
  `extension-preferences.json` and kept after a restart. verify-gecko now
  clicks the real Allow / Don't Allow controls (section 12c) instead of
  calling the permission module directly. uBlock Origin and Veilfinch Start
  always run in Private windows. If an add-on still seems missing in a Private
  window that was already open, reload the page once.

## What is new in 0.3.10

- **Video quality and smoothness in normal and Private windows.**
  `veilfinch.cfg`: `media.hardware-video-decoding.enabled` is now a user pref
  (`pref`, was `defaultPref`), so an old profile cannot leave hardware decoding
  off; the GPU decodes H.264/VP9/AV1, and Firefox still falls back to software
  decoding when the GPU or driver cannot decode.
  `media.memory_cache_max_size` goes from 131072 to 262144 (128 MB to 256 MB);
  Private windows keep their media cache in memory only
  (`browser.privatebrowsing.forceMediaMemoryCache` in the base), so the larger
  buffer is meant to give HD and 4K streams more read-ahead (a design choice, not
  a measured speed-up). **Checked** on the test PC in a
  normal window and in a real Private window (`OpenBrowserWindow({private:true})`,
  headless): a local 960x540 MP4 and 960x540 WebM (1.6 s each) played with **0
  dropped frames** (`getVideoPlaybackQuality`: 47 frames each, in
  `verify-gecko.mjs`); a separate probe on the same PC (engine copy of the
  installed 0.3.8) played the 960x540 MP4 and WebM for 4 s (119 frames each) and
  a 1920x1080 H.264 MP4 for 9 s (268 frames) with 0 dropped frames in both
  window types. **Not checked:** playback on screen with GPU compositing, 4K or
  DRM video, and Netflix with a real account (no account).
- **Other Netflix risks checked: no new fault found.**
  - With uBlock Origin on (the default), a live netflix.com URL
    `?jbv=80057281&tctx=abc123&trackId=99&utm_source=vf&keep=1` ended as
    `?jbv=80057281&keep=1`: uBlock Origin's default filters drop the tracking
    tags `tctx`, `trackId` and `utm_*` and keep `jbv`. With uBlock Origin off
    the same URL kept every parameter, so the stripping comes from uBlock
    Origin, not from the engine, and `jbv` (episode/season selector) stays.
  - Widevine CDM 4.10.3112.0 is installed in the engine and current;
    `media.eme.enabled`, `media.gmp-widevinecdm.enabled` and
    `media.gmp-manager.updateEnabled` are on, `media.eme.require-app-approval`
    is off. RFP off, Standard fingerprinting protection, standard Firefox user
    agent, Total Cookie Protection on, bounce tracking protection dry-run.
  - DNS-over-HTTPS still goes to Quad9 (mode 2, system fallback); if a stream
    buffers, try turning Secure DNS off in Settings to compare the Netflix
    server your provider's DNS picks.
- **Extensions in Private windows: "Run in Private Windows" works; checked.**
  A user-installed add-on from addons.mozilla.org is off in Private windows by
  default (Firefox 138+ behaviour). The install panel has an "Allow this
  extension to run in private windows" box; when it is ticked, the add-on is
  active and allowed at once, runs in a real Private window without a restart,
  and stays allowed after a restart. The about:addons setting (Add-ons and
  themes > the add-on > Run in Private Windows > Allow / Don't Allow) switches
  it off and on at once. The setting is not locked because Veilfinch's policy
  sets `private_browsing` only for uBlock Origin and Veilfinch Start, not for
  the wildcard. On the test PC profile, "I still don't care about cookies" 1.1.9
  (installed 30 December 11:11 UTC, 06:11 local time) already has
  `internal:privateBrowsingAllowed` in `extension-preferences.json`, is active
  and is listed in Private windows. New add-ons show their icon in the
  Extensions menu (puzzle-piece icon) until pinned: right-click > Pin to
  Toolbar. **Not verified:** a click on the toggle in a visible window on the
  test PC (the same code path was driven in the engine).
- **Checks:** `scripts/verify-gecko.mjs` grows from 115 to 121 checks (121/121
  passed): hardware-decoding and 256 MB media-cache prefs in the config layer
  and at runtime; normal and Private-window playback require 0 dropped frames;
  a user-installed AMO add-on is off in Private windows by default, the install
  panel box makes it active and allowed at once, it runs in a real Private
  window (`canAccessWindow` and the active extension list), the about:addons
  Allow / Don't Allow action switches it off and on, and it stays allowed after
  a restart (`extension-preferences.json`). **Not verified:** Netflix sign-in
  and playback with a real account (no account); the test PC's profile was only
  inspected through read-only copies.

## What is new in 0.3.9

- **ClearURLs is now removed from existing profiles too (Netflix).**
  The 0.3.8 update stopped installing ClearURLs, but Firefox keeps an add-on that
  is already installed. On the test PC the profile made by 0.3.7 still had
  ClearURLs 1.28.0 installed, enabled and active after the 0.3.8 update
  (`extensions.json`: `active=true`, `userDisabled=false`; the file
  `Profiles\Default\extensions\{74145f27-f039-47ce-a470-a662b129930a}.xpi` was
  still there), and `engine\distribution\veilfinch\extensions\clearurls.xpi` was
  still in the install folder because an in-place update adds and replaces files
  but never deletes files the new build dropped. So ClearURLs kept stripping
  `jbv`, `tctx` and `trackId` from Netflix links and requests. With Netflix
  playback untested here (no account), ClearURLs staying active is the most
  likely remaining cause of the sign-out after 0.3.8; cookie clearing is ruled
  out (next bullet). Changes in `VeilfinchLauncher.cs` and `veilfinch-prime.js`:
  - on start the launcher deletes the old `clearurls.xpi` from the engine
    folder;
  - when a profile still has the bundled ClearURLs add-on (the XPI file is in the
    profile's `extensions` folder, or `extensions.json` names it), the launcher
    runs the hidden primer once, also when the profile is otherwise prepared;
    the primer uninstalls the add-on with Firefox's `AddonManager` (the XPI file
    and the `extensions.json` entry are removed) and sets `veilfinch.prime.legacy`;
  - a `.veilfinch-legacy-cleanup` marker in the profile is checked first, so the
    cleanup runs once: a ClearURLs that you install yourself later from
    addons.mozilla.org stays installed;
  - a fallback deletes a leftover XPI file if the primer was killed, and the
    primer does not run while a browser from the same folder is running (the
    cleanup then happens on the next start).
- **Cookie state on the test PC: nothing clears cookies.** Normal windows have
  `network.cookie.lifetimePolicy=0`, `privacy.clearOnShutdown_v2.cookiesAndStorage=false`
  and `privacy.sanitize.sanitizeOnShutdown=false` in `user.js` and `prefs.js`.
  `cookies.sqlite` holds persistent Netflix cookies: `NetflixId` (679 bytes,
  HttpOnly, Secure) and `SecureNetflixId`, both expiring in December 2027.
  Bounce tracking protection is at mode 3 = `MODE_ENABLED_DRY_RUN` in the
  Standard category, so Firefox only records, it does not purge cookies (the
  netflix.com rows in `bounce-tracking-protection.sqlite` are dry-run records).
- **"Restart to update" window closing again.** `updates\apply.log` on the test
  PC shows both restart paths at 10:49:38 (`applied 0.3.8` and
  `restart-to-update: no update applied (see earlier lines)`): that is the 0.3.7
  tray plus helper code, which the 0.3.7 → 0.3.8 update still ran, so Veilfinch
  was started twice and the new window closed. The installed 0.3.8 on the test
  PC is the first 0.3.8 build (`Veilfinch.exe` built 05:38 local, 408,064 bytes):
  it has the helper mutex but not the late-helper guards added in the final
  0.3.8 rebuild (`f23887d`) and included in 0.3.9 (a helper that finds nothing
  pending leaves a running browser open; a helper older than `restart.marker`
  exits at once). **For this one update**, do not click the tray or menu
  "Restart to update" of the installed 0.3.8: close the Veilfinch window
  yourself when the update is ready (it installs on close and stays closed),
  then open Veilfinch again once. From 0.3.9 on, "Restart to update" uses the
  fixed helper.
- **Checked:** `scripts/verify-gecko.mjs` has 115 checks, including 3 new ones:
  a profile with ClearURLs installed loses the add-on, its XPI file and its
  `extensions.json` entry on the next start (and later starts skip the primer
  without touching `prefs.js`); a ClearURLs installed later by the user stays
  installed; and the launcher deletes the old `clearurls.xpi` from the engine
  folder. **Not verified:** Netflix sign-in and playback with a real account
  (no account); the test PC's profile was only inspected through read-only
  copies.

## What is new in 0.3.8

- **ClearURLs is no longer bundled.** Its shipped rule for `netflix.com` stripped
  the query parameters `trackId`, `tctx` and `jb[a-z]*?` (so `jbv`, Netflix's
  episode/season selector) from every Netflix request, main-frame navigation and
  history entry. A live check in the Veilfinch engine showed
  `https://www.netflix.com/title/70143836?jbv=80057281&tctx=abc123&trackId=99`
  ending at `https://www.netflix.com/title/70143836` with ClearURLs installed.
  That is the confirmed cause of the broken Netflix episode/season links; it can
  also break other sites that need their query parameters. The build script, the
  policy template, the launcher, the start-page primer, docs, site copy and the
  checks no longer include it. uBlock Origin and Firefox's own privacy settings do
  the blocking; no bundled add-on rewrites links. A probe in the built 0.3.8
  browser showed
  `https://www.netflix.com/title/70143836?jbv=80057281&tctx=abc123&trackId=99`
  ending at `https://www.netflix.com/title/70143836?jbv=80057281` with ClearURLs
  gone (`jbv` stayed). The 0.3.8 notes first credited the engine's own
  query-parameter stripping (`privacy.query_stripping.redirect`, LibreWolf's
  default) for that; the 0.3.10 check showed it is uBlock Origin's default
  filters: with uBlock Origin off, the same netflix.com URL kept every parameter
  (`tctx`, `trackId` and `utm_source` included) and the engine's strip list has
  none of those tags. ClearURLs can still be installed by hand from
  addons.mozilla.org.
- **First window no longer closes by itself after an update (fixes the reported
  "first open closes, open it again" bug).** The update flow for 0.3.6 → 0.3.7 on
  the test PC showed two restart paths at once: the browser's "Restart to update"
  helper (`--restart-to-update`) and the launcher's tray timer both reacted when
  the old browser quit; the tray treated "browser closed" as "restart", and its
  post-loop `engineWasRunning` check could see a newly started engine and close
  it. Changes in `VeilfinchLauncher.cs`:
  - the tray timer only applies a ready update when the browser closes on its
    own; it never closes or starts a browser; closing the browser yourself never
    restarts anything;
  - a click on the tray icon now starts the same `--restart-to-update` helper as
    the browser menu (one code path closes, applies and starts again);
  - restart helpers take a named mutex `Local\VeilfinchRestart_<app hash>` and
    write `updates\restart.marker` just before they start Veilfinch again; a
    second helper that waited for the first one sees the marker and exits, so the
    browser starts only once (if the first helper crashed before restarting, the
    second takes over);
  - a helper that finds no pending update leaves a running browser open and
    returns at once, and a helper whose start time is older than the last restart
    marker exits without applying or starting anything (a late helper cannot close
    the browser another helper just opened);
  - a new start calls `WaitForEngineToSettle`: when engine processes exist but
    none has a visible window (still opening or still closing), it waits up to
    12 s for the window to appear or for the engine to exit, instead of handing
    the start request to an engine that is about to exit or copying an update over
    one that is still closing;
  - after the hidden first-run primer, the launcher waits until every engine
    process has ended before it opens the visible window;
  - after an update is applied during a normal start, the old launcher starts the
    new `Veilfinch.exe` and exits, so the session runs the new launcher code
    (`VEILFINCH_NO_RELAUNCH=1` and `--prepare-only` keep the current process).
  **Limits:** the 0.3.7 → 0.3.8 update itself still runs the 0.3.7 launcher's
  helper and tray code, because those files are the ones being replaced; the
  fix applies from 0.3.8 onward. The tray icon and a real click on it were not
  exercised in a desktop session by the automated checks (window and helper
  behaviour was checked with windowed launches and helper runs).
- **Netflix playback status: still unproven.** The 30 December 08:17 UTC session
  logged a fresh sign-in and profile selection, then Netflix's own server answered
  the `PlaybackStartData` GraphQL request with `UNAUTHENTICATED` for
  `playableVideos[0].bookmark`, followed by "session expired" and the sign-in
  page. The request body, the client code (GraphQL endpoint
  `sgw.prod.cloud.netflix.com/graphql`, `credentials: "include"`) and the
  Veilfinch cookies, headers, MSL master token, UA and DRM prefs were compared
  with stock Firefox on the same PC (where the same account plays) and no
  browser-side difference was found. ClearURLs (above) did strip `tctx` and
  `trackId` from Netflix URLs and requests, so it is now removed, but that is not
  proven to be the cause of `UNAUTHENTICATED`. Real account playback was not
  tested in this build (no test account).
- **Checked:** `scripts/verify-gecko.mjs` (fresh-profile setup, bundled add-ons
  including that ClearURLs is absent, links kept unchanged, update UI, updater
  guards, restart helper, windowed start with a running engine) and
  `scripts/verify-site.mjs`. **Not verified:** real Netflix sign-in, playback and
  show-page season/episode UI (no account).
- Everything from 0.3.7 is included.

## What is new in 0.3.7

- **The update UI and the launcher agree on a pending update.** The in-browser
  update UI (`readPendingVersion()` in `veilfinch-update-lib.js`) now also
  requires `updates\pending.sha256` (64 hex characters), as the launcher does,
  so the Help menu, application-menu banner and Settings card do not offer
  "Restart to Update" for a pending zip the launcher would refuse.
- **Redirects are checked before they are followed.** The update helper disables
  automatic redirects and follows at most 5 hops by hand. Each new address is
  checked (https, or loopback http for tests; no user name) before the request
  is made, so it no longer contacts a plain-http host first and rejects it after.
- **Status after apply.** A successful apply writes `updates\status.txt` =
  `uptodate:<version>`, so an old `pending:` line does not stay after the update
  is installed.
- **Clarified wording.** The 0.3.6 notes below now say the LibreWolf WebGL prompt
  was the browser-side cause found (not a proven account-test result), and the
  sign-outs are described as matching the failed 0.3.4 apply attempts and the old
  0.3.2 user-agent token, without claiming proof.
- **Checked:** `scripts/verify-gecko.mjs` has 115 checks, including 4 new checks
  (a manifest redirect and a zip redirect to a plain-http host are refused, a
  manifest URL with a user name is rejected as `bad-manifest`, and the browser UI
  does not offer "Restart to Update" without `pending.sha256`), the `uptodate`
  status after apply, and 2 checks for the restart helper (a helper with nothing
  pending leaves a running fake engine open and returns at once; a helper that
  started before the last restart marker exits without applying or restarting). **Not verified:** real Netflix sign-in and
  playback (no account); the saved cookies are revoked, so sign in again.
- Everything from 0.3.6 is included.

## What is new in 0.3.6

- **Netflix / WebGL browser-side cause found.** LibreWolf blocks WebGL until the
  user answers a per-site "WebGL" permission prompt (`librewolf.webgl.prompt=true`):
  on a fresh profile pages fail with "WebGL is currently disabled." until Allow
  is clicked. The playback error F7111-1957 was recorded on 29 December while
  WebGL was still blocked; the Netflix WebGL permission was only granted on
  30 December 03:25 UTC, and the same test page had WebGL in stock Firefox but
  not in Veilfinch. Veilfinch now turns that prompt off as a forced user pref, so
  WebGL 1 and WebGL 2 work like Firefox on every profile (old and new) without a
  prompt. This is the browser-side cause found; actual Netflix account playback
  was not tested.
- **Likely cause of the sign-outs.** The Netflix sign-outs on 30 December
  04:27-04:29 UTC happened while the old 0.3.4 updater tried to copy over locked
  engine files during a running session (`updates\apply.log`: `apply failed ...
  xul.dll ... being used by another process`) and while the user was still on
  0.3.2, whose user agent carried an extra `Veilfinch` token. Both were already
  fixed in 0.3.3 and 0.3.5 (standard Firefox user agent; no applying while the
  browser runs, locked-file check, stale-pending guard). This matches the logs
  and timestamps but is not proven without an account test. Netflix revoked the
  old cookies server-side (they redirect to `/login` in stock Firefox too), so
  sign in again. Existing profiles also have their old Strict
  tracking-protection user prefs cleaned up automatically when the Standard
  category is applied on first start.
- **Safer updates.** The launcher saves the feed's SHA-256 next to the downloaded
  zip (`updates\pending.sha256`) and verifies the zip again before unpacking; a
  missing, altered or corrupt zip is refused and dropped. Archive entries that
  would leave the unpack folder (`..\`, rooted paths, drive letters, alternate
  data streams) are rejected before extraction. Update manifest and download
  requests that redirect away from HTTPS (or to a non-loopback plain-http
  address) fail, and URLs with a user name are rejected.
- **Checked:** fresh-profile WebGL 1/2 and the WebGL pref are part of
  `scripts/verify-gecko.mjs`, together with updater checks for a tampered pending
  zip and a zip-slip archive. **Not verified:** real Netflix sign-in and playback
  (no account); the saved cookies are revoked, so sign in again.
- Everything from 0.3.5 is included.

## What is new in 0.3.5

- **Check for Updates gives the right answer at once.** Only one update helper
  runs per app folder now, and a helper started later (a click on Check for
  Updates during the start-up check) waits for the running one and then writes
  the fresh result, or `pending:<version>` when the update is already
  downloaded. The browser UI accepts only a `status.txt` written by that check,
  so an old "up to date" line or a false error is not shown.
- **A stale update can no longer downgrade a newer install.** Before applying,
  the launcher compares the pending version with its own; a pending update that
  is not newer (for example left over from before a manual install of a newer
  Setup) is dropped, logged as `apply skipped`, and `status.txt` is set to
  `uptodate:<installed version>`.
- **Honest tracking-protection wording.** Enhanced Tracking Protection stays on
  the Standard category (not Strict, not Custom). In this engine build the
  tracking-protection lists are off at Standard, as the LibreWolf base sets
  them, so **uBlock Origin** does the list-based blocking (in normal and Private
  windows); ClearURLs cleaned links up to 0.3.7 and was removed in 0.3.8. Total Cookie Protection, bounce tracking
  protection mode 3 and baseline fingerprinting protection stay on. The site,
  README and docs now say this plainly instead of claiming Firefox's
  tracking-protection lists are active.
- Everything from 0.3.4 (update menu items, update dialog, Restart to Update,
  Settings > About Veilfinch, automatic open after setup, Standard web content
  defaults, cookies kept on close) is included.

## What is new in 0.3.4

- **Check for Updates, like Firefox.** Menu > Help > Check for Updates… (also in
  the application menu > Help) checks the update feed at once and opens a small
  Veilfinch Updates window: it shows the version and whether Veilfinch is up to
  date, with Check Again and Close, and "What's new in 0.3.4". When an update has
  been downloaded the item changes to **Restart to Update to <version>**: click
  it and Veilfinch closes cleanly, installs the update and starts again (open tabs
  and sessions come back). While an update is ready, the application menu shows a
  "Restart to update to <version>" banner with the same Restart button.
- **Settings shows the version and what is new.** Settings > About Veilfinch has
  a "Veilfinch Updates" section with the installed version, the update status, a
  Check for Updates button, a Restart to Update button when a download is ready,
  and the What's new list. (The engine's new Settings layout has no General pane;
  if the old General pane is enabled, the same section appears there.)
- **Updates are safer to apply.** The 0.3.3 launcher could start applying a
  pending update while the browser was still running (for example on a second
  launch), which mixed old and new engine files and left a stale `updates\unpack`
  folder. Now a start that finds a browser running from the same folder does not
  apply; the apply takes a per-folder mutex and waits out a running browser,
  checks that the core engine files are not locked (for example `xul.dll`) and
  otherwise defers, cleans the unpack folder, keeps the pending zip for a retry
  and logs the reason to `updates\apply.log`. New helper
  `Veilfinch.exe --restart-to-update` closes the engine, applies and starts the
  launcher again (used by the Restart buttons).
- **Fresh installs open Veilfinch.** Setup now shows "installed … Click OK to
  open Veilfinch" first and then starts the browser (silent installs launch too,
  unless `--no-launch` is given). 0.3.3 started the browser before its dialog and
  could close it when the dialog was acknowledged.
- **Web content uses the engine's Standard settings instead of LibreWolf's
  stricter ones.** Enhanced Tracking Protection category is Standard (not
  Strict, not Custom). In this engine build the tracking-protection lists are
  off at Standard, as the LibreWolf base sets them; Total Cookie Protection and
  bounce tracking protection mode 3 are on. No custom query-parameter stripping is
  set and no bundled add-on strips query parameters since 0.3.8 (ClearURLs did up
  to 0.3.7); uBlock Origin's default filters remove well-known tracking tags such
  as `utm_*`, `tctx` and `trackId` on many links and keep Netflix's `jbv`, and
  the engine's own query-stripping list does not touch Netflix parameters (see
  "What is new in 0.3.10"). Referer is sent as in
  Firefox (XOriginTrimmingPolicy 0), the forced Sec-GPC header and the
  temporary-redirect prompt are off (Private windows send Sec-GPC since 0.3.13,
  as Firefox does), sendBeacon is enabled and subresource HTTP
  auth is allowed. Third-party cookies are stored partitioned to the top-level
  site and not rejected (see "What is new in 0.3.11"). Resist Fingerprinting
  stays off; fingerprinting protection is
  the engine's Standard baseline (full FPP off). uBlock Origin blocks ads and
  trackers in normal and Private windows.
- **Normal windows keep cookies on restart or close.** Besides clean-on-shutdown
  being off, the launcher now also writes
  `privacy.clearOnShutdown_v2.cookiesAndStorage=false`; the existing checks
  confirm an HttpOnly login cookie with expiry, a script cookie and localStorage
  survive close and restart.
- **Netflix: honest status.** With the Standard content settings and the standard
  Firefox user agent, Netflix's sign-in page loads normally, but on the test PC
  Netflix's server still did not accept the saved Netflix cookies or the same
  cookies in a fresh profile: `/browse` answered with a redirect to `/login`.
  That happens before the browser renders anything and is not changed by
  tracking-protection, referrer or user-agent settings, so the cause could not be
  found without an account. Signing in again is required; account sign-in and
  playback are still unverified. The sign-in POST was not tested (no
  credentials).

## What is new in 0.3.3

- **Updates work like Firefox.** Before, the launcher ended right after starting
  the browser in normal windowed launches: the first engine process handed the
  window to a second engine process and exited, and the launcher watched only that
  first process. So no tray icon or "Restart to update" appeared. The launcher now
  follows every `veilfinch-engine.exe` process of its own app folder for the whole
  session, checks at start and again every 6 hours while the browser stays open,
  downloads in the background helper, shows "Restart to update" / "Later" in the
  notification area, restarts through `Veilfinch.exe` (the new launcher after an
  update), and applies a finished update on the next start when the browser was
  closed. Closing the browser while an update is ready applies it at once. Only
  one launcher owns the update session per app folder, so a second launch opens
  another window in the same browser without a second tray icon or a second
  apply attempt.
- **Your taskbar pin stays across updates.** Updates replace files in place, so
  `Veilfinch.exe` never moves and a `Veilfinch.lnk` pin keeps working. On start an
  old `LibreWolf.lnk` taskbar or Start pin that starts this app is now replaced by
  a `Veilfinch.lnk` pin in the same folder (0.3.2 deleted it and left no pin).
  Existing Veilfinch pins are kept; only pins that point at the old engine name or
  a temporary build folder are repaired. Pins of Firefox or a separate LibreWolf
  install are left alone.
- **Netflix / streaming sites behave like Firefox.** The user agent is now the
  standard Firefox 162 one with no extra product token. The DRM switches
  (`media.eme.enabled`, `media.gmp-widevinecdm.enabled`,
  `media.gmp-manager.updateEnabled`, `media.eme.require-app-approval=false`) are
  forced on every start, so an old profile or an old LibreWolf DRM answer cannot
  leave DRM off ("title not available"); the Widevine CDM and its updates come
  from Mozilla as in Firefox. Autoplay is set to Allow (0) so players can start
  the next episode (Firefox blocks audio by default); change it in Settings >
  Privacy. Resist
  Fingerprinting stays off and cookies/logins are kept as in 0.3.2.
  **Not verified:** Netflix playback with a real account (no account available).
  On the test PC, Netflix's own server no longer accepted the saved Netflix
  cookies (it redirected to the sign-in page) and Widevine/EME works on
  netflix.com in the engine's profile, so a fresh sign-in after updating is
  needed; account playback itself is untested.

## What is new in 0.3.2

- **The updater works over HTTPS now (this is why 0.3.0 users saw LibreWolf).**
  Builds 0.3.0 and 0.3.1 created `HttpWebRequest` without enabling modern TLS;
  .NET Framework then used old TLS, Cloudflare refused the handshake
  (`error:The request was aborted: Could not create SSL/TLS secure channel`) and
  every update check failed silently. 0.3.2 enables TLS 1.2/1.3 before any HTTPS
  request, so it can reach `https://veilfinch.com/updates/stable.json` and GitHub.
  The check now runs in its own helper process (`Veilfinch.exe --download-update`,
  one at a time), so a large update keeps downloading after the browser closes and
  is installed on the next start; an interrupted download resumes from
  `pending.zip.part` with HTTP Range. **0.3.0 and 0.3.1 cannot update themselves** -
  install 0.3.2 once by hand (Setup or Portable); later updates are automatic.
- **First start is clean, with no LibreWolf shortcuts.** The engine no longer
  creates Start menu shortcuts (`librewolf.browser.createdShortcut` and
  `browser.privacySegmentation.createdShortcut` are pre-set); the installer makes
  the Veilfinch shortcuts. On start the launcher removes old `engine\librewolf.ico`,
  an old `engine\librewolf.exe`, and `LibreWolf.lnk` / `LibreWolf Private Browsing.lnk`
  shortcuts that point at this app or an old build folder in `%TEMP%`, on the
  Desktop, in the Start menu and in the taskbar / Start pins ("User Pinned");
  shortcuts of a separate LibreWolf or Firefox install are left alone. Helper
  programs and `private_browsing.exe` now carry Veilfinch version info.
- **Normal sites stay signed in.** Clear-on-shutdown stays off and cookies keep
  their expiry date; `privacy.clearOnShutdown_v2.formdata=false` is forced too.
  `browser.sessionstore.resume_from_crash=true` (LibreWolf forced it off) and
  `browser.sessionstore.privacy_level=0` (the Firefox default; LibreWolf used 2,
  0.3.1 used 1, which skips session cookies of HTTPS sites) restore tabs and
  session-cookie logins after a crash or forced close. The check saves a
  login-style HttpOnly cookie with expiry, a script cookie and localStorage, closes
  the browser, and after the restart confirms the HttpOnly cookie keeps its expiry
  date in `cookies.sqlite` and is sent to the local test server again, while the
  script cookie and localStorage are still readable. A site that keeps the login
  only in a session cookie still signs you out when you close the browser normally,
  as in Firefox.
- **Not verified:** Netflix playback with a real account (no account available).
  The Resist Fingerprinting cause of "session expired" stays off and normal-site
  login state now survives restarts; account playback itself is untested.

## What is new in 0.3.1

- **Branding everywhere**: the remaining LibreWolf/Firefox names and logos are
  gone from what users see. Pinning the browser to the taskbar or Start now shows
  Veilfinch (the engine executable is `veilfinch-engine.exe` with Veilfinch
  VisualElements art and manifests; the `LibreWolf` name embedded in the launcher
  and `xul.dll` was swapped for `Veilfinch`), `private_browsing.exe` and the
  Private windows show Veilfinch art and wording (wordmark, mark, tail, promo),
  the About dialog links to veilfinch.com, the old `about:librewolf` quote page is
  an about Veilfinch page, `Services.appinfo.name` is `Veilfinch`, and no
  "LibreWolf" or "Firefox" name is left in the en-US browser/toolkit UI text.
  Settings, error pages, DevTools pages and default bookmarks say Veilfinch.
- **Veilfinch token in the user agent**: the launcher sets the user agent to
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0 Veilfinch/0.3.1`.
  The Firefox token stays first so sites keep working. **Not verified:** pages
  that read only the product token (for example a sign-in page showing
  "Device: PC Firefox - Web Browser") may still show Firefox; no real site was
  tested for that label. Changing the product token would risk site sniffing.
- **Netflix / streaming "session expired" fix**: LibreWolf turns Resist
  Fingerprinting (RFP) on, and streaming sites reject sessions under RFP. Veilfinch
  now leaves `privacy.resistFingerprinting` off by default and keeps Firefox's
  targeted Fingerprinting Protection (FPP) on. Netflix playback with an account
  was **not** tested (no account); the known cause of the sign-out is removed.
- **uBlock Origin on and pinned by default**: verified through the real profile:
  policy `normal_installed`, `private_browsing: true`, AddonManager reports
  `userDisabled=false`, active, and the uBlock button is in the `nav-bar`
  placement. (It looks dim only on the Veilfinch start page and other protected
  local pages, where Firefox does not let extensions run - normal on websites.)
- **Light and Dark themes you choose**: menu > Add-ons and themes (Ctrl+Shift+A)
  > Themes offers Default (follows Windows), Light and Dark (Settings >
  Appearance links to the same page). `userChrome.css`
  now has two palettes: Night Ink (dark) and Warm Paper (light), and the check
  switches the real themes and reads the toolbar colours of each.
- **New start page**: cleaner and lighter - one search box, six compact quick
  links, a bookmarks list, a small Auto/Light/Dark theme button, a Private-window
  badge, system fonts only (web fonts and the fonts folder removed), nothing
  loaded from the internet.
- **Normal windows stay normal**: "clear history/data on close" and LibreWolf's
  clear-on-shutdown defaults are now set as user prefs on every start (also for
  profiles made by older builds), cookies keep their own expiry date
  (`network.cookie.lifetimePolicy=0`); since 0.3.2 the session store keeps all
  session data including HTTPS session cookies (`browser.sessionstore.privacy_level=0`,
  the Firefox default). Private windows keep nothing.
- **Automated engine security update check**: `scripts/check-engine-updates.mjs`
  (`npm run engine:check`) compares the pinned engine with the latest LibreWolf
  release (tag + SHA-256), the latest Firefox release and the newest Mozilla
  security advisories. `.github/workflows/engine-update-check.yml` runs it daily
  and opens an issue (plus GitHub's failure e-mail) when an update is due. See
  `docs/engine-updates.md`.

## What is new in 0.3

- **Normal windows** work like an everyday browser: browsing history, cookies,
  site logins, saved passwords, bookmarks, search and form history, and the disk
  cache are kept between restarts. Search suggestions are on.
- **Private windows** (Ctrl+Shift+P) keep no history, no search or form history
  and no cookies or site data. Search suggestions are off there, so nothing you
  type is sent to the search engine as you type. uBlock Origin and the Veilfinch
  start page are allowed in Private windows (`private_browsing: true` in the
  extension policy).
- **Import from other browsers**: Settings > General > Import browser data opens
  Firefox's built-in migration wizard (policy `DisableProfileImport: false`). What
  is offered depends on Firefox's migrator for each browser:
  - Firefox: bookmarks, history and form history, merged into existing Veilfinch
    data by the in-session `FirefoxImportMigrator` (`key="firefox-import"`). It reads
    Mozilla Firefox profiles from the standard Firefox locations. Cookies,
    saved passwords and open tabs are **not** imported. LibreWolf is not listed
    separately.
  - Chrome (Windows): bookmarks, history, and passwords through Chrome's CSV
    export flow. Cookies and open tabs are not offered; form data, payment
    methods and matched add-ons only appear when the profile has them.
  - Edge: favorites (bookmarks) and history. Cookies and open tabs are not
    offered.
  - Other Chromium browsers use the same engine code, but were not tested.
  End-to-end result (`scripts/verify-import.mjs`, 27/27 checks): the normal
  wizard imported bookmarks and history from a Chrome fixture, favorites and
  history from an Edge fixture, and bookmarks, history and form history from a
  Firefox fixture into fresh profiles while keeping existing data. The Firefox
  source now uses the real `profiles.ini` parser (forward-slash Windows paths,
  broken entry skipped, Install default first). A Chrome-style bookmarks HTML
  import stores both bookmarks and shows them on an already-open start page
  without a reload. The wizard offered no cookies or saved logins. Verified
  with synthetic fixtures in `%TEMP%`; your real browser profiles are not read
  by the test.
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
  minute instead of every 15 s, 128 MB media memory cache (256 MB since
  0.3.10), 6 persistent connections per server (Firefox default; 8 up to
  0.3.11), DRM/GMP update manager enabled.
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
| uBlock Origin, Veilfinch Start | Active | Active |
| Other add-ons | Run normally | Only if you allow them in Private windows |
| ETP category Standard (engine defaults: lists off, Total Cookie Protection on), HTTPS-Only, DoH (Quad9), baseline fingerprinting protection (Resist Fingerprinting off); list blocking by uBlock Origin | On | On |

Delete normal-window data any time in Settings > Privacy & Security or with
Ctrl+Shift+Delete.

## What works (checked by the scripts in `scripts/`)

- Bundled add-ons active: uBlock Origin 1.78.2 and Veilfinch Start 0.4.20.
  ClearURLs, bundled up to 0.3.7, is no longer installed and not in the policy;
  a profile that still has it (made by 0.3.7 or earlier) loses the add-on once on
  the next start (a ClearURLs you install later stays), and the leftover
  `clearurls.xpi` is deleted from the engine folder.
  Both bundled add-ons are allowed in Private windows (`privateBrowsingAllowed ===
  true`); the browser starts in normal mode.
- uBlock Origin is on and pinned by default: policy `normal_installed` +
  `private_browsing`, AddonManager `userDisabled=false`, `appDisabled=false`,
  active, and its button is in the saved `nav-bar` placements.
- Veilfinch start page as new tab and homepage (copy checked: normal + Private, no
  "cleared on exit" text); clean layout check (no web fonts or external assets,
  theme button and private badge present, `fonts/` folder removed); the start page
  theme button cycles Auto -> Light -> Dark, changes the page colours and saves the
  choice; the Customize panel adds, removes and resets quick links, hides and shows
  sections, and keeps the choice after a reload; Manage bookmarks opens the Library
  window; a normal tab is not marked private. Hidden first-run preparation runs
  once and is idempotent.
- Themes: built-in Light and Dark themes exist; the check switches the real themes
  through AddonManager and reads the chrome colours: light toolbar
  `rgb(250, 246, 236)` (Warm Paper), dark toolbar `rgb(15, 29, 23)` (Night Ink).
- Hardening prefs: DNS-over-HTTPS to Quad9 (mode 2), Resist Fingerprinting **off**
  with Firefox Standard fingerprinting protection (baseline on, full FPP off),
  Enhanced Tracking Protection category Standard (not Strict or Custom; in this
  engine build the tracking-protection lists are off, Total Cookie Protection
  on; uBlock Origin does list blocking), no custom query stripping or referrer
  trimming, HTTPS-Only, unsigned add-ons allowed, no Firefox Account / telemetry
  / studies.
- Normal-mode data safety: `privacy.sanitize.sanitizeOnShutdown=false`,
  `privacy.clearOnShutdown_v2.*=false` (cookies/storage, cache, site settings,
  form data, history), `network.cookie.lifetimePolicy=0`,
  `browser.sessionstore.privacy_level=0` (Firefox default: session cookies are
  stored, HTTPS included), `browser.sessionstore.resume_from_crash=true`; the
  clear-on-shutdown prefs are forced as user prefs in the config layer. Verified
  across a restart: the HttpOnly login cookie keeps its expiry date in
  `cookies.sqlite` and is sent to the local test server again, and a script cookie
  plus localStorage are still readable after the browser closed and reopened.
- Identity: user agent is the standard Firefox 162 one (no Veilfinch token);
  `Services.appinfo.name` is `Veilfinch` (window title starts with Veilfinch);
  `application.ini` has Name/RemotingName/Profile = Veilfinch/veilfinch.
- Normal mode: no clear-on-shutdown; history, form history, search suggestions
  on; address-bar search suggestions on in the shipped config; Private search
  suggestions off; disk cache on (512000 KB); migration prefs on.
- Real Private window (opened through the browser's own `OpenBrowserWindow`):
  `isWindowPrivate === true`; pages visited there added no history rows and its
  cookie was not written to `cookies.sqlite`.
- Real playback of MP4 (H.264/AAC) and WebM (VP9/Opus); AV1 codec reported;
  **YouTube plays** (a live video played on youtube.com in the headless check).
  Playback with 0 dropped frames (`getVideoPlaybackQuality`) in a normal
  window and in a real Private window; hardware video decoding and the 256 MB
  media cache are user/default prefs in the shipped config and at runtime
  (`media.hardware-video-decoding.enabled=true`,
  `media.memory_cache_max_size=262144`).
- Add-ons in Private windows: uBlock Origin and Veilfinch Start always run
  there; a user-installed add-on from addons.mozilla.org is off by default,
  the install panel's "Allow this extension to run in private windows" box makes
  it active and allowed at once, and the about:addons "Run in Private Windows >
  Allow / Don't Allow" call (`ExtensionPermissions.add/remove` + `addon.reload()`)
  switches it off and on at once. In the build check it ran in a real Private
  window without a restart and stayed allowed after a restart. (An ad-hoc probe
  on the test PC also saw the toggle change an already open Private window at
  once.)
- Widevine DRM (direct launch, `verify-gecko.mjs`): the engine downloads the
  Widevine CDM on demand (4.10.3112.0, about 5 s) and `com.widevine.alpha` is
  granted. The playback probe (`scripts/verify-drm-play.mjs`) played an
  encrypted Shaka Player demo stream (`sintel-widevine`) for 6.82 s (164
  frames, 1024x436) with a license on the built 0.4.7 engine (CDM 4.10.3112.0).
  The 180 s / 120 s wait is only in this test probe, not normal startup. WebDriver
  automation cannot test the download because geckodriver forces
  `media.gmp-manager.updateEnabled=false` (stock Firefox fails the same way).
- Import browser data, end to end (`scripts/verify-import.mjs`, 27/27 checks):
  the real wizard window imported a Chrome fixture's bookmark and history page,
  an Edge fixture's favorite and history page, and a Firefox fixture's
  bookmarks, history and form history into fresh profiles (checked in
  `places.sqlite` and `formhistory.sqlite`). The wizard offered
  Bookmarks/Passwords/History for Chrome, Favorites/History for Edge, and
  Bookmarks/History/Form data for Firefox, never cookies or saved logins. The
  Firefox fixture's existing Veilfinch data stayed in place (merge, not
  replace).
- uBlock Origin scored 100/100 on adblock-tester.com; no bundled add-on rewrites
  links (a link with `jbv=80057281` and `keep=1` keeps both, so Netflix's
  episode/season parameter survives). On live netflix.com, uBlock Origin's
  default filters drop the tracking tags `tctx`, `trackId` and `utm_*` and keep
  `jbv`; with uBlock Origin off the same URL keeps every parameter (checked in
  0.3.10, see "What is new in 0.3.10").
- Password manager stores a login and autofills the login form; bookmark saved
  and survives restart; saved login survives restart; history and cookies are
  kept after a clean shutdown; profile keeps `logins.db` and `key4.db`.
- Branding scan (`scripts/gecko_tools.py brand-scan`): **0** "LibreWolf" and **0**
  "Firefox" names left in the en-US UI text files of `browser/omni.ja` and the
  toolkit `omni.ja` (our own about page strings name the upstream engine on
  purpose and are excluded); 19/19 brand files (icons, logo, wordmark,
  private-window art, About logo) carry Veilfinch art; AppConstants,
  About-dialog link, about page and theme CSS pass; taskbar tile art and the
  `veilfinch-engine.VisualElementsManifest.xml` use `#0c1712` and `librewolf.ico`
  is absent.
- Automated engine check: `scripts/check-engine-updates.mjs` runs inside the
  engine check and reports "engine current" (LibreWolf 162.0.1-1 with matching
  SHA-256; Firefox 162.0.2 is out without a newer security advisory yet).
- Updater CLI against a local test server, using a payload that contains a real
  `Veilfinch.exe` at its root like the shipped update: `uptodate`; missing or
  malformed `sha256` and non-https URLs rejected as `bad-manifest`; wrong SHA-256
  rejected (`sha-mismatch`); newer version downloaded and marked pending; applied
  over the app files including the **running** `Veilfinch.exe` (renamed to
  `Veilfinch.exe.old`, replaced, and the replaced launcher still runs afterwards);
  `Profiles/` inside the payload ignored; second apply reports `none`.

### What does not work, or was not verified

- **Paid streaming services were not tested with an account.** Widevine works in
  our tests (see above), WebGL works like Firefox (no per-site prompt since
  0.3.7), Resist Fingerprinting is off by default, web content settings follow
  Firefox Standard and ClearURLs (which stripped Netflix's episode parameters) is
  removed since 0.3.8, but no Netflix, Spotify or Disney+ account was used, so
  account playback is unverified. In 0.3.10 other Netflix risks were checked:
  Widevine CDM 4.10.3112.0 is installed and current, EME and CDM updates are
  on, RFP is off, the user agent is the standard Firefox one, cookies are
  persistent, bounce tracking protection is dry-run only, and uBlock Origin
  keeps Netflix's `jbv` parameter and loads netflix.com pages. In 0.3.11 one
  real difference from Firefox was found and fixed: third-party cookies without
  the `Partitioned` attribute were rejected instead of stored partitioned
  (Google reCAPTCHA's `_GRECAPTCHA` cookie on the Netflix sign-in page got
  rejected). Checked on the live netflix.com/login page in the built engine:
  no rejected cookie, `_GRECAPTCHA` stored partitioned to netflix.com
  (verify-gecko section 6c). 0.3.12: the TLS ClientHello, IPv6 preference and
  connections per server also match stock Firefox 162.0.2 now (see "What is
  new in 0.3.12"). 0.3.13: DoH uses GET and Private windows send Sec-GPC like
  Firefox (see "What is new in 0.3.13"). 0.4.0 adds the start-page welcome
  card, "What you get" badges, the Private window button and the "Forget this
  site" toolbar popup (see "What is new in 0.4.0"). DNS-over-HTTPS to
  Quad9 stays on; if a video buffers, try turning Secure DNS off in Settings
  for a test, to compare the Netflix server your provider's DNS picks. On the
  test PC, the 30 December 08:17 UTC session was signed in freshly and
  Netflix's own server answered the `PlaybackStartData` request with
  `UNAUTHENTICATED` (then "session expired" and the sign-in page); the earlier
  saved cookies were revoked during the broken 0.3.4 update attempts as well.
  Sign in again after updating. If you turn RFP back on in about:config,
  streaming sites may reject the session again.
- **Not faster than Firefox in our benchmark.** `scripts/benchmark.mjs` ran
  headless against stock Firefox 162.0.2 on one PC: startup (1481 vs 1545 ms),
  JavaScript (50 vs 59 ms) and DOM work (50 vs 45 ms) were about equal; Firefox
  loaded our test pages faster (local 700 KB page 68 vs 100 ms, Wikipedia 113 vs
  167 ms, GitHub 328 vs 367 ms, YouTube home 710 vs 1050 ms); Veilfinch used less
  memory after the local page (455 vs 668 MB). Small single-PC test, no general
  speed claim. Details: `docs/benchmark.md`.
- Import limits: Chrome passwords need the CSV export flow (not tested);
  Chrome form data, payment methods and matched add-ons were not tested (absent
  from the fixture); Firefox saved passwords, form autofill, cookies and open
  tabs are not imported; other Chromium browsers, LibreWolf and the HTML
  bookmarks file were not tested; cookies and open tabs are never imported by
  the wizard.
- Chrome extensions do not run (Firefox engine).
- No built-in VPN/relay; your IP is visible to sites unless you install and turn on the optional hide.me add-on (linked, not bundled). No Veilfinch account or sync.
- No Safe Browsing lookups (LibreWolf base): phishing warnings are off.
- Internal engine names stay upstream on purpose: `librewolf.cfg`, `librewolf.*`
  preferences, the `about:librewolf` protocol name and LibreWolf/Firefox credits
  (LICENSE-NOTICES, about:buildconfig, DevTools credits, `Services.appinfo.vendor`
  = Mozilla). An old LibreWolf taskbar/Start pin that starts this app is replaced
  on start by a `Veilfinch.lnk` pin in the same folder; updates never move
  `Veilfinch.exe`, so the pin stays across updates. A pin of Firefox or a separate
  LibreWolf install is left alone.
- The website's demo is a static simulation, not the browser.
- Windows 10, ARM64, touch, screen readers, multi-monitor and code-signing were
  not tested. The build is unsigned.
- Windows shell surfaces were not opened in a real desktop session by the
  automated checks: the pinned taskbar/Start tile art, toast notifications and
  launching `private_browsing.exe` directly. The launcher converts old LibreWolf
  pin shortcut files on start and keeps or repairs Veilfinch pins; the shortcut
  files are checked, but how Windows redraws a pin after the conversion was not
  seen. The tray icon and its balloon were not seen, and a click on "Restart to
  update" (close, apply, relaunch) was not clicked in a real desktop session: the
  session code was exercised in windowed launches, including a staged pending
  update that was detected while running and applied when the window closed. If
  a taskbar pin is missing, pin Veilfinch once from the Start menu.
- The legal pages are templates, not legal advice; they do not guarantee legal
  protection.

## Updates and releases

`public/updates/stable.json` is served at `https://veilfinch.com/updates/stable.json`:

```json
{
  "version": "0.4.7",
  "url": "https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Update.zip",
  "sha256": "<sha256 of the update payload zip>",
  "notes": "..."
}
```

- The launcher compares `version` with its own version (0.4.7). The manifest must
  contain a version, an `https://` URL (plain http is accepted only for loopback
  addresses in tests) and a 64-character hex `sha256`; anything else is rejected
  as `error:bad-manifest`. HTTPS requests need TLS 1.2 or 1.3: the launcher sets
  `ServicePointManager.SecurityProtocol` before any request because .NET
  Framework's default (old TLS) made 0.3.0 and 0.3.1 fail against Cloudflare with
  "Could not create SSL/TLS secure channel". If newer, the helper process
  (`Veilfinch.exe --download-update`, single instance through a named mutex)
  downloads `url` into `<app>\updates\pending.zip.part`, resumes with an HTTP
  `Range` request if that part exists, checks the SHA-256 (a mismatching part is
  deleted and downloaded again once), renames it to `pending.zip` and writes
  `pending.sha256`, `pending.txt` + `updates\status.txt`. Before unpacking, the
  launcher checks the zip against `pending.sha256` again, rejects archive entries
  that would land outside `updates\unpack` (zip-slip), and checks every redirect
  target before contacting it (https, or loopback http in tests; no user name).
  The launcher stays with the browser for
  the whole session (it follows all `veilfinch-engine` processes of its own app
  folder, because in windowed launches the first engine process can hand over to a
  second one and exit), checks again every 6 hours while the browser stays open,
  and shows the tray icon when `pending.zip` is ready. The helper keeps running
  after the browser closes and the next start applies the finished update.
  "Restart to update" closes the browser, extracts the zip over the app folder
  (skipping root `Profiles` and `updates`) and starts `Veilfinch.exe` again (the
  new launcher after an update); "Later" applies it on the next start.
- **In-browser update UI** (`veilfinch-updates.js`, `veilfinch-update-lib.js`,
  `veilfinch-updates.xhtml`, `veilfinch-prefs-updates.mjs`, built into
  `browser/omni.ja`): Help menu > Check for Updates… (also in the app menu Help
  view); an app-menu banner and "Restart to Update to <version>" label while
  `updates\pending.txt` + `pending.zip` name a newer version and (since 0.3.7)
  `pending.sha256` holds a valid 64-character hex checksum; an update dialog
  that runs `Veilfinch.exe --download-update` and shows the status and What's new;
  a "Veilfinch Updates" group in Settings > About Veilfinch (legacy General pane
  when `browser.settings-redesign.enabled` is off) with version, status, Check for
  Updates, Restart to Update and What's new. The Restart buttons run
  `Veilfinch.exe --restart-to-update` and then quit the browser cleanly.
- **Applying is safe against a running browser**: the launcher skips the startup
  apply while a `veilfinch-engine.exe` from its folder is running, takes a
  per-folder mutex, waits for a running browser, refuses to touch core engine
  files that are locked (`CanWriteCoreFiles`: veilfinch-engine.exe, xul.dll,
  CoreMessagingXP.dll, nss3.dll, gkcodecs.dll, mozavcodec.dll), cleans
  `updates\unpack`, keeps pending files, writes   `apply deferred: …` to
  `updates\apply.log` and reports `failed`. A pending version that is not newer
  than the app is dropped (`apply skipped`), never applied. `--restart-to-update` closes the
  engine, applies, writes `status.txt` `uptodate:<applied version>` and starts
  `Veilfinch.exe` again (env `VEILFINCH_NO_RELAUNCH=1` skips the relaunch for
  tests). Status/pending/applied files are written atomically.
- The running `Veilfinch.exe` cannot be overwritten on Windows. When the update zip
  contains a new `Veilfinch.exe`, the launcher renames the running one to
  `Veilfinch.exe.old`, copies the new launcher into place, and deletes the `.old`
  file at the next start. If applying fails, the failure is written to
  `updates\apply.log`, the pending zip stays, and the browser reopens with the old
  files.
- Launcher helper modes: `--check-update` (writes `updates\status.txt`:
  `uptodate:<v>`, `pending:<v>` or `error:<reason>`; exit 2 on error),
  `--download-update` (background helper: same check and download, one helper
  per app folder through a per-folder mutex; a second helper waits up to 180 s
  for the first and then writes `pending:<v>`, or a fresh check result;
  safe to run on every start), `--apply-update` (writes
  `updates\apply-status.txt`: `applied:<v>`, `none`, `failed`) and
  `--restart-to-update`. Environment
  overrides: `VEILFINCH_UPDATE_URL`, `VEILFINCH_PROFILE_DIR`,
  `VEILFINCH_NO_UPDATE_CHECK=1`, `VEILFINCH_NO_TRAY=1`,
  `VEILFINCH_NO_RELAUNCH=1`. The check in
  `verify-gecko.mjs` covers uptodate, bad manifest, wrong SHA-256, redirects to
  plain http (manifest and zip), a manifest URL with a user name, download,
  apply, tampered pending zip, zip-slip, Range resume from a half-finished part file, a corrupt part file,
  `--download-update` (uptodate; single instance through the mutex while a slow
  download finishes), deferral while an engine file is locked and retry,
  `--restart-to-update`, startup skip while an engine runs, the update UI in the
  browser window (menus, banner, dialog with a live check, Settings group), and a
  real HTTPS request to the live `stable.json` (the TLS regression test).
- **Engine security updates** are detected automatically and applied manually:
  `scripts/check-engine-updates.mjs` (`npm run engine:check`) runs daily in
  `.github/workflows/engine-update-check.yml`, compares the pinned engine with the
  latest Firefox ESR release (+SHA-256) and the newest Mozilla Firefox ESR security
  advisories, exits 1 when an update is due (opens "Engine
  security update due") and exits 2 when a source cannot be read and no update
  is confirmed (opens "Engine update check failed"); GitHub also sends a failure
  e-mail for the failed run. When it fires, bump the pinned version/SHA-256 in
  `scripts/build-gecko.ps1`, rebuild, rerun the checks and publish. Procedure,
  limits and targets: `docs/engine-updates.md`.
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
- **One GitHub Actions workflow**: `.github/workflows/engine-update-check.yml`
  runs the engine security update check daily (06:17 UTC) and on demand. It needs
  no secrets; it has read access to the repository and may open issues. No other
  workflows exist; building and publishing stay manual.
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

`build-gecko.ps1` downloads the official Firefox ESR installer (SHA-256 checked)
plus the signed uBlock Origin XPI (ClearURLs was dropped in 0.3.8), stages the engine
in `%TEMP%\vf-gecko-build\Veilfinch`, brands the UI files without touching the signed
binaries or their `.sig` files, writes prefs/policies/themes/start page, compiles the
launcher with `csc`, then calls `scripts/build-installer.ps1` (payload zip +
`Veilfinch-Setup-<version>.exe`) and packs `Veilfinch-Portable-<version>.zip` into
`public\downloads\`. Use `-SkipZip` / `-SkipInstaller` for a faster stage-only build. Move the large outputs out of `public\` (they are gitignored / not
published) before building the site: the site links to GitHub Releases.

Checks:

```bash
node scripts/verify-gecko.mjs            # 168 checks (branding, themes, VMP .sig files, engine check, DRM, WebGL, updater + TLS/resume/helper/progress + lock/restart + late-helper/marker guard + legacy ClearURLs profile cleanup (once, user-installed copy stays) + stale XPI cleanup + stale-pending + checksum/zip-slip/redirect/user-name guards, update UI with and without pending.sha256, login state, cleanup + pins, Private window, idcac Private-window request blocking, Netflix data kept across restart with no automatic cleanup)
node scripts/verify-drm-play.mjs         # Widevine demo stream playback (needs internet)
node scripts/verify-import.mjs           # 27 checks (import wizard end to end: Chrome, Edge, Firefox with real profiles.ini paths, HTML bookmarks + start page)
node scripts/verify-installer.mjs        # 9 checks (Setup self-check, corrupt copy, running/locked target, clean install, reinstall, synthetic 0.4.3 upgrade)
node scripts/verify-update-lib.mjs       # 3 checks (stale terminal status, stale active status with another helper, progress order)
node scripts/check-engine-updates.mjs    # engine vs latest Firefox ESR security (exit 1 = update due)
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
.github/workflows/    engine-update-check.yml (daily engine security update check)
scripts/              build-gecko.ps1, build-installer.ps1, gecko_tools.py, check-engine-updates.mjs, verify-gecko.mjs, verify-drm-play.mjs, verify-import.mjs, benchmark.mjs, verify-site.mjs
docs/                 brand kit notes, benchmark.md (benchmark method + results), engine-updates.md (security update procedure + automation)
```

## Your data and uninstall

- Installed build: `%LOCALAPPDATA%\Veilfinch` (`Profiles\Default` inside).
  Portable build: `Profiles\Default` next to `Veilfinch.exe`.
- Saved passwords live in `logins.db` and `key4.db` in the profile; they are not
  plain text but are readable by anyone who can use your Windows account.
- Updates live in `<app folder>\updates`.
- Uninstall: close Veilfinch, delete the app folder. That removes the profile too.
  Shortcuts on the Desktop, in the Start menu and on the taskbar can be deleted
  separately.

## Legal and license

- Website terms and privacy policy: `public/legal/terms.html`,
  `public/legal/privacy.html` (served at `/legal/...`). They are plain-language
  templates for an early prototype and are **not legal advice**; have a lawyer
  review them before any commercial launch.
- Veilfinch's own code: MIT (`LICENSE`). Engine and engine changes: MPL-2.0;
  bundled add-ons and fonts keep their licenses. See `NOTICE.md` and
  `gecko/overlay/LICENSE-NOTICES.txt`.
