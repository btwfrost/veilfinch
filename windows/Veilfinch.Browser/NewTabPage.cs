namespace Veilfinch.Browser;

/// <summary>
/// The built-in private start page. Fully self-contained (no network requests),
/// so Chrome/WebView2 cannot leak anything before the user types an address.
/// The search box posts a message back to the host, which opens DuckDuckGo.
/// </summary>
internal static class NewTabPage
{
    public const string Html = """
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>New private tab</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body {
    min-height: 100vh;
    background: #0c1712;
    color: #f5f1e6;
    font-family: "Segoe UI", system-ui, sans-serif;
    display: flex;
    flex-direction: column;
    position: relative;
    overflow-x: hidden;
  }
  .grid-bg {
    position: fixed; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(rgba(245,241,230,.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(245,241,230,.04) 1px, transparent 1px);
    background-size: 74px 74px;
    -webkit-mask-image: radial-gradient(ellipse 80% 60% at 50% 30%, #000 10%, transparent 78%);
    mask-image: radial-gradient(ellipse 80% 60% at 50% 30%, #000 10%, transparent 78%);
  }
  .glow { position: fixed; border-radius: 50%; filter: blur(14px); pointer-events: none; }
  .glow.one { width: 760px; height: 760px; left: 50%; top: -470px; transform: translateX(-50%); background: radial-gradient(circle, rgba(215,243,106,.16), transparent 66%); }
  .glow.two { width: 620px; height: 620px; right: -260px; bottom: -330px; background: radial-gradient(circle, rgba(255,176,103,.12), transparent 68%); }
  main { position: relative; flex: 1; width: 100%; max-width: 900px; margin: 0 auto; padding: 46px 28px 28px; display: flex; flex-direction: column; align-items: center; text-align: center; }
  .eyebrow { display: inline-flex; align-items: center; gap: 9px; padding: 7px 14px 7px 11px; border-radius: 99px; border: 1px solid rgba(215,243,106,.27); background: rgba(215,243,106,.07); color: #d7f36a; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
  .eyebrow i { width: 7px; height: 7px; border-radius: 50%; background: #d7f36a; display: block; }
  .brand-row { display: flex; align-items: center; gap: 18px; margin-top: 34px; }
  .brand-row svg { width: 74px; height: 74px; flex: none; filter: drop-shadow(0 16px 26px rgba(0,0,0,.45)); }
  h1 { margin: 0; text-align: left; font-size: clamp(34px, 5.4vw, 54px); line-height: .96; letter-spacing: -.045em; font-weight: 650; }
  h1 em { display: block; font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-style: italic; color: #d7f36a; letter-spacing: -.02em; font-size: 1.06em; padding-bottom: 4px; }
  .lead { margin: 20px 0 0; max-width: 560px; font-size: 15.5px; line-height: 1.6; color: rgba(245,241,230,.68); }
  form { width: 100%; max-width: 660px; margin-top: 30px; display: flex; align-items: center; gap: 10px; height: 58px; padding: 0 8px 0 18px; border-radius: 18px; background: #14261f; border: 1px solid #2a4036; transition: border-color .15s ease, box-shadow .15s ease; }
  form:focus-within { border-color: #d7f36a; box-shadow: 0 0 0 4px rgba(215,243,106,.12); }
  form svg { flex: none; color: #9dafa5; }
  input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: #f5f1e6; font: inherit; font-size: 16.5px; }
  input::placeholder { color: rgba(245,241,230,.42); }
  button.go { flex: none; height: 42px; padding: 0 18px; border: 0; border-radius: 12px; background: #d7f36a; color: #0c1712; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
  button.go:hover { background: #e2f986; }
  .hint { margin: 12px 0 0; font-size: 12.5px; color: rgba(245,241,230,.45); }
  .shortcuts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; width: 100%; max-width: 660px; margin-top: 34px; }
  a.tile { display: flex; align-items: center; gap: 11px; padding: 13px 14px; border-radius: 15px; border: 1px solid rgba(245,241,230,.1); background: rgba(245,241,230,.035); color: inherit; text-decoration: none; text-align: left; transition: background .15s ease, border-color .15s ease, transform .15s ease; }
  a.tile:hover { background: rgba(245,241,230,.075); border-color: rgba(215,243,106,.4); transform: translateY(-1px); }
  .tile .letter { width: 34px; height: 34px; flex: none; border-radius: 10px; display: grid; place-items: center; font-weight: 800; font-size: 15px; color: #0c1712; }
  .tile b { display: block; font-size: 13.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tile small { display: block; font-size: 11px; color: rgba(245,241,230,.45); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  footer { position: relative; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 26px; padding: 20px 24px 24px; font-size: 12px; color: rgba(245,241,230,.55); }
  footer span { display: inline-flex; align-items: center; gap: 7px; }
  footer svg { color: #9bdcb8; flex: none; }
  @media (max-width: 640px) {
    main { padding-top: 30px; }
    .brand-row { flex-direction: column; gap: 14px; }
    h1 { text-align: center; }
    .shortcuts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    button.go span { display: none; }
    footer { gap: 8px 16px; }
  }
</style>
</head>
<body>
<div class="grid-bg"></div><div class="glow one"></div><div class="glow two"></div>
<main>
  <span class="eyebrow"><i></i>Private session · no history saved</span>
  <div class="brand-row">
    <svg viewBox="0 0 256 256" aria-label="Veilfinch">
      <defs>
        <linearGradient id="t" x1="24" y1="12" x2="232" y2="248" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#183327"/><stop offset=".55" stop-color="#0e1d17"/><stop offset="1" stop-color="#09120e"/></linearGradient>
        <linearGradient id="w" x1="104" y1="122" x2="172" y2="160" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e5fb84"/><stop offset="1" stop-color="#bfe24c"/></linearGradient>
        <linearGradient id="l" x1="46" y1="204" x2="114" y2="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6cb996"/><stop offset="1" stop-color="#9bdcb8"/></linearGradient>
      </defs>
      <rect width="256" height="256" rx="60" fill="url(#t)"/>
      <path d="M24 184C74 220 172 234 238 186" fill="none" stroke="#d7f36a" stroke-opacity=".22" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M104 160C88 174 68 193 43 205C48 185 62 165 84 147C93 149 100 154 104 160Z" fill="url(#l)"/>
      <path d="M113 174C98 186 83 199 67 211C73 196 86 180 102 166C106 168 110 171 113 174Z" fill="#eef7df" fill-opacity=".9"/>
      <path d="M99 136C99 105 124 82 156 82C187 82 202 107 198 140C193 175 165 195 133 190C112 186 99 165 99 136Z" fill="#f6f1e4"/>
      <circle cx="171" cy="95" r="28" fill="#f6f1e4"/>
      <path d="M106 128C126 114 156 119 175 139C156 156 128 164 104 152C99 144 100 135 106 128Z" fill="url(#w)"/>
      <path d="M111 143C129 143 148 139 165 135" fill="none" stroke="#0e1d17" stroke-opacity=".22" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M196 90L225 100L198 111C200 104 199 96 196 90Z" fill="#ffb067"/>
      <circle cx="181" cy="92" r="4.6" fill="#0b1511"/><circle cx="182.5" cy="90.5" r="1.3" fill="#f6f1e4"/>
    </svg>
    <h1>A clean start.<em>Nothing to remember.</em></h1>
  </div>
  <p class="lead">Search privately or type an address in the bar above. Veilfinch blocks trackers, strips tracking tags and keeps no history.</p>
  <form id="searchForm" autocomplete="off">
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>
    <input id="q" type="text" placeholder="Search privately with DuckDuckGo" aria-label="Search privately with DuckDuckGo" spellcheck="false">
    <button class="go" type="submit"><span>Search</span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
  </form>
  <p class="hint">Press Enter to search. Searches go to DuckDuckGo, never to us.</p>
  <div class="shortcuts">
    <a class="tile" href="https://www.wikipedia.org/"><span class="letter" style="background:#e7e3d8">W</span><span><b>Wikipedia</b><small>wikipedia.org</small></span></a>
    <a class="tile" href="https://news.ycombinator.com/"><span class="letter" style="background:#ffb067">Y</span><span><b>Hacker News</b><small>news.ycombinator.com</small></span></a>
    <a class="tile" href="https://duckduckgo.com/"><span class="letter" style="background:#9bdcb8">D</span><span><b>DuckDuckGo</b><small>duckduckgo.com</small></span></a>
    <a class="tile" href="https://github.com/"><span class="letter" style="background:#c9c3b4">G</span><span><b>GitHub</b><small>github.com</small></span></a>
  </div>
</main>
<footer>
  <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>Tracker shield on</span>
  <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12"/></svg>Tracking tags removed from links</span>
  <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>Session wipes on exit</span>
</footer>
<script>
  (function () {
    var form = document.getElementById('searchForm');
    var input = document.getElementById('q');
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var query = input.value.trim();
      if (!query) return;
      try {
        window.chrome.webview.postMessage(JSON.stringify({ type: 'search', query: query }));
      } catch (error) {
        input.value = '';
      }
    });
    if (input) input.focus();
  })();
</script>
</body>
</html>
""";
}
