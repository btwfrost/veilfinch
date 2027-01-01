// Veilfinch: opens a browser page for the start page extension (chrome-privileged).
//
// Firefox does not let a WebExtension load about: pages: tabs.create with
// about:preferences#general is rejected ("Illegal URL: about:preferences#general").
// The start page therefore opens the bundled helper page go.html#open=settings-<pane>
// in a background tab. This browser-window script sees that load, closes the helper
// tab and opens about:preferences#<pane> in a normal tab of the same window instead.
//
// Only the bundled start page extension's own go.html is accepted: moz-extension
// pages cannot be loaded by websites, and the pane name is checked against a short
// allowlist before it goes into the URL.
/* global Services, document, window, setTimeout */
(function () {
  "use strict";

  const HELPER = /^moz-extension:\/\/[^/]+\/go\.html#open=settings-(general|home|search|privacy|sync)$/;
  let started = false;

  function paneFor(uri) {
    let spec = "";
    try {
      spec = uri.spec || "";
    } catch (e) {
      return null;
    }
    const m = HELPER.exec(spec);
    return m ? m[1] : null;
  }

  function onLocationChange(browser, webProgress, request, location) {
    const pane = paneFor(location);
    if (!pane) return;
    const gb = window.gBrowser;
    if (!gb) return;
    let tab = null;
    try {
      tab = gb.getTabForBrowser(browser);
    } catch (e) {
      tab = null;
    }
    if (!tab) return;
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
