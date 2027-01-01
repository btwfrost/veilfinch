#!/usr/bin/env python3
"""Build helpers for the Veilfinch Firefox-engine prototype.

Subcommands:
  pack-xpi <src_dir> <out.xpi>
  patch-omni <browser_omni.ja> <brand_dir> [overlay_dir] [toolkit_omni.ja]
  brand-scan <engine_dir>
  patch-xul <engine_dir>
  zip-dist <stage_root> <out.zip> <top_folder_name>
  zip-payload <app_dir> <out.zip>

Only the Python standard library is used.
"""

import base64
import json
import os
import re
import struct
import sys
import tempfile
import zipfile
import zlib

BRAND_DIR_ICONS = {
    "chrome/browser/content/branding/about-logo.png": "veilfinch-icon-192.png",
    "chrome/browser/content/branding/about-logo@2x.png": "veilfinch-icon-512.png",
    "chrome/browser/content/branding/about-logo-private.png": "veilfinch-icon-192.png",
    "chrome/browser/content/branding/about-logo-private@2x.png": "veilfinch-icon-512.png",
    "chrome/browser/content/branding/about.png": "veilfinch-icon-128.png",
    "chrome/browser/content/branding/icon16.png": "veilfinch-icon-16.png",
    "chrome/browser/content/branding/icon32.png": "veilfinch-icon-32.png",
    "chrome/browser/content/branding/icon48.png": "veilfinch-icon-48.png",
    "chrome/browser/content/branding/icon64.png": "veilfinch-icon-64.png",
    "chrome/browser/content/branding/icon128.png": "veilfinch-icon-128.png",
}

BRAND_FTL_RE = re.compile(r"^localization/[^/]+/branding/brand\.ftl$")

# Text files where the fork name "LibreWolf" or "Firefox" is shown to the user.
# Capitalised names are replaced with "Veilfinch" so Settings, error pages, the
# About dialog, DevTools pages and private windows carry the Veilfinch name.
# Lower-case identifiers (librewolf.cfg, librewolf.* prefs) stay untouched.
BRAND_TEXT_EXTS = (".ftl", ".dtd", ".properties", ".html", ".xhtml", ".js", ".mjs", ".css")
BRAND_TEXT_SKIP = ("chrome/toolkit/content/global/librewolf.html",)
# The migration wizard lists Firefox as a source browser to import from.
FIREFOX_TEXT_SKIP = (
    "localization/en-US/browser/migrationWizard.ftl",
)

# English support pages outside a localization folder that show the old name.
FIREFOX_UI_HTML = (
    "chrome/toolkit/content/global/buildconfig.html",
    "chrome/toolkit/content/global/neterror/supportpages/connection-not-secure.html",
    "chrome/toolkit/content/global/neterror/supportpages/time-errors.html",
)

# Private-window browser chrome and page colours: purple -> Veilfinch Night Ink.
PRIVATE_CSS_REPLACEMENTS = (
    (b"linear-gradient(45deg, #722291 0%, #45278d 50%, #393473 100%)",
     b"linear-gradient(45deg, #0c1712 0%, #143021 50%, #1f4a35 100%)"),
    (b"#25003e", b"#0c1712"),
    (b"#321c64", b"#10201a"),
    (b"#722291", b"#0c1712"),
    (b"#45278d", b"#143021"),
    (b"#393473", b"#1f4a35"),
    (b"rgba(149, 43, 185, 0.5)", b"rgba(215, 243, 106, 0.32)"),
    (b"rgb(149, 43, 185)", b"rgb(215, 243, 106)"),
    (b"rgb(0, 221, 255)", b"rgb(215, 243, 106)"),
    (b"rgb(128, 235, 255)", b"rgb(229, 251, 132)"),
    (b"rgb(170, 242, 255)", b"rgb(238, 247, 184)"),
    (b"rgb(43, 42, 51)", b"rgb(11, 21, 16)"),
    (b"var(--color-violet-desaturated-70)", b"#10201a"),
    (b"var(--color-violet-desaturated-50)", b"#d7f36a"),
    (b"--background-color-canvas: light-dark(var(--color-gray-0), var(--color-gray-90));", b"--background-color-canvas: #0c1712;"),
)

# Chrome-privileged helper page the launcher loads once to prepare a new profile.
PRIME_FILES = {
    "chrome/browser/content/browser/veilfinch-prime.html": "veilfinch-prime.html",
    "chrome/browser/content/browser/veilfinch-prime.js": "veilfinch-prime.js",
}

# Veilfinch update UI: browser window script (Help menu, app menu banner, update
# dialog), the dialog page itself, the shared helper library and the Settings
# group module.
UPDATE_FILES = {
    "chrome/browser/content/browser/veilfinch-update-lib.js": "veilfinch-update-lib.js",
    "chrome/browser/content/browser/veilfinch-updates.js": "veilfinch-updates.js",
    "chrome/browser/content/browser/veilfinch-updates.xhtml": "veilfinch-updates.xhtml",
    "chrome/browser/content/browser/veilfinch-updates-dialog.js": "veilfinch-updates-dialog.js",
    "chrome/browser/content/browser/veilfinch-updates.css": "veilfinch-updates.css",
    "chrome/browser/content/browser/preferences/config/veilfinch-prefs-updates.mjs": "veilfinch-prefs-updates.mjs",
}

# Start page helper: opens about:preferences (or another browser page) for the
# start page extension, which cannot load about: pages itself
# (go.html#open=settings-<pane> in a background tab -> real tab).
OPEN_FILES = {
    "chrome/browser/content/browser/veilfinch-open.js": "veilfinch-open.js",
}

# Private-window add-on helper: browser window script that grants installed
# add-ons "Run in Private Windows" automatically (0.4.7).
PRIVATE_FILES = {
    "chrome/browser/content/browser/veilfinch-private.js": "veilfinch-private.js",
}

# Browser-window branding helper: taskbar / Alt-Tab window icon (Windows).
BRAND_WINDOW_FILES = {
    "chrome/browser/content/browser/veilfinch-brand.js": "veilfinch-brand.js",
}

