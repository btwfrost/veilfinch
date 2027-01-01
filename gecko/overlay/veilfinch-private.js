/* Veilfinch 0.4.17 - Private windows run only the add-ons the user allows there.
 *
 * Firefox keeps "Run in Private Windows" off for new add-ons until the user allows
 * it: in the add-on install prompt ("Allow this extension to run in private
 * windows") or in Add-ons and themes > the add-on > Run in Private Windows > Allow.
 * The bundled add-ons are allowed by policies.json. Since 0.4.17 Veilfinch follows
 * that rule and no longer allows every add-on installed in a normal window in
 * Private windows.
 *
 * Builds 0.4.7 to 0.4.16 granted the permission automatically and recorded those
 * ids in veilfinch.private.extensions.granted. On the first start of 0.4.17 this
 * script removes those automatic grants once, so an add-on the user never chose
 * for Private windows stops running there. Add-ons the user allowed in the install
 * prompt or by hand are not in that list and stay allowed. A user who wants one of
 * the reset add-ons in Private windows can allow it again in about:addons.
 *
 * The rest of this script keeps personal suggestions out of the address bar in
 * Private windows (0.4.9).
 */
(function () {
  if (window.__veilfinchPrivateExtensions) {
    return;
  }
  window.__veilfinchPrivateExtensions = true;

  const PB_PERMS = { permissions: ["internal:privateBrowsingAllowed"], origins: [] };
  const GRANTED_PREF = "veilfinch.private.extensions.granted";
  const OPTOUT_PREF = "veilfinch.private.extensions.optedOut";
  const MIGRATED_PREF = "veilfinch.private.extensions.autoGrantRemoved";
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

  // One-time upgrade step from 0.4.16 and older: remove the private-window
  // permission from add-ons that Veilfinch granted on its own. Add-ons the user
  // chose in the install prompt or in about:addons were never in this list.
  async function removeAutoGrants() {
    try {
      if (Services.prefs.getIntPref(MIGRATED_PREF, 0) >= 2) {
        return;
      }
    } catch (e) {}
    const granted = readList(GRANTED_PREF);
    if (granted.size) {
      let addons = [];
      try {
        addons = await AddonManager.getAddonsByTypes(["extension"]);
      } catch (e) {
        Cu.reportError(e);
      }
      for (const addon of addons) {
        if (!addon || !granted.has(addon.id) || SKIP.has(addon.id)) {
          continue;
        }
        if (addon.isSystem || addon.isBuiltin) {
          continue;
        }
        const policy = WebExtensionPolicy.getByID(addon.id);
        if (!policy || !policy.extension || !policy.privateBrowsingAllowed) {
          continue;
        }
        try {
          await ExtensionPermissions.remove(addon.id, PB_PERMS, policy.extension);
          // A running add-on drops out of open Private windows after a reload,
          // as about:addons does when the switch is turned off.
          try {
            await addon.reload();
          } catch (e) {}
        } catch (e) {
          Cu.reportError(e);
        }
      }
    }
    writeList(GRANTED_PREF, new Set());
    writeList(OPTOUT_PREF, new Set());
    Services.prefs.setIntPref(MIGRATED_PREF, 2);
  }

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

  // One migration and suggestion sync per browser start, after the window is usable.
  function arm() {
    if (typeof gBrowserInit !== "undefined" && gBrowserInit.delayedStartupFinished) {
      setTimeout(() => {
        removeAutoGrants().catch((e) => Cu.reportError(e));
        armSuggestions();
      }, 1500);
      return;
    }
    const obs = subject => {
      if (subject !== window) {
        return;
      }
      Services.obs.removeObserver(obs, "browser-delayed-startup-finished");
      setTimeout(() => {
        removeAutoGrants().catch((e) => Cu.reportError(e));
        armSuggestions();
      }, 1500);
    };
    try {
      Services.obs.addObserver(obs, "browser-delayed-startup-finished");
    } catch (e) {
      setTimeout(() => {
        removeAutoGrants().catch((err) => Cu.reportError(err));
      }, 3000);
    }
  }

  arm();
})();
