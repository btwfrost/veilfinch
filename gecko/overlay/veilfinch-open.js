// Veilfinch: opens a browser page for the start page extension (chrome-privileged).
//
// Firefox does not let a WebExtension load about: pages: tabs.create with
// about:preferences#general is rejected ("Illegal URL: about:preferences#general").
// The start page therefore opens the bundled helper page go.html#open=<target>
// in a background tab. This browser-window script sees that load, closes the helper
// tab and opens the real page or window instead:
//   settings-<pane>  about:preferences#<pane> in a normal tab of the same window
//   bookmarks        the Library window (Manage bookmarks / All Bookmarks)
//   addons           about:addons (for example, to allow the optional hide.me
//                    VPN add-on in Private windows)
//
// Only the bundled start page extension's own go.html is accepted: the UUID in
// the URL must match veilfinch-start@veilfinch.local from the engine's extension
// UUID map, so another add-on's go.html is ignored. The target is checked
// against a short allowlist before it is used.
/* global Services, PlacesCommandHook, document, window, setTimeout */
(function () {
  "use strict";

  const BUNDLED_START_ID = "veilfinch-start@veilfinch.local";
  const HELPER = /^moz-extension:\/\/([0-9a-fA-F-]{36})\/go\.html#open=(settings-(general|home|search|privacy|sync)|bookmarks|addons)$/;
  let started = false;

  // moz-extension UUID of the bundled start page, or "" when unknown.
  function bundledStartUuid() {
    try {
      const map = JSON.parse(
        Services.prefs.getStringPref("extensions.webextensions.uuids", "{}")
      );
      const uuid = map && map[BUNDLED_START_ID];
      return typeof uuid === "string" ? uuid.toLowerCase() : "";
    } catch (e) {
      return "";
    }
  }

  function targetFor(uri) {
    let spec = "";
    try {
      spec = uri.spec || "";
    } catch (e) {
      return null;
    }
    const m = HELPER.exec(spec);
    if (!m) return null;
    const expected = bundledStartUuid();
    if (!expected || m[1].toLowerCase() !== expected) return null;
    return m[2];
  }

  function onLocationChange(browser, webProgress, request, location) {
    const target = targetFor(location);
    if (!target) return;
    const gb = window.gBrowser;
    if (!gb) return;
    let tab = null;
    try {
      tab = gb.getTabForBrowser(browser);
    } catch (e) {
      tab = null;
    }
    if (!tab) return;

    // 0.4.17: Manage bookmarks from the start page. The old bookmarks address is not
    // available in this engine, so open the Library window through PlacesCommandHook,
    // the same window the menu uses (Ctrl+Shift+O). Keep the helper tab if it fails.
    if (target === "bookmarks") {
      try {
        const hook =
          window.PlacesCommandHook ||
          (typeof PlacesCommandHook !== "undefined" ? PlacesCommandHook : null);
        if (hook && typeof hook.showPlacesOrganizer === "function") {
          hook.showPlacesOrganizer("AllBookmarks");
          gb.removeTab(tab);
        }
      } catch (e) {}
      return;
    }

    // 0.4.19: Open Add-ons, for example to set Run in Private Windows > Allow for
    // the optional hide.me VPN add-on. Close the helper tab only when the real page opens.
    if (target === "addons") {
      let addonsTab = null;
      try {
        addonsTab = gb.addTab("about:addons", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
      } catch (e) {
        addonsTab = null;
      }
      if (addonsTab) {
        try {
          gb.removeTab(tab);
        } catch (e) {}
      }
      return;
    }

    const pane = target.slice("settings-".length);
    // Open the real page first. If the browser refuses, the helper tab stays and
    // shows its manual hint text.
    // Firefox ESR 153 opens about:preferences#home with the pane still hidden until
    // the category changes once. For the Home pane open General first, then switch
    // the hash to #home after the page has loaded (same result as clicking Home in
    // the sidebar, which shows the Default browser control).
    let opened = null;
    const startPane = pane === "home" ? "general" : pane;
    try {
      opened = gb.addTab("about:preferences#" + startPane, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    } catch (e) {
      opened = null;
    }
    if (!opened) return;
    try {
      gb.removeTab(tab);
    } catch (e) {}
    if (pane === "home") {
      let tries = 0;
      const timer = setInterval(() => {
        tries++;
        let doc = null;
        try {
          doc = opened.linkedBrowser && opened.linkedBrowser.contentDocument;
        } catch (e) {
          doc = null;
        }
        if (doc && doc.location && doc.getElementById("categories") && doc.readyState === "complete") {
          clearInterval(timer);
          // about:preferences takes about a second to finish its pane setup on a
          // fresh profile. Changing the URL earlier sets the hash but leaves the
          // old pane visible, so wait a little longer before switching to Home.
          setTimeout(() => {
            try {
              opened.linkedBrowser.loadURI(Services.io.newURI("about:preferences#home"), {
                triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
              });
            } catch (e) {}
          }, 1800);
        } else if (tries >= 100) {
          clearInterval(timer);
        }
      }, 150);
    }
  }

  function init() {
    if (started) return;
    const gb = window.gBrowser;
    if (!gb || !gb.addTabsProgressListener) return;
    started = true;
    gb.addTabsProgressListener({ onLocationChange });
  }

  function start(attempt) {
    init();
    if (!started && attempt < 50) setTimeout(() => start(attempt + 1), 100);
  }

  if (document.readyState === "complete") start(0);
  else window.addEventListener("load", () => start(0), { once: true });
})();