# Veilfinch artwork that replaces LibreWolf/Firefox logos and private-window art.
OVERLAY_ASSETS = {
    "chrome/browser/content/branding/firefox-wordmark.svg": "brand-wordmark.svg",
    "chrome/browser/content/branding/about-wordmark.svg": "brand-wordmark.svg",
    "chrome/browser/skin/classic/browser/privatebrowsing/pbm-logo.svg": "private-window.svg",
    "chrome/browser/skin/classic/browser/privatebrowsing/favicon.svg": "private-window.svg",
    "chrome/browser/skin/classic/browser/privateBrowsing.svg": "private-window.svg",
    "chrome/browser/skin/classic/browser/privatebrowsing/fox-tail.svg": "private-tail.svg",
    "chrome/browser/content/browser/assets/private-promo-asset.svg": "private-promo.svg",
    "chrome/browser/content/activity-stream/data/content/assets/splash-logo.svg": "private-window.svg",
}

# Toolkit pages replaced by Veilfinch versions (about:librewolf quote page).
# Stock Firefox has no LibreWolf quote page (about:librewolf), so there is no
# toolkit page to replace there. The Veilfinch About dialog still links to
# veilfinch.com and the changelog.
TOOLKIT_OVERLAY_FILES = {
    # 0.4.15: the Private browsing indicator and the about:addons private badge
    # used Firefox's purple mask icon. Use the Veilfinch bird instead.
    "chrome/toolkit/skin/classic/global/icons/indicator-private-browsing.svg": "private-window.svg",
}

# New files added to engine/omni.ja by Veilfinch (none currently).
TOOLKIT_ADDED_FILES = {}

# Normal-wizard Firefox import (bookmarks, history, form history; no cookies/passwords).
# Lives in browser/omni.ja like the other migration modules in Firefox ESR 153.
IMPORT_FILES = {
    "modules/FirefoxImportMigrator.sys.mjs": "FirefoxImportMigrator.sys.mjs",
}

ABOUT_DIALOG_FTL_NEW = (
    b"about-librewolf = Veilfinch is a private browser for Windows, built on the Firefox ESR 153 engine "
    b"with a hardened settings base. Normal windows work like an everyday browser; Private windows keep nothing."
)
ABOUT_DIALOG_LINE_RE = re.compile(rb"(?m)^about-librewolf = .*$")
# Our own about page (replaces the old LibreWolf quote page) credits the engine on purpose.
BRAND_SCAN_SKIP = ("localization/en-US/toolkit/about/aboutLibreWolf.ftl", "localization/en-US/browser/aboutDialog.ftl", "localization/en-US/branding/brand.ftl")


def pack_xpi(src_dir, out_xpi):
    os.makedirs(os.path.dirname(os.path.abspath(out_xpi)), exist_ok=True)
    tmp = out_xpi + ".tmp"
    count = 0
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for base, _dirs, files in os.walk(src_dir):
            files.sort()
            for name in files:
                full = os.path.join(base, name)
                rel = os.path.relpath(full, src_dir).replace(os.sep, "/")
                z.write(full, rel)
                count += 1
    os.replace(tmp, out_xpi)
    print(f"pack-xpi: {out_xpi} ({count} files, {os.path.getsize(out_xpi)} bytes)")


def _read_jar_entries(path):
    """Reads a normal ZIP or Firefox's optimized omni.ja (central directory at offset 4).

    Python's zipfile cannot open optimized omni.ja files (stock Firefox ships them that
    way), so read the central directory directly. Returns entries in archive order.
    """
    with open(path, "rb") as f:
        blob = f.read()
    eocd = blob.rfind(b"PK\x05\x06")
    if eocd < 0 or eocd + 22 > len(blob):
        raise ValueError("not a zip archive: " + path)
    _sig, _disk, _cddisk, _n_disk, n_total, _cd_size, cd_off, _clen = struct.unpack_from(
        "<4s4H2LH", blob, eocd
    )
    if blob[cd_off:cd_off + 4] != b"PK\x01\x02":
        raise ValueError("central directory not found: " + path)
    entries = []
    pos = cd_off
    for _ in range(n_total):
        (
            sig, _vmade, _vneed, flags, method, mtime, mdate, _crc,
            csize, _usize, nlen, elen, clen, _disk_start, _iattr, eattr, lho,
        ) = struct.unpack_from("<4s6H3L5H2L", blob, pos)
        if sig != b"PK\x01\x02":
            raise ValueError("bad central directory entry: " + path)
        raw_name = blob[pos + 46:pos + 46 + nlen]
        name = raw_name.decode("utf-8" if flags & 0x800 else "cp437", "replace")
        pos += 46 + nlen + elen + clen
        lsig, _lver, _lflags, lmethod, _ltime, _ldate, _lcrc, _lcs, _lus, lnlen, lelen = struct.unpack_from(
            "<4s5H3L2H", blob, lho
        )
        if lsig != b"PK\x03\x04":
            raise ValueError("bad local header: " + path + " " + name)
        start = lho + 30 + lnlen + lelen
        raw = blob[start:start + csize]
        if method == 0:
            data = raw
        elif method == 8:
            data = zlib.decompress(raw, -15)
        else:
            raise ValueError("unsupported zip method %d: %s %s" % (method, path, name))
        year = 1980 + ((mdate >> 9) & 0x7F)
        month = (mdate >> 5) & 0x0F
        day = mdate & 0x1F
        hour = (mtime >> 11) & 0x1F
        minute = (mtime >> 5) & 0x3F
        second = (mtime & 0x1F) * 2
        if not (1980 <= year <= 2107 and 1 <= month <= 12 and 1 <= day <= 31):
            date_time = (2026, 1, 1, 0, 0, 0)
        else:
            date_time = (year, month, day, min(hour, 23), min(minute, 59), min(second, 59))
        entries.append({"name": name, "data": data, "external_attr": eattr, "date_time": date_time})
    return entries


