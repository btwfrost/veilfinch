# Benchmark: Veilfinch 0.3 vs Firefox 162

Run date: 29 December 2026. Script: `scripts/benchmark.mjs`. Raw JSON (on the
test machine): `%TEMP%\veilfinch-benchmark.json`.

## Short answer

In this small test Veilfinch and Firefox were roughly equal at startup and
script/DOM work, and **Firefox loaded the test pages faster**. Veilfinch used
less memory after the local test page. This is not a speed win for Veilfinch,
and the site and README do not claim one.

## Setup

| | Veilfinch 0.3 | Firefox |
| --- | --- | --- |
| Binary | `engine\veilfinch-engine.exe` (LibreWolf 162.0.1-1 base, Veilfinch prefs + bundled add-ons) | `C:\Program Files\Mozilla Firefox\firefox.exe`, version 162.0.2 |
| Profile | Fresh profile prepared by the real `Veilfinch.exe --prepare-only` (uBlock Origin, Veilfinch Start; ClearURLs was bundled in 0.3.0–0.3.7 and removed in 0.3.8) | Fresh plain profile |
| Mode | Headless, launched by geckodriver 0.36.0 (WebDriver, system access allowed) | Same |
| User agent | `Firefox/162.0` | `Firefox/162.0` |
| Runs | 3 startups, 5 JS/DOM runs, 5 loads per site | Same |

Both browsers ran in the same headless setup on the same PC, in one session
(one local Windows x64 machine with an internet connection; the raw JSON
records `platform: win32`). Timings are wall-clock time
measured from the Node.js test script; the JS/DOM tests and page loads ran in a
fresh tab in the same browser process after startup.

## Results

Medians, with the observed range in brackets.

| Test | Veilfinch 0.3 | Firefox 162.0.2 | Winner |
| --- | --- | --- | --- |
| Startup to first automation command (ms) | 1481 (1384–1483) | 1545 (1407–1614) | About equal |
| JavaScript: JSON parse + sort (ms) | 50 (50–67) | 59 (55–67) | About equal |
| DOM: build a 1,500-row table (ms) | 50 (33–67) | 45 (34–54) | About equal |
| Local 700 KB page load (ms) | 100 (83–100) | 68 (63–71) | Firefox |
| Wikipedia article load (ms) | 167 (117–1017) | 113 (87–359) | Firefox |
| GitHub home page load (ms) | 367 (300–967) | 328 (287–805) | Firefox |
| YouTube home page load (ms) | 1050 (833–1933) | 710 (654–1603) | Firefox |
| Memory after local page (MB, one snapshot) | 455 | 668 | Veilfinch in this run |

The Wikipedia, GitHub and YouTube values had a wide range because they are live
network pages; the medians are shown, but treat those rows as rough.

## How to run it

```bash
node scripts/benchmark.mjs
```

Needs a built stage (`scripts/build-gecko.ps1`), geckodriver in
`%TEMP%\vf-gecko-cache\geckodriver.exe`, and stock Firefox installed at
`C:\Program Files\Mozilla Firefox\firefox.exe`. Environment overrides:
`VEILFINCH_STAGE`, `VEILFINCH_GECKODRIVER`, `FIREFOX_BIN`. The script
writes JSON to `%TEMP%\veilfinch-benchmark.json`.

## Caveats

- One PC, one session, headless. WebDriver adds its own overhead to both
  browsers and is not how people use a browser.
- Veilfinch runs uBlock Origin and the start page extension (ClearURLs was also
  bundled when this benchmark ran; it is no longer bundled in 0.3.8). uBlock
  Origin filters page requests, so it adds work that stock Firefox does not do.
  This is part of the shipped product, not a test artifact, but it means the
  page-load rows compare two different configurations.
- The first page load in each browser also pays for cache warm-up; later runs
  benefit from the disk cache (on in both).
- Memory was a single snapshot after one local page, not a profile over time.
- Not tested: GPU and video playback, battery, real touch input, many open tabs,
  large profiles, cold boot after a reboot, or other hardware. Results can
  differ on other PCs and networks.
- A short test like this cannot prove "faster" or "slower" in general. It gives
  an honest snapshot and a repeatable script.
