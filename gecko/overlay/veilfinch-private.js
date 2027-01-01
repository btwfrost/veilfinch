/* Veilfinch 0.4.12 - run every add-on installed in a normal window in Private
 * windows too (like Firefox's "Run in Private Windows" switch, but on by
 * default). Firefox keeps that permission off for new add-ons until the user
 * ticks it, and an add-on installed in a Private window gets no checkbox at
 * all. This browser-window script grants the permission once per add-on and
 * then reloads the add-on, as about:addons does, so the add-on loads into
 * Private windows that are already open too (0.4.8).
 *
 * The switch in about:addons still works: an add-on that Veilfinch granted and
 * that is switched off later is remembered as "switched off by the user" and is
 * never granted again. A brand-new install is granted again on the next start.
 * The bundled add-ons are handled by policies.json.
 */
(function () {
  if (window.__veilfinchPrivateExtensions) {
    return;
  }
  window.__veilfinchPrivateExtensions = true;

  const PB_PERMS = { permissions: ["internal:privateBrowsingAllowed"], origins: [] };
  const GRANTED_PREF = "veilfinch.private.extensions.granted";
  const OPTOUT_PREF = "veilfinch.private.extensions.optedOut";
  const SWEEP_PREF = "veilfinch.private.extensions.lastSweep";
  const SKIP = new Set(["veilfinch-start@veilfinch.local", "uBlock0@raymondhill.net"]);

  const { AddonManager } = ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs"
  );
  const { ExtensionPermissions } = ChromeUtils.importESModule(
    "resource://gre/modules/ExtensionPermissions.sys.mjs"
  );

  function readList(name) {
    try {
      return new Set(JSON.parse(Services.prefs.getStringPref(name, "[]")));
    } catch (e) {
      return new Set();
    }
  }

  function writeList(name, set) {
    Services.prefs.setStringPref(name, JSON.stringify([...set]));
  }

  async function consider(addon, granted, optedOut) {
    if (!addon || addon.type !== "extension" || !addon.isActive) {
      return false;
    }
    if (SKIP.has(addon.id) || addon.isSystem || addon.isBuiltin) {
      return false;
    }
    if (addon.incognito === "not_allowed") {
      // The add-on asks never to run in Private windows.
      return false;
    }
    const policy = WebExtensionPolicy.getByID(addon.id);
    if (!policy || !policy.extension) {
      return false;
    }
    if (policy.privateBrowsingAllowed) {
      // Already allowed (the permission is stored in the profile). If the user
      // switched it back on by hand, forget an earlier "switched off" note.
      if (optedOut.has(addon.id)) {
        optedOut.delete(addon.id);
        granted.add(addon.id);
        writeList(GRANTED_PREF, granted);
        writeList(OPTOUT_PREF, optedOut);
      }
      return false;
    }
    if (granted.has(addon.id)) {
      // Veilfinch allowed it before and it is off now: the user switched it off.
      granted.delete(addon.id);
      optedOut.add(addon.id);
      writeList(GRANTED_PREF, granted);
      writeList(OPTOUT_PREF, optedOut);
      return false;
    }
    if (optedOut.has(addon.id)) {
      return false;
    }
    await ExtensionPermissions.add(addon.id, PB_PERMS, policy.extension);
    granted.add(addon.id);
    writeList(GRANTED_PREF, granted);
    // A running add-on only learns about the new permission after a reload
    // (about:addons does the same). Without it the add-on stays out of Private
    // windows that are already open until the browser restarts.
    try {
      await addon.reload();
    } catch (e) {
      Cu.reportError(e);
    }
    return true;
  }

  async function sweep() {
    const granted = readList(GRANTED_PREF);
    const optedOut = readList(OPTOUT_PREF);
    const addons = await AddonManager.getAddonsByTypes(["extension"]);
    for (const addon of addons) {
      try {
        await consider(addon, granted, optedOut);
      } catch (e) {
        Cu.reportError(e);
      }
    }
  }

  function debouncedSweep() {
    // Whole seconds fit an int pref until 2038 (milliseconds overflowed to a
    // negative number).
    const now = Math.floor(Date.now() / 1000);
    let last = 0;
    try {
      last = Services.prefs.getIntPref(SWEEP_PREF, 0);
    } catch (e) {
      last = 0;
    }
    if (now - last < 15 && now >= last) {
      return;
    }
    Services.prefs.setIntPref(SWEEP_PREF, now);
    sweep().catch(e => Cu.reportError(e));
  }

  // Add-ons installed while the browser runs (normal window: permission off by
  // default; Private window: no checkbox) are allowed as soon as they start.
  AddonManager.addAddonListener({
    onInstalled(addon) {
      (async () => {
        for (let i = 0; i < 24 && !addon.isActive; i++) {
          await new Promise(r => setTimeout(r, 250));
        }
        await new Promise(r => setTimeout(r, 250));
        try {
          await consider(addon, readList(GRANTED_PREF), readList(OPTOUT_PREF));
        } catch (e) {
          Cu.reportError(e);
        }
      })();
    },
  });

  /* 0.4.9: Private windows do not offer personal suggestions in the address bar.
   * A Private window must not show history, bookmarks, open tabs, top sites or
   * earlier searches from normal windows. Firefox keeps those suggestions on in
   * Private windows and saves the switches as global prefs, so Veilfinch turns
   * them off on the default branch while a Private window is the active window
   * and puts the normal values back when a normal window is active. Prefs the
   * user set by hand are saved and restored as well. */
  const SUGGEST_PREFS = [
    "browser.urlbar.suggest.history",
    "browser.urlbar.suggest.bookmark",
    "browser.urlbar.suggest.openpage",
    "browser.urlbar.suggest.recentsearches",
    "browser.urlbar.suggest.topsites",
  ];
  const SUGGEST_DEFAULTS_PREF = "veilfinch.private.urlbar.defaults";
  const SUGGEST_USER_PREF = "veilfinch.private.urlbar.user";

  function readMap(name) {
    try {
      const value = JSON.parse(Services.prefs.getStringPref(name, "{}"));
      return value && typeof value === "object" ? value : {};
    } catch (e) {
      return {};
    }
  }

  function writeMap(name, map) {
    Services.prefs.setStringPref(name, JSON.stringify(map));
  }

  function applyPrivateSuggestions() {
    const defaults = readMap(SUGGEST_DEFAULTS_PREF);
    const saved = readMap(SUGGEST_USER_PREF);
    for (const name of SUGGEST_PREFS) {
      if (!(name in defaults)) {
        defaults[name] = Services.prefs.getDefaultBranch("").getBoolPref(name, true);
      }
      if (Services.prefs.prefHasUserValue(name) && !(name in saved)) {
        saved[name] = Services.prefs.getBoolPref(name);
      }
    }
    writeMap(SUGGEST_DEFAULTS_PREF, defaults);
    writeMap(SUGGEST_USER_PREF, saved);
    for (const name of SUGGEST_PREFS) {
      Services.prefs.getDefaultBranch("").setBoolPref(name, false);
      if (Services.prefs.prefHasUserValue(name)) {
        Services.prefs.clearUserPref(name);
      }
    }
  }

  function restoreNormalSuggestions() {
    const defaults = readMap(SUGGEST_DEFAULTS_PREF);
    const saved = readMap(SUGGEST_USER_PREF);
    for (const name of SUGGEST_PREFS) {
      if (name in defaults) {
        Services.prefs.getDefaultBranch("").setBoolPref(name, !!defaults[name]);
      }
      if (name in saved) {
        Services.prefs.setBoolPref(name, !!saved[name]);
      }
    }
    if (Object.keys(saved).length) {
      Services.prefs.setStringPref(SUGGEST_USER_PREF, "{}");
    }
  }

  function syncSuggestionsForWindow(win) {
    try {
      if (PrivateBrowsingUtils.isWindowPrivate(win)) {
        applyPrivateSuggestions();
      } else {
        restoreNormalSuggestions();
      }
    } catch (e) {
      Cu.reportError(e);
    }
  }

  window.addEventListener("activate", () => syncSuggestionsForWindow(window));
  if (document.hasFocus()) {
    syncSuggestionsForWindow(window);
  }

  // A newly opened Private window gets the switches right away, even when the
  // window manager does not give it focus at once.
  function armSuggestions() {
    if (PrivateBrowsingUtils.isWindowPrivate(window)) {
      applyPrivateSuggestions();
    } else if (Object.keys(readMap(SUGGEST_USER_PREF)).length) {
      restoreNormalSuggestions();
    }
  }

  // At most one sweep per browser start, after the window is usable.
  function arm() {
    if (typeof gBrowserInit !== "undefined" && gBrowserInit.delayedStartupFinished) {
      setTimeout(() => { debouncedSweep(); armSuggestions(); }, 1500);
      return;
    }
    const obs = subject => {
      if (subject !== window) {
        return;
      }
      Services.obs.removeObserver(obs, "browser-delayed-startup-finished");
      setTimeout(() => { debouncedSweep(); armSuggestions(); }, 1500);
    };
    try {
      Services.obs.addObserver(obs, "browser-delayed-startup-finished");
    } catch (e) {
      setTimeout(debouncedSweep, 3000);
    }
  }

  arm();
})();