def _rewrite_zip(omni_path, transform):
    """Rewrites one omni.ja (normal or optimized) as a normal ZIP."""
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".ja", dir=os.path.dirname(os.path.abspath(omni_path)))
    os.close(tmp_fd)
    stats = {"brand_text": 0, "brand_ftl": 0, "brand_files": 0, "firefox_text": 0, "added": 0, "replaced": []}
    try:
        entries = _read_jar_entries(omni_path)
        existing = {e["name"] for e in entries}
        with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED, compresslevel=5) as zout:
            for entry in entries:
                name = entry["name"]
                data = entry["data"]
                new = transform(name, data, existing, stats)
                if new is None:
                    new = data
                new_info = zipfile.ZipInfo(name, date_time=entry["date_time"])
                new_info.compress_type = zipfile.ZIP_DEFLATED
                new_info.external_attr = entry["external_attr"]
                zout.writestr(new_info, new)
            # Files the transform wants to add that do not exist yet.
            for name, data in transform.additions.items():
                if name in existing:
                    continue
                new_info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
                new_info.compress_type = zipfile.ZIP_DEFLATED
                new_info.external_attr = 0o644 << 16
                zout.writestr(new_info, data)
                stats["added"] += 1
        os.replace(tmp_path, omni_path)
    except BaseException:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
        raise
    return stats


def _replace_once(data, old, new, label):
    """Replaces the first occurrence of old in data, failing loudly when it is absent."""
    if old not in data:
        raise ValueError("patch-omni: expected text not found for " + label)
    return data.replace(old, new, 1)


def _is_en_us_ui(name):
    low = name.lower()
    if not low.endswith((".ftl", ".dtd", ".properties", ".html", ".xhtml")):
        return False
    return low.startswith("localization/en-us/") or low.startswith("chrome/en-us/")


def _brand_text(name, data, stats):
    """Capitalised LibreWolf/Firefox -> Veilfinch in user-visible UI text files."""
    if name in BRAND_TEXT_SKIP:
        return data
    if not name.endswith(BRAND_TEXT_EXTS):
        return data
    out = data
    if b"LibreWolf" in out:
        out = out.replace(b"LibreWolf", b"Veilfinch")
        stats["brand_text"] += 1
    if _is_en_us_ui(name) and name not in FIREFOX_TEXT_SKIP and b"Firefox" in out:
        out = out.replace(b"Firefox", b"Veilfinch")
        stats["firefox_text"] += 1
    if name in FIREFOX_UI_HTML and b"Firefox" in out:
        out = out.replace(b"Firefox", b"Veilfinch")
        stats["firefox_text"] += 1
    return out


