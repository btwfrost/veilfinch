# Veilfinch notices

Veilfinch is not affiliated with or endorsed by Mozilla or the LibreWolf project.

## Licenses

- **Veilfinch's own code** (launcher `gecko/launcher/VeilfinchLauncher.cs`,
  installer `gecko/installer/VeilfinchSetup.cs`, start-page extension
  `gecko/extension/`, website `src/` + `public/`, build and test scripts
  `scripts/`): MIT License, see [LICENSE](LICENSE).
- **Engine and engine modifications**: Mozilla Public License 2.0 (MPL-2.0).
  - Base: LibreWolf 162.0.1-1 portable for Windows, which bundles Mozilla
    Firefox 162 (Gecko). Sources: <https://codeberg.org/librewolf>,
    <https://hg.mozilla.org/releases/mozilla-release>.
  - Modified MPL-covered files inside the built engine folder:
    - `librewolf.cfg` — Veilfinch preferences section appended
      (`gecko/overlay/veilfinch.cfg`);
    - `distribution/policies.json` — generated from
      `gecko/overlay/policies.template.json` by the launcher on every start;
    - `browser/omni.ja` — branding icons, wordmarks, the About dialog logo and
      link, the old LibreWolf about-quote page (now an about Veilfinch page),
      the private-window artwork and the en-US user interface text files
      (`*.ftl`, `*.dtd`, `*.properties`, `*.html`, `*.xhtml`, `*.js`, `*.mjs`,
      `*.css`) were changed to the Veilfinch name/brand; two helper files for
      the hidden first-run setup were added
      (`chrome/browser/content/browser/veilfinch-prime.html` and `.js`, from
      `gecko/overlay/`). The full replacement logic is in
      `scripts/gecko_tools.py` and `scripts/build-gecko.ps1`.
    - `omni.ja` (toolkit) — the same name replacement in the en-US user
      interface text files, `AppConstants.sys.mjs` app name strings, and the
      about page files (`aboutLibreWolf.html/.css/.ftl`, replaced by Veilfinch
      versions).
    - `veilfinch-engine.exe` is the renamed LibreWolf executable, with its
      Windows icon and version strings changed (rcedit); `librewolf.ico` was
      replaced by the Veilfinch icon; `application.ini` name strings changed;
      the compiled app-data strings (app name and remoting name, same byte
      length as the originals) were swapped to Veilfinch in
      `veilfinch-engine.exe` and `xul.dll`; `private_browsing.exe` got the
      Veilfinch icon and version strings; taskbar/Start tile art and manifests
      (`browser/VisualElements/*.png`, `*.VisualElementsManifest.xml`) were
      replaced with Veilfinch art.
    - `distribution/veilfinch/chrome/userChrome.css` — Veilfinch Light/Dark
      chrome theme (new file).
  - The modified `omni.ja` archives can be unpacked with any ZIP reader.
- **uBlock Origin 1.78.2** — unmodified signed XPI from addons.mozilla.org.
  Author: Raymond Hill and contributors. GPL-3.0-or-later.
  <https://github.com/gorhill/uBlock>
- **ClearURLs 1.28.0** — unmodified signed XPI from addons.mozilla.org.
  Authors: Kevin R. and contributors. LGPL-3.0. <https://docs.clearurls.xyz>
- **Fonts**: the in-browser start page uses Windows system fonts only (no web
  fonts bundled). The website uses Bricolage Grotesque, Manrope, Instrument
  Serif and JetBrains Mono via Fontsource — SIL Open Font License 1.1.

No warranty is provided. This is an unsigned early build with no independent
security audit. Legal documents on the website (`public/legal/`) are
plain-language templates, not legal advice.
