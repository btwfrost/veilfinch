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

  const APP_VERSION = "0.3.8";
  const WHATS_NEW_TITLE = "What's new in " + APP_VERSION;
  const WHATS_NEW = [
    "ClearURLs is no longer bundled. Its Netflix rule removed the jbv, tctx and trackId parameters from every Netflix link and request, which broke episode and season links on show pages. uBlock Origin and Firefox's own privacy settings do the blocking; Veilfinch does not rewrite links.",
    "Fixed the first window closing by itself after an update: the tray icon no longer closes or restarts the browser when you close it yourself; the tray icon and the browser menu now use one restart helper, so the browser starts only once; a new launch waits for a browser that is still opening or closing.",
    "After Veilfinch applies an update on start, the new launcher takes over the session.",
    "Includes 0.3.7: the update UI only offers \"Restart to Update\" when the downloaded update has its checksum file; the launcher checks every update redirect before it contacts the new address.",
    "Includes 0.3.6: WebGL 1 and WebGL 2 work like Firefox on every profile, and updates check the zip's SHA-256 again before unpacking and reject zip-slip paths.",
    "Normal windows keep cookies and site logins after restart or close; Private windows still keep nothing.",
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

  // Last write time of status.txt in ms (0 when the file is missing).
  async function statusModified() {
    try {
      const path = joinPath(resolveAppDir(), "updates", "status.txt");
      if (!(await IOUtils.exists(path))) return 0;
      const info = await IOUtils.stat(path);
      return info.lastModified || 0;
    } catch (e) {
      return 0;
    }
  }

  function describeStatus(status) {
    if (!status) {
      return {
        state: "error",
        text: "Could not check for updates right now. Try again later.",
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

  function spawnHelper(appDir, flag) {
    const file = makeFile(joinPath(appDir, "Veilfinch.exe"));
    if (!file.exists()) throw new Error("Veilfinch.exe not found");
    const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
    proc.init(file);
    proc.run(false, [flag], 1);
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

  async function waitForExit(proc, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (processExited(proc)) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  }

  // Runs a real check through the launcher helper. onProgress gets "checking",
  // "downloading" (if it takes a while), then the final state.
  async function checkForUpdates(onProgress) {
    const progress = typeof onProgress === "function" ? onProgress : () => {};
    progress("checking");
    const slow = setTimeout(() => progress("downloading"), 7000);
    try {
      const appDir = await resolveAppDir();
      const startedAt = Date.now();
      const proc = spawnHelper(appDir, "--download-update");
      const done = await waitForExit(proc, 300000);
      clearTimeout(slow);
      if (!done) {
        progress("error");
        return {
          state: "error",
          text: "The update check is taking too long. Try again later.",
        };
      }
      // The launcher writes status.txt just before it exits. Accept only a file
      // written by this check (or the helper it waited for): an older status.txt
      // from an earlier check must not be shown as the answer.
      let raw = null;
      let fresh = false;
      for (let i = 0; i < 24; i++) {
        raw = await readStatus();
        fresh = raw !== null && (await statusModified()) >= startedAt - 2000;
        if (raw && fresh) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (!raw || !fresh) {
        // Another helper is still working (for example a large download).
        const pendingVersion = await readPendingVersion();
        const info = pendingVersion
          ? describeStatus("pending:" + pendingVersion)
          : {
              state: "checking",
              text: "An update check is already running. Try again in a moment.",
            };
        progress(info.state);
        return info;
      }
      const info = describeStatus(raw);
      progress(info.state);
      return info;
    } catch (e) {
      clearTimeout(slow);
      progress("error");
      return {
        state: "error",
        text: "Could not check for updates right now. Try again later.",
        reason: String(e),
      };
    }
  }

  // Asks the launcher to close the engine, apply the pending update and start
  // Veilfinch again, then quits this browser cleanly so tabs, cookies, bookmarks
  // and passwords are saved first.
  async function restartToUpdate() {
    try {
      const appDir = await resolveAppDir();
      spawnHelper(appDir, "--restart-to-update");
    } catch (e) {
      // Still quit; the pending update is applied on the next normal start.
    }
    try {
      Services.prefs.setBoolPref("veilfinch.updates.restarting", true);
    } catch (e) {
      // optional marker
    }
    setTimeout(() => {
      try {
        Services.startup.quit(
          Ci.nsIAppStartup.eAttemptQuit | Ci.nsIAppStartup.eForceQuit
        );
      } catch (e) {
        // the browser is already shutting down
      }
    }, 350);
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
      if (win && win.focus) win.focus();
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
  };
})();
