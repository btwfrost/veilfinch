# Veilfinch notices

Veilfinch is not affiliated with or endorsed by Mozilla or the LibreWolf project.

## Licenses

- **Veilfinch's own code** (launcher `gecko/launcher/VeilfinchLauncher.cs`,
  installer `gecko/installer/VeilfinchSetup.cs`, start-page extension
  `gecko/extension/`, website `src/` + `public/`, build and test scripts
  `scripts/`): MIT License, see [LICENSE](LICENSE).
- **Engine and engine modifications**: Mozilla Public License 2.0 (MPL-2.0).
  - Base: official Mozilla Firefox ESR 153.9.0 for Windows x64 en-US.
    Source: <https://archive.mozilla.org/pub/firefox/releases/153.9.0esr/>.
    The signed engine binaries (firefox.exe, plugin-container.exe, xul.dll) and
    their .sig files are unmodified Mozilla builds for the Widevine VMP check.
    Preference defaults come from the LibreWolf settings base
    (<https://codeberg.org/librewolf/settings>).
  - Modified MPL-covered files inside the built engine folder:
    - `veilfinch.cfg` — Veilfinch preferences layer built from the hardened
      base (`gecko/overlay/veilfinch-base.cfg` + `gecko/overlay/veilfinch.cfg`);
    - `distribution/policies.json` — generated from
      `gecko/overlay/policies.template.json` by the launcher on every start;
    - `browser/omni.ja` — branding icons, wordmarks, the About dialog logo and
      link, the about page, the private-window artwork and the en-US user
      interface text files (`*.ftl`, `*.dtd`, `*.properties`, `*.html`,
      `*.xhtml`, `*.js`, `*.mjs`, `*.css`) were changed to the Veilfinch
      name/brand; Veilfinch helper files for the hidden first-run setup, update
      UI, taskbar branding and private-window helpers were added. The full
      replacement logic is in `scripts/gecko_tools.py` and
      `scripts/build-gecko.ps1`.
    - `omni.ja` (toolkit) — the same name replacement in the en-US user
      interface text files and `AppConstants.sys.mjs` app name strings.
    - `veilfinch-engine.exe` is a copy of the signed `firefox.exe` with its
      Windows icon, version info and name strings changed to Veilfinch with
      rcedit; the launcher runs this copy so Task Manager shows Veilfinch. The
      original signed `firefox.exe` and its `.sig` stay byte-identical for the
      Widevine VMP check. `application.ini` name strings were changed;
      `veilfinch.ico` and the taskbar/Start tile art and manifests
      (`browser/VisualElements/*.png`, `*.VisualElementsManifest.xml`) use
      Veilfinch art.
    - `distribution/veilfinch/chrome/userChrome.css` — Veilfinch Light/Dark
      chrome theme (new file).
  - The modified `omni.ja` archives can be unpacked with any ZIP reader.
- **uBlock Origin 1.78.2** — unmodified signed XPI from addons.mozilla.org.
  Author: Raymond Hill and contributors. GPL-3.0-or-later.
  <https://github.com/gorhill/uBlock>
- **Fonts**: the in-browser start page uses Windows system fonts only (no web
  fonts bundled). The website uses Bricolage Grotesque, Manrope, Instrument
  Serif and JetBrains Mono via Fontsource — SIL Open Font License 1.1.

No warranty is provided. This is an unsigned early build with no independent
security audit. Legal documents on the website (`public/legal/`) are
plain-language templates, not legal advice.
