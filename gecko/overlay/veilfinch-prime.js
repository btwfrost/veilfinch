// Veilfinch first-run primer (chrome-privileged helper page).
//
// The Veilfinch launcher loads this page once, hidden and headless, on a brand-new
// profile. It waits until the bundled add-ons (uBlock Origin, ClearURLs and the
// Veilfinch Start page) are installed and active, then quits the browser cleanly.
// When the first visible window opens, the add-ons are ready and the start page
// shows immediately instead of the engine's built-in first-run pages.

/* global ChromeUtils, Services, Components, document, dump, setTimeout */
(function () {
  "use strict";

  var BUNDLED_IDS = [
    "veilfinch-start@veilfinch.local",
    "uBlock0@raymondhill.net",
    "{74145f27-f039-47ce-a470-a662b129930a}",
  ];
  var MAX_WAIT_MS = 25000;
  var SETTLE_MS = 2000;

  // Progress goes into prefs so it ends up in prefs.js; the launcher's tests read it.
  function note(message) {
    try {
      Services.prefs.setStringPref("veilfinch.prime.last", String(message).slice(0, 300));
    } catch (e) {
      // Never let logging break priming.
    }
    try {
      dump("[veilfinch-prime] " + message + "\n");
    } catch (e) {
      // Logging is optional.
    }
  }

  function quitCleanly(reason) {
    note("quit: " + reason);
    try {
      Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit);
    } catch (e) {
      note("quit failed: " + e);
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  async function run() {
    note("page loaded");
    var AddonManager = null;
    try {
      AddonManager = ChromeUtils.importESModule(
        "resource://gre/modules/AddonManager.sys.mjs"
      ).AddonManager;
    } catch (e) {
      note("AddonManager import failed: " + e);
    }

    var deadline = Date.now() + MAX_WAIT_MS;
    var ready = false;
    var rounds = 0;
    try {
      while (Date.now() < deadline) {
        rounds++;
        try {
          var uuids = Services.prefs.getStringPref(
            "extensions.webextensions.uuids",
            ""
          );
          var hasStart = uuids.indexOf("veilfinch-start@veilfinch.local") !== -1;
          if (AddonManager && hasStart) {
            var allActive = true;
            var states = [];
            for (var i = 0; i < BUNDLED_IDS.length; i++) {
              var addon = await AddonManager.getAddonByID(BUNDLED_IDS[i]);
              states.push(BUNDLED_IDS[i] + "=" + (addon ? (addon.isActive ? "on" : "off") : "missing"));
              if (!addon || !addon.isActive) {
                allActive = false;
              }
            }
            if (allActive) {
              ready = true;
              note("rounds=" + rounds + " " + states.join(" "));
              break;
            }
            if (rounds === 1 || rounds % 10 === 0) {
              note("rounds=" + rounds + " " + states.join(" "));
            }
          } else if (rounds === 1) {
            note("rounds=1 hasStart=" + hasStart + " manager=" + !!AddonManager);
          }
        } catch (e) {
          note("poll error: " + e);
        }
        await sleep(300);
      }
    } catch (e) {
      note("wait failed: " + e);
    }

    if (!ready) {
      note("timed out after rounds=" + rounds);
    }
    await sleep(SETTLE_MS);
    quitCleanly(ready ? "ready" : "timeout");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
})();