def patch_omni(omni_path, brand_dir, overlay_dir=None, toolkit_omni=None):
    replacements = {}
    with open(os.path.join(brand_dir, "veilfinch-mark.svg"), "rb") as f:
        replacements["chrome/browser/content/branding/about-logo.svg"] = f.read()
    for entry, icon_name in BRAND_DIR_ICONS.items():
        with open(os.path.join(brand_dir, icon_name), "rb") as f:
            replacements[entry] = f.read()
    if overlay_dir:
        for entry, file_name in OVERLAY_ASSETS.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                replacements[entry] = f.read()

    # About dialog: our mark in #left and the Veilfinch accent colour.
    with open(os.path.join(brand_dir, "veilfinch-mark.svg"), "rb") as f:
        mark_b64 = base64.b64encode(f.read()).decode("ascii")

    prime_files = {}
    update_files = {}
    open_files = {}
    private_files = {}
    brand_window_files = {}
    import_files = {}
    if overlay_dir:
        for entry, file_name in PRIME_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                prime_files[entry] = f.read()
        for entry, file_name in UPDATE_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                update_files[entry] = f.read()
        for entry, file_name in OPEN_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                open_files[entry] = f.read()
        for entry, file_name in PRIVATE_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                private_files[entry] = f.read()
        for entry, file_name in BRAND_WINDOW_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                brand_window_files[entry] = f.read()
        for entry, file_name in IMPORT_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                import_files[entry] = f.read()

    # ---- browser/omni.ja: icons, logo SVG, brand.ftl, other UI text, primer ----
    def transform_browser(name, data, existing, stats):
        if name in replacements:
            stats["replaced"].append(name)
            return replacements[name]
        if name == "chrome/browser/content/browser/aboutDialog.css":
            new = re.sub(
                rb'url\("data:image/svg\+xml;base64,[^"]*"\)',
                lambda _m: b'url("data:image/svg+xml;base64,' + mark_b64.encode("ascii") + b'")',
                data,
                count=1,
            )
            if new != data:
                new = new.replace(b"#00acff", b"#d7f36a")
                stats["replaced"].append(name)
                return new
            return None
        if name == "chrome/browser/content/browser/aboutDialog.xhtml":
            new = data.replace(b"https://librewolf.net/", b"https://veilfinch.com/").replace(b">https://librewolf.net<", b">veilfinch.com<")
            if b"veilfinch.com" not in new:
                new = new.replace(
                    b"https://www.mozilla.org/?utm_source=firefox-browser&#38;utm_medium=firefox-desktop&#38;utm_campaign=about-dialog",
                    b"https://veilfinch.com/",
                    1,
                )
            if new != data:
                stats["replaced"].append(name)
                return new
            return None
        if name == "chrome/browser/content/browser/aboutDialog.js":
            new = data.replace(b"https://librewolf.dev/api/v1/repos/librewolf/source/releases", b"https://veilfinch.com/")
            if new != data:
                stats["brand_text"] += 1
                return new
            return None
        if name in (
            "chrome/browser/skin/classic/browser/privatebrowsing/aboutPrivateBrowsing.css",
            "chrome/browser/skin/classic/browser/tabbrowser/content-area.css",
        ):
            new = data
            for old, repl in PRIVATE_CSS_REPLACEMENTS:
                new = new.replace(old, repl)
            if name.endswith("aboutPrivateBrowsing.css"):
                new = new.replace(
                    b"html.private {\n",
                    b"html.private {\n  --color-accent-primary: #d7f36a;\n  --color-accent-primary-hover: #e5fb84;\n  --color-accent-primary-active: #bfe24c;\n",
                )
            if new != data:
                stats["brand_text"] += 1
                return new
            return None
        if name == "localization/en-US/browser/aboutDialog.ftl":
            new = data.replace(b"LibreWolf", b"Veilfinch").replace(b"Firefox", b"Veilfinch")
            new = ABOUT_DIALOG_LINE_RE.sub(lambda _m: ABOUT_DIALOG_FTL_NEW, new)
            if new != data:
                stats["brand_text"] += 1
            return new if new != data else None
        if name == "modules/WindowsJumpLists.sys.mjs":
            # Veilfinch 0.4.8: Windows taskbar jump-list items (New tab, New window,
            # New private window, recent pages) start veilfinch-engine.exe directly and
            # carry no -profile argument, so the engine opened its own default profile
            # in %APPDATA%\\veilfinch with no bookmarks, logins or add-ons. Start the
            # Veilfinch.exe launcher instead; it adds -profile and forwards to the
            # running browser, so every item opens the same profile.
            new = _replace_once(
                data,
                b'      let selfPath = Services.dirsvc.get("XREExeF", Ci.nsIFile).path;',
                b'      let selfPath = Services.dirsvc.get("XREExeF", Ci.nsIFile).path;\n'
                b'      // Veilfinch: jump-list items must start the launcher, which passes the\n'
                b'      // real profile (taskbar tasks and recent pages would otherwise open a\n'
                b'      // second, empty engine profile).\n'
                b'      try {\n'
                b'        let vfLauncher = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.parent;\n'
                b'        vfLauncher.append("Veilfinch.exe");\n'
                b'        if (vfLauncher.exists()) {\n'
                b'          selfPath = vfLauncher.path;\n'
                b'        }\n'
                b'      } catch (e) {}',
                "WindowsJumpLists launcher path",
            )
            new = _replace_once(
                new,
                b'args: ["-new-tab", "about:blank"],',
                b'args: ["-new-tab", "about:newtab"],',
                "WindowsJumpLists new tab start page",
            )
            stats["replaced"].append(name)
            return new
        if name == "modules/BrowserContentHandler.sys.mjs":
            # Veilfinch 0.4.17: the taskbar jump-list "New private window" item ran
            # "-private-window" with no URL. Firefox then opens the stock private
            # page (about:privatebrowsing) instead of the Veilfinch start page, so
            # the new window had no quick links and no bookmarks toolbar. Open the
            # start page (about:newtab, overridden by Veilfinch Start) just like
            # New Private Window from the menu does.
            new = _replace_once(
                data,
                b'      if (cmdLine.handleFlag("private-window", false)) {\n'
                b'        openBrowserWindow(\n'
                b'          cmdLine,\n'
                b'          lazy.gSystemPrincipal,\n'
                b'          "about:privatebrowsing",\n'
                b'          null,\n'
                b'          lazy.PrivateBrowsingUtils.enabled\n'
                b'        );',
                b'      if (cmdLine.handleFlag("private-window", false)) {\n'
                b'        // Veilfinch: the taskbar jump list opens a Private window on the start page\n'
                b'        // (like New Private Window from the menu), not the stock private page.\n'
                b'        openBrowserWindow(\n'
                b'          cmdLine,\n'
                b'          lazy.gSystemPrincipal,\n'
                b'          "about:newtab",\n'
                b'          null,\n'
                b'          lazy.PrivateBrowsingUtils.enabled\n'
                b'        );',
                "BrowserContentHandler private-window start page",
            )
            stats["replaced"].append(name)
            return new
        if name == "chrome/browser/content/browser/parent/ext-browser.js":
            # Veilfinch 0.4.10: every app update bumps the bundled start extension's
            # version, so Firefox upgrades it at startup while the start page is the
            # only tab in the new window. During the old version's shutdown the stock
            # page-shutdown handler calls gBrowser.removeTab(nativeTab): removing the
            # only tab closes the window and quits the browser. Keeping the tab and
            # reloading it (0.4.9) left a dead tab with no page (the start page never
            # loaded). Instead, wait for the new extension version to be active, open
            # the same page in a fresh tab, then close the dead tab.
            if data.count(b"gBrowser.removeTab(nativeTab);") != 1:
                raise ValueError("patch-omni: ext-browser.js page-shutdown block not found or not unique")
            new = _replace_once(
                data,
                b"    if (nativeTab) {\n      gBrowser.removeTab(nativeTab);\n    }\n",
                b"    if (nativeTab) {\n"
                b"      // Veilfinch: every app update bumps the bundled start extension's version, so\n"
                b"      // Firefox upgrades it at startup while the start page is the only tab in the new\n"
                b"      // window. The stock removeTab() closes that window and quits the browser, and the\n"
                b"      // tab's page is already gone (reloadTab() cannot bring it back). Wait for the new\n"
                b"      // extension version to be active, then open the same page in a fresh tab and\n"
                b"      // close the dead one.\n"
                b"      if (gBrowser.tabs.length == 1) {\n"
                b"        let url = \"about:blank\";\n"
                b"        try { url = nativeTab.linkedBrowser.currentURI.spec || url; } catch (e) {}\n"
                b"        let deadTab = nativeTab;\n"
                b"        let win = nativeTab.ownerDocument.defaultView;\n"
                b"        let extId = context.extension.id;\n"
                b"        let tries = 0;\n"
                b"        let recover = () => {\n"
                b"          try {\n"
                b"            if (!deadTab.isConnected || !gBrowser.tabs.includes(deadTab)) { return; }\n"
                b"            tries++;\n"
                b"            let ready = true;\n"
                b"            try { let policy = WebExtensionPolicy.getByID(extId); ready = !policy || policy.active; } catch (e) {}\n"
                b"            if (!ready && tries < 40) { win.setTimeout(recover, 250); return; }\n"
                b"            let tab = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });\n"
                b"            gBrowser.removeTab(deadTab);\n"
                b"            gBrowser.selectedTab = tab;\n"
                b"          } catch (e) {}\n"
                b"        };\n"
                b"        win.setTimeout(recover, 1200);\n"
                b"      } else {\n"
                b"        gBrowser.removeTab(nativeTab);\n"
                b"      }\n"
                b"    }\n",
                "ext-browser.js page-shutdown last-tab guard",
            )
            stats["replaced"].append(name)
            return new
        if name == "chrome/browser/content/browser/browser.xhtml":
            # Help menu item (also cloned into the app menu Help subview), the update
            # stylesheet and the browser-window update script.
            new = _replace_once(
                data,
                b'      <menuseparator id="aboutSeparator"/>',
                b'      <menuitem id="menu_checkUpdates" label="Check for Updates\xe2\x80\xa6"/>\n      <menuitem id="menu_freeVpn" label="Free VPN (hide.me)"/>\n      <menuseparator id="aboutSeparator"/>',
                "browser.xhtml Help menu item",
            )
            new = _replace_once(
                new,
                b"</head>",
                b'  <link rel="stylesheet" href="chrome://browser/content/veilfinch-updates.css"/>\n</head>',
                "browser.xhtml stylesheet",
            )
            new = _replace_once(
                new,
                b'<script src="chrome://browser/content/browser-menubar.js" />',
                b'<script src="chrome://browser/content/browser-menubar.js" />\n<script src="chrome://browser/content/veilfinch-update-lib.js" />\n<script src="chrome://browser/content/veilfinch-updates.js" />\n<script src="chrome://browser/content/veilfinch-open.js" />\n<script src="chrome://browser/content/veilfinch-private.js" />\n<script src="chrome://browser/content/veilfinch-brand.js" />',
                "browser.xhtml update script",
            )
            stats["replaced"].append(name)
            return new
        if name == "chrome/browser/content/browser/preferences/preferences.xhtml":
            new = _replace_once(
                data,
                b'<script src="chrome://browser/content/preferences/preferences.js"/>',
                b'<script src="chrome://browser/content/preferences/preferences.js"/>\n  <script src="chrome://browser/content/veilfinch-update-lib.js"></script>',
                "preferences.xhtml update library",
            )
            new = _replace_once(
                new,
                b'<html:setting-group groupid="updates" data-category="paneGeneral" hidden="true" data-srd-migrated="" />',
                b'<html:setting-group groupid="updates" data-category="paneGeneral" hidden="true" data-srd-migrated="" />\n\n<!-- Veilfinch updates -->\n<html:setting-group groupid="veilfinchUpdates" id="veilfinchUpdatesGroup" data-category="paneGeneral" hidden="true" data-srd-migrated="" />',
                "preferences.xhtml Veilfinch updates group",
            )
            stats["replaced"].append(name)
            return new
        if name == "chrome/browser/content/browser/preferences/main.js":
            new, count = re.subn(
                rb'(importIntoWindow\(\s*"chrome://browser/content/preferences/config/about-firefox\.mjs"\s*\);)',
                rb'\1\nimportIntoWindow(\n  "chrome://browser/content/preferences/config/veilfinch-prefs-updates.mjs"\n);',
                data,
                count=1,
            )
            if not count:
                raise ValueError("patch-omni: expected text not found for preferences/main.js import")
            new = _replace_once(
                new,
                b'    initSettingGroup("importBrowserData");',
                b'    initSettingGroup("importBrowserData");\n    initSettingGroup("veilfinchUpdates");',
                "preferences/main.js Veilfinch updates group init",
            )
            stats["replaced"].append(name)
            return new
        if name == "chrome/browser/content/browser/preferences/preferences.js":
            # The redesigned Settings has no General pane: the About pane (version,
            # updates, support) is where the Veilfinch Updates group goes. In legacy
            # mode the call in main.js shows it in the General pane instead.
            if b'"veilfinchUpdates", "updates", "support"' not in data:
                if b'groupIds: ["updates", "support", "newsletter"],' in data:
                    old = b'groupIds: ["updates", "support", "newsletter"],'
                    new = data.replace(
                        old,
                        b'groupIds: ["veilfinchUpdates", "updates", "support", "newsletter"],',
                        1,
                    )
                else:
                    new = _replace_once(
                        data,
                        b'groupIds: ["updates", "support"],',
                        b'groupIds: ["veilfinchUpdates", "updates", "support"],',
                        "preferences.js About pane Veilfinch updates group",
                    )
                stats["replaced"].append(name)
                return new
            return None
        if name == "modules/MigrationUtils.sys.mjs":
            new = _replace_once(
                data,
                b'  FirefoxProfileMigrator: {\n    moduleURI: "resource:///modules/FirefoxProfileMigrator.sys.mjs",\n    platforms: ["linux", "macosx", "win"],\n  },',
                b'  FirefoxProfileMigrator: {\n    moduleURI: "resource:///modules/FirefoxProfileMigrator.sys.mjs",\n    platforms: ["linux", "macosx", "win"],\n  },\n  FirefoxImportMigrator: {\n    moduleURI: "resource:///modules/FirefoxImportMigrator.sys.mjs",\n    platforms: ["linux", "macosx", "win"],\n  },',
                "MigrationUtils FirefoxImportMigrator registration",
            )
            stats["replaced"].append(name)
            return new
        if name == "localization/en-US/browser/migrationWizard.ftl":
            # This file names other browsers; "Firefox" is a source name here, not
            # our brand, so keep it out of the Firefox -> Veilfinch text pass.
            new = data
            if b"migration-wizard-migrator-display-name-firefox" not in new:
                new = new.rstrip() + b"\n\nmigration-wizard-migrator-display-name-firefox = Firefox\n"
            if new != data:
                stats["replaced"].append(name)
                return new
            return None
        if name == "localization/en-US/browser/preferences/preferences.ftl":
            if b"veilfinch-updates-heading" not in data:
                data = data.rstrip() + b"\n\nveilfinch-updates-heading =\n    .label = Veilfinch Updates\n"
                stats["replaced"].append(name)
            # Fall through to the branding text pass below (LibreWolf/Firefox -> Veilfinch).
        if BRAND_FTL_RE.match(name):
            new = data
            # 0.4.13: stock Firefox has -brand-short-name = Firefox and the other
            # short names were never replaced, so menus, Settings, window titles
            # and the About dialog still said Firefox. Replace every -brand-* name.
            new = re.sub(
                rb"(?m)^(-brand-[a-z-]+) = (?:Mozilla )?(?:Firefox|LibreWolf)[ \t]*$",
                rb"\1 = Veilfinch",
                new,
            )
            new = new.replace(b"-brand-full-name = Mozilla Firefox", b"-brand-full-name = Veilfinch")
            new = new.replace(b"-brand-full-name = Mozilla LibreWolf", b"-brand-full-name = Veilfinch")
            new = new.replace(b"LibreWolf", b"Veilfinch")
            new = new.replace(b"Mozilla Firefox", b"Veilfinch")
            new = re.sub(rb"(?m)^trademarkInfo = .*$", b"trademarkInfo = Veilfinch is independent software. Firefox is a trademark of the Mozilla Foundation.", new)
            if new != data:
                stats["brand_ftl"] += 1
                stats["replaced"].append(name)
                return new
            return None
        new = _brand_text(name, data, stats)
        return new if new != data else None

    transform_browser.additions = dict(prime_files)
    transform_browser.additions.update(update_files)
    transform_browser.additions.update(open_files)
    transform_browser.additions.update(private_files)
    transform_browser.additions.update(brand_window_files)
    transform_browser.additions.update(import_files)
    stats = _rewrite_zip(omni_path, transform_browser)
    added_names = set(prime_files) | set(update_files) | set(open_files) | set(private_files) | set(brand_window_files) | set(import_files)
    replacement_names = set(replacements) | added_names
    missing = sorted(n for n in replacement_names - added_names if n not in stats["replaced"])
    described = ("replaced {brand_files} branding files, {brand_ftl} brand.ftl files, {brand_text} other UI text files, "
                 "{firefox_text} Firefox text files, added {added} new files").format(
        brand_files=len([n for n in stats["replaced"] if n in replacements]),
        brand_ftl=stats["brand_ftl"], brand_text=stats["brand_text"],
        firefox_text=stats["firefox_text"], added=stats["added"])
    print(f"patch-omni: {omni_path}: {described}")
    if missing:
        print("patch-omni: WARNING missing entries: " + ", ".join(missing))

    # ---- toolkit omni.ja: AppConstants, about page, Mozilla/Firefox text ----
    if toolkit_omni and os.path.exists(toolkit_omni):
        toolkit_replacements = {}
        if overlay_dir:
            for entry, file_name in TOOLKIT_OVERLAY_FILES.items():
                with open(os.path.join(overlay_dir, file_name), "rb") as f:
                    toolkit_replacements[entry] = f.read()

        def transform_toolkit(name, data, existing, stats):
            if name in toolkit_replacements:
                stats["replaced"].append(name)
                return toolkit_replacements[name]
            if name == "modules/AppConstants.sys.mjs":
                new = data.replace(b'MOZ_APP_NAME: "librewolf"', b'MOZ_APP_NAME: "veilfinch"')
                new = new.replace(b'MOZ_APP_NAME: "firefox"', b'MOZ_APP_NAME: "veilfinch"')
                new = new.replace(b"MOZ_APP_BASENAME: \"LibreWolf\"", b"MOZ_APP_BASENAME: \"Veilfinch\"")
                new = new.replace(b"MOZ_APP_BASENAME: \"Firefox\"", b"MOZ_APP_BASENAME: \"Veilfinch\"")
                new = new.replace(b"MOZ_APP_DISPLAYNAME_DO_NOT_USE: \"LibreWolf\"", b"MOZ_APP_DISPLAYNAME_DO_NOT_USE: \"Veilfinch\"")
                new = new.replace(b"MOZ_APP_DISPLAYNAME_DO_NOT_USE: \"Firefox\"", b"MOZ_APP_DISPLAYNAME_DO_NOT_USE: \"Veilfinch\"")
                if new != data:
                    stats["brand_text"] += 1
                return new if new != data else None
            if name == "moz-src/browser/components/migration/MigrationUtils.sys.mjs":
                new = _replace_once(
                    data,
                    b'  SafariProfileMigrator: {\n    moduleURI:\n      "moz-src:///browser/components/migration/SafariProfileMigrator.sys.mjs",',
                    b'  FirefoxImportMigrator: {\n    moduleURI:\n      "moz-src:///browser/components/migration/FirefoxImportMigrator.sys.mjs",\n    platforms: ["linux", "macosx", "win"],\n  },\n  SafariProfileMigrator: {\n    moduleURI:\n      "moz-src:///browser/components/migration/SafariProfileMigrator.sys.mjs",',
                    "MigrationUtils FirefoxImportMigrator registration",
                )
                stats["replaced"].append(name)
                return new
            if name == "chrome/toolkit/content/extensions/parent/ext-browsingData.js":
                new = data.replace(b"Firefox does not support", b"Veilfinch does not support")
                if new != data:
                    stats["firefox_text"] += 1
                    return new
                return None
            if name == "defaults/pref/local-settings.js":
                return None
            new = _brand_text(name, data, stats)
            return new if new != data else None

        transform_toolkit.additions = {}
        if overlay_dir:
            for entry, file_name in TOOLKIT_ADDED_FILES.items():
                with open(os.path.join(overlay_dir, file_name), "rb") as f:
                    transform_toolkit.additions[entry] = f.read()
        tk_stats = _rewrite_zip(toolkit_omni, transform_toolkit)
        print(f"patch-omni: {toolkit_omni}: replaced {len(tk_stats['replaced'])} files, "
              f"{tk_stats['brand_text']} LibreWolf text files, {tk_stats['firefox_text']} Firefox text files")

    return 0


