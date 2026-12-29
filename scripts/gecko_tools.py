#!/usr/bin/env python3
"""Build helpers for the Veilfinch Firefox-engine prototype.

Subcommands:
  pack-xpi <src_dir> <out.xpi>
  patch-omni <browser_omni.ja> <brand_dir> [overlay_dir] [toolkit_omni.ja]
  zip-dist <stage_root> <out.zip> <top_folder_name>
  zip-payload <app_dir> <out.zip>

Only the Python standard library is used.
"""

import os
import re
import shutil
import sys
import tempfile
import zipfile

BRAND_ICON_MAP = {
    "chrome/browser/content/branding/about-logo.png": "veilfinch-icon-192.png",
    "chrome/browser/content/branding/about-logo@2x.png": "veilfinch-icon-512.png",
    "chrome/browser/content/branding/about-logo-private.png": "veilfinch-icon-192.png",
    "chrome/browser/content/branding/about-logo-private@2x.png": "veilfinch-icon-512.png",
    "chrome/browser/content/branding/icon16.png": "veilfinch-icon-16.png",
    "chrome/browser/content/branding/icon32.png": "veilfinch-icon-32.png",
    "chrome/browser/content/branding/icon48.png": "veilfinch-icon-48.png",
    "chrome/browser/content/branding/icon64.png": "veilfinch-icon-64.png",
    "chrome/browser/content/branding/icon128.png": "veilfinch-icon-128.png",
}

BRAND_FTL_RE = re.compile(r"^localization/[^/]+/branding/brand\.ftl$")

# Text files where the fork name "LibreWolf" is shown to the user. Every
# occurrence is replaced with "Veilfinch" so the whole browser chrome (Settings,
# error pages, about dialog, page titles) carries the Veilfinch name.
BRAND_TEXT_EXTS = (".ftl", ".dtd", ".properties", ".html", ".xhtml")
BRAND_TEXT_SKIP = ("chrome/toolkit/content/global/librewolf.html",)

# Chrome-privileged helper page the launcher loads once to prepare a new profile.
PRIME_FILES = {
    "chrome/browser/content/browser/veilfinch-prime.html": "veilfinch-prime.html",
    "chrome/browser/content/browser/veilfinch-prime.js": "veilfinch-prime.js",
}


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


def _rewrite_zip(omni_path, transform):
    """Rewrites one omni.ja. transform(name, data, existing) returns new bytes or None."""
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".ja", dir=os.path.dirname(os.path.abspath(omni_path)))
    os.close(tmp_fd)
    stats = {"brand_text": 0, "brand_ftl": 0, "brand_files": 0, "added": 0, "replaced": []}
    try:
        with zipfile.ZipFile(omni_path, "r") as zin, zipfile.ZipFile(
            tmp_path, "w", zipfile.ZIP_DEFLATED, compresslevel=5
        ) as zout:
            existing = set(zin.namelist())
            for info in zin.infolist():
                name = info.filename
                if info.is_dir():
                    continue
                data = zin.read(info)
                new = transform(name, data, existing, stats)
                if new is None:
                    new = data
                new_info = zipfile.ZipInfo(name, date_time=info.date_time)
                new_info.compress_type = zipfile.ZIP_DEFLATED
                new_info.external_attr = info.external_attr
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


def patch_omni(omni_path, brand_dir, overlay_dir=None, toolkit_omni=None):
    replacements = {}
    with open(os.path.join(brand_dir, "veilfinch-mark.svg"), "rb") as f:
        replacements["chrome/browser/content/branding/about-logo.svg"] = f.read()
    for entry, icon_name in BRAND_ICON_MAP.items():
        with open(os.path.join(brand_dir, icon_name), "rb") as f:
            replacements[entry] = f.read()

    prime_files = {}
    if overlay_dir:
        for entry, file_name in PRIME_FILES.items():
            with open(os.path.join(overlay_dir, file_name), "rb") as f:
                prime_files[entry] = f.read()

    # ---- browser/omni.ja: icons, logo SVG, brand.ftl, other UI text, primer ----
    def transform_browser(name, data, existing, stats):
        if name in replacements:
            stats["replaced"].append(name)
            return replacements[name]
        if BRAND_FTL_RE.match(name) and b"LibreWolf" in data:
            stats["brand_ftl"] += 1
            stats["replaced"].append(name)
            return data.replace(b"LibreWolf", b"Veilfinch")
        if name.endswith(BRAND_TEXT_EXTS) and name not in BRAND_TEXT_SKIP and b"LibreWolf" in data:
            stats["brand_text"] += 1
            return data.replace(b"LibreWolf", b"Veilfinch")
        return None

    transform_browser.additions = dict(prime_files)
    stats = _rewrite_zip(omni_path, transform_browser)
    replacement_names = set(replacements) | set(prime_files)
    missing = sorted(n for n in replacement_names - set(prime_files) if n not in stats["replaced"])
    described = ("replaced {brand_files} branding files, {brand_ftl} brand.ftl files, {brand_text} other UI text files, "
                 "added {added} new files").format(
        brand_files=len([n for n in stats["replaced"] if n in replacements]),
        brand_ftl=stats["brand_ftl"], brand_text=stats["brand_text"], added=stats["added"])
    print(f"patch-omni: {omni_path}: {described}")
    if missing:
        print("patch-omni: WARNING missing entries: " + ", ".join(missing))

    # ---- toolkit omni.ja: aboutLibreWolf / librewolf.html / global strings ----
    if toolkit_omni and os.path.exists(toolkit_omni):
        tk_text = {"n": 0}

        def transform_toolkit(name, data, existing, stats):
            if name.endswith(BRAND_TEXT_EXTS) and name not in BRAND_TEXT_SKIP and b"LibreWolf" in data:
                stats["brand_text"] += 1
                return data.replace(b"LibreWolf", b"Veilfinch")
            return None

        transform_toolkit.additions = {}
        tk_stats = _rewrite_zip(toolkit_omni, transform_toolkit)
        print(f"patch-omni: {toolkit_omni}: replaced {tk_stats['brand_text']} UI text files")

    return 0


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
    elif cmd == "zip-dist" and len(argv) == 5:
        zip_dist(argv[2], argv[3], argv[4])
    elif cmd == "zip-payload" and len(argv) == 4:
        zip_payload(argv[2], argv[3])
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
