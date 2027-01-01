/* Veilfinch 0.4.14 - set the Veilfinch icon and taskbar identity on every window.
 *
 * The engine is the unmodified, Mozilla VMP-signed firefox.exe for Netflix
 * Widevine, so its embedded executable icon stays the Firefox logo. On Windows
 * a browser window started from Veilfinch.exe had no window icon of its own,
 * and Windows showed the firefox.exe icon in the taskbar and the notification
 * area for the running Veilfinch window. Private windows also got Firefox's
 * separate private group id and private icon from the engine at startup. This
 * script gives every Veilfinch window, normal and Private, the Veilfinch bird
 * icon and one stable taskbar group id that matches the Veilfinch shortcuts.
 */
(function () {
  if (window.__veilfinchBrandIcon) {
    return;
  }
  window.__veilfinchBrandIcon = true;
  if (typeof AppConstants === "undefined" || AppConstants.platform !== "win") {
    return;
  }

  const GROUP_ID = "Veilfinch.Browser";
  let cachedBig = null;
  let cachedSmall = null;
  let loading = false;
  let pending = false;

  async function loadBrandIcon(fileName) {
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

  function setGroupId() {
    try {
      const taskbar = Cc["@mozilla.org/windows-taskbar;1"].getService(
        Ci.nsIWinTaskbar
      );
      if (taskbar && taskbar.setGroupIdForWindow) {
        taskbar.setGroupIdForWindow(window, GROUP_ID);
      }
    } catch (e) {
      // Keep the browser usable if the platform API changes.
    }
  }

  async function setBrandIcon() {
    if (loading) {
      pending = true;
      return;
    }
    try {
      if (!("nsIWindowsUIUtils" in Ci)) {
        return;
      }
      if (!cachedBig || !cachedSmall) {
        loading = true;
        const icons = await Promise.all([
          loadBrandIcon("icon128.png"),
          loadBrandIcon("icon48.png"),
        ]);
        loading = false;
        if (icons[0] && icons[1]) {
          cachedBig = icons[0];
          cachedSmall = icons[1];
        }
        if (pending) {
          pending = false;
          setGroupId();
          if (cachedBig && cachedSmall) {
            const u = Cc["@mozilla.org/windows-ui-utils;1"].getService(
              Ci.nsIWindowsUIUtils
            );
            u.setWindowIcon(window, cachedBig, cachedSmall);
          }
          return;
        }
      }
      if (!cachedBig || !cachedSmall) {
        return;
      }
      const utils = Cc["@mozilla.org/windows-ui-utils;1"].getService(
        Ci.nsIWindowsUIUtils
      );
      utils.setWindowIcon(window, cachedBig, cachedSmall);
    } catch (e) {
      loading = false;
      // Keep the browser usable if the platform API changes.
    }
  }

  function applyBrand() {
    setGroupId();
    setBrandIcon();
  }

  applyBrand();
  window.addEventListener(
    "load",
    function () {
      applyBrand();
      // The engine sets the private-window icon/group id during startup; apply
      // again after startup so Private windows also show the Veilfinch bird.
      const delays = [0, 150, 400, 1000, 2500, 5000];
      for (let i = 0; i < delays.length; i++) {
        try {
          window.setTimeout(applyBrand, delays[i]);
        } catch (e) {}
      }
    },
    { once: true }
  );
  window.addEventListener("activate", applyBrand);
  window.addEventListener("focus", applyBrand);
  try {
    if (window.delayedStartupPromise && window.delayedStartupPromise.then) {
      window.delayedStartupPromise.then(function () {
        window.setTimeout(applyBrand, 0);
      });
    }
  } catch (e) {}
})();