def patch_xul_identity(engine_dir):
    """Replaces the compile-time app-name strings in xul.dll (same byte length).

    LibreWolf builds its name into xul.dll, so Services.appinfo.name stayed
    "LibreWolf" (restart dialog, task manager, crash reports) even after
    application.ini was changed. The strings are plain data, and Veilfinch has the
    same length as LibreWolf, so a byte-for-byte swap is safe.
    """
    path = os.path.join(engine_dir, "xul.dll")
    pairs = [
        (b"LibreWolf\x00", b"Veilfinch\x00"),
        (b"\x00net.librewolf\x00", b"\x00net.veilfinch\x00"),
        (b"\x00librewolf\x00", b"\x00veilfinch\x00"),
    ]
    total = 0
    with open(path, "r+b") as f:
        data = f.read()
        out = data
        for old, new in pairs:
            assert len(old) == len(new)
            count = out.count(old)
            if count:
                out = out.replace(old, new)
                total += count
        # Any remaining exact "LibreWolf" text (error hints such as
        # "Maybe try to reinstall LibreWolf?", shortcut names) has the same length.
        extra = out.count(b"LibreWolf")
        if extra:
            out = out.replace(b"LibreWolf", b"Veilfinch")
        if out != data:
            f.seek(0)
            f.write(out)
    print(f"patch-xul: {path}: {total + extra} app-name string(s) changed")
    if total + extra == 0:
        print("patch-xul: WARNING no compiled app-name strings found in xul.dll (upstream layout changed?)")

    # The small engine launcher carries the compiled app data (remoting name + name)
    # that Services.appinfo reports, plus the side-by-side manifest text.
    exe_path = os.path.join(engine_dir, "veilfinch-engine.exe")
    with open(exe_path, "rb") as f:
        data = f.read()
    out = data
    exe_pairs = [
        (b"librewolf\x00" + b"\x00" * 6 + b"LibreWolf\x00", b"veilfinch\x00" + b"\x00" * 6 + b"Veilfinch\x00"),
        (b'name="LibreWolf"', b'name="Veilfinch"'),
        (b"<description>LibreWolf</description>", b"<description>Veilfinch</description>"),
    ]
    exe_total = 0
    for old, new in exe_pairs:
        assert len(old) == len(new)
        count = out.count(old)
        if count:
            out = out.replace(old, new)
            exe_total += count
    extra = out.count(b"LibreWolf")
    if extra:
        out = out.replace(b"LibreWolf", b"Veilfinch")
        exe_total += extra
    if exe_total:
        with open(exe_path, "r+b") as f:
            f.seek(0)
            f.write(out)
    print(f"patch-xul: {exe_path}: {exe_total} compiled app-data string(s) changed")
    if exe_total == 0:
        print("patch-xul: WARNING no compiled app-data strings found in veilfinch-engine.exe (upstream layout changed?)")


