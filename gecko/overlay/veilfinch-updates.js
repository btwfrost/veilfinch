// Veilfinch update UI in browser windows (chrome-privileged).
//
//  - Help menu > "Check for Updates…" (also cloned into the app menu's Help
//    subview) and a directly visible item in the application menu.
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
  const APP_MENU_ITEM_ID = "veilfinch-app-menu-check-updates";
  let pendingVersion = null;
  let initialized = false;

  function restartLabel(version) {
    return "Restart to Update to " + version;
  }

  function setLabel(el, text) {
    if (!el) return;
    // XUL buttons render their own child label. Replacing textContent removes
    // that rendered label and leaves a blank menu item after the first refresh.
    el.setAttribute("label", text);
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
    const directItem = document.getElementById(APP_MENU_ITEM_ID);
    setLabel(directItem, CHECK_LABEL);
    if (directItem) directItem.hidden = Boolean(version);
    updateBanner(version);
  }

  function updateBanner(version) {
    const banner = document.getElementById(BANNER_ID);
    if (!banner) return;
    if (!version) {
      banner.hidden = true;
      return;
    }
    setLabel(banner, "Restart to update to " + version);
    banner.hidden = false;
  }

  // The app menu's view is created from a template when first opened.
  function ensureMenuItems() {
    const view = document.getElementById("appMenu-mainView");
    if (!view) return;
    const body = view.querySelector(".panel-subview-body");
    if (!body) return;
    if (!document.getElementById(BANNER_ID)) {
      const banner = document.createXULElement("toolbarbutton");
      banner.id = BANNER_ID;
      // Firefox hides its update banner text unless its own banner ID and
      // notification state are used. Use a normal labelled button instead.
      banner.setAttribute("class", "subviewbutton");
      banner.setAttribute("hidden", "true");
      banner.setAttribute("data-veilfinch-update", "banner");
      body.insertBefore(banner, body.firstChild);
    }
    if (!document.getElementById(APP_MENU_ITEM_ID)) {
      const item = document.createXULElement("toolbarbutton");
      item.id = APP_MENU_ITEM_ID;
      item.setAttribute("class", "subviewbutton");
      const help = body.querySelector("#appMenu-help-button2");
      body.insertBefore(item, help || null);
    }
    const directItem = document.getElementById(APP_MENU_ITEM_ID);
    setLabel(directItem, CHECK_LABEL);
    directItem.hidden = Boolean(pendingVersion);
    updateBanner(pendingVersion);
  }

  function commandTargetId(event) {
    const target = event.target;
    if (!target || !target.id) return "";
    if (target.id === "menu_checkUpdates") return "menu_checkUpdates";
    if (target.id === "appMenu_menu_checkUpdates") return "menu_checkUpdates";
    if (target.id === APP_MENU_ITEM_ID) return "menu_checkUpdates";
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
    ensureMenuItems();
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
