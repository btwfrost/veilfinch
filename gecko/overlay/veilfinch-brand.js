/* Veilfinch 0.4.13 - set the Veilfinch icon on the taskbar, Alt-Tab and window.
 *
 * The engine is the unmodified, Mozilla VMP-signed firefox.exe for Netflix
 * Widevine, so its embedded executable icon stays the Firefox logo. On Windows
 * a browser window started from Veilfinch.exe had no window icon of its own,
 * and Windows showed the firefox.exe icon in the taskbar and the notification
 * area for the running Veilfinch window. This script gives every Veilfinch
 * browser window its own Veilfinch icon from the patched branding files.
 */
(function () {
  if (window.__veilfinchBrandIcon) {
    return;
  }
  window.__veilfinchBrandIcon = true;
  if (typeof AppConstants === "undefined" || AppConstants.platform !== "win") {
    return;
  }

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

  async function setBrandIcon() {
    if (window.__veilfinchBrandIconSet) {
      return;
    }
    try {
      if (!("nsIWindowsUIUtils" in Ci)) {
        return;
      }
      const [big, small] = await Promise.all([
        loadBrandIcon("icon128.png"),
        loadBrandIcon("icon48.png"),
      ]);
      if (!big || !small) {
        return;
      }
      const utils = Cc["@mozilla.org/windows-ui-utils;1"].getService(
        Ci.nsIWindowsUIUtils
      );
      utils.setWindowIcon(window, big, small);
      window.__veilfinchBrandIconSet = true;
    } catch (e) {
      // Keep the browser usable if the platform API changes.
    }
  }

  setBrandIcon();
  window.addEventListener(
    "load",
    function () {
      setBrandIcon();
    },
    { once: true }
  );
})();