def brand_scan(engine_dir):
    """Scans the patched engine for checks (used by scripts/verify-gecko.mjs)."""
    browser_jar = os.path.join(engine_dir, "browser", "omni.ja")
    toolkit_jar = os.path.join(engine_dir, "omni.ja")
    out = {"librewolf_ui": [], "firefox_ui": [], "assets": {}, "app_constants": False,
           "about_dialog": False, "about_page": False, "theme_css": False,
           "update_ui": False, "open_ui": False, "window_icon": False, "jump_list": False, "last_tab_guard": False}
    bz = {e["name"]: e["data"] for e in _read_jar_entries(browser_jar)}
    tz = {e["name"]: e["data"] for e in _read_jar_entries(toolkit_jar)}
    for entries in (bz, tz):
        for n, data in entries.items():
            if not _is_en_us_ui(n) or n in BRAND_SCAN_SKIP:
                continue
            t = data.decode("utf-8", "replace")
            if "LibreWolf" in t:
                out["librewolf_ui"].append(n)
            if "Firefox" in t and n not in FIREFOX_TEXT_SKIP:
                out["firefox_ui"].append(n)
    for entry in sorted(set(OVERLAY_ASSETS) | set(BRAND_DIR_ICONS)):
        if entry in bz:
            data = bz[entry]
            out["assets"][entry] = bool(b"veilfinch" in data.lower()) if entry.endswith(".svg") else len(data) > 0
        else:
            out["assets"][entry] = False
    if "chrome/browser/content/browser/aboutDialog.xhtml" in bz:
        t = bz["chrome/browser/content/browser/aboutDialog.xhtml"].decode("utf-8", "replace")
        out["about_dialog"] = "veilfinch.com" in t and "librewolf.net" not in t.lower()
    out["about_page"] = True  # stock Firefox has no about:librewolf page
    if "modules/AppConstants.sys.mjs" in tz:
        t = tz["modules/AppConstants.sys.mjs"].decode("utf-8", "replace")
        out["app_constants"] = 'MOZ_APP_NAME: "veilfinch"' in t and 'MOZ_APP_BASENAME: "Veilfinch"' in t
    for p in (os.path.join(engine_dir, "distribution", "veilfinch", "chrome", "userChrome.css"),):
        if os.path.exists(p):
            t = open(p, encoding="utf-8").read()
            out["theme_css"] = ("prefers-color-scheme: dark" in t and "prefers-color-scheme: light" in t
                                and "#PersonalToolbar" in t and "#0f1d17" in t and "#faf6ec" in t)
            out["urlbar_theme_ok"] = (
                ".urlbar-background" in t
                and "#urlbar-background" not in t
                and "--toolbar-field-background-color-focus" in t
                and "--toolbar-field-text-color" in t
                and "--urlbar-box-background-color" in t
                and "--urlbar-box-background-color-focus" in t
                and "--urlbar-box-background-color-hover" in t
                and "--urlbar-box-background-color-active" in t
                and "#182c22" in t and "#13241c" in t
            )
    names = set(bz)
    open_ok = all(entry in names for entry in OPEN_FILES) and all(entry in names for entry in PRIVATE_FILES)
    for entry, marker in (
        ("chrome/browser/content/browser/browser.xhtml", b"veilfinch-open.js"),
        ("chrome/browser/content/browser/veilfinch-open.js", b"about:preferences#"),
        ("chrome/browser/content/browser/veilfinch-open.js", b"showPlacesOrganizer"),
        ("chrome/browser/content/browser/veilfinch-open.js", b"about:addons"),
        ("chrome/browser/content/browser/browser.xhtml", b"menu_freeVpn"),
        ("chrome/browser/content/browser/browser.xhtml", b"veilfinch-private.js"),
        ("chrome/browser/content/browser/veilfinch-private.js", b"internal:privateBrowsingAllowed"),
    ):
        if entry not in names or marker not in bz[entry]:
            open_ok = False
    out["open_ui"] = open_ok
    out["window_icon"] = all(
        entry in names and marker in bz[entry]
        for entry, marker in (
            ("chrome/browser/content/browser/browser.xhtml", b"veilfinch-brand.js"),
            ("chrome/browser/content/browser/veilfinch-brand.js", b"nsIWindowsUIUtils"),
            ("chrome/browser/content/browser/veilfinch-brand.js", b"setWindowIcon"),
            ("chrome/browser/content/browser/veilfinch-brand.js", b"Veilfinch.Browser"),
            ("chrome/browser/content/browser/veilfinch-brand.js", b"setGroupIdForWindow"),
        )
    )
    # 0.4.13: brand names and private-window colours must really be Veilfinch.
    brand_ftl = bz.get("localization/en-US/branding/brand.ftl", b"").decode("utf-8", "replace")
    out["brand_ftl_ok"] = bool(brand_ftl) and "-brand-short-name = Veilfinch" in brand_ftl and "-brand-shorter-name = Veilfinch" in brand_ftl and "-brand-product-name = Veilfinch" in brand_ftl and "-brand-shortcut-name = Veilfinch" in brand_ftl
    brandings = tz.get("localization/en-US/toolkit/branding/brandings.ftl", b"").decode("utf-8", "replace")
    out["brandings_ok"] = bool(brandings) and "Firefox" not in brandings
    priv_css = bz.get("chrome/browser/skin/classic/browser/privatebrowsing/aboutPrivateBrowsing.css", b"").decode("utf-8", "replace")
    area_css = bz.get("chrome/browser/skin/classic/browser/tabbrowser/content-area.css", b"").decode("utf-8", "replace")
    purple = ("#25003e", "#722291", "#45278d", "#393473", "#321c64", "rgb(149, 43, 185)", "rgba(149, 43, 185", "color-violet-desaturated")
    out["private_css_ok"] = bool(priv_css) and bool(area_css) and not any(p in priv_css.lower() or p in area_css.lower() for p in purple) and "#0c1712" in priv_css and "#0c1712" in area_css
    private_indicator = tz.get("chrome/toolkit/skin/classic/global/icons/indicator-private-browsing.svg", b"")
    out["private_indicator_ok"] = bool(private_indicator) and b"veilfinch" in private_indicator.lower() and b"8000d7" not in private_indicator.lower()
    ui_ok = all(entry in names for entry in UPDATE_FILES)
    for entry, marker in (
        ("chrome/browser/content/browser/browser.xhtml", b"menu_checkUpdates"),
        ("chrome/browser/content/browser/browser.xhtml", b"veilfinch-update-lib.js"),
        ("chrome/browser/content/browser/browser.xhtml", b"veilfinch-updates.js"),
        ("chrome/browser/content/browser/veilfinch-update-lib.js", b"applyWindowBrand"),
        ("chrome/browser/content/browser/veilfinch-updates.xhtml", b"chrome://branding/content/icon128.png"),
        ("chrome/browser/content/browser/preferences/preferences.xhtml", b"veilfinchUpdatesGroup"),
        ("chrome/browser/content/browser/preferences/preferences.xhtml", b"veilfinch-update-lib.js"),
        ("chrome/browser/content/browser/preferences/main.js", b"veilfinch-prefs-updates.mjs"),
        ("chrome/browser/content/browser/preferences/main.js", b'initSettingGroup("veilfinchUpdates")'),
        ("chrome/browser/content/browser/preferences/preferences.js", b'"veilfinchUpdates", "updates", "support"'),
        ("localization/en-US/browser/preferences/preferences.ftl", b"veilfinch-updates-heading"),
    ):
        if entry not in names or marker not in bz[entry]:
            ui_ok = False
    out["update_ui"] = ui_ok
    jl_js = bz.get("modules/WindowsJumpLists.sys.mjs", b"")
    bh_js = bz.get("modules/BrowserContentHandler.sys.mjs", b"")
    out["jump_list"] = (
        b"vfLauncher" in jl_js
        and b'args: ["-new-tab", "about:newtab"]' in jl_js
        and b"Veilfinch: the taskbar jump list" in bh_js
        and b'"about:newtab"' in bh_js
    )
    ext_browser = "chrome/browser/content/browser/parent/ext-browser.js"
    out["last_tab_guard"] = False
    if ext_browser in names:
        t = bz[ext_browser]
        out["last_tab_guard"] = (
            b"gBrowser.tabs.length == 1" in t
            and b"gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() })" in t
            and b"WebExtensionPolicy.getByID(extId)" in t
        )
    return out


