// Veilfinch update UI in browser windows (chrome-privileged).
//
//  - Help menu > "Check for Updates…" (also cloned into the app menu's Help
//    subview by the engine; that clone gets the id appMenu_menu_checkUpdates).
//  - When updates\pending.txt names a newer version and pending.zip exists, the
//    Help item becomes "Restart to Update to <version>" and a "Restart to update"
//    banner appears at the top of the app menu, as in Firefox.
//  - Clicking either runs Veilfinch.exe --restart-to-update and quits cleanly.
/* global VeilfinchUpdateLib, Services, document, window, setTimeout, setInterval */
(function () {
  "use strict";

  const U = window.VeilfinchUpdateLib;
  if (!U) return;

  const CHECK_LABEL = "Check for Updates\u2026";
  const BANNER_ID = "veilfinch-update-banner";
  let pendingVersion = null;
  let initialized = false;

  function restartLabel(version) {
    return "Restart to Update to " + version;
  }

  function setLabel(el, text) {
    if (!el) return;
    el.setAttribute("label", text);
    el.textContent = text;
  }

  async function refresh() {
    let version = null;
    try {
      version = await U.readPendingVersion();
    } catch (e) {
      version = null;
    }
    pendingVersion = version;
    const helpItem = document.getElementById("menu_checkUpdates");
    setLabel(helpItem, version ? restartLabel(version) : CHECK_LABEL);
    const appItem = document.getElementById("appMenu_menu_checkUpdates");
    setLabel(appItem, version ? restartLabel(version) : CHECK_LABEL);
    updateBanner(version);
  }

  function updateBanner(version) {
    const banner = document.getElementById(BANNER_ID);
    if (!banner) return;
    if (!version) {
      banner.hidden = true;
      return;
    }
    const title = document.getElementById("veilfinch-update-banner-title");
    const desc = document.getElementById("veilfinch-update-banner-description");
    setLabel(title, "Restart to update to " + version);
    setLabel(desc, "Tabs, bookmarks and passwords stay.");
    banner.hidden = false;
  }

  // The app menu's main view is created by the engine's template; add our banner
  // once it exists, every time the menu is about to open.
  function ensureBanner() {
    let view = document.getElementById("appMenu-mainView");
    if (!view) return;
    let body = view.querySelector(".panel-subview-body");
    if (!body) return;
    if (!document.getElementById(BANNER_ID)) {
      const banner = document.createXULElement("toolbarbutton");
      banner.id = BANNER_ID;
      banner.setAttribute("class", "panel-banner-item subviewbutton");
      banner.setAttribute("wrap", "true");
      banner.setAttribute("hidden", "true");
      banner.setAttribute("data-veilfinch-update", "banner");
      const ring = document.createXULElement("box");
      ring.className = "appMenu-update-banner-pulse-ring";
      const text = document.createXULElement("box");
      text.className = "appMenu-update-banner-text";
      text.setAttribute("orient", "vertical");
      const title = document.createXULElement("label");
      title.id = "veilfinch-update-banner-title";
      title.className = "appMenu-update-banner-title text-box-trim-start";
      const desc = document.createXULElement("label");
      desc.id = "veilfinch-update-banner-description";
      desc.className = "appMenu-update-banner-description";
      text.append(title, desc);
      banner.append(ring, text);
      const anchor =
        body.querySelector("#appMenu-addon-banners") ||
        body.querySelector("#appMenu-update-banner");
      if (anchor && anchor.parentNode === body) {
        body.insertBefore(banner, anchor.nextSibling);
      } else {
        body.insertBefore(banner, body.firstChild);
      }
    }
    updateBanner(pendingVersion);
  }

  function commandTargetId(event) {
    const target = event.target;
    if (!target || !target.id) return "";
    if (target.id === "menu_checkUpdates") return "menu_checkUpdates";
    if (target.id === "appMenu_menu_checkUpdates") return "menu_checkUpdates";
    if (target.id === BANNER_ID) return BANNER_ID;
    return "";
  }

  function onCommand(event) {
    const id = commandTargetId(event);
    if (!id) return;
    if (id === BANNER_ID || pendingVersion) {
      U.restartToUpdate();
      return;
    }
    U.openUpdatesDialog(window);
  }

  function onAppMenuShowing() {
    ensureBanner();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    // Capture phase so the Help menu item and the cloned app-menu button both work.
    window.addEventListener("command", onCommand, true);
    const popup = document.getElementById("appMenu-popup");
    if (popup) {
      popup.addEventListener("popupshowing", onAppMenuShowing);
      popup.addEventListener("popupshown", onAppMenuShowing);
    }
    refresh();
    setInterval(refresh, 12000);
  }

  window.VeilfinchUpdates = {
    refresh,
    // Opens the update dialog directly (used by tests and Settings links).
    openDialog: () => U.openUpdatesDialog(window),
    restart: () => U.restartToUpdate(),
    get pendingVersion() {
      return pendingVersion;
    },
    lib: U,
  };

  if (document.readyState === "complete") {
    setTimeout(init, 0);
  } else {
    window.addEventListener("load", init, { once: true });
  }
})();
