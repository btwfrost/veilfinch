// Veilfinch update helpers, shared by browser windows, the update dialog and
// Settings > About Veilfinch. Chrome-privileged classic script: defines VeilfinchUpdateLib.
//
// The launcher (Veilfinch.exe) owns all update work:
//   Veilfinch.exe --download-update     check the feed, download a newer build,
//                                       write updates\status.txt (uptodate / pending / error)
//   Veilfinch.exe --restart-to-update   close the engine, apply a pending update,
//                                       start Veilfinch.exe again
// This file only starts those helpers and reads updates\status.txt / pending.txt.
/* exported VeilfinchUpdateLib */
var VeilfinchUpdateLib = (function () {
  "use strict";

  const APP_VERSION = "0.4.20";
  const WHATS_NEW_TITLE = "What's new in " + APP_VERSION;
  const WHATS_NEW = [
    "0.4.20 is a security hardening release. The updater now rejects update zip entries that use Windows path tricks (a segment with trailing dots or spaces, a reserved device name such as CON or NUL, or an invalid character) and writes each file itself, on top of the existing SHA-256 check and zip-slip check. The installer uses the same stricter path checks. The internal helper that opens Settings, Library or Add-ons now accepts only the bundled Veilfinch Start page, not another add-on's page. Nothing changes for normal or Private browsing; bookmarks, logins, settings and add-ons stay.",
    "0.4.19 adds an optional free VPN card on the start page for the free hide.me Firefox add-on, with setup steps (install the add-on, allow it in Private windows, connect, turn on WebRTC protection), an Open Add-ons button, a Customize switch to hide the card, and a Free VPN (hide.me) item in the Help menu and in the application menu that opens the setup guide at veilfinch.com/vpn.html. Veilfinch does not bundle a VPN and does not install the add-on for you; hide.me is a separate service with its own terms and privacy policy, covers browser traffic only, and its free plan has no data cap, slower speeds and a few locations. Terms, Privacy Policy and veilfinch.com now describe the optional third-party add-on and explain that Veilfinch may earn a commission on a paid hide.me plan only through a marked partner link (current links are ordinary links).",
    "0.4.18 stops personal bookmarks from showing in Private windows. Firefox's \"Show on New Tab\" setting counts the Private start page as a new tab, so the personal bookmarks toolbar (with your bookmarks) appeared under the address bar in Private windows. A Private window now hides the bookmarks toolbar, the start-page bookmarks section and welcome card, and keeps bookmark suggestions off; normal windows still show the bookmarks toolbar and bookmarks on the start page and new tabs. Bookmarks saved on this PC stay in the Library when you open it. Private windows still run only the add-ons you allow for Private windows.",
    "0.4.17 makes the start page customizable: click Customize to add a quick link, remove a link, reset the defaults, or hide the \"What you get\" badges, quick links, bookmarks section or privacy note. The choice stays on this PC. Manage bookmarks on the start page now opens the Library window instead of doing nothing. Taskbar jump list New tab opens the Veilfinch start page with your quick links and bookmarks, and New private window opens the same start page as the menu. Private windows now run only the add-ons you allow for Private windows (bundled uBlock Origin and Veilfinch Start stay allowed); a one-time upgrade step removes the automatic Private access that 0.4.7 to 0.4.16 gave to personal add-ons. The update window now shows the Veilfinch bird in its corner and in the taskbar, not the Firefox logo.",
    "0.4.16 fixes the Task Manager name and logo and restores the taskbar right-click menu. Veilfinch now runs a branded engine copy, veilfinch-engine.exe, with the Veilfinch bird icon and Veilfinch name and version info, so Task Manager shows Veilfinch with the bird logo and no Firefox process. The original Mozilla-signed firefox.exe, plugin-container.exe, xul.dll and their .sig files stay byte-identical in engine\\ for the Widevine VMP check (Netflix). The launcher also writes the Veilfinch.Browser taskbar id for the engine folder, so right-click on the taskbar button shows New tab, New window, New private window and recent pages again. Netflix playback is confirmed working with a real account (maintainer report, 1 January 2027). Terms and Privacy pages, the README and veilfinch.com now cover security and encryption (HTTPS-Only, TLS, Quad9 DNS-over-HTTPS, SHA-256 updates, local profile not encrypted by Veilfinch) and current copy.",
    "0.4.15 fixes the address bar that stayed gray-purple instead of the Veilfinch theme, and the purple Firefox mask in Private windows. The address bar and its buttons (identity and search-mode pills) now use the Night Ink green or Warm Paper colours in normal, focused and open states, matching Firefox 153's new style selectors. Private windows and about:addons now show the Veilfinch bird instead of the purple Firefox private icon. The launcher also stamps the taskbar identity on every Veilfinch window itself: stable group Veilfinch.Browser, relaunch name Veilfinch and the bird icon. Even after Restart to update, or when the in-window branding helper does not run, the taskbar button, tooltip and icon stay Veilfinch, not Firefox. Existing extensions, start page, legal pages and update flow are unchanged. Real Netflix playback with a paid account is still not tested here.",
    "0.4.14 fixes the remaining Firefox icons and repairs profile storage so extensions work again in normal and Private windows. Every Veilfinch window now uses one stable taskbar group with the Veilfinch bird icon, including Private windows and the notification area, and the taskbar and Start menu shortcuts are updated to match. On profiles carried over from a newer Firefox, the launcher converts the newer storage database and IndexedDB format in place, with a full backup, so uBlock Origin, the start page and every other add-on load their settings again in normal and Private windows; bookmarks, cookies, logins and Netflix data stay. If the conversion fails, incompatible site storage is moved aside and rebuilt. The bookmarks toolbar now matches the dark green or warm paper theme instead of a gray bar, including in Private windows. Real Netflix playback with a paid account is still not tested here.",
    "0.4.13 fixes the last Firefox branding, the Firefox icon on the taskbar window, the purple Private window and the welcome card that came back on a new tab. All visible engine brand names now say Veilfinch, including the short names, menus, Settings and the toolbar feature labels. On Windows every Veilfinch window now sets the Veilfinch bird icon for the taskbar, Alt-Tab and window switcher; the signed engine file keeps its internal name and icon for Netflix Widevine. Private windows and the Private page now use the Veilfinch Night Ink green colours instead of purple. The start page welcome card now saves 'Got it, hide this' in a local storage key first, so it stays hidden when you open a new tab or reload, even if the extension storage in an older profile fails to read. If the card shows once after this update, click 'Got it, hide this' one time. Real Netflix playback with a paid account is still not tested here.",
    "0.4.12 fixes the upgrade warning from 0.4.11 and keeps your profile. 0.4.11 used Firefox ESR 153.9.0, which is older than the Firefox 162 profile used by Veilfinch 0.4.10. Firefox showed 'Using an older version of Firefox can corrupt bookmarks and browsing history' and offered only a new profile, so the browser opened with no Veilfinch start page or theme. 0.4.12 starts the ESR 153 engine with Firefox's -allow-downgrade flag when compatibility.ini names a newer engine version. The existing profile opens again with its bookmarks, logins, start page and Veilfinch look. The signed engine files and their .sig files stay unchanged for Netflix Widevine. If you made a new profile in 0.4.11, your old data is still in Profiles\\Default and opens again in 0.4.12.",
    "0.4.11 fixes Netflix playback. The engine is now the official Firefox ESR 153 build, which keeps Mozilla's Widevine VMP signatures. Before, Veilfinch was built from LibreWolf files that have no VMP signature, so Netflix on Windows refused the Widevine license and showed 'Your Netflix session has expired' (F7111-1957-205064) even after sign-out, sign-in and in Private windows. Sign-out and sign-in could not fix it because the browser binary itself was not accepted. The engine binaries and their .sig files are not modified; Veilfinch branding, start page, uBlock Origin, privacy defaults and the updater stay. Real Netflix playback with a paid account is not tested here. Full-screen click: the engine full-screen API is tested; Netflix full-screen is not tested without an account.",
    "0.4.10 fixes the blank start page after Restart to update. 0.4.9 kept the window open, but the bundled start extension upgrade left the start page tab with no page and reloading it did not bring it back. The engine now waits for the new extension version, opens the start page in a fresh tab and closes the dead tab. Netflix play (the 'sorry, session expired' message while still signed in) and the full-screen click are still not fixed; real Netflix playback with an account is not tested here.",
    "0.4.9 fixes Restart to update, slow New tab / New window / New private window, Private-window privacy and Netflix. Restart to update keeps the browser open: every update changed the bundled start extension version, and Firefox shutdown of the old version removed the extension tab, which was the only tab in the new window, so the window closed and the browser quit; the tab is kept and reloaded now. Taskbar New tab, New window and New private window open at once: the launcher waited 10 seconds for an engine that was already running. Private windows show no personal data: no bookmark cards, no welcome card, and no history, bookmark, open-tab, top-site or earlier-search suggestions in the address bar. Netflix: the netflix.com data saved by older builds (Netflix error Q7111, signed out on refresh) is cleared once after this update, then sign in once; later updates never clear it again. netflix.com stays a trusted site for uBlock Origin.",
    "0.4.8 fixes the second, empty profile: the taskbar jump list (New tab, New window, New private window, recent pages) started the engine without -profile, so it opened the engine's own default profile in %APPDATA%\\veilfinch with no bookmarks, logins or add-ons. Those items now start Veilfinch.exe, and the launcher points the engine's default profile store at your real profile. That second profile is why New tab looked like a fresh account, why Netflix was signed out in it, and why an add-on was missing in a Private window opened from it. Private-window add-ons: the automatic grant now reloads the add-on (as about:addons does), so it also lands in Private windows that are already open.",
    "0.4.7 stops the automatic Netflix cookie cleanup. Veilfinch no longer deletes netflix.com cookies, site data or cache during startup after an update; those cleanups caused a forced sign-out after each update and could look like a logout on refresh. netflix.com stays a trusted site for uBlock Origin, so Netflix's log endpoints are not blocked. If Netflix shows a stale error, clear it by hand with Forget this site or Settings > Privacy & Security. Real Netflix sign-in, refresh and playback are still not tested here (no account is used).",
    "0.4.5 fixes Firefox import, HTML bookmark import and update status. Settings > Import browser data now finds Firefox profiles again: real Windows Firefox profiles.ini files use forward-slash paths, which the new importer rejected. Bookmarks imported from an HTML file now appear on the start page at once, even with old ADD_DATE values and existing bookmarks. Private-window add-ons: the check now confirms a real cookie-banner script is blocked in a Private window. Check for Updates ignores a status left by an earlier check. Setup has a new upgrade test over a 0.4.3 folder. If Check for Updates on 0.4.3 gets stuck, run the 0.4.4 or newer Setup once by hand. The 180 s Widevine wait is only the separate test probe, not normal startup. This update clears netflix.com cookies and site data once more, so sign in to Netflix again once.",
    "0.4.4 fixes updates, Setup and Netflix. Updates no longer say 'already running': the active helper shows checking and download percent, and a second check follows it until the update is ready to install. Setup checks its own SHA-256 before extracting; a damaged Setup exits with code 3 and leaves your files untouched, and Setup stops cleanly if Veilfinch is running or a file is locked. Netflix sign-in and refresh errors from the bundled uBlock Origin blocking Netflix's log endpoints are fixed with a trusted-site rule (not tested with a real Netflix account). Any add-on you install can run in Private windows when Allow in Private Windows is on. Settings > Import browser data now lists Firefox (bookmarks, history and form history; not passwords, cookies or tabs). The Widevine download wait is longer and retries once.",
    "0.4.3 fixes Forget this site in Private windows: it now clears the Private window cookies and says that Private window site storage clears when the window closes (Firefox does not let extensions clear private localStorage or IndexedDB at once). A user-installed cookie extension works in Private windows once allowed; its button may sit in the Extensions (puzzle-piece) menu until pinned. verify-gecko now covers the Netflix one-time cleanup with a live seed-and-clean check (synthetic netflix.com cookie, localStorage and IndexedDB removed after the flag is cleared and the browser starts again).",
    "0.4.2 refreshes Netflix data once after the update. Cookies, stored data, service workers and cached files for netflix.com are cleared, so Netflix loads a fresh page and you sign in again once. This follows Netflix's help for the 'Something's not quite right' profile error and Netflix's 23 December 2026 profile-switch change. Not tested with a real Netflix account. 0.4.2 also fixes the side-menu update bar and adds a visible Check for Updates item, fixes the Settings update card, and changes the update restart so the browser waits for the restart helper, keeps cancelled closes open, and restores the last tabs.",
    "0.4.1 adds live browser checks for the 0.4.0 parts and fixes the two Settings buttons on the welcome card: Firefox blocks about: pages from extensions, so 0.4.0 only showed a hint. Now the buttons open Firefox Settings on the General page (Import browser data) and on Home and startup (Default browser), checked live. The real Forget this site popup is clicked on a real site page: that site's cookies and script cookie are gone while another site's cookies stay. Step 3 opens a real Private window.",
    "Welcome card on the start page: three quick steps on first start. 1) Bring your bookmarks: opens Settings > General > Import browser data, where Chrome, Edge and Firefox can be imported. 2) Make Veilfinch your default browser: opens Settings, click Make default. 3) Try a Private window. Click Got it, hide this and the card stays hidden.",
    "Forget this site: a new toolbar button (Veilfinch mark, left of the address bar tools or in the extensions list: right-click > Pin to Toolbar). Click it to clear cookies, site storage and cache for the site in the active tab only; the page reloads. Other sites stay signed in. It does not clear history, downloads or saved passwords.",
    "Start page upgrades: a What you get strip (uBlock Origin on, Encrypted DNS (Quad9), No tracking, no telemetry, Private window keeps nothing), a Private window button in the header, and a cleaner look. The start page still loads nothing from the internet.",
    "Website and install: a new Switch from Chrome or Edge section with three steps, a public changelog page, and Scoop: scoop bucket add veilfinch https://github.com/btwfrost/veilfinch then scoop install veilfinch. A winget manifest is in the repo but not submitted to the winget catalog yet. The installer is still unsigned (SmartScreen asks once).",
    "Private windows now send the Global Privacy Control header (Sec-GPC: 1), as Firefox 162 does; normal windows send none. Checked on real requests to the local test server from both window types. Up to 0.3.12 Veilfinch sent it in neither window.",
    "Encrypted DNS now uses GET requests to Quad9, as Firefox does (network.trr.useGET = true; the LibreWolf base sent POST). Checked: with DoH only (mode 3) a name not in the cache resolved over https://dns.quad9.net/dns-query. HTTP/3 is on in both Veilfinch and Firefox. 0-RTT early data stays off (replay protection) and plain OCSP queries stay off (certificate revocation still uses Firefox's CRLite data and OCSP stapling, and the certificate authority does not learn which sites you visit). HTTPS-Only mode, strict certificate pinning, punycode host names and no auto-trusted MITM roots stay at least as strict as Firefox.",
    "Safe Browsing stays off (no Google or Mozilla list lookups): phishing and malware warnings are the one protection stock Firefox has and this build does not. That is a privacy choice, written on the website and in README.txt. Check links before you open them.",
    "TLS now matches stock Firefox. Measured on the same PC against Firefox 162.0.2 with tls.peet.ws: LibreWolf's base added an ML-KEM-1024 key share (group 514) and ML-DSA signatures (0x0904-0x0906) to the TLS ClientHello, so JA3, JA4 and peetprint did not match Firefox (JA3 1125367924f16778a24046f3a1723df3, JA4 t13d1517h2_8daaf6152771_3e75d33ae6cf). security.tls.enable_mlkem1024 and security.tls.enable_mldsa are false again: Veilfinch now sends the same ClientHello as Firefox 162.0.2 (JA3 9d42e90b0225e779f03141ddcd699df2, JA4 t13d1517h2_8daaf6152771_3cbfd9057e0d, peetprint a4bbbc7e3adf3db97d276fd0adb1efc4). HTTP/2 fingerprint and request headers already matched.",
    "IPv6 and connections: network.dns.preferIPv6 is false again (Firefox default). LibreWolf sorted IPv6 addresses first; netflix.com publishes IPv6 addresses, and on a PC where IPv6 does not work every connection starts on the dead path first. network.http.max-persistent-connections-per-server is 6 again (Firefox default; it was 8).",
    "Netflix after 0.3.11 and 0.3.12: the cookie rejection on the sign-in page (0.3.11) and the TLS and IPv6 differences (0.3.12) were the last differences found between Veilfinch and stock Firefox for netflix.com. Whether the logout is gone is still not confirmed with a real account (no account here): sign in once more after updating and report if Netflix still logs you out, and when.",
    "Third-party cookies on the Netflix sign-in page: Veilfinch now keeps them the way Firefox does. LibreWolf's base rejected every third-party cookie without the \"Partitioned\" attribute; on netflix.com that rejected Google reCAPTCHA's _GRECAPTCHA cookie (\"has been rejected because it is foreign and does not have the Partitioned attribute\"), and other third-party sign-in cookies get the same rejection. network.cookie.cookieBehavior.optInPartitioning and .pbmode are back at the Firefox default (false), so the cookie is stored partitioned to netflix.com and Total Cookie Protection stays on. Checked in 0.3.11 on the live netflix.com/login page: no cookie rejection, _GRECAPTCHA stored partitioned to netflix.com. Whether this stops Netflix from logging you out is not confirmed yet (no account here): sign in once more after updating and report if it still logs you out.",
    "Run in Private Windows: checked in 0.3.11 on the real about:addons page: click the add-on in Settings > Extensions, choose Allow under Run in Private Windows, and the add-on can use Private windows at once, without a restart, and stays allowed after a restart; Don't Allow switches it off again. uBlock Origin and Veilfinch Start always run in Private windows. If an add-on still seems absent in a Private window that was already open, reload the page once.",
    "Video quality and smoothness: hardware video decoding now stays on every start (a user pref, so an old profile cannot leave it off) and the media memory buffer is 256 MB instead of 128 MB. That matters most in Private windows, because their video cache lives in memory only. Checked here in a normal window and in a real Private window: 960x540 MP4 and WebM and 1920x1080 H.264 MP4 played with 0 dropped frames. DRM video, 4K and playback with a real Netflix account were not tested (no account).",
    "Extensions in Private windows: uBlock Origin and Veilfinch Start always run there. Any other add-on you install is off in Private windows until you allow it (Firefox default): tick \"Allow this extension to run in private windows\" in the install prompt, or open menu > Add-ons and themes > the add-on > Run in Private Windows > Allow. It then runs in Private windows at once and stays allowed after a restart. A new add-on sits in the Extensions menu (puzzle-piece icon on the toolbar) until you pin it: right-click the icon > Pin to Toolbar.",
    "Other Netflix checks: uBlock Origin's default filters drop the tracking tags tctx, trackId and utm_* from netflix.com links but keep jbv, so episode and season links keep working; with uBlock Origin off the same link keeps every parameter. Widevine 4.10.3112.0 is installed and current, DRM and CDM updates are on, cookies are kept, and the user agent is the standard Firefox one. Netflix with an account is still not tested here (no account); sign in again after updating. If a video buffers, try turning Secure DNS off in Settings for a test.",
    "ClearURLs is uninstalled once from profiles made by 0.3.7 or earlier. Netflix cookies set while ClearURLs was active may be stale. If an update closes Veilfinch without reopening it, open it again from your shortcut.",
    "Includes earlier: the update UI and launcher require pending.sha256 and check every redirect; WebGL works like Firefox on every profile; updates re-check the zip SHA-256 and reject zip-slip paths and oversized files.",
  ];

  function compareVersions(a, b) {
    const pa = String(a).split(".");
    const pb = String(b).split(".");
    const n = Math.max(pa.length, pb.length);
    for (let i = 0; i < n; i++) {
      const va = i < pa.length ? parseInt(pa[i], 10) || 0 : 0;
      const vb = i < pb.length ? parseInt(pb[i], 10) || 0 : 0;
      if (va !== vb) return va < vb ? -1 : 1;
    }
    return 0;
  }

  // Small synchronous file helpers built on nsIFile, so the update UI does not
  // depend on privileged module globals.
  function makeFile(path) {
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    return file;
  }

  function joinPath(...parts) {
    return parts
      .map((part, i) => {
        const s = String(part);
        return i === 0 ? s.replace(/[\\/]+$/, "") : s.replace(/^[\\/]+|[\\/]+$/g, "");
      })
      .join("\\");
  }

  function parentDir(path) {
    try {
      const parent = makeFile(path).parent;
      return parent ? parent.path : null;
    } catch (e) {
      return null;
    }
  }

  function fileExists(path) {
    try {
      return makeFile(path).exists();
    } catch (e) {
      return false;
    }
  }

  // Reads a small text file (pending.txt, status.txt) with the privileged
  // IOUtils global (available in browser, dialog and preferences windows).
  async function readTextFile(path) {
    try {
      if (!(await IOUtils.exists(path))) return null;
      const text = await IOUtils.readUTF8(path);
      return String(text).replace(/^\uFEFF/, "").trim();
    } catch (e) {
      return null;
    }
  }

  // The engine's own folder (GreD) is <app>\engine; the app folder (<app>) holds
  // Veilfinch.exe and updates\. A fallback covers unusual layouts.
  function resolveAppDir() {
    let engine = "";
    try {
      engine = Services.dirsvc.get("GreD", Ci.nsIFile).path;
    } catch (e) {
      engine = "";
    }
    engine = String(engine).replace(/[\\/]+$/, "");
    const first = parentDir(engine) || engine;
    const candidates = [first];
    const second = parentDir(first);
    if (second && second !== first) candidates.push(second);
    for (const dir of candidates) {
      if (fileExists(joinPath(dir, "Veilfinch.exe"))) return dir;
    }
    return first;
  }

  // Version of a downloaded update (pending.txt + pending.zip) that is newer.
  async function readPendingVersion() {
    try {
      const dir = joinPath(resolveAppDir(), "updates");
      const version = await readTextFile(joinPath(dir, "pending.txt"));
      if (!version || !/^[0-9]+(\.[0-9]+)*$/.test(version)) return null;
      if (!(await IOUtils.exists(joinPath(dir, "pending.zip")))) return null;
      // The launcher refuses a pending zip without a valid checksum file, so the UI
      // must not offer "Restart to Update" for one either.
      const sha = await readTextFile(joinPath(dir, "pending.sha256"));
      if (!sha || !/^[0-9a-fA-F]{64}$/.test(sha)) return null;
      return compareVersions(version, APP_VERSION) > 0 ? version : null;
    } catch (e) {
      return null;
    }
  }

  async function readStatus() {
    try {
      return await readTextFile(joinPath(resolveAppDir(), "updates", "status.txt"));
    } catch (e) {
      return null;
    }
  }

  async function readStatusSnapshot() {
    try {
      const path = joinPath(resolveAppDir(), "updates", "status.txt");
      if (!(await IOUtils.exists(path))) return { raw: null, mtime: 0 };
      const info = await IOUtils.stat(path);
      const raw = await readTextFile(path);
      return { raw, mtime: info.lastModified || 0 };
    } catch (e) {
      return { raw: null, mtime: 0 };
    }
  }

  function describeStatus(status) {
    if (!status) {
      return {
        state: "error",
        text: "Could not check for updates right now. Try again later.",
      };
    }
    if (status === "checking") {
      return { state: "checking", text: "Checking for updates\u2026" };
    }
    if (status.startsWith("downloading:")) {
      const rest = status.slice("downloading:".length);
      const split = rest.lastIndexOf(":");
      const version = (split >= 0 ? rest.slice(0, split) : "").trim();
      let percent = split >= 0 ? parseInt(rest.slice(split + 1), 10) : 0;
      if (!Number.isFinite(percent)) percent = 0;
      percent = Math.max(0, Math.min(100, percent));
      return {
        state: "downloading",
        version,
        percent,
        text: version
          ? "Downloading Veilfinch " + version + "\u2026 " + percent + "%"
          : "Downloading the update\u2026 " + percent + "%",
      };
    }
    if (status.startsWith("pending:")) {
      const version = status.slice("pending:".length).trim();
      return {
        state: "pending",
        version,
        text: "Veilfinch " + version + " is ready to install. Restart to update.",
      };
    }
    if (status.startsWith("uptodate:")) {
      const version = status.slice("uptodate:".length).trim();
      return {
        state: "uptodate",
        version,
        text: "Veilfinch is up to date (version " + version + ").",
      };
    }
    if (status.startsWith("error:")) {
      const reason = status.slice("error:".length);
      let text =
        "Could not check for updates. Check your internet connection and try again.";
      if (reason === "bad-manifest" || reason === "sha-mismatch") {
        text = "Could not verify the update file. Try again later.";
      }
      return { state: "error", text, reason };
    }
    return {
      state: "error",
      text: "Could not check for updates right now. Try again later.",
    };
  }

  function spawnHelper(appDir, flag, extraArgs = []) {
    const file = makeFile(joinPath(appDir, "Veilfinch.exe"));
    if (!file.exists()) throw new Error("Veilfinch.exe not found");
    const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
    proc.init(file);
    const args = [flag, ...extraArgs];
    proc.run(false, args, args.length);
    return proc;
  }

  function processExited(proc) {
    try {
      proc.exitValue;
      return true;
    } catch (e) {
      return false;
    }
  }

  // Runs a real check through the launcher helper and follows updates\status.txt.
  // The helper owns the update mutex and writes "checking", then
  // "downloading:<version>:<percent>", then a final uptodate/pending/error line.
  // If another helper already owns a download, this helper exits quickly and this
  // function keeps following the active status until the download finishes, so a
  // click on "Check for Updates" never ends with "already running". onProgress
  // receives a status info object from describeStatus().
  async function checkForUpdates(onProgress) {
    const progress = typeof onProgress === "function" ? onProgress : () => {};
    const initial = describeStatus("checking");
    progress(initial);
    const CHECK_DEADLINE_MS = 15 * 60 * 1000;
    try {
      const appDir = await resolveAppDir();
      // Remember what was on disk before the helper starts. A terminal line
      // left by an earlier check (even one written 1.5 s before this click) must
      // never be reported as the result of this check.
      const before = await readStatusSnapshot();
      const startedAt = Date.now();
      const deadline = startedAt + CHECK_DEADLINE_MS;
      const isActive = (info) =>
        info.state === "checking" || info.state === "downloading";
      // The pre-spawn snapshot marks every line that was already on disk. Any
      // later write is a result of this click (including one written by another
      // helper between the snapshot and spawnHelper).
      const isAfterStart = (snapshot) =>
        snapshot.raw !== null &&
        (snapshot.mtime > before.mtime ||
          (snapshot.mtime >= startedAt && snapshot.raw !== before.raw));
      const beforeInfo = before.raw ? describeStatus(before.raw) : null;
      const beforeActive = Boolean(beforeInfo && isActive(beforeInfo));
      const proc = spawnHelper(appDir, "--download-update");
      let helperExitedAt = 0;
      let helperExitCode = null;
      let lastKey = "";
      const reportActive = (info) => {
        const key = info.state + "\n" + (info.percent ?? "") + "\n" + info.text;
        if (key !== lastKey) {
          lastKey = key;
          progress(info);
        }
      };
      while (Date.now() < deadline) {
        const snap = await readStatusSnapshot();
        const exited = processExited(proc);
        if (exited) {
          if (!helperExitedAt) helperExitedAt = Date.now();
          try {
            helperExitCode = proc.exitValue;
          } catch (e) {
            helperExitCode = null;
          }
        }
        const fresh = isAfterStart(snap);
        const info = snap.raw ? describeStatus(snap.raw) : null;
        if (info && fresh) {
          if (isActive(info)) {
            reportActive(info);
          } else {
            lastKey = "";
            progress(info);
            return info;
          }
        } else if (info && isActive(info) && snap.mtime >= Date.now() - 30000) {
          // Recently updated active line: this helper or another helper that
          // owns the update mutex is making progress.
          reportActive(info);
        }
        if (helperExitedAt && Date.now() - helperExitedAt >= 3000) {
          const latest = await readStatusSnapshot();
          const latestFresh = isAfterStart(latest);
          const latestInfo = latest.raw ? describeStatus(latest.raw) : null;
          if (latestInfo && latestFresh && !isActive(latestInfo)) {
            lastKey = "";
            progress(latestInfo);
            return latestInfo;
          }
          if (latestInfo && isActive(latestInfo)) {
            if (latest.mtime >= Date.now() - 30000) {
              reportActive(latestInfo);
              await new Promise((resolve) => setTimeout(resolve, 300));
              continue;
            }
            if (beforeActive && helperExitCode === 0) {
              // An active line was already on disk before our helper started and
              // our helper exited after waiting 1.5 s for the mutex: another
              // helper owns the update. A slow download can leave that line
              // older than 30 s; keep following it until it changes or the
              // overall deadline ends.
              await new Promise((resolve) => setTimeout(resolve, 300));
              continue;
            }
          }
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      const latest = await readStatusSnapshot();
      const latestInfo = latest.raw ? describeStatus(latest.raw) : null;
      if (latestInfo && isAfterStart(latest) && !isActive(latestInfo)) {
        progress(latestInfo);
        return latestInfo;
      }
      const info = {
        state: "error",
        text: "The update check is taking too long. Try again later.",
      };
      progress(info);
      return info;
    } catch (e) {
      const info = {
        state: "error",
        text: "Could not check for updates right now. Try again later.",
        reason: String(e),
      };
      progress(info);
      return info;
    }
  }

  // Do not close until the helper owns the restart and has accepted responsibility
  // for reopening the browser. This also prevents the launcher's normal-close path
  // from applying the update before the restart helper can see it.
  let restartInProgress = null;
  function restartToUpdate() {
    if (restartInProgress) return restartInProgress;
    restartInProgress = (async () => {
      const failure = {
        started: false,
        text: "Could not restart for the update. Close Veilfinch and open it again to install the update.",
      };
      function reportFailure() {
        try { Services.prompt.alert(null, "Veilfinch", failure.text); } catch (e) {}
        return failure;
      }
      let replyPath = null;
      try {
        const appDir = resolveAppDir();
        const request = Services.uuid.generateUUID().toString().replace(/[{}-]/g, "");
        replyPath = joinPath(appDir, "updates", "restart-request-" + request + ".txt");
        spawnHelper(appDir, "--restart-to-update", ["--restart-request=" + request]);
        const end = Date.now() + 30000;
        while (Date.now() < end) {
          const reply = await readTextFile(replyPath);
          if (reply === "accepted") {
            // Let Firefox and its windows ask about unsaved work before we agree
            // to restart. A cancelled close must leave the update pending.
            const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(Ci.nsISupportsPRBool);
            Services.obs.notifyObservers(cancel, "quit-application-requested", "restart");
            if (cancel.data) {
              await IOUtils.writeUTF8(replyPath, "cancelled");
              replyPath = null;
              return { started: false, text: "Restart cancelled. The update is still ready to install." };
            }
            try { Services.prefs.setBoolPref("browser.sessionstore.resume_session_once", true); } catch (e) {}
            await IOUtils.writeUTF8(replyPath, "confirmed");
            // The helper may have timed out while the user considered a prompt.
            // Do not quit unless it is still present and commits to the restart.
            const commitEnd = Date.now() + 10000;
            let committed = false;
            while (Date.now() < commitEnd) {
              if (await readTextFile(replyPath) === "committed") { committed = true; break; }
              await new Promise((resolve) => setTimeout(resolve, 200));
            }
            if (!committed) return reportFailure();
            replyPath = null; // The helper removes it after the browser closes.
            Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
            return { started: true };
          }
          if (reply) return reportFailure();
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      } catch (e) {
        // The helper could not start or acknowledge the request: leave Veilfinch open.
      } finally {
        if (replyPath) {
          try { await IOUtils.remove(replyPath, { ignoreAbsent: true }); } catch (e) {}
        }
      }
      return reportFailure();
    })().finally(() => { restartInProgress = null; });
    return restartInProgress;
  }

  // 0.4.17: the update window is a chrome HTML window. Without this it keeps the
  // engine's default Firefox icon in the taskbar and in the title bar corner, and
  // joins the wrong taskbar group. Give it the Veilfinch bird icon and the same
  // Veilfinch.Browser group id as every other Veilfinch window.
  function loadBrandIcon(fileName) {
    const uri = Services.io.newURI("chrome://branding/content/" + fileName);
    const channel = Services.io.newChannelFromURI(
      uri,
      null,
      Services.scriptSecurityManager.getSystemPrincipal(),
      null,
      Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
      Ci.nsIContentPolicy.TYPE_IMAGE
    );
    return ChromeUtils.fetchDecodedImage(uri, channel);
  }

  async function applyWindowBrand(win) {
    if (!win) return;
    try {
      if (typeof AppConstants === "undefined" || AppConstants.platform !== "win") {
        return;
      }
    } catch (e) {
      return;
    }
    try {
      const taskbar = Cc["@mozilla.org/windows-taskbar;1"].getService(
        Ci.nsIWinTaskbar
      );
      if (taskbar && taskbar.setGroupIdForWindow) {
        taskbar.setGroupIdForWindow(win, "Veilfinch.Browser");
      }
    } catch (e) {}
    try {
      if (!("nsIWindowsUIUtils" in Ci)) {
        return;
      }
      const icons = await Promise.all([
        loadBrandIcon("icon128.png"),
        loadBrandIcon("icon48.png"),
      ]);
      if (icons && icons[0] && icons[1]) {
        Cc["@mozilla.org/windows-ui-utils;1"]
          .getService(Ci.nsIWindowsUIUtils)
          .setWindowIcon(win, icons[0], icons[1]);
      }
    } catch (e) {}
  }

  async function openUpdatesDialog(parentWindow) {
    try {
      let win = parentWindow.openDialog(
        "chrome://browser/content/veilfinch-updates.xhtml",
        "veilfinch-updates",
        "chrome,centerscreen,resizable=no,width=480,height=430"
      );
      // Newer engines return a Promise from openDialog; older ones return the window.
      if (win && typeof win.then === "function") win = await win;
      if (win) {
        applyWindowBrand(win);
        try {
          const again = () => {
            applyWindowBrand(win);
          };
          if (win.document && win.document.readyState !== "complete") {
            win.addEventListener("load", again, { once: true });
          }
          win.setTimeout(again, 150);
          win.setTimeout(again, 600);
        } catch (e) {}
        if (win.focus) win.focus();
      }
      return win || null;
    } catch (e) {
      return null;
    }
  }

  return {
    APP_VERSION,
    WHATS_NEW_TITLE,
    WHATS_NEW,
    compareVersions,
    resolveAppDir,
    readStatus,
    readPendingVersion,
    describeStatus,
    checkForUpdates,
    restartToUpdate,
    openUpdatesDialog,
    brandWindow: applyWindowBrand,
  };
})();