def zip_dist(stage_root, out_zip, top_name):
    os.makedirs(os.path.dirname(os.path.abspath(out_zip)), exist_ok=True)
    top_dir = os.path.join(stage_root, top_name)
    if not os.path.isdir(top_dir):
        raise SystemExit(f"zip-dist: missing {top_dir}")
    tmp = out_zip + ".tmp"
    count = 0
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for base, dirs, files in os.walk(top_dir):
            dirs.sort()
            files.sort()
            rel_base = os.path.relpath(base, stage_root).replace(os.sep, "/")
            for name in files:
                full = os.path.join(base, name)
                arc = rel_base + "/" + name
                z.write(full, arc)
                count += 1
    os.replace(tmp, out_zip)
    size_mb = os.path.getsize(out_zip) / (1024 * 1024)
    print(f"zip-dist: {out_zip} ({count} files, {size_mb:.1f} MB)")


def zip_payload(app_dir, out_zip):
    """Zips the app folder at the ZIP root, skipping user data (Profiles, updates).

    Used for the single-file installer payload and for self-updates: extracting the
    archive over the app folder replaces the program files but keeps user data.
    """
    if not os.path.isdir(app_dir):
        raise SystemExit(f"zip-payload: missing {app_dir}")
    os.makedirs(os.path.dirname(os.path.abspath(out_zip)), exist_ok=True)
    tmp = out_zip + ".tmp"
    count = 0
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for base, dirs, files in os.walk(app_dir):
            rel_dir = os.path.relpath(base, app_dir).replace(os.sep, "/")
            if rel_dir == ".":
                dirs[:] = sorted(d for d in dirs if d.lower() not in ("profiles", "updates"))
            else:
                dirs.sort()
            files.sort()
            for name in files:
                full = os.path.join(base, name)
                arc = name if rel_dir == "." else rel_dir + "/" + name
                z.write(full, arc)
                count += 1
    os.replace(tmp, out_zip)
    size_mb = os.path.getsize(out_zip) / (1024 * 1024)
    print(f"zip-payload: {out_zip} ({count} files, {size_mb:.1f} MB)")


def main(argv):
    if len(argv) < 2:
        raise SystemExit(__doc__)
    cmd = argv[1]
    if cmd == "pack-xpi" and len(argv) == 4:
        pack_xpi(argv[2], argv[3])
    elif cmd == "patch-omni" and len(argv) in (4, 5, 6):
        patch_omni(
            argv[2],
            argv[3],
            argv[4] if len(argv) >= 5 else None,
            argv[5] if len(argv) == 6 else None,
        )
    elif cmd == "brand-scan" and len(argv) == 3:
        print(json.dumps(brand_scan(argv[2])))
    elif cmd == "patch-xul" and len(argv) == 3:
        patch_xul_identity(argv[2])
    elif cmd == "zip-dist" and len(argv) == 5:
        zip_dist(argv[2], argv[3], argv[4])
    elif cmd == "zip-payload" and len(argv) == 4:
        zip_payload(argv[2], argv[3])
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
