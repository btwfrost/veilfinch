VEILFINCH for Windows — prototype 0.1.0
=======================================

Veilfinch is a private-by-default browser concept. "Private by default. Quick by nature."
This folder contains the early Windows prototype: a real browser window for Windows 10/11
(64-bit) with the privacy settings already switched on.

This is an unsigned concept prototype, not a finished product. Please read the whole file
before you use it with anything important.


HOW TO RUN
----------
1. Unzip this folder anywhere you like.
2. Double-click Veilfinch.exe.
3. No installer and no administrator rights are needed.

Requirements:
  - Windows 10 or Windows 11, 64-bit.
  - Microsoft Edge WebView2 Runtime. It is already installed on Windows 11 and on current
    Windows 10 updates. If Veilfinch reports that the engine is missing, install the free
    "Evergreen Bootstrapper" from Microsoft's WebView2 page and start Veilfinch again.
  - The .NET runtime is bundled inside Veilfinch.exe; you do not need to install it.

Windows SmartScreen will show a warning the first time, because this build has no
code-signing certificate yet. Choose "More info" then "Run anyway" only if you trust where
you got the file. A signed build is part of the version 1.0 plan.

The executable is a single file. On first launch it unpacks its bundled runtime into a
temporary folder managed by .NET, then starts normally.


WHAT THIS PROTOTYPE DOES
-----------------------
- Private profile by default: every tab runs in a WebView2 "InPrivate" profile backed by
  a temporary folder under %TEMP%\Veilfinch\session-<random>. The folder is deleted when
  the app exits.
- No history list: the app does not keep a browsing-history page, database or file.
  Back / Forward work inside a tab while the app is open, as in any browser, but nothing
  is written to a history file and nothing survives a restart. Session counters live in
  RAM only.
- Tracker shield: 88 known advertising, analytics, social-widget and session-replay hosts
  (and their subdomains) are blocked before the request leaves the app. The shield covers
  subresources and tracker pages loaded inside iframes; only top-level page loads that you
  navigate to yourself are never blocked. Blocked requests are counted per page and per
  session and listed in the privacy report.
- Clean links: tracking tags such as utm_*, fbclid, gclid, msclkid, mc_cid, igshid and
  similar are removed from typed addresses and from links the page navigates to, before
  the request is sent. Other parameters are left alone.
- HTTPS-first typing: if you type "example.com" or "http://example.com", Veilfinch opens
  "https://example.com". Local addresses (localhost, 127.x, 10.x, 192.168.x,
  172.16-31.x) are left on http so routers and development servers still work.
- Private search: anything that is not a web address is sent to DuckDuckGo
  (https://duckduckgo.com/?q=...). The start page has its own search box too.
- Built-in start page: a self-contained new-tab page with no network requests, a private
  search box and four plain links (Wikipedia, Hacker News, DuckDuckGo, GitHub).
- Permissions: camera, microphone, location, notifications and every other permission
  request is denied automatically and counted in the report.
- Pop-ups: window.open / target=_blank opens a new private tab in Veilfinch.
- Scheme guard: only http, https and the built-in start page can load. file://, custom
  app schemes and data: URLs typed or linked from pages are refused.
- SmartScreen reputation lookups are off: WebView2 does not send page addresses to
  Microsoft for a reputation check. That removes one phishing-warning layer, so be
  careful with links from email and messages.
- Autofill and password saving are off. The app writes no telemetry, has no account, no
  ads and no update pings.
- Privacy report: click the shield button (or press Escape to close it) to see blocked
  requests for this session, tracking tags removed, permissions denied, and the number of
  history entries saved (always 0). "Wipe session now" clears the private profile data,
  closes every tab and opens a fresh start page.
- Custom dark window with tabs, address bar, back/forward/reload/home and status bar.

Keyboard shortcuts (active while the Veilfinch window has focus):
  Ctrl+T          New private tab
  Ctrl+W          Close tab
  Ctrl+L / F6     Focus the address bar
  Ctrl+R / F5     Reload
  Ctrl+Tab        Next tab (Ctrl+Shift+Tab: previous)
  Ctrl+1 ... 9    Switch to tab 1-9 (Ctrl+9: last tab)
  Alt+Left/Right  Back / Forward
  Esc             Close the privacy report (or cancel an address edit)


WHAT THIS PROTOTYPE DOES NOT DO
-------------------------------
- It is not a new browser engine. Pages are rendered by Microsoft Edge WebView2 (Chromium).
  Veilfinch is the shell, the privacy defaults and the UI around it. A hardened engine is
  a version 1.0 goal.
- It does not hide your IP address. Websites and your internet provider still see it. No
  VPN or relay is included, and there is no paid plan for now.
- The shield is a curated host blocklist, not a full community filter list. It does not
  catch first-party analytics or CNAME-cloaked trackers, and it does no cosmetic ad
  removal, fingerprint randomisation or cookie-banner handling. Some sites may keep
  working with fewer ads; some may notice a blocked script.
- There is no phishing reputation lookup (SmartScreen is switched off on purpose).
- No extensions, no bookmarks bar, no downloads manager, no sync, no profiles, no PDF
  viewer of its own, no print options beyond the page context menu, no tab search, no
  history (by design) and no session restore (by design).
- Autofill and password saving are disabled on purpose; save passwords in a dedicated
  password manager instead.
- Some streaming services need DRM features that WebView2 does not provide; they may not
  play. Sign-in on ordinary sites generally works, but test your must-use sites.
- The app has had no independent security audit. It is unsigned and has no automatic
  updates. Do not use it for high-risk work or as your only browser yet.
- WebView2 itself is Microsoft software and includes its own networking stack and
  components. Veilfinch adds no tracking, but it cannot change what Microsoft's runtime
  does; see Microsoft's WebView2 terms and privacy statement.

Trademark note: "Veilfinch" and veilfinch.com are a concept at this stage. The domain had
no registry record on 29 December 2026 and has not been purchased. A formal trademark
search has not been done.


SMOKE TEST (for testers)
------------------------
Veilfinch.exe has a built-in self-check. In a terminal, run:

  Veilfinch.exe --smoke-test --smoke-log "%TEMP%\vf-smoke.log"

It starts WebView2 hidden, checks the private profile and the SmartScreen setting, checks
the address resolver and blocklist, loads https://example.com, injects two known tracker
pixels and a tracker iframe to confirm they are blocked, checks that a page cannot trigger
a search through a host message, navigates to a tagged example.com link to confirm tags
are stripped, asks for geolocation to confirm it is denied, opens and closes a tab, wipes
the session, exits, and checks that the temporary profile folder was deleted. There are
22 checks; the exit code is 0 when every check passes. The log file lists PASS/FAIL
lines. An internet connection is needed for the live example.com checks.


FILES
-----
Veilfinch.exe   The browser prototype (self-contained, 64-bit Windows).
README.txt      This file.

Source code lives in the project under windows/Veilfinch.Browser/ (C#, .NET 8, WinForms,
Microsoft.Web.WebView2). See the project README.md for build steps.


STATUS
------
Prototype: free, version 0.1.0, December 2026. There is no paid plan for now.
No ads. No data sale. No account required.
