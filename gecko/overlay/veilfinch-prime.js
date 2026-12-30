// Veilfinch first-run primer (chrome-privileged helper page).
//
// The Veilfinch launcher loads this page once, hidden and headless, on a brand-new
// profile. It waits until the bundled add-ons (uBlock Origin and the Veilfinch Start
// page) are installed and active, then quits the browser cleanly.
// When the first visible window opens, the add-ons are ready and the start page
// shows immediately instead of the engine's built-in first-run pages.

/* global ChromeUtils, Services, Components, document, dump, setTimeout */
(function () {
  "use strict";

  var BUNDLED_IDS = [
    "veilfinch-start@veilfinch.local",
    "uBlock0@raymondhill.net",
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

    // Profiles made by 0.3.7 or earlier still have the bundled ClearURLs add-on.
    // Its Netflix rule removed jbv, tctx and trackId from every Netflix request and
    // broke episode/season links and sign-in. The 0.3.8 policy no longer installs it,
    // but Firefox keeps add-ons that are already installed, so uninstall it here
    // with the browser's own AddonManager.
    if (AddonManager) {
      try {
        var legacy = await AddonManager.getAddonByID(
          "{74145f27-f039-47ce-a470-a662b129930a}"
        );
        if (legacy) {
          var legacyVersion = legacy.version || "";
          await legacy.uninstall();
          note("removed legacy ClearURLs " + legacyVersion);
          try {
            Services.prefs.setStringPref("veilfinch.prime.legacy", "removed " + legacyVersion);
          } catch (e) {
            // The pref is only for the checks.
          }
        }
      } catch (e) {
        note("legacy ClearURLs removal failed: " + e);
      }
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
