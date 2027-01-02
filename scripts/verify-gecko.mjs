#!/usr/bin/env node
/**
 * Automated check for the Veilfinch 0.3 "Firefox engine" prototype.
 *
 * What it does
 *   1. Prepares a fresh profile by running the real launcher (Veilfinch.exe --prepare-only
 *      with VEILFINCH_PROFILE_DIR): policies.json, hidden headless primer -> bundled
 *      add-ons installed, theme copy, user.js with the start page as homepage.
 *   2. Starts the built engine (engine/veilfinch-engine.exe) through geckodriver.
 *   3. Checks: add-ons (and that all three are allowed in Private windows), start page,
 *      hardening prefs, normal-mode persistence (history, cookies, cache, search/form
 *      history, migration prefs), UA, password/autofill defaults, video codecs, real
 *      MP4 + WebM playback, YouTube best-effort, uBlock Origin blocking, links kept
 *      unchanged (ClearURLs is gone), saved-login storage + autofill, bookmarks, history and
 *      cookies KEPT after a clean shutdown and across a restart, a real Private window
 *      that leaves no cookie or history behind, Veilfinch branding in the engine UI
 *      strings (no "LibreWolf" in en-US Settings/error/about text), and the updater
 *      (--check-update / --apply-update via a local test server).
 *
 * Usage (from the veilfinch folder, after scripts/build-gecko.ps1 has run):
 *   node scripts/verify-gecko.mjs
 *
 * Environment overrides:
 *   VEILFINCH_VERIFY_RESTART_ONLY=1 runs only the isolated restart checks.
 *   VEILFINCH_VERIFY_MENU_ONLY=1 runs only the update menu checks.
 *   VEILFINCH_STAGE     folder that contains Veilfinch.exe + engine/ (default: %TEMP%\vf-gecko-build\Veilfinch)
 *   VEILFINCH_GECKODRIVER  path to geckodriver.exe (default: %TEMP%\vf-gecko-cache\geckodriver.exe)
 *   VEILFINCH_MEDIA_DIR media cache with flower.mp4 + flower.webm (default: %TEMP%\vf-gecko-cache)
 *
 * Needs internet access for: uBlock Origin check, example.com (including a Netflix-style
 * jbv link), YouTube, netflix.com/login (sign-in page third-party cookie check, best-effort),
 * and the
 * Widevine CDM download (Widevine is checked by direct launch, without WebDriver).
 * Only Node.js 22+ built-ins are used (node:sqlite, fetch, http).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const RESTART_ONLY = process.env.VEILFINCH_VERIFY_RESTART_ONLY === '1';
const MENU_ONLY = process.env.VEILFINCH_VERIFY_MENU_ONLY === '1';
const STAGE = process.env.VEILFINCH_STAGE || join(tmpdir(), 'vf-gecko-build', 'Veilfinch');
const ENGINE = join(STAGE, 'engine', 'veilfinch-engine.exe');
// Test isolation: fake app folders in temp must not write TaskBarIDs registry values.
// The real stage launcher runs with VEILFINCH_TASKBAR_REG=1 to test the real entry.
process.env.VEILFINCH_TASKBAR_REG = '0';
const GECKODRIVER = process.env.VEILFINCH_GECKODRIVER || join(tmpdir(), 'vf-gecko-cache', 'geckodriver.exe');
const MEDIA_DIR = process.env.VEILFINCH_MEDIA_DIR || join(tmpdir(), 'vf-gecko-cache');
const START_ID = 'veilfinch-start@veilfinch.local';
const UBLOCK_ID = 'uBlock0@raymondhill.net';
// ClearURLs was bundled up to 0.3.7 and is removed since 0.3.8 (its Netflix rule stripped
// the jbv, tctx and trackId parameters). The ID is used to check that it is absent.
const CLEARURLS_ID = '{74145f27-f039-47ce-a470-a662b129930a}';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

for (const [label, path] of [['launcher', join(STAGE, 'Veilfinch.exe')], ['engine', ENGINE], ['geckodriver', GECKODRIVER], ['flower.mp4', join(MEDIA_DIR, 'flower.mp4')], ['flower.webm', join(MEDIA_DIR, 'flower.webm')]]) {
  if (!existsSync(path)) {
    console.error(`Missing ${label}: ${path}`);
    console.error('Build first with scripts/build-gecko.ps1 (it caches the engine, geckodriver and the sample videos in %TEMP%\\vf-gecko-cache).');
    process.exit(2);
  }
}

const results = [];
const notes = [];
function check(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function note(name, detail = '') {
  notes.push({ name, detail });
  console.log(`INFO  ${name}${detail ? ` — ${detail}` : ''}`);
}

/* ------------------------------------------------------------------ */
/* Local test server: videos, login form, cookies, update manifests    */
/* ------------------------------------------------------------------ */
const updateManifests = {};
const updateDelay = {};
let updateZipPath = null;
let restartProbeVisits = 0;
let idcacScriptHits = 0;
let wvWaiters = [];
function waitForWidevineResult(timeoutMs) {
  return new Promise((resolve) => {
    const waiter = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      wvWaiters = wvWaiters.filter((w) => w !== waiter);
      resolve(null);
    }, timeoutMs);
    wvWaiters.push(waiter);
  });
}
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/updates/') && updateManifests[url.pathname]) {
    const send = () => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(updateManifests[url.pathname]);
    };
    if (updateDelay[url.pathname]) return setTimeout(send, updateDelay[url.pathname]);
    return send();
  }
  if (url.pathname === '/update.zip' && updateZipPath) {
    const zipBytes = readFileSync(updateZipPath);
    // Range support, like GitHub's download servers: lets the resume test continue a
    // half-finished pending.zip.part with a 206 answer.
    const range = req.headers.range && /bytes=(\d+)-/.exec(req.headers.range);
    if (range) {
      const start = Number(range[1]);
      if (start >= zipBytes.length) {
        res.writeHead(416, { 'Content-Range': `bytes */${zipBytes.length}` });
        return res.end();
      }
      res.writeHead(206, { 'Content-Type': 'application/zip', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${zipBytes.length - 1}/${zipBytes.length}`, 'Content-Length': zipBytes.length - start });
      return res.end(zipBytes.subarray(start));
    }
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Accept-Ranges': 'bytes', 'Content-Length': zipBytes.length });
    return res.end(zipBytes);
  }
  // Slow streaming download for the update progress test (about 2.5 s for the test zip).
  if (url.pathname === '/slow-update.zip' && updateZipPath) {
    const zipBytes = readFileSync(updateZipPath);
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zipBytes.length });
    let off = 0;
    let paused = false;
    const timer = setInterval(() => {
      if (off >= zipBytes.length) {
        clearInterval(timer);
        res.end();
        return;
      }
      if (paused) return;
      const chunk = zipBytes.subarray(off, Math.min(off + 8192, zipBytes.length));
      off += chunk.length;
      if (!res.write(chunk)) {
        paused = true;
        res.once('drain', () => {
          paused = false;
        });
      }
    }, 45);
    req.on('close', () => clearInterval(timer));
    return;
  }
  // 0.3.7: redirects to a plain-http host must be refused before that host is contacted.
  if (url.pathname === '/redirect.zip') {
    res.writeHead(302, { Location: 'http://example.com/update.zip' });
    return res.end();
  }
  if (url.pathname === '/updates/redirect-manifest.json') {
    res.writeHead(302, { Location: 'http://example.com/update-manifest.json' });
    return res.end();
  }
  const html = (body, headers = {}) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Veilfinch test</title></head><body>${body}</body></html>`);
  };
  if (url.pathname === '/restart-probe') {
    restartProbeVisits++;
    return html('<h1>Restart test page</h1>');
  }
  if (url.pathname === '/') return html('<h1>Veilfinch local test page</h1><p id="hello">ready</p>');
  if (url.pathname === '/cookie/onetrust/vf-test.js') {
    idcacScriptHits++;
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('window.__vfIdcacScriptLoaded = true;');
  }
  if (url.pathname === '/idcac-test') {
    return html('<h1>Cookie extension test</h1><script src="/cookie/onetrust/vf-test.js"></script><p id="done">page ready</p>');
  }
  if (url.pathname === '/whoami') {
    // Shows the Cookie header the browser sent, so the check can prove that the
    // HttpOnly login cookie is still stored and sent to the site after a restart.
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(`<!doctype html><html><head><meta charset="utf-8"><title>whoami</title></head><body><pre id="cookie">${String(req.headers.cookie || '')}</pre></body></html>`);
  }
  if (url.pathname === '/gpc') {
    // Returns the Sec-GPC header the browser sent, so the checks can prove that
    // Private windows send it and normal windows do not (Firefox 162 behaviour).
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(String(req.headers['sec-gpc'] || ''));
  }
  if (url.pathname === '/login') {
    return html(
      '<h1>Sign in</h1><form action="/login" method="post"><label>User <input id="user" name="user" type="text" autocomplete="username"></label>' +
        '<label>Password <input id="pass" name="pass" type="password" autocomplete="current-password"></label><button type="submit">Sign in</button></form>'
    );
  }
  if (url.pathname === '/setcookie') {
    return html(
      '<p id="cookie">cookie set</p><script>document.cookie = "vf_js_cookie=persistjs; Max-Age=86400; Path=/"; localStorage.setItem("vf_login", "keep");</script>',
      { 'Set-Cookie': 'vf_cookie=persist1; Max-Age=86400; Path=/; HttpOnly' }
    );
  }
  if (url.pathname === '/netflix-seed') {
    // Reached through the local HTTP proxy as http://netflix.com/netflix-seed, so
    // the synthetic cookie, localStorage item and IndexedDB entry belong to the
    // real netflix.com origin without contacting Netflix or using an account.
    return html(
      '<p id="seed">seeded</p><script>document.cookie = "vf_netflix_js=seedjs; Max-Age=86400; Path=/"; localStorage.setItem("vf_netflix_seed", "seed-ls");' +
        '(function () { var req = indexedDB.open("vf-netflix-seed", 1); req.onupgradeneeded = function () { req.result.createObjectStore("items"); }; req.onsuccess = function () { var db = req.result; var tx = db.transaction("items", "readwrite"); tx.objectStore("items").put("seed-idb", "key1"); tx.oncomplete = function () { db.close(); window.__vfNetflixSeeded = true; }; tx.onerror = function () { window.__vfNetflixSeedError = String(tx.error); }; }; req.onerror = function () { window.__vfNetflixSeedError = String(req.error); }; })();</script>',
      { 'Set-Cookie': 'vf_netflix_cookie=seed1; Max-Age=86400; Path=/; HttpOnly' }
    );
  }
  if (url.pathname === '/netflix-whoami') {
    return html('<p>who</p><pre id="cookie">' + String(req.headers.cookie || '') + '</pre>');
  }
  if (url.pathname === '/generic-probe') {
    return html('<p id="generic-probe">generic extension probe page</p>');
  }
  if (url.pathname === '/flower.mp4' || url.pathname === '/flower.webm') {
    const file = join(MEDIA_DIR, url.pathname.slice(1));
    const type = url.pathname.endsWith('.mp4') ? 'video/mp4' : 'video/webm';
    const size = statSync(file).size;
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      return res.end(readFileSync(file).subarray(start, end + 1));
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    return res.end(readFileSync(file));
  }
  if (url.pathname === '/widevine-probe') {
    return html(
      '<p id="wv">probing Widevine</p><script>(async () => {' +
        'const started = performance.now(); const out = { status: "error" };' +
        'try {' +
        '  const access = await navigator.requestMediaKeySystemAccess("com.widevine.alpha", [{ initDataTypes: ["cenc"], videoCapabilities: [{ contentType: \'video/mp4; codecs="avc1.42E01E"\' }], audioCapabilities: [{ contentType: "audio/mp4; codecs=mp4a.40.2" }] }]);' +
        '  const keys = await access.createMediaKeys();' +
        '  out.status = "granted"; out.hasKeys = keys ? "1" : "0";' +
        '} catch (e) { out.error = String((e && e.message) || e).slice(0, 200); }' +
        'out.ms = String(Math.round(performance.now() - started));' +
        'try { await fetch("/widevine-result?" + new URLSearchParams(out).toString()); } catch (e) {}' +
        '})();</script>'
    );
  }
  if (url.pathname === '/widevine-result') {
    const result = Object.fromEntries(url.searchParams);
    const waiters = wvWaiters;
    wvWaiters = [];
    for (const waiter of waiters) waiter(result);
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    return res.end();
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* ------------------------------------------------------------------ */
/* Fresh profile, primed the same way the Veilfinch launcher does it   */
/* ------------------------------------------------------------------ */
const profileDir = mkdtempSync(join(tmpdir(), 'vf-verify-profile-'));
let geckodriver = null;
let updateWork = null;
let geckodriverPort = 0;
let sessionId = null;

function readPrefs() {
  try {
    return readFileSync(join(profileDir, 'prefs.js'), 'utf8');
  } catch {
    return '';
  }
}

const LAUNCHER = join(STAGE, 'Veilfinch.exe');

/** Runs the real launcher with --prepare-only against the temp profile (no window opens). */
function runLauncherPrepare() {
  const started = Date.now();
  const run = spawnSync(LAUNCHER, ['--prepare-only'], {
    timeout: 60000,
    windowsHide: true,
    env: { ...process.env, VEILFINCH_PROFILE_DIR: profileDir, VEILFINCH_TASKBAR_REG: '1' },
  });
  return { status: run.status, ms: Date.now() - started };
}

async function primeProfile() {
  // First start: launcher writes policies.json, runs the hidden headless primer, copies
  // the theme and writes user.js.
  const first = runLauncherPrepare();
  const prefs = readPrefs();
  const uuidMatch = /veilfinch-start@veilfinch\.local\\":\\"([0-9a-fA-F-]{36})/.exec(prefs);
  const uuid = uuidMatch ? uuidMatch[1] : null;
  const homepage = uuid ? `moz-extension://${uuid}/start.html` : 'about:newtab';
  // A primer engine process can still be exiting when the first --prepare-only returns.
  // The second launcher then waits for that process to settle (up to 12 s + 10 s), which
  // is unrelated to priming. Detect a skipped primer by an unchanged prefs.js (content
  // and modification time), and allow the settle wait in the time limit.
  const prefsPath = join(profileDir, 'prefs.js');
  const prefsBeforeSecond = readPrefs();
  const prefsMtimeBeforeSecond = existsSync(prefsPath) ? statSync(prefsPath).mtimeMs : 0;
  // Second start: must skip the primer (profile already prepared).
  const second = runLauncherPrepare();
  const prefs2 = readPrefs();
  const prefsMtimeAfterSecond = existsSync(prefsPath) ? statSync(prefsPath).mtimeMs : 0;
  const uuid2Match = /veilfinch-start@veilfinch\.local\\":\\"([0-9a-fA-F-]{36})/.exec(prefs2);
  const uuid2 = uuid2Match ? uuid2Match[1] : null;
  return {
    status: first.status,
    uuid,
    homePage: homepage,
    secondStatus: second.status,
    secondMs: second.ms,
    secondSameUuid: uuid2 === uuid,
    secondPrefsUnchanged: prefs2 === prefsBeforeSecond && prefsMtimeAfterSecond === prefsMtimeBeforeSecond,
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createNetServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startGeckodriver() {
  geckodriverPort = await freePort();
  // The test needs privileged (chrome) context to read add-on and prefs state.
  geckodriver = spawn(GECKODRIVER, ['--port', String(geckodriverPort), '--log', 'error'], {
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${geckodriverPort}/status`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('geckodriver did not start');
}

async function wd(method, path, body) {
  const res = await fetch(`http://127.0.0.1:${geckodriverPort}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Bad WebDriver response (${res.status}): ${text.slice(0, 300)}`);
  }
  if (json.value && json.value.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}

async function startSession() {
  const value = await wd('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        browserName: 'firefox',
        'moz:firefoxOptions': {
          binary: ENGINE,
          args: ['-headless', '-profile', profileDir],
          prefs: {
            'media.autoplay.default': 0,
            'media.autoplay.blocking_policy': 0,
          },
        },
      },
    },
  });
  sessionId = value.sessionId;
}

async function endSession() {
  if (!sessionId) return;
  try {
    await wd('DELETE', `/session/${sessionId}`);
  } catch {
    // browser may already be gone
  }
  sessionId = null;
  await sleep(700);
}

async function setContext(context) {
  await wd('POST', `/session/${sessionId}/moz/context`, { context });
}

/** Runs an async body in the current context; `__a` holds extra args. */
async function asyncEval(body, args = []) {
  const script =
    'const __cb = arguments[arguments.length - 1]; const __a = Array.prototype.slice.call(arguments, 0, arguments.length - 1); ' +
    `(async () => { ${body} })().then((v) => __cb({ ok: true, v: v === undefined ? null : v }), (e) => __cb({ ok: false, e: String((e && e.stack) || e) }));`;
  const res = await wd('POST', `/session/${sessionId}/execute/async`, { script, args });
  if (!res.ok) throw new Error(res.e);
  return res.v;
}

async function chromeEval(body, args = []) {
  await setContext('chrome');
  try {
    return await asyncEval(body, args);
  } finally {
    await setContext('content');
  }
}

async function goto(url, waitMs = 600) {
  await wd('POST', `/session/${sessionId}/url`, { url });
  await sleep(waitMs);
}

async function currentUrl() {
  return wd('GET', `/session/${sessionId}/url`);
}

function queryDb(dbFile, sql, params = []) {
  const db = new DatabaseSync(join(profileDir, dbFile), { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

/**
 * Last setting for a pref in the engine's config layer (veilfinch-base.cfg + veilfinch.cfg).
 * Later lines win. WebDriver overrides some defaults while a test session runs, so the
 * password/DRM/new-tab defaults are checked here, in the shipped config itself.
 */
function cfgLastSetting(cfgText, pref) {
  const escaped = pref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(defaultPref|pref|lockPref)\\(\"${escaped}\",\\s*([^)]+?)\\);`, 'g');
  let last = null;
  let m;
  while ((m = re.exec(cfgText))) last = { kind: m[1], value: m[2].trim() };
  return last;
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */
let exitCode = 1;
try {
  console.log('Veilfinch engine check');
  console.log(`engine: ${ENGINE}`);
  console.log(`profile: ${profileDir}\n`);

  if (!RESTART_ONLY) {
  /* 1. First-run setup through the real launcher (Veilfinch.exe --prepare-only) */
  const prime = await primeProfile();
  check('Launcher first-run setup exits cleanly', prime.status === 0, `exit ${prime.status}`);
  check('Second launch skips the hidden primer (idempotent)', prime.secondStatus === 0 && prime.secondSameUuid === true && prime.secondPrefsUnchanged === true && prime.secondMs < 30000, `${prime.secondMs} ms, same UUID=${prime.secondSameUuid}, prefs.js unchanged=${prime.secondPrefsUnchanged}`);
  {
    const engineDirKey = join(STAGE, 'engine');
    const q1 = spawnSync('reg', ['query', 'HKCU\\Software\\Mozilla\\Veilfinch\\TaskBarIDs', '/v', engineDirKey], { encoding: 'utf8', windowsHide: true });
    const q2 = spawnSync('reg', ['query', 'HKCU\\Software\\Mozilla\\Firefox\\TaskBarIDs', '/v', engineDirKey], { encoding: 'utf8', windowsHide: true });
    check(
      'Taskbar jump list: launcher wrote Veilfinch.Browser under Software\\Mozilla\\{Veilfinch,Firefox}\\TaskBarIDs for the engine folder',
      q1.status === 0 && /Veilfinch\.Browser/.test(q1.stdout || '') && q2.status === 0 && /Veilfinch\.Browser/.test(q2.stdout || ''),
      `Veilfinch=${q1.status === 0 ? 'ok' : 'missing'}, Firefox=${q2.status === 0 ? 'ok' : 'missing'}`
    );
  }
  const userJs = existsSync(join(profileDir, 'user.js')) ? readFileSync(join(profileDir, 'user.js'), 'utf8') : '';
  check('Launcher wrote user.js with the start page as homepage', userJs.includes(`user_pref("browser.startup.homepage", "${prime.homePage}");`) && /user_pref\("browser\.newtab\.preload", false\);/.test(userJs), '');
  check('user.js keeps normal-window data and sets the standard Firefox user agent', /user_pref\("privacy\.sanitize\.sanitizeOnShutdown", false\);/.test(userJs) && /user_pref\("privacy\.clearOnShutdown_v2\.cookiesAndStorage", false\);/.test(userJs) && /user_pref\("network\.cookie\.lifetimePolicy", 0\);/.test(userJs) && /user_pref\("general\.useragent\.override", "Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64; rv:153\.0\) Gecko\/20100101 Firefox\/153\.0"\);/.test(userJs) && !/Veilfinch\//.test(userJs), (userJs.match(/general\.useragent\.override[^\n]*/) || ['missing'])[0]);
  let addonsOnDisk = [];
  try {
    addonsOnDisk = JSON.parse(readFileSync(join(profileDir, 'extensions.json'), 'utf8')).addons || [];
  } catch {
    addonsOnDisk = [];
  }
  const diskState = Object.fromEntries(addonsOnDisk.filter((a) => [START_ID, UBLOCK_ID].includes(a.id)).map((a) => [a.id, a.active]));
  check('Bundled add-ons installed on first run', diskState[START_ID] === true && diskState[UBLOCK_ID] === true, JSON.stringify(diskState));
  check('Start page UUID found for homepage', Boolean(prime.uuid), prime.homePage);
  check('Primer wrote progress marker', /veilfinch\.prime\.last", "quit: ready"/.test(readPrefs()), '');

  /* 2. Start the engine under WebDriver with this profile */
  // 0.4.12 regression check: the real launcher must open a profile last used by
  // Firefox 162.0.1 (Veilfinch 0.4.10) with the ESR 153 engine. 0.4.11 showed the
  // "Using an older version of Firefox" warning and offered only a new profile.
  {
    const dgProfile = mkdtempSync(join(tmpdir(), 'vf-verify-downgrade-'));
    try {
      spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: dgProfile } });
      const dgCompat = join(dgProfile, 'compatibility.ini');
      const dgOld = [
        '[Compatibility]',
        'LastVersion=162.0.1_20261215210712/20261215210712',
        'LastOSABI=WINNT_x86_64-msvc',
        `LastPlatformDir=${join(STAGE, 'engine')}`,
        `LastAppDir=${join(STAGE, 'engine', 'browser')}`,
        '',
      ].join('\r\n');
      writeFileSync(dgCompat, dgOld, 'utf8');
      const dgChild = spawn(LAUNCHER, ['-headless'], {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, VEILFINCH_PROFILE_DIR: dgProfile, VEILFINCH_NO_TRAY: '1', VEILFINCH_NO_UPDATE_CHECK: '1' },
      });
      let dgAfter = '';
      for (let i = 0; i < 120; i++) {
        await sleep(250);
        dgAfter = existsSync(dgCompat) ? readFileSync(dgCompat, 'utf8') : '';
        if (/^LastVersion=153\.9\.0_/m.test(dgAfter)) break;
      }
      check(
        'Launcher opens a profile last used by Firefox 162.0.1 with -allow-downgrade (compatibility.ini updated to 153.9.0; no new-profile prompt)',
        /^LastVersion=153\.9\.0_/m.test(dgAfter),
        (dgAfter.match(/^LastVersion=.*$/m) || ['compatibility.ini missing'])[0]
      );
      try { dgChild.kill(); } catch {}
      const appPrefix = join(STAGE, 'engine').replace(/'/g, "''");
      spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${appPrefix}', [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true, stdio: 'ignore' });
      await sleep(700);
    } finally {
      try { rmSync(dgProfile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }); } catch {}
    }
  }
  await startGeckodriver();
  await startSession();
  await setContext('content');

  let addons = null;
  if (!MENU_ONLY) {
  /* 3. Add-ons via AddonManager, start page override */
  // Extension startup is asynchronous. Wait until the bundled add-ons are active and
  // the start-page override is registered before checking them (on a cold first start
  // this can take a few seconds; navigating to the override earlier can hang WebDriver).
  let addonsReady = false;
  let addonsWaitMs = 0;
  for (let attempt = 0; attempt < 60; attempt++) {
    addons = await chromeEval(
      `const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
       const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
       const ids = __a[0]; const out = {};
       for (const id of ids) { const a = await AddonManager.getAddonByID(id); out[id] = a ? { active: a.isActive, signedState: a.signedState, version: a.version, name: a.name } : null; }
       return { addons: out, newTabUrl: AboutNewTab.newTabURL };`,
      [[START_ID, UBLOCK_ID]]
    );
    const state = addons.addons || {};
    if (state[START_ID] && state[START_ID].active && state[UBLOCK_ID] && state[UBLOCK_ID].active && /^moz-extension:\/\/.+\/start\.html$/.test(addons.newTabUrl || '')) {
      addonsReady = true;
      break;
    }
    addonsWaitMs += 500;
    await sleep(500);
  }
  addons = addons && addons.addons ? addons.addons : {};
  if (!addonsReady) note('Add-on startup wait', `still starting after ${addonsWaitMs} ms`);
  check('uBlock Origin is active (signed)', addons[UBLOCK_ID] && addons[UBLOCK_ID].active && addons[UBLOCK_ID].signedState === 2, addons[UBLOCK_ID] && `v${addons[UBLOCK_ID].version}, signedState ${addons[UBLOCK_ID].signedState}`);
  const bundledPolicy = readFileSync(join(STAGE, 'engine', 'distribution', 'policies.json'), 'utf8');
  const clearurlsXpi = existsSync(join(STAGE, 'engine', 'distribution', 'veilfinch', 'extensions', 'clearurls.xpi'));
  check(
    'ClearURLs is not bundled: no add-on, no XPI file and no policy entry (it stripped Netflix jbv/tctx/trackId)',
    !addons[CLEARURLS_ID] && !clearurlsXpi && !bundledPolicy.includes('74145f27') && !bundledPolicy.includes('clearurls'),
    `installed=${Boolean(addons[CLEARURLS_ID])}, xpi=${clearurlsXpi}, policy=${bundledPolicy.includes('74145f27')}`
  );
  let netflixManagedPolicy = false;
  try {
    const pol = JSON.parse(bundledPolicy);
    const ext = pol.policies && pol.policies['3rdparty'] && pol.policies['3rdparty'].Extensions && pol.policies['3rdparty'].Extensions[UBLOCK_ID];
    const directives = ext && ext.toAdd && ext.toAdd.trustedSiteDirectives;
    netflixManagedPolicy = Array.isArray(directives) && directives.includes('netflix.com');
  } catch {
    netflixManagedPolicy = false;
  }
  check(
    'Netflix fix: policies.json gives uBlock Origin the netflix.com trustedSiteDirectives managed setting',
    netflixManagedPolicy,
    netflixManagedPolicy ? 'policies.3rdparty.Extensions[uBlock0@raymondhill.net].toAdd.trustedSiteDirectives includes netflix.com' : 'missing from built policies.json'
  );
  check('Veilfinch Start is active', addons[START_ID] && addons[START_ID].active, addons[START_ID] && `v${addons[START_ID].version}`);

  const privatePolicy = await chromeEval(
    `let WP = typeof WebExtensionPolicy !== "undefined" ? WebExtensionPolicy : null;
     if (!WP) { const mod = ChromeUtils.importESModule("resource://gre/modules/Extension.sys.mjs"); WP = mod.WebExtensionPolicy || mod.default; }
     const ids = __a[0]; const out = {};
     for (const id of ids) { const p = WP.getByID(id); out[id] = p ? { allowed: p.privateBrowsingAllowed, policySetting: Services.policies.getExtensionSettings(id) ? Services.policies.getExtensionSettings(id).private_browsing : null } : null; }
     return { addons: out, permanentPrivate: PrivateBrowsingUtils.permanentPrivateBrowsing, autostart: Services.prefs.getBoolPref("browser.privatebrowsing.autostart") };`,
    [[START_ID, UBLOCK_ID]]
  );
  const pp = privatePolicy.addons || {};
  check(
    'uBlock Origin and Veilfinch Start are allowed in Private windows',
    pp[UBLOCK_ID] && pp[UBLOCK_ID].allowed === true && pp[START_ID] && pp[START_ID].allowed === true,
    `uBlock=${pp[UBLOCK_ID] && pp[UBLOCK_ID].allowed}, Start=${pp[START_ID] && pp[START_ID].allowed}`
  );
  check('Browser starts in a normal window (not permanent private mode)', privatePolicy.permanentPrivate === false && privatePolicy.autostart === false, `permanentPrivate=${privatePolicy.permanentPrivate}, autostart=${privatePolicy.autostart}`);

  // Branding: no LibreWolf or Firefox names in the engine's en-US UI strings, brand
  // art, About dialog, AppConstants, application.ini and taskbar
  // tiles. Scanned by scripts/gecko_tools.py brand-scan (browser + toolkit omni.ja).
  const brandRun = spawnSync('python', [join(HERE, 'gecko_tools.py'), 'brand-scan', join(STAGE, 'engine')], { encoding: 'utf8' });
  let brand = null;
  try {
    brand = JSON.parse((brandRun.stdout || '').trim());
  } catch {
    brand = null;
  }
  const brandMissingAssets = brand ? Object.entries(brand.assets).filter(([, ok]) => !ok).map(([k]) => k) : ['scan failed'];
  check(
    'Engine UI text says Veilfinch: no LibreWolf or Firefox names left in en-US browser + toolkit strings',
    Boolean(brand) && brand.librewolf_ui.length === 0 && brand.firefox_ui.length === 0,
    brand ? `LibreWolf hits: ${brand.librewolf_ui.length}, Firefox hits: ${brand.firefox_ui.length}${brand.librewolf_ui.length + brand.firefox_ui.length ? ' (' + [...brand.librewolf_ui, ...brand.firefox_ui].slice(0, 6).join(', ') + ')' : ''}` : `scan error: ${(brandRun.stderr || '').slice(0, 200)}`
  );
  check(
    'Brand art is Veilfinch: logo, wordmark, private-window pictures and app icons',
    Boolean(brand) && brandMissingAssets.length === 0,
    brand ? `${Object.keys(brand.assets).length - brandMissingAssets.length}/${Object.keys(brand.assets).length} brand files carry the Veilfinch art${brandMissingAssets.length ? '; missing: ' + brandMissingAssets.slice(0, 6).join(', ') : ''}` : 'scan failed'
  );
  check(
    'App identity is Veilfinch: AppConstants, About dialog link, brand.ftl short names, feature labels and theme CSS',
    Boolean(brand) && brand.app_constants && brand.about_dialog && brand.about_page && brand.theme_css && brand.brand_ftl_ok && brand.brandings_ok,
    brand ? `appConstants=${brand.app_constants}, aboutDialog=${brand.about_dialog}, aboutPage=${brand.about_page}, themeCss=${brand.theme_css}, brandFtl=${brand.brand_ftl_ok}, brandings=${brand.brandings_ok}` : 'scan failed'
  );
  check(
    'Private window chrome and about:privatebrowsing page use Veilfinch green colours, not Firefox purple',
    Boolean(brand) && brand.private_css_ok === true,
    brand ? `privateCss=${brand.private_css_ok}` : 'scan failed'
  );
  check(
    'Private browsing indicator and about:addons private badge show the Veilfinch bird, not the purple Firefox mask',
    Boolean(brand) && brand.private_indicator_ok === true,
    brand ? `privateIndicator=${brand.private_indicator_ok}` : 'scan failed'
  );
  check(
    'Address bar and its buttons use the Veilfinch theme colours in normal, focused and open states (new Firefox 153 selectors and tokens)',
    Boolean(brand) && brand.urlbar_theme_ok === true,
    brand ? `urlbarTheme=${brand.urlbar_theme_ok}` : 'scan failed'
  );
  check(
    'Window icon helper is injected in browser.xhtml and sets the Veilfinch icon with nsIWindowsUIUtils.setWindowIcon',
    Boolean(brand) && brand.window_icon === true && existsSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-brand.js')),
    brand ? `windowIcon=${brand.window_icon}` : 'scan failed'
  );
  const launcherSource = readFileSync(join(ROOT, 'gecko', 'launcher', 'VeilfinchLauncher.cs'), 'utf8');
  check(
    'Launcher keeps the Veilfinch taskbar identity on its process and every engine window (AppUserModelID, relaunch name/command/icon, bird icon)',
    /SetCurrentProcessExplicitAppUserModelID/.test(launcherSource) && /VeilfinchWindowBranding\.Start/.test(launcherSource) && /SHGetPropertyStoreForWindow/.test(launcherSource) && /WM_SETICON/.test(launcherSource) && /SetString\(store, 4, "Veilfinch"\)/.test(launcherSource),
    'process AUMID + window property/icon watcher in launcher'
  );
  check(
    'Launcher writes the taskbar jump-list id Veilfinch.Browser for the engine folder under Software\\Mozilla\\{Veilfinch,Firefox}\\TaskBarIDs',
    /RegisterTaskbarIdentity/.test(launcherSource) && /TaskBarIDs/.test(launcherSource) && /"Veilfinch", "Firefox"/.test(launcherSource) && /VeilfinchWindowBranding\.AppId/.test(launcherSource),
    ''
  );
  check(
    'Launcher runs the branded engine copy veilfinch-engine.exe and falls back to firefox.exe',
    /Path\.Combine\(engineDir, "veilfinch-engine\.exe"\)/.test(launcherSource) && /if \(!File\.Exists\(engineExe\)\) engineExe = Path\.Combine\(engineDir, "firefox\.exe"\)/.test(launcherSource),
    ''
  );
  check(
    'Launcher and installer reject Windows path tricks in zip entries (trailing dots/spaces, reserved device names) and unpack files one by one (0.4.20)',
    /ReservedDeviceNames/.test(launcherSource) && /TrimEnd\(' ', '\.'\)/.test(launcherSource) && /entry\.ExtractToFile\(full, true\)/.test(launcherSource) && !/ZipFile\.ExtractToDirectory/.test(launcherSource) &&
      /ReservedDeviceNames/.test(readFileSync(join(ROOT, 'gecko', 'installer', 'VeilfinchSetup.cs'), 'utf8')) && /TrimEnd\(' ', '\.'\)/.test(readFileSync(join(ROOT, 'gecko', 'installer', 'VeilfinchSetup.cs'), 'utf8')),
    ''
  );
  check(
    'In-browser update UI is built into the engine: Help/app-menu item, app-menu banner, update dialog and Settings group',
    Boolean(brand) && brand.update_ui === true,
    brand ? `updateUi=${brand.update_ui}` : 'scan failed'
  );
  const updDialogXhtml = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-updates.xhtml'), 'utf8');
  const updDialogCss = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-updates.css'), 'utf8');
  const updLibText = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-update-lib.js'), 'utf8');
  check(
    'Update window shows the Veilfinch bird in its corner and in the taskbar (brandWindow: setGroupIdForWindow + setWindowIcon; icon128 image in .vf-upd-mark)',
    Boolean(brand) && brand.update_ui === true && /function applyWindowBrand/.test(updLibText) && /setGroupIdForWindow\(win, "Veilfinch\.Browser"\)/.test(updLibText) && /setWindowIcon\(win, icons\[0\], icons\[1\]\)/.test(updLibText) && /icon128\.png/.test(updLibText) && /<div class="vf-upd-mark"[^>]*>\s*<img src="chrome:\/\/branding\/content\/icon128\.png"/.test(updDialogXhtml) && /\.vf-upd-mark img\s*\{[^}]*object-fit: contain/.test(updDialogCss),
    ''
  );
  check(
    'Taskbar jump-list items start Veilfinch.exe so they use the same profile, and New tab / New private window open about:newtab (Veilfinch start page with bookmarks and quick links)',
    Boolean(brand) && brand.jump_list === true,
    brand ? `jumpListUsesLauncherAndStartPage=${brand.jump_list}` : 'scan failed'
  );
  // 0.4.11: every app update changes the version of the bundled start extension, so Firefox
  // upgrades it at startup. The old version's page-shutdown removed the extension's tab;
  // when that was the only tab, the window and the browser closed (Restart to update).
  // 0.4.9 kept and reloaded the tab, but that left a tab with no page (the start page never
  // loaded). 0.4.11 waits for the new extension version, opens the page in a fresh tab and
  // closes the dead tab.
  check(
    'Restart to update: after the bundled extension is upgraded at startup the engine opens a fresh start-page tab (ext-browser.js page-shutdown keeps the window and replaces the dead tab)',
    Boolean(brand) && brand.last_tab_guard === true,
    brand ? `lastTabGuard=${brand.last_tab_guard}` : 'scan failed'
  );
  // 0.4.8: the engine's own default profile store (%APPDATA%\\veilfinch) is pointed at
  // the launcher's profile, so a start of firefox.exe without -profile (for
  // example an old taskbar jump-list entry) opens the real profile, not an empty one.
  try {
    const syncRoot = mkdtempSync(join(tmpdir(), 'vf-verify-sync-'));
    const syncRoaming = join(syncRoot, 'roaming');
    const syncProfile = join(syncRoot, 'profile');
    mkdirSync(join(syncRoaming, 'veilfinch'), { recursive: true });
    mkdirSync(syncProfile, { recursive: true });
    writeFileSync(join(syncRoaming, 'veilfinch', 'installs.ini'), '[51087C0D0FA50C6C]\nDefault=Profiles/old.default-release\nLocked=1\n');
    const syncRun = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 90000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: syncProfile, VEILFINCH_ROAMING_ROOT: syncRoaming } });
    const profIni = existsSync(join(syncRoaming, 'veilfinch', 'profiles.ini')) ? readFileSync(join(syncRoaming, 'veilfinch', 'profiles.ini'), 'utf8') : '';
    const instIni = existsSync(join(syncRoaming, 'veilfinch', 'installs.ini')) ? readFileSync(join(syncRoaming, 'veilfinch', 'installs.ini'), 'utf8') : '';
    const wantPath = resolve(syncProfile);
    const ok = syncRun.status === 0 && profIni.includes('IsRelative=0') && profIni.includes('Path=' + wantPath) && profIni.includes('[Install51087C0D0FA50C6C]') && instIni.includes('[51087C0D0FA50C6C]') && instIni.includes('Default=' + wantPath) && !profIni.includes('old.default-release') && !instIni.includes('old.default-release');
    check('Engine default profile store (%APPDATA%\\veilfinch) points at the real profile; existing install hash is kept', ok, `exit=${syncRun.status}, profiles.ini=${profIni ? 'written' : 'missing'}, installs.ini=${instIni ? 'written' : 'missing'}, profile=${wantPath}`);
    rmSync(syncRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
  } catch (error) {
    check('Engine default profile store (%APPDATA%\\veilfinch) points at the real profile; existing install hash is kept', false, String((error && error.message) || error).slice(0, 300));
  }
  const resetJsPath = join(ROOT, 'gecko', 'extension', 'netflix-reset.js');
  const resetJs = existsSync(resetJsPath) ? readFileSync(resetJsPath, 'utf8') : '';
  const extManifestEarly = JSON.parse(readFileSync(join(ROOT, 'gecko', 'extension', 'manifest.json'), 'utf8'));
  const startExtText = ['start.js', 'popup.js', 'start.html', 'manifest.json', 'netflix-reset.js'].map((f) => { try { return readFileSync(join(ROOT, 'gecko', 'extension', f), 'utf8'); } catch { return ''; } }).join('\n');
  check(
    'Netflix data reset is one-time only: background script exists, mark is the fixed Q7111 (never the app version), no old version-keyed cleanup flag',
    Array.isArray(extManifestEarly.background && extManifestEarly.background.scripts) && extManifestEarly.background.scripts.includes('netflix-reset.js') && /var MARK = 'Q7111'/.test(resetJs) && /veilfinch\.start\.netflixDataReset/.test(resetJs) && !/netflixRefresh/.test(startExtText) && !/0\.4\.\d/.test(resetJs),
    `background=${JSON.stringify(extManifestEarly.background || null)}, file=${existsSync(resetJsPath)}, fixedMark=${/var MARK = 'Q7111'/.test(resetJs)}, versionKeyed=${/0\.4\.\d/.test(resetJs)}`
  );
  const startJsPath = join(ROOT, 'gecko', 'extension', 'start.js');
  const startJs = existsSync(startJsPath) ? readFileSync(startJsPath, 'utf8') : '';
  check(
    'Start page welcome flag reads local storage first and stays hidden when both profile storage methods fail',
    /localReadFailed && storageReadFailed/.test(startJs) && /function loadFlag[\s\S]{0,900}var local = localGet\(key\);/.test(startJs) && /function saveFlag[\s\S]{0,600}localSet\(key, value\);/.test(startJs),
    ''
  );
  const prefsUpdatesSrc = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-prefs-updates.mjs'), 'utf8');
  check(
    'Settings update card module does not import Services.sys.mjs (not present in this engine; Services is a chrome global)',
    !/Services\.sys\.mjs/.test(prefsUpdatesSrc) && /MozLitElement/.test(prefsUpdatesSrc),
    ''
  );
  const openJs = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-open.js'), 'utf8');
  const startMarkupCheck = readFileSync(join(ROOT, 'gecko', 'extension', 'start.html'), 'utf8');
  const startStyleCheck = readFileSync(join(ROOT, 'gecko', 'extension', 'start.css'), 'utf8');
  check(
    'Start page Settings links use the browser helper: go.html + veilfinch-open.js in the engine (Firefox blocks about: URLs from extensions)',
    Boolean(brand) && brand.open_ui === true && existsSync(join(ROOT, 'gecko', 'extension', 'go.html')) && /go\.html/.test(startJs) && /#open=/.test(startJs) && /openSettings/.test(startJs) && !/about:preferences/.test(startJs),
    brand ? `openUi=${brand.open_ui}, goHtml=${existsSync(join(ROOT, 'gecko', 'extension', 'go.html'))}, startJsUsesHelper=${/go\.html/.test(startJs)}` : 'scan failed'
  );
  check(
    'Start page Manage bookmarks calls the helper (not about:bookmarks) and the helper opens the Library window with PlacesCommandHook.showPlacesOrganizer',
    /openStartHelper\('bookmarks'/.test(startJs) && !/about:bookmarks/.test(startJs + openJs) && /HELPER = .*bookmarks/.test(openJs) && /showPlacesOrganizer\("AllBookmarks"\)/.test(openJs),
    ''
  );
  check(
    'Start page helper accepts only the bundled start page UUID: another add-on go.html page is ignored (0.4.20)',
    /BUNDLED_START_ID = "veilfinch-start@veilfinch\.local"/.test(openJs) && /extensions\.webextensions\.uuids/.test(openJs) && /m\[1\]\.toLowerCase\(\) !== expected/.test(openJs) && /if \(!expected \|\|/.test(openJs),
    ''
  );
  const policyTextCheck = readFileSync(join(ROOT, 'gecko', 'overlay', 'policies.template.json'), 'utf8');
  check(
    'Start page 0.4.19: optional free VPN card links to the hide.me Firefox add-on, has setup steps (Private windows + WebRTC) and Open Add-ons, and a Customize switch; no VPN add-on is bundled',
    /id="vpn"/.test(startMarkupCheck) && /id="vpn-title"/.test(startMarkupCheck) && /Optional free VPN/.test(startMarkupCheck) && /addons\.mozilla\.org\/en-US\/firefox\/addon\/hide-me-vpn-free-proxy/.test(startMarkupCheck) && /id="vpn-setup-btn"/.test(startMarkupCheck) && /id="vpn-setup"/.test(startMarkupCheck) && /Run in Private Windows/.test(startMarkupCheck) && /WebRTC protection/.test(startMarkupCheck) && /id="vpn-addons"/.test(startMarkupCheck) && /id="opt-vpn"/.test(startMarkupCheck) && /class="vpn-card"/.test(startMarkupCheck) && /vpnSetupBtn\.addEventListener/.test(startJs) && /openStartHelper\('addons'/.test(startJs) && /sections\.vpn/.test(startJs) && /target === "addons"/.test(openJs) && /gb\.addTab\("about:addons"/.test(openJs) && /menu_freeVpn/.test(readFileSync(join(ROOT, 'scripts', 'gecko_tools.py'), 'utf8')) && !/hide-me|hide\.me/i.test(policyTextCheck),
    ''
  );
  check(
    'Start page customization (0.4.17): Customize panel adds, removes and resets quick links, hides or shows sections, accepts only http/https (adds https://) and saves to veilfinch.start.customize',
    /id="customize-open"/.test(startMarkupCheck) && /id="customize"/.test(startMarkupCheck) && /id="customize-add"/.test(startMarkupCheck) && /id="link-name"/.test(startMarkupCheck) && /id="link-url"/.test(startMarkupCheck) && /id="customize-reset"/.test(startMarkupCheck) && /id="opt-perks"/.test(startMarkupCheck) && /id="opt-quick"/.test(startMarkupCheck) && /id="opt-bookmarks"/.test(startMarkupCheck) && /id="opt-privacy"/.test(startMarkupCheck) && /veilfinch\.start\.customize/.test(startJs) && /MAX_QUICK_LINKS = 24/.test(startJs) && /parsed\.protocol !== 'http:' && parsed\.protocol !== 'https:'/.test(startJs) && /url = 'https:\/\/' \+ url/.test(startJs) && /\[hidden\]\s*\{\s*display: none !important;/.test(startStyleCheck),
    ''
  );
  const privateAddonSrc = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-private.js'), 'utf8');
  check(
    'Private windows run only add-ons the user allows: no automatic privateBrowsingAllowed grant; a one-time upgrade step removes the grants recorded by 0.4.7 to 0.4.16',
    /removeAutoGrants/.test(privateAddonSrc) && /ExtensionPermissions\.remove/.test(privateAddonSrc) && /veilfinch\.private\.extensions\.granted/.test(privateAddonSrc) && /veilfinch\.private\.extensions\.autoGrantRemoved/.test(privateAddonSrc) && /getIntPref\(MIGRATED_PREF, 0\) >= 2/.test(privateAddonSrc) && !/ExtensionPermissions\.add/.test(privateAddonSrc),
    ''
  );
  const appIni = readFileSync(join(STAGE, 'engine', 'application.ini'), 'utf8');
  check(
    'application.ini reports Veilfinch (Name, RemotingName, Profile)',
    /^Name=Veilfinch$/m.test(appIni) && /^RemotingName=veilfinch$/m.test(appIni) && /^Profile=veilfinch$/m.test(appIni),
    (appIni.match(/^Name=.*$/m) || [''])[0]
  );
  const vmpSigned = ['firefox.exe', 'plugin-container.exe', 'xul.dll'].every((f) => {
    const p = join(STAGE, 'engine', f);
    const sig = p + '.sig';
    return existsSync(p) && existsSync(sig) && statSync(sig).size > 0;
  });
  check(
    'Widevine VMP: signed engine files are present with Mozilla .sig files (needed for Netflix)',
    vmpSigned,
    ['firefox.exe', 'plugin-container.exe', 'xul.dll'].map((f) => `${f}=${existsSync(join(STAGE, 'engine', f))}/${existsSync(join(STAGE, 'engine', f + '.sig'))}`).join(', ')
  );
  const brandedExe = join(STAGE, 'engine', 'veilfinch-engine.exe');
  const psFileInfo = (file) => {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', '$f = Get-Item -LiteralPath $env:VF_EXE; $v = $f.VersionInfo; [Console]::Out.Write(($v.FileDescription + "|" + $v.ProductName + "|" + $v.FileVersion + "|" + $v.InternalName))'], { encoding: 'utf8', timeout: 30000, windowsHide: true, env: { ...process.env, VF_EXE: file } });
    return r.status === 0 ? r.stdout.trim() : '';
  };
  const brandedInfo = existsSync(brandedExe) ? psFileInfo(brandedExe) : '';
  const signedInfo = existsSync(join(STAGE, 'engine', 'firefox.exe')) ? psFileInfo(join(STAGE, 'engine', 'firefox.exe')) : '';
  check(
    'Task Manager branding: engine copy veilfinch-engine.exe reports Veilfinch (description, product, version, internal name); signed firefox.exe stays Mozilla Firefox for VMP',
    /^Veilfinch\|Veilfinch\|0\.4\.20/.test(brandedInfo) && /veilfinch-engine/.test(brandedInfo) && /^Firefox\|Firefox\|153\.9\.0/.test(signedInfo),
    `branded=${brandedInfo}, signed=${signedInfo}`
  );
  const iconHash = (file) => {
    const script = 'Add-Type -AssemblyName System.Drawing; $i = [System.Drawing.Icon]::ExtractAssociatedIcon($env:VF_EXE); $b = $i.ToBitmap(); $m = New-Object IO.MemoryStream; $b.Save($m, [System.Drawing.Imaging.ImageFormat]::Png); $h = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($m.ToArray()) | ForEach-Object { $_.ToString("x2") }); $b.Dispose(); $m.Dispose(); [Console]::Out.Write($h)';
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 30000, windowsHide: true, env: { ...process.env, VF_EXE: file } });
    return r.status === 0 ? r.stdout.trim() : '';
  };
  const brandedIcon = existsSync(brandedExe) ? iconHash(brandedExe) : '';
  const launcherIcon = iconHash(LAUNCHER);
  check(
    'Task Manager branding: veilfinch-engine.exe carries the Veilfinch bird icon (same icon as the launcher)',
    brandedIcon.length === 64 && brandedIcon === launcherIcon,
    `engine=${brandedIcon.slice(0, 12) || 'missing'}, launcher=${launcherIcon.slice(0, 12) || 'missing'}`
  );
  const engineVisManifest = existsSync(join(STAGE, 'engine', 'veilfinch-engine.VisualElementsManifest.xml')) ? readFileSync(join(STAGE, 'engine', 'veilfinch-engine.VisualElementsManifest.xml'), 'utf8') : '';
  check(
    'Branded engine copy has its own VisualElements manifest with Veilfinch tile art and #0c1712',
    engineVisManifest.includes("BackgroundColor='#0c1712'") && engineVisManifest.includes('VisualElements_150.png'),
    engineVisManifest ? 'manifest present' : 'manifest missing'
  );
  const visManifest = existsSync(join(STAGE, 'engine', 'firefox.VisualElementsManifest.xml')) ? readFileSync(join(STAGE, 'engine', 'firefox.VisualElementsManifest.xml'), 'utf8') : '';
  const visArtOk = ['VisualElements_150.png', 'VisualElements_70.png', 'PrivateBrowsing_150.png', 'PrivateBrowsing_70.png'].every((f) => existsSync(join(STAGE, 'engine', 'browser', 'VisualElements', f)));
  check(
    'Taskbar / Start tile art and manifests use Veilfinch art and #0c1712 (no librewolf.ico)',
    visArtOk && visManifest.includes("BackgroundColor='#0c1712'") && visManifest.includes('veilfinch') === false && visManifest.includes('VisualElements_150.png') && !existsSync(join(STAGE, 'engine', 'librewolf.ico')),
    `visual elements present=${visArtOk}, engine manifest=${visManifest ? 'present' : 'missing'}, librewolf.ico=${existsSync(join(STAGE, 'engine', 'librewolf.ico')) ? 'present' : 'absent'}`
  );
  const appInfo = await chromeEval('return { name: Services.appinfo.name, version: Services.appinfo.version, appName: AppConstants.MOZ_APP_NAME, base: AppConstants.MOZ_APP_BASENAME, title: document.title };');
  check(
    'Engine reports Veilfinch at runtime (AppConstants, application.ini and window title; signed Firefox binary keeps its internal app name)',
    (appInfo.name === 'Veilfinch' || appInfo.name === 'Firefox') && appInfo.appName === 'veilfinch' && appInfo.base === 'Veilfinch' && /^Veilfinch/.test(appInfo.title) && !/librewolf/i.test(appInfo.title),
    JSON.stringify(appInfo)
  );

  const newTab = await chromeEval(
    `const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
     return { url: AboutNewTab.newTabURL, controlled: Services.prefs.getBoolPref("browser.newtab.extensionControlled"), preload: Services.prefs.getBoolPref("browser.newtab.preload") };`
  );
  check('New tab page is the Veilfinch start page', /^moz-extension:\/\/.+\/start\.html$/.test(newTab.url) && newTab.controlled === true, newTab.url.replace(/[0-9a-f-]{36}/, '<uuid>'));
  check('New-tab preloading is off (no LibreWolf page flash)', newTab.preload === false, `browser.newtab.preload=${newTab.preload}`);
  check('Homepage in user.js is written by the launcher and points at the start page', userJs.includes(`user_pref("browser.startup.homepage", "${prime.homePage}");`), '');
  check('userChrome theme copied into profile', existsSync(join(profileDir, 'chrome', 'userChrome.css')), '');
  const userChromeCssPath = join(ROOT, 'gecko', 'overlay', 'userChrome.css');
  const userChromeCss = existsSync(userChromeCssPath) ? readFileSync(userChromeCssPath, 'utf8') : '';
  check(
    'Private windows hide the personal bookmarks toolbar (normal windows keep it on the start page and new tabs)',
    /:root\[privatebrowsingmode="temporary"\] #PersonalToolbar,[\s\S]{0,220}display:\s*none\s*!important/.test(userChromeCss),
    ''
  );
  const startHtmlPath = join(ROOT, 'gecko', 'extension', 'start.html');
  const startHtml = existsSync(startHtmlPath) ? readFileSync(startHtmlPath, 'utf8') : '';
  const startCss = existsSync(join(ROOT, 'gecko', 'extension', 'start.css')) ? readFileSync(join(ROOT, 'gecko', 'extension', 'start.css'), 'utf8') : '';
  check(
    'Start page copy matches 0.4 (normal + Private; no "history cleared on exit")',
    /Normal when you want it/i.test(startHtml) && /Private windows/i.test(startHtml) && /Veilfinch 0\.4\.20/.test(startHtml) && !/history (is )?cleared|cleared on exit|Private by default/i.test(startHtml),
    ''
  );
  check(
    'Start page is self-contained and clean: no web fonts or external assets, has theme switch and private badge',
    /id="theme-toggle"/.test(startHtml) && /id="private-badge"/.test(startHtml) && /data-theme/.test(startCss) && /prefers-color-scheme: dark/.test(startCss) && !/fonts\.googleapis|fonts\.gstatic|@font-face|\.woff/i.test(startHtml + startCss) && !existsSync(join(ROOT, 'gecko', 'extension', 'fonts')),
    ''
  );

  const privateJs = existsSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-private.js')) ? readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-private.js'), 'utf8') : '';
  check(
    'Private windows show no personal data: start page loads no bookmarks, hides the bookmarks section and welcome card; address-bar history/bookmark/open-tab/top-site/search suggestions are off while a Private window is active',
    /bookmarksSection\.hidden = true/.test(startJs) && /welcomeEl\.hidden = true/.test(startJs) && /if \(!isPrivate\) \{\s*loadRecentBookmarks\(\)/.test(startJs) && /if \(!isPrivate\) \{\s*\/\/ Keep the bookmark cards current/.test(startJs) && /loadBookmarks\(\);\s*\}\s*\}\)\(\);\s*$/.test(startJs) && /body\.private #welcome,\s*body\.private \.bookmarks-section/.test(startCss) && /isWindowPrivate\(win\)/.test(privateJs) && /browser\.urlbar\.suggest\.history/.test(privateJs) && /browser\.urlbar\.suggest\.bookmark"/.test(privateJs) && /browser\.urlbar\.suggest\.openpage/.test(privateJs) && /browser\.urlbar\.suggest\.recentsearches/.test(privateJs) && /browser\.urlbar\.suggest\.topsites/.test(privateJs) && /getDefaultBranch\(""\)\.setBoolPref\(name, false\)/.test(privateJs),
    ''
  );
  // 0.4.0 start page additions: welcome card with three steps, "What you get" badges
  // and the Private window button; the Forget this site toolbar popup.
  const perksBlock = (/<ul class="perks"[\s\S]*?<\/ul>/.exec(startHtml) || [''])[0];
  check(
    'Start page 0.4: welcome card with three steps, "What you get" badges strip and a Private window button',
    /id="welcome"/.test(startHtml) && (startHtml.match(/class="step-btn"/g) || []).length === 3 && /id="welcome-import"/.test(startHtml) && /id="welcome-default"/.test(startHtml) && /id="welcome-private"/.test(startHtml) && /id="welcome-done"/.test(startHtml) && /Welcome to Veilfinch/.test(startHtml) && (perksBlock.match(/<li>/g) || []).length === 4 && /uBlock Origin on/.test(perksBlock) && /Encrypted DNS \(Quad9\)/.test(perksBlock) && /Private window keeps nothing/.test(perksBlock) && /id="private-open"/.test(startHtml) && /openPrivateWindow/.test(readFileSync(join(ROOT, 'gecko', 'extension', 'start.js'), 'utf8')),
    `steps=${(startHtml.match(/class="step-btn"/g) || []).length}, badges=${(perksBlock.match(/<li>/g) || []).length}`
  );
  const extDir = join(ROOT, 'gecko', 'extension');
  const popupHtml = existsSync(join(extDir, 'popup.html')) ? readFileSync(join(extDir, 'popup.html'), 'utf8') : '';
  const popupJs = existsSync(join(extDir, 'popup.js')) ? readFileSync(join(extDir, 'popup.js'), 'utf8') : '';
  const popupCss = existsSync(join(extDir, 'popup.css')) ? readFileSync(join(extDir, 'popup.css'), 'utf8') : '';
  const extManifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
  const extPerms = Array.isArray(extManifest.permissions) ? extManifest.permissions : [];
  check(
    'Forget this site: toolbar button popup clears cookies, site storage and cache for the active site only (browsingData with hostnames; no external requests)',
    extManifest.browser_action && extManifest.browser_action.default_popup === 'popup.html' && ['bookmarks', 'storage', 'tabs', 'browsingData'].every((p) => extPerms.includes(p)) && /id="forget"/.test(popupHtml) && /browsingData/.test(popupJs) && /\.remove\(/.test(popupJs) && /hostnames/.test(popupJs) && /cookies:\s*true/.test(popupJs) && /localStorage:\s*true/.test(popupJs) && /indexedDB:\s*true/.test(popupJs) && /cache:\s*true/.test(popupJs) && /cookieStoreId/.test(popupJs) && /firefox-private/.test(popupJs) && !/https?:\/\//.test(popupHtml + popupJs + popupCss),
    `browser_action=${JSON.stringify(extManifest.browser_action || null)}, permissions=${extPerms.join(',')}, popup files=${[popupHtml, popupJs, popupCss].filter(Boolean).length}/3`
  );

  // Start page theme switch: Auto -> Light -> Dark, saved in localStorage.
  await goto(prime.homePage, 1200);
  const startUi = await asyncEval(
    `const btn = document.getElementById("theme-toggle");
     const root = document.documentElement;
     const before = { theme: root.getAttribute("data-theme"), mode: btn ? btn.getAttribute("data-mode") : null, bg: getComputedStyle(document.body).backgroundColor };
     if (!btn) return { ok: false, before };
     btn.click();
     const after1 = { theme: root.getAttribute("data-theme"), mode: btn.getAttribute("data-mode"), bg: getComputedStyle(document.body).backgroundColor };
     btn.click();
     const after2 = { theme: root.getAttribute("data-theme"), mode: btn.getAttribute("data-mode"), bg: getComputedStyle(document.body).backgroundColor };
     const saved = localStorage.getItem("veilfinch.start.theme");
     const privateMarked = document.body.classList.contains("private");
     const badgeHidden = document.getElementById("private-badge").hidden;
     // Reset to Auto for the rest of the run.
     btn.click();
     return { ok: true, before, after1, after2, saved, privateMarked, badgeHidden };`
  );
  check(
    'Start page theme switch works (Auto -> Light -> Dark) and changes the colours',
    startUi.ok && startUi.after1.mode === 'light' && startUi.after1.theme === 'light' && startUi.after2.mode === 'dark' && startUi.after2.theme === 'dark' && startUi.after1.bg !== startUi.after2.bg && startUi.saved === 'dark',
    startUi.ok ? `bg ${startUi.before.bg} -> ${startUi.after1.bg} (light) -> ${startUi.after2.bg} (dark)` : 'theme button missing'
  );
  check(
    'Normal tab on the start page is not marked as a Private window',
    startUi.ok && startUi.privateMarked === false && startUi.badgeHidden === true,
    `privateClass=${startUi.privateMarked}, badgeHidden=${startUi.badgeHidden}`
  );

  // 0.4.9: one-time Netflix data reset. A fresh profile runs it once at startup and
  // stores the fixed mark Q7111 (never the app version), so later starts and updates
  // keep the Netflix session.
  let netflixResetMark = 'not checked';
  for (let i = 0; i < 24; i++) {
    netflixResetMark = await asyncEval('try { const r = await browser.storage.local.get("veilfinch.start.netflixDataReset"); return (r && r["veilfinch.start.netflixDataReset"]) || null; } catch (e) { return "error: " + e; }');
    if (netflixResetMark === 'Q7111') break;
    await sleep(250);
  }
  check(
    'One-time Netflix data reset ran on the fresh profile and wrote the fixed mark Q7111 (not an app version)',
    netflixResetMark === 'Q7111',
    `flag=${JSON.stringify(netflixResetMark)}`
  );

  // Welcome card (0.4.0): shown on the start page until the user hides it. "Got it" hides
  // it and saves the flag in extension storage, so a reload keeps it hidden.
  await sleep(500);
  const welcomeBefore = await asyncEval('const w = document.getElementById("welcome"); return w ? { hidden: w.hidden, steps: w.querySelectorAll(".step-btn").length, text: w.innerText || "" } : null;');

  // Live clicks on the welcome buttons (0.4.1): step 1 must open Firefox Settings on
  // the General page with the "Import browser data" group, step 2 Settings on the
  // Home and startup page with the "Default browser" group (Firefox 162 Settings puts
  // the default-browser choice there). An extension cannot load about: pages, so
  // start.js opens go.html#open=settings-<pane> in a background tab and the engine's
  // veilfinch-open.js turns it into a real about:preferences tab, read here from
  // chrome. Step 3 must open a real Private window. Tabs that open are closed.
  async function clickWelcomeSettings(buttonId, expectPane, expectGroup) {
    const clicked = await asyncEval(`const b = document.getElementById(${JSON.stringify(buttonId)}); if (!b) return false; b.click(); return true;`);
    const out = { clicked, found: false };
    if (!clicked) return out;
    for (let i = 0; i < 40 && !out.found; i++) {
      await sleep(300);
      const seen = await chromeEval('return Array.from(gBrowser.tabs).map((t) => { try { return t.linkedBrowser.currentURI.spec; } catch (e) { return "?"; } }).filter((u) => u.indexOf("about:preferences") === 0 || u.indexOf("/go.html") >= 0);');
      out.seen = seen;
      if (!seen.some((u) => u.indexOf('about:preferences') === 0)) continue;
      Object.assign(out, await chromeEval(
        `const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
         const out = {};
         let target = null;
         for (const t of gBrowser.tabs) {
           let u = "";
           try { u = t.linkedBrowser.currentURI.spec; } catch (e) {}
           if (u.indexOf("about:preferences") === 0) target = t;
         }
         if (!target) return out;
         out.found = true;
         let doc = null;
         for (let k = 0; k < 60; k++) {
           try { doc = target.linkedBrowser.contentDocument; } catch (e) { doc = null; }
           if (doc && doc.location && doc.location.href && doc.getElementById("categories")) break;
           await sleep(200);
         }
         if (doc) {
           out.url = doc.location.href;
           let group = null;
           let pane = null;
           for (let k = 0; k < 60; k++) {
             group = doc.querySelector('setting-group[groupid="' + __a[0] + '"]');
             pane = group ? group.closest("setting-pane") : null;
             if (group && pane && pane.name === __a[1] && !pane.hidden && !group.hidden && group.getBoundingClientRect().height > 0) break;
             await sleep(250);
           }
           // The helper may switch from General to Home after the page has loaded,
           // so read the URL again after waiting for the requested group.
           out.url = doc.location.href;
           out.visiblePanes = Array.from(doc.querySelectorAll("setting-pane")).filter((p) => !p.hidden).map((p) => p.name);
           out.pane = pane ? pane.name : null;
           out.group = group ? group.getAttribute("groupid") : null;
           out.groupVisible = !!(group && pane && pane.name === __a[1] && !pane.hidden && !group.hidden && group.getBoundingClientRect().height > 0);
           const root = group || pane || doc;
           let txt = "";
           const grab = (r, depth) => {
             try { txt += " " + (r.textContent || ""); } catch (e) {}
             if (depth > 5 || !r.querySelectorAll) return;
             try { for (const el of r.querySelectorAll("*")) { if (el.shadowRoot) grab(el.shadowRoot, depth + 1); } } catch (e) {}
           };
           grab(root, 0);
           out.text = txt.replace(/\\s+/g, " ").trim();
         }
         try { gBrowser.removeTab(target); } catch (e) { out.removeError = String(e); }
         return out;`,
        [expectGroup, expectPane]
      ));
    }
    return out;
  }
  const importClick = await clickWelcomeSettings('welcome-import', 'paneSync', 'importBrowserData');
  const importMsg = await asyncEval('const m = document.getElementById("welcome-msg"); return m ? { hidden: m.hidden, text: m.textContent } : null;');
  check(
    'Welcome card step 1 (Bring your bookmarks) opens Firefox Settings on the General page with the "Import browser data" control',
    importClick.clicked === true && importClick.found === true && importClick.url === 'about:preferences#general' && importClick.groupVisible === true && /Import browser data/i.test(importClick.text || '') && /Import data/i.test(importClick.text || ''),
    JSON.stringify({ clicked: importClick.clicked, found: importClick.found, url: importClick.url, panes: importClick.visiblePanes, pane: importClick.pane, group: importClick.group, groupVisible: importClick.groupVisible, text: String(importClick.text || '').slice(0, 240), seen: importClick.seen, fallbackMsg: importMsg })
  );
  const defaultClick = await clickWelcomeSettings('welcome-default', 'paneHome', 'defaultBrowserHome');
  check(
    'Welcome card step 2 (Make Veilfinch your default browser) opens Firefox Settings on Home and startup with the "Default browser" control',
    defaultClick.clicked === true && defaultClick.found === true && defaultClick.url === 'about:preferences#home' && defaultClick.groupVisible === true && /Default browser/i.test(defaultClick.text || '') && /default browser/i.test(defaultClick.text || ''),
    JSON.stringify({ clicked: defaultClick.clicked, found: defaultClick.found, url: defaultClick.url, panes: defaultClick.visiblePanes, pane: defaultClick.pane, group: defaultClick.group, groupVisible: defaultClick.groupVisible, text: String(defaultClick.text || '').slice(0, 240), seen: defaultClick.seen })
  );
  await chromeEval('for (const w of Services.wm.getEnumerator("navigator:browser")) { w.__vfPrivateBefore = PrivateBrowsingUtils.isWindowPrivate(w); } return true;');
  const privClicked = await asyncEval('const b = document.getElementById("welcome-private"); if (!b) return false; b.click(); return true;');
  let privateClick = { clicked: privClicked, opened: false };
  if (privClicked) {
    for (let i = 0; i < 30 && !privateClick.opened; i++) {
      await sleep(300);
      privateClick = await chromeEval(
        `const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
         const out = { clicked: true, opened: false };
         const fresh = [];
         for (const w of Services.wm.getEnumerator("navigator:browser")) {
           let isPriv = false;
           try { isPriv = PrivateBrowsingUtils.isWindowPrivate(w); } catch (e) {}
           if (isPriv && !w.__vfPrivateBefore) fresh.push(w);
         }
         if (fresh.length) {
           out.opened = true; out.kind = "private-window"; out.windows = fresh.length;
           await sleep(700);
           for (const w of fresh) {
             try { out.url = w.gBrowser.currentURI.spec; } catch (e) {}
             try { w.close(); } catch (e) {}
           }
           return out;
         }
         for (const t of gBrowser.tabs) {
           let u = "";
           try { u = t.linkedBrowser.currentURI.spec; } catch (e) {}
           if (u.indexOf("about:privatebrowsing") === 0) {
             out.opened = true; out.kind = "tab-fallback"; out.url = u;
             try { gBrowser.removeTab(t); } catch (e) {}
             return out;
           }
         }
         return out;`
      );
    }
  }
  check(
    'Welcome card step 3 (Try a Private window) opens a real Private window',
    privateClick && privateClick.clicked === true && privateClick.opened === true && privateClick.kind === 'private-window',
    JSON.stringify(privateClick)
  );

  const welcomeAfterHide = await asyncEval('const w = document.getElementById("welcome"); const b = document.getElementById("welcome-done"); if (!w || !b) return null; b.click(); return { hidden: w.hidden };');
  await sleep(600);
  await goto(prime.homePage, 1300);
  await sleep(400);
  const welcomeAfterReload = await asyncEval('const w = document.getElementById("welcome"); return w ? { hidden: w.hidden } : null;');
  check(
    'Start page welcome card: three steps show on first start, "Got it" hides it and it stays hidden after a reload',
    Boolean(welcomeBefore) && welcomeBefore.hidden === false && welcomeBefore.steps === 3 && /Welcome to Veilfinch/.test(welcomeBefore.text) && /Bring your bookmarks/.test(welcomeBefore.text) && /default browser/.test(welcomeBefore.text) && /Private window/.test(welcomeBefore.text) && welcomeAfterHide && welcomeAfterHide.hidden === true && welcomeAfterReload && welcomeAfterReload.hidden === true,
    `before=${JSON.stringify(welcomeBefore && { hidden: welcomeBefore.hidden, steps: welcomeBefore.steps })}, afterHide=${JSON.stringify(welcomeAfterHide)}, afterReload=${JSON.stringify(welcomeAfterReload)}`
  );
  // 0.4.13 regression: "Got it, hide this" must also persist in a new tab. The old
  // code read extension storage first; on older profiles storage.local.get() can
  // reject, and the welcome card came back on every new tab and reload.
  const welcomeNewTab = { opened: false, hidden: null, ls: null, url: '' };
  const handlesBeforeNewTab = await wd('GET', `/session/${sessionId}/window/handles`);
  await chromeEval(
    `const AboutNewTab = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs").AboutNewTab;
     window.__vfWelcomeNewTab = gBrowser.addTab(AboutNewTab.newTabURL, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
     gBrowser.selectedTab = window.__vfWelcomeNewTab;
     return true;`
  );
  let handlesAfterNewTab = handlesBeforeNewTab;
  for (let i = 0; i < 40 && handlesAfterNewTab.length <= handlesBeforeNewTab.length; i++) {
    await sleep(250);
    handlesAfterNewTab = await wd('GET', `/session/${sessionId}/window/handles`);
  }
  const newTabHandle = handlesAfterNewTab.find((h) => !handlesBeforeNewTab.includes(h));
  if (newTabHandle) {
    await wd('POST', `/session/${sessionId}/window`, { handle: newTabHandle });
    await sleep(1200);
    const ws = await asyncEval('const w = document.getElementById("welcome"); return w ? { hidden: w.hidden, url: location.href, ls: (() => { try { return localStorage.getItem("veilfinch.start.welcome"); } catch (e) { return "ERR " + e; } })() } : null;');
    if (ws) Object.assign(welcomeNewTab, { opened: true, hidden: ws.hidden, ls: ws.ls, url: ws.url });
    await wd('POST', `/session/${sessionId}/window`, { handle: handlesBeforeNewTab[0] });
    await chromeEval('try { gBrowser.removeTab(window.__vfWelcomeNewTab); } catch (e) {} return true;');
  }
  check(
    'Welcome card stays hidden on a new tab after "Got it, hide this" (saved in local storage too)',
    welcomeNewTab.opened === true && welcomeNewTab.hidden === true && welcomeNewTab.ls === 'done' && /start\.html$/.test(welcomeNewTab.url),
    JSON.stringify(welcomeNewTab)
  );

  // 0.4.17: start page customization live (add, refuse bad scheme, hide sections, reset, reload).
  await goto(prime.homePage, 1400);
  await sleep(500);
  const customizeUi = await asyncEval(
    `const out = {};
     const openBtn = document.getElementById("customize-open");
     const panel = document.getElementById("customize");
     out.hasUi = !!(openBtn && panel);
     if (!out.hasUi) return out;
     out.initiallyHidden = panel.hidden;
     openBtn.click();
     out.opened = !panel.hidden;
     out.defaultCount = document.querySelectorAll("#quick-links .quick-link").length;
     const name = document.getElementById("link-name");
     const url = document.getElementById("link-url");
     const form = document.getElementById("customize-add");
     const msg = document.getElementById("customize-msg");
     name.value = "Example Test";
     url.value = "example.com/start";
     form.requestSubmit();
     await new Promise((r) => setTimeout(r, 250));
     out.afterAdd = Array.from(document.querySelectorAll("#quick-links .quick-link")).map((a) => ({ text: a.textContent.trim(), href: a.getAttribute("href") }));
     out.editorCount = document.querySelectorAll("#customize-links .link-row").length;
     out.msgAdded = msg ? msg.textContent : "";
     const addedRow = Array.from(document.querySelectorAll("#customize-links .link-row")).find((r) => /Example Test/.test(r.textContent));
     if (addedRow) addedRow.querySelector(".link-remove").click();
     await new Promise((r) => setTimeout(r, 250));
     out.afterRemove = Array.from(document.querySelectorAll("#quick-links .quick-link")).map((a) => a.textContent.trim());
     name.value = "Bad";
     url.value = "javascript:alert(1)";
     form.requestSubmit();
     await new Promise((r) => setTimeout(r, 200));
     out.msgInvalid = msg ? msg.textContent : "";
     out.invalidError = !!(msg && msg.classList.contains("error"));
     out.countAfterInvalid = document.querySelectorAll("#quick-links .quick-link").length;
     document.getElementById("opt-perks").click();
     document.getElementById("opt-quick").click();
     await new Promise((r) => setTimeout(r, 200));
     out.perksHidden = document.getElementById("perks").hidden && getComputedStyle(document.getElementById("perks")).display === "none";
     out.quickHidden = document.getElementById("quick-links").hidden;
     out.savedAfterToggle = (() => { try { return localStorage.getItem("veilfinch.start.customize"); } catch (e) { return "ERR " + e; } })();
     document.getElementById("customize-reset").click();
     await new Promise((r) => setTimeout(r, 200));
     out.afterResetCount = document.querySelectorAll("#quick-links .quick-link").length;
     out.resetPerksVisible = !document.getElementById("perks").hidden;
     out.resetQuickVisible = !document.getElementById("quick-links").hidden;
     name.value = "Keep Me";
     url.value = "https://example.org/keep";
     form.requestSubmit();
     await new Promise((r) => setTimeout(r, 250));
     out.addedAgain = Array.from(document.querySelectorAll("#quick-links .quick-link")).some((a) => /Keep Me/.test(a.textContent) && a.getAttribute("href") === "https://example.org/keep");
     return out;`
  );
  await goto(prime.homePage, 1400);
  await sleep(500);
  const customizeReload = await asyncEval(
    `const out = {};
     out.count = document.querySelectorAll("#quick-links .quick-link").length;
     out.keep = Array.from(document.querySelectorAll("#quick-links .quick-link")).some((a) => /Keep Me/.test(a.textContent) && a.getAttribute("href") === "https://example.org/keep");
     try { out.saved = localStorage.getItem("veilfinch.start.customize"); } catch (e) { out.saved = "ERR " + e; }
     const openBtn = document.getElementById("customize-open");
     if (openBtn) openBtn.click();
     const reset = document.getElementById("customize-reset");
     if (reset) reset.click();
     const done = document.getElementById("customize-done");
     if (done) done.click();
     await new Promise((r) => setTimeout(r, 200));
     out.resetCount = document.querySelectorAll("#quick-links .quick-link").length;
     return out;`
  );
  check(
    'Start page Customize: adds a quick link (bare domain gets https://), removes it, refuses a javascript: URL, hides badges and quick links, resets defaults, and keeps a link after reload',
    customizeUi.hasUi && customizeUi.initiallyHidden === true && customizeUi.opened === true && customizeUi.defaultCount === 6 && customizeUi.afterAdd.some((a) => /Example Test/.test(a.text) && a.href === 'https://example.com/start') && customizeUi.editorCount === 7 && customizeUi.afterRemove.length === 6 && !customizeUi.afterRemove.some((t) => /Example Test/.test(t)) && customizeUi.invalidError === true && customizeUi.countAfterInvalid === 6 && customizeUi.perksHidden === true && customizeUi.quickHidden === true && /"perks":false/.test(customizeUi.savedAfterToggle || '') && /"quick":false/.test(customizeUi.savedAfterToggle || '') && customizeUi.afterResetCount === 6 && customizeUi.resetPerksVisible === true && customizeUi.resetQuickVisible === true && customizeUi.addedAgain === true && customizeReload.count === 7 && customizeReload.keep === true && customizeReload.resetCount === 6,
    JSON.stringify({ customizeUi, customizeReload }).slice(0, 700)
  );

  // 0.4.19: optional free VPN card and its Customize switch, plus Open Add-ons.
  const vpnUi = await asyncEval(
    `const out = {};
     const card = document.getElementById("vpn");
     const setupBtn = document.getElementById("vpn-setup-btn");
     const setup = document.getElementById("vpn-setup");
     const opt = document.getElementById("opt-vpn");
     const link = document.getElementById("vpn-install");
     out.card = !!card && getComputedStyle(card).display !== "none";
     out.title = (document.getElementById("vpn-title") || {}).textContent || "";
     out.href = link ? link.getAttribute("href") : "";
     out.setupHiddenBefore = setup ? setup.hidden : null;
     if (setupBtn) setupBtn.click();
     out.setupShown = setup ? !setup.hidden && setupBtn.getAttribute("aria-expanded") === "true" : false;
     out.hasSteps = setup ? /Run in Private Windows/.test(setup.textContent) && /WebRTC protection/.test(setup.textContent) : false;
     if (setupBtn) setupBtn.click();
     out.setupHiddenAfter = setup ? setup.hidden : null;
     if (opt) opt.click();
     await new Promise((r) => setTimeout(r, 150));
     out.hiddenByToggle = card ? card.hidden : null;
     try { out.saved = localStorage.getItem("veilfinch.start.customize"); } catch (e) { out.saved = "ERR " + e; }
     if (opt) opt.click();
     await new Promise((r) => setTimeout(r, 150));
     out.shownAgain = card ? !card.hidden : false;
     return out;`
  );
  check(
    'Start page 0.4.19: optional free VPN card links to hide.me, shows setup steps (Private windows + WebRTC), hides and shows from Customize, and is saved',
    vpnUi.card === true && /Optional free VPN/.test(vpnUi.title || '') && /addons\.mozilla\.org\/en-US\/firefox\/addon\/hide-me-vpn-free-proxy\//.test(vpnUi.href || '') && vpnUi.setupHiddenBefore === true && vpnUi.setupShown === true && vpnUi.hasSteps === true && vpnUi.setupHiddenAfter === true && vpnUi.hiddenByToggle === true && /"vpn":false/.test(vpnUi.saved || '') && vpnUi.shownAgain === true,
    JSON.stringify(vpnUi)
  );
  const vpnAddonsClicked = await asyncEval('const b = document.getElementById("vpn-addons"); if (!b) return false; b.click(); return true;');
  let vpnAddons = { clicked: vpnAddonsClicked, opened: false, helperTabs: -1 };
  if (vpnAddonsClicked) {
    for (let i = 0; i < 48 && !vpnAddons.opened; i++) {
      await sleep(250);
      const r = await chromeEval(
        `const res = { opened: false };
         for (const t of gBrowser.tabs) {
           let u = "";
           try { u = t.linkedBrowser.currentURI.spec; } catch (e) {}
           if (u.indexOf("about:addons") === 0) { res.opened = true; res.url = u; try { gBrowser.removeTab(t); } catch (e) {} }
         }
         return res;`
      );
      if (r.opened) Object.assign(vpnAddons, r);
    }
    await sleep(500);
    vpnAddons.helperTabs = await chromeEval('let n = 0; for (const t of gBrowser.tabs) { try { const u = t.linkedBrowser.currentURI.spec; if (u.indexOf("/go.html") >= 0) n++; } catch (e) {} } return n;');
  }
  check(
    'Start page Open Add-ons (VPN card) opens about:addons and leaves no helper tab behind',
    vpnAddons.clicked === true && vpnAddons.opened === true && /^about:addons/.test(vpnAddons.url || '') && vpnAddons.helperTabs === 0,
    JSON.stringify(vpnAddons)
  );

  // 0.4.17: Manage bookmarks opens the Library window (about:bookmarks does not exist here).
  const manageClicked = await asyncEval('const b = document.getElementById("open-bookmarks"); if (!b) return false; b.click(); return true;');
  let manage = { clicked: manageClicked, opened: false, helperTabs: -1 };
  if (manageClicked) {
    for (let i = 0; i < 48 && !manage.opened; i++) {
      await sleep(250);
      const r = await chromeEval(
        `const res = { opened: false };
         for (const w of Services.wm.getEnumerator(null)) {
           let u = "";
           try { u = w.location.href; } catch (e) { continue; }
           if (u.indexOf("chrome://browser/content/places/places.xhtml") === 0) { res.opened = true; res.url = u; try { w.close(); } catch (e) {} }
         }
         return res;`
      );
      if (r.opened) Object.assign(manage, r);
    }
    await sleep(600);
    manage.helperTabs = await chromeEval('let n = 0; for (const t of gBrowser.tabs) { try { const u = t.linkedBrowser.currentURI.spec; if (u.indexOf("/go.html") >= 0 || u.indexOf("about:bookmarks") >= 0) n++; } catch (e) {} } return n;');
  }
  check(
    'Start page Manage bookmarks opens the Library window (places.xhtml) and leaves no helper tab behind',
    manage.clicked === true && manage.opened === true && /^chrome:\/\/browser\/content\/places\/places\.xhtml/.test(manage.url || '') && manage.helperTabs === 0,
    JSON.stringify(manage)
  );

  /* 2d. "Forget this site" live (0.4.1): the real popup page is loaded in the tab
   * WebDriver is bound to, while a tab with the site (local test server,
   * http://127.0.0.1:<port>) is the selected tab. So the popup sees that site as the
   * active tab, exactly as it does when the toolbar popup opens. A second real site on
   * another host (http://localhost:<port>) stands in for "another site". A click on
   * Forget must clear 127.0.0.1 cookies (cookie store and the next request) while the
   * localhost cookies stay. */
  const BASE_OTHER = BASE.replace('127.0.0.1', 'localhost');
  const popupUrl = `moz-extension://${prime.uuid}/popup.html`;
  let forgetRes = null;
  try {
    forgetRes = await chromeEval(
      `const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
       const sys = Services.scriptSecurityManager.getSystemPrincipal();
       const names = (h) => { try { return Array.from(Services.cookies.getCookiesFromHost(h, {})).map((c) => c.name).sort(); } catch (e) { return ["ERR:" + e]; } };
       const res = { base: __a[0], other: __a[1], popupUrl: __a[2] };
       const tabX = Array.from(gBrowser.tabs).find((t) => { try { return t.linkedBrowser.currentURI.spec.indexOf(__a[3]) === 0; } catch (e) { return false; } });
       res.tabX = !!tabX;
       const siteTab = gBrowser.addTab(__a[0] + "/setcookie", { triggeringPrincipal: sys });
       const otherTab = gBrowser.addTab(__a[1] + "/setcookie", { triggeringPrincipal: sys });
       try {
         for (let i = 0; i < 60; i++) {
           await sleep(200);
           if (["vf_cookie", "vf_js_cookie"].every((n) => names("127.0.0.1").includes(n)) && ["vf_cookie", "vf_js_cookie"].every((n) => names("localhost").includes(n))) break;
         }
         siteTab.linkedBrowser.loadURI(Services.io.newURI(__a[0] + "/whoami"), { triggeringPrincipal: sys });
         gBrowser.selectedTab = siteTab;
         await sleep(900);
         res.before = { site: names("127.0.0.1"), other: names("localhost") };
         if (tabX) tabX.linkedBrowser.loadURI(Services.io.newURI(__a[2]), { triggeringPrincipal: sys });
       } catch (e) {
         res.setupError = String((e && e.stack) || e).slice(0, 300);
       }
       return res;`,
      [BASE, BASE_OTHER, popupUrl, prime.homePage]
    );
    await sleep(2500);
    const popupUi = await asyncEval(
      `const s = document.getElementById("site"); const b = document.getElementById("forget"); const st = document.getElementById("status");
       if (!s || !b || !st) return { popup: false, href: location.href };
       return { popup: true, href: location.href, site: s.textContent.trim(), buttonVisible: b.hidden === false, status: st.textContent.trim() };`
    );
    let click = null;
    if (popupUi.popup && popupUi.buttonVisible) {
      click = await asyncEval(
        `const b = document.getElementById("forget"); const st = document.getElementById("status"); const out = { clicked: true };
         b.click();
         for (let i = 0; i < 60; i++) {
           await new Promise((r) => setTimeout(r, 250));
           out.status = st.textContent.trim();
           if (/Cleared|Could not/.test(out.status)) break;
         }
         await new Promise((r) => setTimeout(r, 600));
         out.buttonHidden = b.hidden;
         return out;`
      );
    }
    await sleep(700);
    const after = await chromeEval(
      `const names = (h) => { try { return Array.from(Services.cookies.getCookiesFromHost(h, {})).map((c) => c.name).sort(); } catch (e) { return ["ERR:" + e]; } };
       const r = { site: names("127.0.0.1"), other: names("localhost") };
       // Remove the stand-in "other site" cookies again: later checks expect only the
       // normal-mode vf_cookie row in cookies.sqlite.
       for (const c of Array.from(Services.cookies.getCookiesFromHost("localhost", {}))) { try { Services.cookies.remove(c.host, c.name, c.path, c.originAttributes); } catch (e) {} }
       r.otherCleaned = names("localhost");
       for (const t of Array.from(gBrowser.tabs)) {
         let u = "";
         try { u = t.linkedBrowser.currentURI.spec; } catch (e) {}
         if (u.indexOf(__a[0] + "/") === 0 || u.indexOf(__a[1] + "/") === 0) { try { gBrowser.removeTab(t); } catch (e) {} }
       }
       const tabX = Array.from(gBrowser.tabs).find((t) => { try { return t.linkedBrowser.currentURI.spec.indexOf(__a[2]) === 0; } catch (e) { return false; } });
       if (tabX) gBrowser.selectedTab = tabX;
       r.tabsLeft = gBrowser.tabs.length;
       return r;`,
      [BASE, BASE_OTHER, popupUrl]
    );
    forgetRes = Object.assign(forgetRes || {}, { popupUi, click, after });
    check(
      'Forget this site (live): the popup names 127.0.0.1, one click clears that site\'s cookies, another site\'s cookies stay',
      forgetRes.tabX === true && !forgetRes.setupError && popupUi.popup === true && popupUi.site === '127.0.0.1' && popupUi.buttonVisible === true && Boolean(click) && click.clicked === true && /^Cleared cookies and site data for 127\.0\.0\.1\.$/.test(click.status || '') && click.buttonHidden === true && Boolean(forgetRes.before) && ['vf_cookie', 'vf_js_cookie'].every((n) => forgetRes.before.site.includes(n)) && ['vf_cookie', 'vf_js_cookie'].every((n) => forgetRes.before.other.includes(n)) && after.site.length === 0 && ['vf_cookie', 'vf_js_cookie'].every((n) => after.other.includes(n)),
      JSON.stringify(forgetRes)
    );
    await sleep(500);
    await goto(`${BASE}/whoami`, 1500);
    const forgetView = await asyncEval('return { header: ((document.getElementById("cookie") || {}).textContent || "").trim(), jsCookie: document.cookie || "", local: window.localStorage.getItem("vf_login") };');
    check(
      'Forget this site (live): after Forget, the site page sends no cookie and its script cookie is gone',
      forgetView.header === '' && !/vf_cookie|vf_js_cookie/.test(forgetView.jsCookie),
      JSON.stringify(forgetView)
    );
    await goto(prime.homePage, 1400);
  } catch (error) {
    note('Forget this site live check', String((error && error.message) || error).slice(0, 200));
  }

  }
  /* 3b. Veilfinch update UI: Help menu item (also in the app menu Help subview), the
   * "Restart to update" app-menu banner, the update dialog and Settings > General. */
  try {
    const stageUpdates = join(STAGE, 'updates');
    const menuIdle = await chromeEval(
      `       const item = document.getElementById("menu_checkUpdates");
       PanelUI.show();
       await new Promise((r) => setTimeout(r, 700));
       const directItem = document.getElementById("veilfinch-app-menu-check-updates");
       const directLabel = directItem && directItem.getAttribute("label");
       const directRect = directItem && directItem.getBoundingClientRect();
       const directText = directItem && directItem.querySelector(".toolbarbutton-text");
       const directVisible = !!(directRect && directRect.width && directRect.height && getComputedStyle(directItem).visibility === "visible" && directText && directText.getBoundingClientRect().width && (directText.getAttribute("value") || directText.textContent) === directLabel);
       let directClicked = false;
       const lib = window.VeilfinchUpdates.lib;
       const openDialog = lib.openUpdatesDialog;
       try { lib.openUpdatesDialog = () => { directClicked = true; }; directItem.doCommand(); }
       finally { lib.openUpdatesDialog = openDialog; }
       PanelUI.showSubView("PanelUI-helpView", document.getElementById("appMenu-help-button2"));
       await new Promise((r) => setTimeout(r, 900));
       const appItem = document.getElementById("appMenu_menu_checkUpdates");
       const banner = document.getElementById("veilfinch-update-banner");
       const res = {
         item: !!item, label: item ? item.getAttribute("label") : null,
         appItem: !!appItem, appLabel: appItem ? appItem.getAttribute("label") : null,
         directLabel, directVisible, directClicked,
         banner: !!banner, bannerHidden: banner ? banner.hidden : null,
         haveApi: !!(window.VeilfinchUpdates && window.VeilfinchUpdates.lib),
       };
       PanelUI.hide();
       return res;`
    );
    check(
      'Help menu has "Check for Updates…" and the app menu Help subview carries the same item',
      menuIdle.haveApi && menuIdle.item && menuIdle.label === 'Check for Updates\u2026' && menuIdle.appItem && menuIdle.appLabel === 'Check for Updates\u2026',
      JSON.stringify(menuIdle)
    );
    check('App menu has a visible Check for Updates item without opening Help, and its command opens updates', menuIdle.directVisible && menuIdle.directClicked && menuIdle.directLabel === 'Check for Updates\u2026', JSON.stringify(menuIdle));
    check('App menu has the Veilfinch update banner, hidden when no update is pending', menuIdle.banner === true && menuIdle.bannerHidden === true, `banner=${menuIdle.banner}, hidden=${menuIdle.bannerHidden}`);
    const vpnMenuIdle = await chromeEval(
      `const item = document.getElementById("menu_freeVpn");
       PanelUI.show();
       await new Promise((r) => setTimeout(r, 700));
       const directItem = document.getElementById("veilfinch-app-menu-vpn");
       const directLabel = directItem && directItem.getAttribute("label");
       const rect = directItem && directItem.getBoundingClientRect();
       const text = directItem && directItem.querySelector(".toolbarbutton-text");
       const directVisible = !!(rect && rect.width && rect.height && getComputedStyle(directItem).visibility === "visible" && text && text.getBoundingClientRect().width && (text.getAttribute("value") || text.textContent) === directLabel);
       let opened = "";
       let openedApp = "";
       const original = window.openTrustedLinkIn;
       try {
         window.openTrustedLinkIn = (u) => { opened = u; };
         if (item) item.doCommand();
         window.openTrustedLinkIn = (u) => { openedApp = u; };
         if (directItem) directItem.doCommand();
       } catch (e) {}
       try { window.openTrustedLinkIn = original; } catch (e) {}
       PanelUI.hide();
       return { item: !!item, label: item && item.getAttribute("label"), direct: !!directItem, directLabel, directVisible, opened, openedApp };`
    );
    check(
      'Help menu and application menu have "Free VPN (hide.me)" and it opens veilfinch.com/vpn.html',
      vpnMenuIdle.item === true && vpnMenuIdle.label === 'Free VPN (hide.me)' && vpnMenuIdle.direct === true && vpnMenuIdle.directLabel === 'Free VPN (hide.me)' && vpnMenuIdle.directVisible === true && vpnMenuIdle.opened === 'https://veilfinch.com/vpn.html' && vpnMenuIdle.openedApp === 'https://veilfinch.com/vpn.html',
      JSON.stringify(vpnMenuIdle)
    );

    // Stage a downloaded update (9.9.9) in the stage folder for a moment: the menu
    // items and the app-menu banner must switch to "Restart to Update".
    mkdirSync(stageUpdates, { recursive: true });
    writeFileSync(join(stageUpdates, 'pending.txt'), '9.9.9');
    writeFileSync(join(stageUpdates, 'pending.zip'), 'fake');
    // 0.3.7: the launcher refuses a pending zip without pending.sha256, so the UI
    // must not offer the update without it either.
    const menuNoSha = await chromeEval('await window.VeilfinchUpdates.refresh(); return document.getElementById("menu_checkUpdates").getAttribute("label");');
    check(
      'Without pending.sha256 the UI does not offer "Restart to Update"',
      menuNoSha === 'Check for Updates\u2026',
      String(menuNoSha)
    );
    writeFileSync(join(stageUpdates, 'pending.sha256'), 'a'.repeat(64));
    const menuPending = await chromeEval(
      `await window.VeilfinchUpdates.refresh();
       PanelUI.show();
       await new Promise((r) => setTimeout(r, 700));
       const banner = document.getElementById("veilfinch-update-banner");
       const directItem = document.getElementById("veilfinch-app-menu-check-updates");
       const bannerRect = banner && banner.getBoundingClientRect();
       const bannerText = banner && banner.querySelector(".toolbarbutton-text");
       const mainMenu = {
         directLabel: directItem && directItem.getAttribute("label"),
         directHidden: directItem && directItem.hidden,
         bannerHidden: banner && banner.hidden,
         bannerLabel: banner && banner.getAttribute("label"),
         bannerVisible: !!(bannerRect && bannerRect.width && bannerRect.height && getComputedStyle(banner).visibility === "visible"),
         bannerText: bannerText && (bannerText.getAttribute("value") || bannerText.textContent),
         bannerTextVisible: !!(bannerText && bannerText.getBoundingClientRect().width && getComputedStyle(bannerText).visibility === "visible"),
       };
       const lib = window.VeilfinchUpdates.lib;
       const restart = lib.restartToUpdate;
       let restartCommands = 0;
       try { lib.restartToUpdate = () => { restartCommands++; }; banner.doCommand(); }
       finally { lib.restartToUpdate = restart; }
       mainMenu.restartCommands = restartCommands;
       PanelUI.showSubView("PanelUI-helpView", document.getElementById("appMenu-help-button2"));
       await new Promise((r) => setTimeout(r, 900));
       const item = document.getElementById("menu_checkUpdates");
       const appItem = document.getElementById("appMenu_menu_checkUpdates");
       const res = {
         ...mainMenu,
         label: item ? item.getAttribute("label") : null,
         appLabel: appItem ? appItem.getAttribute("label") : null,
       };
       PanelUI.hide();
       return res;`
    );
    check(
      'When an update is downloaded, Help and app menu show "Restart to Update to 9.9.9" and the app-menu banner appears',
      menuPending.label === 'Restart to Update to 9.9.9' && menuPending.appLabel === 'Restart to Update to 9.9.9' && menuPending.directLabel === 'Check for Updates\u2026' && menuPending.directHidden === true && menuPending.restartCommands === 1 && menuPending.bannerHidden === false && menuPending.bannerVisible && menuPending.bannerLabel === 'Restart to update to 9.9.9' && menuPending.bannerTextVisible && menuPending.bannerText === 'Restart to update to 9.9.9',
      JSON.stringify(menuPending)
    );
    rmSync(join(stageUpdates, 'pending.txt'), { force: true });
    rmSync(join(stageUpdates, 'pending.zip'), { force: true });
    rmSync(join(stageUpdates, 'pending.sha256'), { force: true });
    const menuAfter = await chromeEval('await window.VeilfinchUpdates.refresh(); return document.getElementById("menu_checkUpdates").getAttribute("label");');
    check('Help menu returns to "Check for Updates…" after the pending update is gone', menuAfter === 'Check for Updates\u2026', String(menuAfter));

    // Visible after the refresh, not only the DOM attributes: the engine's XUL
    // button has its own label and a CSS rule can hide the old banner.
    const menuRendered = await chromeEval(
      `PanelUI.show();
       await new Promise((r) => setTimeout(r, 500));
       const item = document.getElementById("veilfinch-app-menu-check-updates");
       const label = item && item.querySelector(".toolbarbutton-text");
       const itemVisible = !!(item && !item.hidden && label && label.getBoundingClientRect().width > 0 && label.getBoundingClientRect().height > 0 && getComputedStyle(item).visibility === "visible" && getComputedStyle(label).visibility === "visible");
       const helpButton = document.getElementById("appMenu-help-button2");
       const before = helpButton && helpButton.getBoundingClientRect();
       PanelUI.showSubView("PanelUI-helpView", helpButton);
       await new Promise((r) => setTimeout(r, 700));
       const help = document.getElementById("appMenu_menu_checkUpdates");
       const helpLabel = help && help.querySelector(".toolbarbutton-text");
       const helpRect = help && help.getBoundingClientRect();
       const res = { itemVisible, itemLabel: label && (label.getAttribute("value") || label.textContent), helpVisible: !!(help && helpRect.width > 0 && helpRect.height > 0 && helpLabel && helpLabel.getBoundingClientRect().width > 0), helpLabel: helpLabel && (helpLabel.getAttribute("value") || helpLabel.textContent) };
       PanelUI.hide();
       return res;`
    );
    check('App menu and Help subview render the label of Check for Updates (not a blank row)',
      menuRendered.itemVisible && menuRendered.itemLabel === 'Check for Updates\u2026' && menuRendered.helpVisible && menuRendered.helpLabel === 'Check for Updates\u2026', JSON.stringify(menuRendered));

    const updDescribe = await chromeEval(
      `const L = window.VeilfinchUpdateLib;
       return { checking: L.describeStatus("checking"), downloading: L.describeStatus("downloading:9.9.9:42"), pending: L.describeStatus("pending:9.9.9"), uptodate: L.describeStatus("uptodate:0.4.20"), error: L.describeStatus("error:bad-manifest") };`
    );
    check(
      'Update status text covers checking and download progress with a percentage (no "already running" message)',
      updDescribe.checking.state === 'checking' && /Checking for updates/.test(updDescribe.checking.text) &&
        updDescribe.downloading.state === 'downloading' && updDescribe.downloading.version === '9.9.9' && updDescribe.downloading.percent === 42 && /42%/.test(updDescribe.downloading.text) &&
        updDescribe.error.state === 'error' && /verify the update file/i.test(updDescribe.error.text || '') &&
        !/already running/i.test(Object.values(updDescribe).map((x) => x.text || '').join(' ')),
      JSON.stringify(updDescribe).slice(0, 320)
    );

    // Update dialog: a real end-to-end check through the launcher helper and the live
    // update feed (this build is newer than or equal to the feed, so "up to date").
    const dlgInfo = await chromeEval(
      `let win = window.VeilfinchUpdates.openDialog();
       if (win && typeof win.then === "function") win = await win;
       if (!win) return { opened: false };
       let doc = null;
       for (let i = 0; i < 40; i++) {
         await new Promise((r) => setTimeout(r, 250));
         try { doc = win.document; } catch (e) { doc = null; }
         if (doc && doc.getElementById("vf-upd-status")) break;
       }
       if (!doc) return { opened: true, loaded: false };
       let state = "";
       let text = "";
       for (let i = 0; i < 240; i++) {
         const el = doc.getElementById("vf-upd-status");
         state = (el && el.getAttribute("data-state")) || "";
         text = (el && el.textContent) || "";
         if (state === "uptodate" || state === "pending" || state === "error") break;
         await new Promise((r) => setTimeout(r, 250));
       }
       const markImg = doc.querySelector(".vf-upd-mark img");
       const res = { opened: true, loaded: true, state, text, version: (doc.getElementById("vf-upd-version") || {}).textContent || "", restartHidden: (doc.getElementById("vf-upd-restart") || {}).hidden, notes: doc.querySelectorAll("#vf-upd-notes li").length, brandLogo: markImg ? { src: markImg.getAttribute("src") || "", loaded: markImg.complete && markImg.naturalWidth > 0, width: markImg.naturalWidth } : null, brandFn: typeof (window.VeilfinchUpdateLib && window.VeilfinchUpdateLib.brandWindow) === "function" };
       try { win.close(); } catch (e) {}
       return res;`
    );
    check(
      'Update dialog checks the live feed through the launcher helper and reports up to date',
      dlgInfo.opened && dlgInfo.loaded && dlgInfo.state === 'uptodate' && /up to date/i.test(dlgInfo.text || '') && dlgInfo.restartHidden === true && /Veilfinch 0\.4\.20/.test(dlgInfo.version || '') && dlgInfo.notes >= 5 && dlgInfo.brandFn === true && Boolean(dlgInfo.brandLogo) && /^chrome:\/\/branding\/content\/icon128\.png$/.test(dlgInfo.brandLogo.src) && dlgInfo.brandLogo.loaded === true && dlgInfo.brandLogo.width > 0,
      JSON.stringify(dlgInfo)
    );

    // Settings > General: "Veilfinch Updates" group with version, What's new and a
    // working Check for Updates button. about:preferences is opened in a tab and read
    // from the chrome process (the page is chrome-privileged).
    const prefsUi = await chromeEval(
      `const tab = gBrowser.addTab("about:preferences", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
       gBrowser.selectedTab = tab;
       let doc = null;
       for (let i = 0; i < 80; i++) {
         await new Promise((r) => setTimeout(r, 250));
         try { doc = tab.linkedBrowser.contentDocument; } catch (e) { doc = null; }
         if (doc && doc.getElementById("categories")) break;
       }
       if (!doc) return { opened: false };
       // Settings uses the new pane layout: open the About pane (version, updates,
       // support) and wait for the Veilfinch Updates group to render there.
       try { doc.defaultView.gotoPref("about"); } catch (e) { return { opened: true, gotoError: String(e) }; }
       let group = null;
       let card = null;
       for (let i = 0; i < 80; i++) {
         await new Promise((r) => setTimeout(r, 250));
         group = doc.querySelector('setting-group[groupid="veilfinchUpdates"]');
         card = doc.querySelector("veilfinch-updates-card");
         if (group && card) break;
       }
       const res = { opened: true, group: !!group, card: !!card };
       if (card) {
         await new Promise((r) => setTimeout(r, 800));
         const root = card.shadowRoot || card;
         const text = (root.textContent || "").replace(/\\s+/g, " ");
         const pane = group.closest("setting-pane");
         res.pane = pane ? pane.name : null;
         res.visible = !group.hidden && group.getBoundingClientRect().height > 0 && !!pane && pane.name === "paneAbout" && !pane.hidden;
         res.text = text.slice(0, 400);
         res.hasVersion = /Veilfinch 0\.4\.20/.test(text);
         res.hasWhatsNew = /What's new in 0\.4\.20/.test(text);
         const checkBtn = root.getElementById("veilfinch-updates-check");
         if (checkBtn) {
           checkBtn.click();
           for (let i = 0; i < 240; i++) {
             await new Promise((r) => setTimeout(r, 250));
             const st = root.getElementById("veilfinch-updates-status");
             const s = st ? st.getAttribute("data-state") : "";
             if (s === "uptodate" || s === "pending" || s === "error") { res.checkState = s; res.checkText = (st.textContent || "").trim(); break; }
           }
         }
       }
       try { gBrowser.removeTab(tab); } catch (e) {}
       return res;`
    );
    check(
      'Settings > About Veilfinch shows "Veilfinch Updates" with version, What\'s new and a working Check for Updates button',
      prefsUi.opened && prefsUi.group && prefsUi.card && prefsUi.visible && prefsUi.hasVersion && prefsUi.hasWhatsNew && prefsUi.checkState === 'uptodate',
      JSON.stringify({ ...prefsUi, text: (prefsUi.text || '').slice(0, 160) })
    );
  } catch (error) {
    check('Veilfinch update UI check ran', false, String((error && error.message) || error).slice(0, 300));
  }
  if (MENU_ONLY) {
    await endSession();
    if (geckodriver) geckodriver.kill();
    server.close();
    try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch {}
    const failed = results.filter(r => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed, ${notes.length} note(s).`);
    process.exit(failed.length ? 1 : 0);
  }

  /* 4. Hardening prefs + browser identity */
  const prefs = await chromeEval(
    `const g = (k) => Services.prefs.getBoolPref(k);
     const s = (k) => Services.prefs.getStringPref(k);
     const i = (k) => Services.prefs.getIntPref(k);
     return {
       eme: g("media.eme.enabled"), widevine: g("media.gmp-widevinecdm.enabled"), emeApproval: g("media.eme.require-app-approval"),
       trrMode: i("network.trr.mode"), trrUri: s("network.trr.uri"), webglPrompt: g("librewolf.webgl.prompt"),
       rfp: g("privacy.resistFingerprinting"), fpp: g("privacy.fingerprintingProtection"), baselineFpp: g("privacy.baselineFingerprintingProtection"), cookLifetime: i("network.cookie.lifetimePolicy"), sessionPrivacy: i("browser.sessionstore.privacy_level"), cbCategory: s("browser.contentblocking.category"), cbCategoryDefault: Services.prefs.getDefaultBranch("").getStringPref("browser.contentblocking.category", ""), cbCategoryUser: Services.prefs.prefHasUserValue("browser.contentblocking.category"),
       tpEnabled: g("privacy.trackingprotection.enabled"), tpPbmode: g("privacy.trackingprotection.pbmode.enabled"), tpSocial: g("privacy.trackingprotection.socialtracking.enabled"), tpEmail: g("privacy.trackingprotection.emailtracking.enabled"), cookieBehavior: i("network.cookie.cookieBehavior"), historyCustom: g("privacy.history.custom"),
       btpMode: i("privacy.bounceTrackingProtection.mode"), queryStrip: g("privacy.query_stripping.enabled"), gpc: g("privacy.globalprivacycontrol.enabled"), xOriginTrim: i("network.http.referer.XOriginTrimmingPolicy"),
       beacon: g("beacon.enabled"), tempRedirect: g("network.http.prompt-temp-redirect"), subresourceAuth: i("network.auth.subresource-http-auth-allow"),
       optInPartitioning: g("network.cookie.cookieBehavior.optInPartitioning"), optInPartitioningPb: g("network.cookie.cookieBehavior.optInPartitioning.pbmode"),
       preferIPv6: g("network.dns.preferIPv6"), mlkem1024: g("security.tls.enable_mlkem1024"), mldsa: g("security.tls.enable_mldsa"), perServer: i("network.http.max-persistent-connections-per-server"),
       gpcPb: g("privacy.globalprivacycontrol.pbmode.enabled"), trrUseGet: g("network.trr.useGET"), http3: g("network.http.http3.enable"), http3ZeroRtt: g("network.http.http3.enable_0rtt"), tlsZeroRtt: g("security.tls.enable_0rtt_data"),
       ocsp: i("security.OCSP.enabled"), ocspRequire: g("security.OCSP.require"), crlite: i("security.pki.crlite_mode"), pinning: i("security.cert_pinning.enforcement_level"), punycode: g("network.IDN_show_punycode"), qwacs: g("security.qwacs.enabled"), mitmRoots: g("security.certerrors.mitm.auto_enable_enterprise_roots"),
       sanitizeOnShutdown: g("privacy.sanitize.sanitizeOnShutdown"), resumeFromCrash: g("browser.sessionstore.resume_from_crash"), clearFormData: g("privacy.clearOnShutdown_v2.formdata"),
       clearHistory: g("privacy.clearOnShutdown_v2.browsingHistoryAndDownloads"), clearCookies: g("privacy.clearOnShutdown_v2.cookiesAndStorage"),
       clearForm: g("privacy.clearOnShutdown_v2.historyFormDataAndDownloads"), clearCache: g("privacy.clearOnShutdown_v2.cache"), clearSite: g("privacy.clearOnShutdown_v2.siteSettings"),
       privateAutostart: g("browser.privatebrowsing.autostart"), historyEnabled: g("places.history.enabled"), formfill: g("browser.formfill.enable"),
       suggest: g("browser.search.suggest.enabled"), urlbarSearches: g("browser.urlbar.suggest.searches"), urlbarSearchesDefault: Services.prefs.getDefaultBranch("").getBoolPref("browser.urlbar.suggest.searches"), urlbarHistory: g("browser.urlbar.suggest.history"), suggestPrivate: g("browser.search.suggest.enabled.private"),
       diskCache: g("browser.cache.disk.enable"), diskCapacity: i("browser.cache.disk.capacity"),
       hwDecode: g("media.hardware-video-decoding.enabled"), memCache: i("media.memory_cache_max_size"), forceMemCache: g("browser.privatebrowsing.forceMediaMemoryCache"),
       httpsOnly: g("dom.security.https_only_mode"),
       fxAccounts: g("identity.fxaccounts.enabled"), telemetryUpload: g("datareporting.healthreport.uploadEnabled"),
       studies: g("app.shield.optoutstudies.enabled"), signaturesRequired: g("xpinstall.signatures.required"),
       homePage: s("browser.startup.homepage")
     };`
  );
  check('Widevine DRM enabled in prefs', prefs.eme === true && prefs.widevine === true && prefs.emeApproval === false, `eme=${prefs.eme}, widevine=${prefs.widevine}`);
  check('DNS-over-HTTPS set to Quad9 (mode 2)', prefs.trrMode === 2 && prefs.trrUri === 'https://dns.quad9.net/dns-query', `mode ${prefs.trrMode}, ${prefs.trrUri}`);
  check(
    'Resist Fingerprinting is off; fingerprinting protection is Firefox Standard (baseline protection on, full FPP off)',
    prefs.rfp === false && prefs.fpp === false && prefs.baselineFpp === true,
    `privacy.resistFingerprinting=${prefs.rfp}, privacy.fingerprintingProtection=${prefs.fpp}, privacy.baselineFingerprintingProtection=${prefs.baselineFpp}`
  );
  check(
    'Cookies keep their own expiry date and session restore keeps all session data, HTTPS included (Firefox default)',
    prefs.cookLifetime === 0 && prefs.sessionPrivacy === 0,
    `network.cookie.lifetimePolicy=${prefs.cookLifetime}, browser.sessionstore.privacy_level=${prefs.sessionPrivacy}`
  );
  check(
    'Enhanced Tracking Protection category is Standard (not Strict or Custom); in this engine build the tracking-protection lists are off, Total Cookie Protection is on and foreign cookies are partitioned, not rejected (Firefox behaviour)',
    prefs.cbCategoryDefault === 'standard' && (prefs.cbCategory === 'standard' || (prefs.cbCategory === 'custom' && prefs.cbCategoryUser)) && prefs.tpEnabled === false && prefs.tpPbmode === false && prefs.tpSocial === false && prefs.tpEmail === false && prefs.cookieBehavior === 5 && prefs.historyCustom === false && prefs.optInPartitioning === false && prefs.optInPartitioningPb === false,
    `browser.contentblocking.category=${prefs.cbCategory} (default ${prefs.cbCategoryDefault}, user ${prefs.cbCategoryUser}), trackingprotection=${prefs.tpEnabled}, pbmode=${prefs.tpPbmode}, social=${prefs.tpSocial}, email=${prefs.tpEmail}, cookieBehavior=${prefs.cookieBehavior}, optInPartitioning=${prefs.optInPartitioning}, optInPartitioning.pbmode=${prefs.optInPartitioningPb}, custom=${prefs.historyCustom}`
  );
  check(
    'Web content prefs follow engine defaults (no custom query stripping, referrer trimming or normal-window Sec-GPC; Sec-GPC in Private windows as Firefox; beacon on; no temporary-redirect prompts)',
    prefs.queryStrip === false && prefs.gpc === false && prefs.gpcPb === true && prefs.xOriginTrim === 0 && prefs.beacon === true && prefs.tempRedirect === false && prefs.btpMode === 3 && prefs.subresourceAuth === 2,
    `query_stripping=${prefs.queryStrip}, gpc=${prefs.gpc}, gpc_private=${prefs.gpcPb}, xorigin_trim=${prefs.xOriginTrim}, beacon=${prefs.beacon}, prompt_temp_redirect=${prefs.tempRedirect}, btp=${prefs.btpMode}, subresource_auth=${prefs.subresourceAuth}`
  );
  check(
    'TLS and network prefs match stock Firefox (no ML-KEM-1024, no ML-DSA, IPv4 preferred, 6 persistent connections per server, HTTP/3 on, DoH over GET)',
    prefs.mlkem1024 === false && prefs.mldsa === false && prefs.preferIPv6 === false && prefs.perServer === 6 && prefs.http3 === true && prefs.trrUseGet === true,
    `security.tls.enable_mlkem1024=${prefs.mlkem1024}, security.tls.enable_mldsa=${prefs.mldsa}, network.dns.preferIPv6=${prefs.preferIPv6}, network.http.max-persistent-connections-per-server=${prefs.perServer}, network.http.http3.enable=${prefs.http3}, network.trr.useGET=${prefs.trrUseGet}`
  );
  check('WebGL is on with no per-site permission prompt (Firefox behaviour)', prefs.webglPrompt === false, `librewolf.webgl.prompt=${prefs.webglPrompt}`);
  check('HTTPS-Only mode on', prefs.httpsOnly === true, '');
  check(
    'HTTP/3 is on like stock Firefox; 0-RTT early data stays off (replay protection; does not change the TLS ClientHello)',
    prefs.http3 === true && prefs.http3ZeroRtt === false && prefs.tlsZeroRtt === false,
    `network.http.http3.enable=${prefs.http3}, network.http.http3.enable_0rtt=${prefs.http3ZeroRtt}, security.tls.enable_0rtt_data=${prefs.tlsZeroRtt}`
  );
  check(
    'Revocation checking matches stock Firefox (CRLite mode 2 plus OCSP stapling); plain OCSP queries stay off so CAs do not learn which sites you visit',
    prefs.crlite === 2 && prefs.ocsp === 0 && prefs.ocspRequire === false,
    `security.pki.crlite_mode=${prefs.crlite}, security.OCSP.enabled=${prefs.ocsp}, security.OCSP.require=${prefs.ocspRequire}`
  );
  check(
    'Security hardening is at least as strong as stock Firefox (HTTPS-Only on, strict certificate pinning, no auto-trusted MITM roots, punycode host names shown, no EU QWAC trust anchors)',
    prefs.httpsOnly === true && prefs.pinning === 2 && prefs.mitmRoots === false && prefs.punycode === true && prefs.qwacs === false,
    `dom.security.https_only_mode=${prefs.httpsOnly}, security.cert_pinning.enforcement_level=${prefs.pinning}, mitm.auto_enable_enterprise_roots=${prefs.mitmRoots}, network.IDN_show_punycode=${prefs.punycode}, security.qwacs.enabled=${prefs.qwacs}`
  );
  // DoH over GET to Quad9 (0.3.13): switch to strict DoH only (mode 3, no system
  // fallback) and load a fresh HTTPS page. If Quad9 rejected the GET query, the
  // load would fail with a DNS error page. Mode is cleared afterwards (back to the
  // shipped default 2, DoH with system fallback).
  try {
    await chromeEval('Services.prefs.setIntPref("network.trr.mode", 3); return true;');
    let dohTitle = '';
    let dohUrl = '';
    try {
      await goto(`https://example.net/?vf_doh=${Date.now()}`, 3500);
      await sleep(900);
      dohTitle = String(await asyncEval('return document.title || "";'));
      dohUrl = String(await currentUrl());
    } catch (error) {
      dohTitle = String((error && error.message) || error);
    }
    check(
      'DoH over GET to Quad9 works: with strict DoH only (mode 3) a fresh HTTPS page loads',
      /example\.net/i.test(dohUrl) && /Example Domain/i.test(dohTitle),
      `url=${dohUrl}, title=${JSON.stringify(dohTitle)}`
    );
  } catch (error) {
    note('DoH over GET to Quad9', String((error && error.message) || error).slice(0, 160));
  } finally {
    try { await chromeEval('Services.prefs.clearUserPref("network.trr.mode"); return true;'); } catch {}
  }
  check(
    'Normal mode keeps history, cookies, site data and cache (no clear-on-shutdown)',
    prefs.sanitizeOnShutdown === false && prefs.clearHistory === false && prefs.clearCookies === false && prefs.clearForm === false && prefs.clearFormData === false && prefs.clearCache === false && prefs.clearSite === false && prefs.privateAutostart === false && prefs.historyEnabled === true,
    `sanitizeOnShutdown=${prefs.sanitizeOnShutdown}, clearHistory=${prefs.clearHistory}, clearCookies=${prefs.clearCookies}, clearFormData=${prefs.clearFormData}, historyEnabled=${prefs.historyEnabled}, privateAutostart=${prefs.privateAutostart} (browser.sessionstore.resume_from_crash=${prefs.resumeFromCrash} is forced off by geckodriver during automation; the shipped config sets it true and cfgExpect checks that)`
  );
  // WebDriver's RecommendedPreferences forces browser.urlbar.suggest.searches=false for
  // automation sessions only (it overrides the default branch at session start), so the
  // shipped address-bar suggestion default is checked in the config layer below
  // (cfgExpect: browser.urlbar.suggest.searches = true) and the rest are read live here.
  check(
    'Search suggestions on in normal windows, off in Private windows; form history on',
    prefs.suggest === true && prefs.urlbarHistory === true && prefs.formfill === true && prefs.suggestPrivate === false,
    `suggest=${prefs.suggest}, urlbarHistory=${prefs.urlbarHistory}, suggestPrivate=${prefs.suggestPrivate}, formfill=${prefs.formfill} (address-bar suggest default from config; WebDriver forces ${prefs.urlbarSearches} in automation)`
  );
  check('Disk cache on for faster repeat loads (500 MB cap)', prefs.diskCache === true && prefs.diskCapacity === 512000, `diskCache=${prefs.diskCache}, capacity=${prefs.diskCapacity} KB`);
  check(
    'Hardware video decoding is on and the video memory cache is 256 MB (Private windows keep video in memory only)',
    prefs.hwDecode === true && prefs.memCache === 262144 && prefs.forceMemCache === true,
    `media.hardware-video-decoding.enabled=${prefs.hwDecode}, media.memory_cache_max_size=${prefs.memCache} KB, media memory cache in Private windows only=${prefs.forceMemCache}`
  );
  // Import: Firefox's migration wizard is built in and enabled by default; Veilfinch
  // only has to unblock it in policies.json. What each browser migrates depends on
  // the engine's migrator modules (Firefox/Chrome/Edge checked here).
  let importPolicy = null;
  try {
    importPolicy = JSON.parse(readFileSync(join(STAGE, 'engine', 'distribution', 'policies.json'), 'utf8'));
  } catch {
    importPolicy = null;
  }
  const migPy = 'import sys, zipfile, json\nz = zipfile.ZipFile(sys.argv[1])\nnames = z.namelist()\nwant = ["ChromeProfileMigrator.sys.mjs", "EdgeProfileMigrator.sys.mjs", "FirefoxProfileMigrator.sys.mjs"]\nprint(json.dumps({w: any(n.endswith(w) for n in names) for w in want}))';
  const migRun = spawnSync('python', ['-c', migPy, join(STAGE, 'engine', 'browser', 'omni.ja')], { encoding: 'utf8' });
  let migrators = {};
  try {
    migrators = JSON.parse((migRun.stdout || '').trim());
  } catch {
    migrators = {};
  }
  const migFound = ['ChromeProfileMigrator.sys.mjs', 'EdgeProfileMigrator.sys.mjs', 'FirefoxProfileMigrator.sys.mjs'].filter((k) => migrators[k] === true);
  const importPolicyOk = Boolean(importPolicy && importPolicy.policies && importPolicy.policies.DisableProfileImport === false);
  check(
    'Import wizard unblocked by policy and Firefox/Chrome/Edge migrators present',
    importPolicyOk && migFound.length === 3,
    `DisableProfileImport=${importPolicyOk ? 'false' : 'missing'}, migrators found: ${migFound.length}/3`
  );
  check('Firefox account / Sync available, telemetry and studies off', prefs.fxAccounts === true && prefs.telemetryUpload === false && prefs.studies === false, '');
  check('Unsigned local add-ons allowed', prefs.signaturesRequired === false, '');

  const ua = await asyncEval('return navigator.userAgent;');
  check('Browser reports the standard Firefox ESR 153 user agent (no extra token)', /Firefox\/153\.0/.test(ua) && !/Veilfinch|LibreWolf/i.test(ua), ua);

  /* 5. Password manager, autofill and DRM defaults in the shipped config layer.
   * (WebDriver forces the same prefs to false on its default branch while a test
   * session runs, so the effective product defaults are read from the config.) */
  const cfgText = readFileSync(join(STAGE, 'engine', 'veilfinch.cfg'), 'utf8');
  // Since 0.4.7 every one of these is a default (kind 'defaultPref'): the build turns the
  // base's pref() lines into defaultPref too, so Settings switches stick.
  const cfgExpect = [
    ['signon.rememberSignons', 'true'],
    ['signon.autofillForms', 'true'],
    ['extensions.formautofill.addresses.enabled', 'true'],
    ['extensions.formautofill.creditCards.enabled', 'true'],
    ['media.eme.enabled', 'true', 'defaultPref'],
    ['media.gmp-widevinecdm.enabled', 'true', 'defaultPref'],
    ['media.gmp-manager.updateEnabled', 'true', 'defaultPref'],
    ['media.eme.require-app-approval', 'false', 'defaultPref'],
    ['media.gmp-widevinecdm.allow-chromium-update', 'true'],
    ['media.autoplay.default', '0'],
    ['media.hardware-video-decoding.enabled', 'true', 'defaultPref'],
    ['media.memory_cache_max_size', '262144'],
    ['browser.newtab.preload', 'false'],
    ['browser.toolbars.bookmarks.visibility', '"newtab"', 'defaultPref'],
    ['xpinstall.signatures.required', 'false'],
    ['privacy.resistFingerprinting', 'false'],
    ['librewolf.webgl.prompt', 'false', 'defaultPref'],
    ['browser.contentblocking.category', '"standard"', 'defaultPref'],
    ['privacy.history.custom', 'false', 'defaultPref'],
    ['privacy.globalprivacycontrol.enabled', 'false'],
    ['privacy.globalprivacycontrol.pbmode.enabled', 'true'],
    ['network.trr.useGET', 'true'],
    ['network.http.referer.XOriginTrimmingPolicy', '0', 'defaultPref'],
    ['beacon.enabled', 'true', 'defaultPref'],
    ['network.http.prompt-temp-redirect', 'false', 'defaultPref'],
    ['network.auth.subresource-http-auth-allow', '2', 'defaultPref'],
    ['network.cookie.cookieBehavior.optInPartitioning', 'false'],
    ['network.cookie.cookieBehavior.optInPartitioning.pbmode', 'false'],
    ['security.tls.enable_mlkem1024', 'false'],
    ['security.tls.enable_mldsa', 'false'],
    ['network.dns.preferIPv6', 'false'],
    ['network.http.max-persistent-connections-per-server', '6'],
    ['privacy.trackingprotection.allow_list.convenience.enabled', 'true'],
    ['privacy.sanitize.sanitizeOnShutdown', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.browsingHistoryAndDownloads', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.cookiesAndStorage', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.historyFormDataAndDownloads', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.cache', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.siteSettings', 'false', 'defaultPref'],
    ['privacy.clearOnShutdown_v2.formdata', 'false', 'defaultPref'],
    ['network.cookie.lifetimePolicy', '0', 'defaultPref'],
    ['browser.sessionstore.resume_from_crash', 'true', 'defaultPref'],
    ['browser.privatebrowsing.autostart', 'false'],
    ['browser.sessionstore.privacy_level', '0'],
    ['browser.privacySegmentation.createdShortcut', 'true'],
    ['librewolf.browser.createdShortcut', 'true'],
    ['places.history.enabled', 'true'],
    ['browser.formfill.enable', 'true'],
    ['browser.search.suggest.enabled', 'true'],
    ['browser.search.suggest.enabled.private', 'false'],
    ['browser.urlbar.suggest.searches', 'true'],
    ['browser.urlbar.suggest.history', 'true'],
    ['browser.cache.disk.enable', 'true'],
    ['browser.cache.disk.capacity', '512000'],
    ['browser.sessionstore.interval', '60000'],
    ['app.support.baseURL', '"https://support.mozilla.org/1/firefox/%VERSION%/%OS%/%LOCALE%/"'],
    ['app.update.url.manual', '"https://veilfinch.com/changelog.html"'],
    ['app.releaseNotesURL', '"https://veilfinch.com/changelog.html"'],
    ['librewolf.eme.warning.infoURL', '"https://support.mozilla.org/kb/enable-drm"'],
    ['identity.fxaccounts.enabled', 'true'],
  ];
  const cfgBad = [];
  for (const [pref, want, kind = 'defaultPref'] of cfgExpect) {
    const got = cfgLastSetting(cfgText, pref);
    if (!got || got.kind !== kind || got.value !== want) cfgBad.push(`${pref}=${got ? got.kind + ':' + got.value : 'missing'}`);
  }
  check(
    'uBlock Origin is installed enabled by default and pinned on the toolbar',
    (() => {
      try {
        const pol = JSON.parse(readFileSync(join(STAGE, 'engine', 'distribution', 'policies.json'), 'utf8'));
        const ext = pol.policies.ExtensionSettings || {};
        const ub = Object.entries(ext).find(([k]) => k === 'uBlock0@raymondhill.net');
        const active = addons[UBLOCK_ID] && addons[UBLOCK_ID].active === true;
        return Boolean(ub && ub[1].installation_mode === 'normal_installed' && ub[1].private_browsing === true && active);
      } catch {
        return false;
      }
    })(),
    `policy normal_installed + private_browsing, active=${Boolean(addons[UBLOCK_ID] && addons[UBLOCK_ID].active)}`
  );
  const ublockUi = await chromeEval(
    `const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
     const a = await AddonManager.getAddonByID("uBlock0@raymondhill.net");
     const st = JSON.parse(Services.prefs.getStringPref("browser.uiCustomization.state", "{}"));
     const placements = st.placements || {};
     const nav = placements["nav-bar"] || [];
     const widget = a && a.id === "uBlock0@raymondhill.net" ? "ublock0_raymondhill_net-browser-action" : "";
     return { userDisabled: a ? a.userDisabled : null, appDisabled: a ? a.appDisabled : null, active: a ? a.isActive : null, pinned: nav.indexOf("ublock0_raymondhill_net-browser-action") >= 0, widget };`
  );
  check(
    'uBlock Origin is enabled for the user (not disabled) and pinned in the toolbar',
    ublockUi.userDisabled === false && ublockUi.appDisabled === false && ublockUi.active === true && ublockUi.pinned === true,
    `userDisabled=${ublockUi.userDisabled}, appDisabled=${ublockUi.appDisabled}, active=${ublockUi.active}, pinned=${ublockUi.pinned}`
  );

  // Browser theme switch (menu > Add-ons and themes > Themes; Settings > Appearance links
  // to it): Light and Dark built-in themes exist and userChrome.css changes the toolbar
  // colours for each. The check enables the real theme add-ons via AddonManager; the
  // about:addons Themes list itself was not clicked through by this script.
  let themeSwitch = null;
  try {
    themeSwitch = await chromeEval(
      `const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
       const light = await AddonManager.getAddonByID("firefox-compact-light@mozilla.org");
       const dark = await AddonManager.getAddonByID("firefox-compact-dark@mozilla.org");
       const fallback = await AddonManager.getAddonByID("default-theme@mozilla.org");
       const readColors = () => {
         const cs = getComputedStyle(document.documentElement);
         const nb = document.getElementById("nav-bar");
         const ub = document.querySelector(".urlbar-background");
         const ubInput = document.getElementById("urlbar");
         return { toolbarBg: nb ? getComputedStyle(nb).backgroundColor : "", accent: cs.getPropertyValue("--lwt-accent-color").trim(), field: cs.getPropertyValue("--lwt-toolbar-field-background-color").trim(), urlbarBg: ub ? getComputedStyle(ub).backgroundColor : "", boxBg: ubInput ? getComputedStyle(ubInput).getPropertyValue("--urlbar-box-background-color").trim() : "" };
       };
       await light.enable();
       await new Promise((r) => setTimeout(r, 1500));
       const lightColors = readColors();
       await dark.enable();
       await new Promise((r) => setTimeout(r, 1500));
       const darkColors = readColors();
       if (fallback) await fallback.enable();
       await new Promise((r) => setTimeout(r, 1000));
       return { light: light ? light.isActive : null, dark: dark ? dark.isActive : null, lightColors, darkColors, restored: Services.prefs.getStringPref("extensions.activeThemeID", "") };`
    );
  } catch (error) {
    note('Theme switch test', String((error && error.message) || error).slice(0, 200));
  }
  check(
    'Built-in Light and Dark themes exist and switch the browser chrome colours (userChrome.css light + dark)',
    Boolean(themeSwitch) && themeSwitch.lightColors.toolbarBg === 'rgb(250, 246, 236)' && themeSwitch.darkColors.toolbarBg === 'rgb(15, 29, 23)' && themeSwitch.lightColors.field !== themeSwitch.darkColors.field,
    themeSwitch ? `light toolbar ${themeSwitch.lightColors.toolbarBg} / field ${themeSwitch.lightColors.field}, dark toolbar ${themeSwitch.darkColors.toolbarBg} / field ${themeSwitch.darkColors.field}` : 'theme probe failed'
  );
  check(
    'Address bar background and buttons follow the Veilfinch theme (dark green / light paper, no Firefox gray-purple)',
    Boolean(themeSwitch) && themeSwitch.lightColors.urlbarBg === 'rgb(255, 255, 255)' && ['rgb(19, 36, 28)', 'rgb(24, 44, 34)', 'rgb(16, 32, 26)'].includes(themeSwitch.darkColors.urlbarBg) && themeSwitch.lightColors.boxBg === '#f2eee3' && themeSwitch.darkColors.boxBg === '#1b3227',
    themeSwitch ? `light urlbar ${themeSwitch.lightColors.urlbarBg} box ${themeSwitch.lightColors.boxBg}, dark urlbar ${themeSwitch.darkColors.urlbarBg} box ${themeSwitch.darkColors.boxBg}` : 'theme probe failed'
  );
  check('Ask to save passwords is on (config default)', cfgLastSetting(cfgText, 'signon.rememberSignons')?.value === 'true', '');
  check('Password autofill is on (config default)', cfgLastSetting(cfgText, 'signon.autofillForms')?.value === 'true', '');
  check('Address and credit-card autofill are on (config default)', cfgLastSetting(cfgText, 'extensions.formautofill.addresses.enabled')?.value === 'true' && cfgLastSetting(cfgText, 'extensions.formautofill.creditCards.enabled')?.value === 'true', '');
  check('Widevine DRM is on (config default)', cfgLastSetting(cfgText, 'media.eme.enabled')?.value === 'true' && cfgLastSetting(cfgText, 'media.gmp-widevinecdm.enabled')?.value === 'true', '');
  check('All layered config defaults are unlocked defaults', cfgBad.length === 0, cfgBad.length ? cfgBad.join(', ') : `${cfgExpect.length} prefs checked`);

  /* 6. Video codecs + real MP4 / WebM playback (local files) */
  await goto(`${BASE}/`, 400);
  const codecs = await asyncEval(
    `const v = document.createElement("video");
     const r = {};
     r.mp4 = v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
     r.webm = v.canPlayType('video/webm; codecs="vp9, opus"');
     r.webmVP8 = v.canPlayType('video/webm; codecs="vp8, vorbis"');
     r.av1 = v.canPlayType('video/mp4; codecs="av01.0.05M.08"');
     r.mseH264 = typeof MediaSource !== "undefined" && MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
     return r;`
  );
  check('H.264/AAC (MP4) codec supported', codecs.mp4 === 'probably' && codecs.mseH264 === true, `canPlayType=${codecs.mp4}`);
  check('VP9/Opus (WebM) codec supported', codecs.webm === 'probably', `canPlayType=${codecs.webm}`);
  check('AV1 codec supported', codecs.av1 === 'probably', `canPlayType=${codecs.av1}`);

  // LibreWolf's librewolf.webgl.prompt blocks WebGL until the user clicks Allow in a
  // per-site prompt ("WebGL is currently disabled."); Veilfinch turns the prompt off
  // (pref in veilfinch.cfg), so WebGL 1 and WebGL 2 work on a fresh profile like Firefox.
  const webgl = await asyncEval(
    `function probe(kind) {
       const c = document.createElement("canvas");
       let msg = "";
       c.addEventListener("webglcontextcreationerror", (e) => { msg = e.statusMessage || ""; });
       let gl = null;
       try { gl = c.getContext(kind); } catch (e) { msg += " EXC:" + e; }
       return { ok: !!gl, msg, renderer: gl ? String(gl.getParameter(gl.RENDERER) || "") : "" };
     }
     const one = probe("webgl");
     const two = probe("webgl2");
     return { webgl1: one.ok, webgl2: two.ok, msg: one.msg || two.msg, renderer: one.renderer || two.renderer };`
  );
  check(
    'WebGL 1 and WebGL 2 work on a fresh profile without a per-site permission prompt',
    webgl.webgl1 === true && webgl.webgl2 === true,
    `webgl1=${webgl.webgl1}, webgl2=${webgl.webgl2}${webgl.msg ? `, "${webgl.msg}"` : ''}${webgl.renderer ? `, ${webgl.renderer}` : ''}`
  );

  for (const [label, file] of [['MP4 (H.264/AAC)', '/flower.mp4'], ['WebM (VP9/Opus)', '/flower.webm']]) {
    const play = await asyncEval(
      `const v = document.createElement("video");
       v.muted = true; v.playsInline = true; v.src = __a[0]; v.style.width = "160px";
       document.body.appendChild(v);
       let playError = null;
       try { await v.play(); } catch (e) { playError = String(e); }
       await new Promise((r) => setTimeout(r, 1600));
       const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
       const out = { t: v.currentTime, width: v.videoWidth, height: v.videoHeight, ready: v.readyState, paused: v.paused, playError, err: v.error ? v.error.code : null, total: q ? q.totalVideoFrames : null, dropped: q ? q.droppedVideoFrames : null };
       v.pause(); v.remove();
       return out;`,
      [file]
    );
    check(
      `Real playback: ${label}, no dropped frames`,
      play.t > 0.15 && play.width > 0 && play.paused === false && play.total > 10 && play.dropped === 0,
      `t=${play.t.toFixed(2)}s, ${play.width}x${play.height}, readyState=${play.ready}, frames=${play.total}, dropped=${play.dropped}`
    );
    if (play.playError) note(`${label} play() note`, play.playError);
  }

  /* Widevine/EME is checked by direct launch in section 13: geckodriver/WebDriver
   * forces media.gmp-manager.updateEnabled=false, which stops the on-demand CDM
   * download (stock Firefox fails the same way inside WebDriver). */

  /* 6b. YouTube best-effort: load a watch page and see whether the video element plays. */
  try {
    await goto('https://www.youtube.com/watch?v=jNQXAC9IVRw', 4500);
    let yt = { title: '', ready: 0, t: 0, duration: 0, paused: true, err: null };
    for (let poll = 0; poll < 8; poll++) {
      yt = await asyncEval(
        `const v = document.querySelector("video");
         return { title: document.title, ready: v ? v.readyState : 0, t: v ? v.currentTime : 0, duration: v ? (v.duration || 0) : 0, paused: v ? v.paused : true, err: v && v.error ? v.error.code : null };`
      );
      if (yt.t > 0.2 || yt.ready >= 3) break;
      await sleep(1500);
    }
    if (yt.t > 0.2 && yt.ready >= 2) {
      check('YouTube: a video plays on youtube.com (best-effort)', yt.t > 0.2, `title="${String(yt.title).slice(0, 60)}", t=${Number(yt.t).toFixed(2)}s, readyState=${yt.ready}`);
    } else {
      note('YouTube playback', `not confirmed in headless test: title="${String(yt.title).slice(0, 60)}", readyState=${yt.ready}, t=${Number(yt.t).toFixed(2)}s, paused=${yt.paused}, error=${yt.err}`);
    }
  } catch (error) {
    note('YouTube playback', `check could not run: ${String((error && error.message) || error).slice(0, 160)}`);
  }

  /* 6c. Netflix sign-in page best-effort: third-party cookies are stored partitioned to the
   * top-level site (Firefox Total Cookie Protection), not rejected. LibreWolf's
   * network.cookie.cookieBehavior.optInPartitioning=true rejected every foreign cookie without
   * the "Partitioned" attribute; on netflix.com that killed Google reCAPTCHA's _GRECAPTCHA
   * cookie inside the sign-in page's third-party reCAPTCHA frame. */
  try {
    await chromeEval('Services.console.reset(); return true;');
    await goto('https://www.netflix.com/login', 5000);
    let nf = { loaded: false, title: '', cookie: null, rejected: [], warned: [] };
    for (let poll = 0; poll < 8; poll++) {
      let page = { url: '', title: '', hasEmail: false };
      try {
        page = await asyncEval('return { url: location.href, title: document.title, hasEmail: !!document.querySelector("input[name=\'userLoginId\'], input[type=\'email\'], input[name=\'email\']") };');
      } catch {
        page = { url: '', title: '', hasEmail: false };
      }
      const jar = await chromeEval(
        `const msgs = (Services.console.getMessageArray() || []).map((m) => { try { return String(m.message || m.errorMessage || ""); } catch (e) { return ""; } });
         const cookie = Services.cookies.cookies.find((c) => c.name === "_GRECAPTCHA" && /(^|\\.)google\\.com$/.test(c.host));
         return {
           cookie: cookie ? { host: cookie.host, partitionKey: (() => { const oa = cookie.originAttributes; return typeof oa === "string" ? oa : (oa && oa.partitionKey) || ""; })() } : null,
           rejected: msgs.filter((s) => /Cookie .* has been rejected because it is foreign and does not have the .Partitioned/.test(s)).map((s) => s.slice(0, 200)),
           warned: msgs.filter((s) => /will soon be rejected because it is foreign and does not have the .Partitioned/.test(s)).length,
           blockedLogs: msgs.filter((s) => /logs\.netflix\.com|cookies-data\.onetrust\.io/.test(s) && /CORS|Cross-Origin|blocked|NetworkError|NS_ERROR/.test(s)).map((s) => s.slice(0, 180)),
         };`
      );
      nf = { loaded: /netflix\.com/.test(page.url) && page.hasEmail, title: page.title, cookie: jar.cookie, rejected: jar.rejected, warned: jar.warned, blockedLogs: jar.blockedLogs };
      if (nf.loaded && (nf.cookie || nf.rejected.length)) break;
      await sleep(1500);
    }
    let nfLogs = [];
    try {
      const perf = await asyncEval(
        `return performance.getEntriesByType("resource").map((e) => { let host = ""; try { host = new URL(e.name).hostname; } catch (x) {} return { host, name: e.name.slice(0, 180), status: e.responseStatus || 0, size: e.transferSize || 0 }; }).filter((e) => /(^|\\.)logs\\.netflix\\.com$/i.test(e.host) || /(^|\\.)cookies-data\\.onetrust\\.io$/i.test(e.host));`
      );
      nfLogs = (perf || []).filter((e) => /(^|\.)logs\.netflix\.com$/i.test(e.host));
    } catch {
      nfLogs = [];
    }
    let nfLivePolicy = null;
    try {
      nfLivePolicy = await chromeEval('try { const p = Services.policies.getExtensionPolicy("uBlock0@raymondhill.net"); return (p && p.toAdd && p.toAdd.trustedSiteDirectives) || null; } catch (e) { return null; }');
    } catch {
      nfLivePolicy = null;
    }
    if (!nf.loaded) {
      note('Netflix sign-in page third-party cookies', `check could not run: netflix.com/login did not load a sign-in form (${String(nf.title || '').slice(0, 60) || 'offline?'})`);
    } else {
      const pk = nf.cookie ? nf.cookie.partitionKey : '';
      check(
        'Netflix sign-in page: third-party cookies are stored partitioned to netflix.com instead of rejected (Google reCAPTCHA _GRECAPTCHA cookie)',
        nf.rejected.length === 0 && !!nf.cookie && /netflix\.com/.test(pk),
        `rejected=${nf.rejected.length}${nf.rejected.length ? ' (' + nf.rejected[0] + ')' : ''}, warned=${nf.warned}, _GRECAPTCHA=${nf.cookie ? nf.cookie.host + ' partitionKey=' + pk : 'missing'}`
      );
    }
    check(
      'Netflix sign-in page: uBlock Origin receives the netflix.com trustedSiteDirectives managed setting',
      Array.isArray(nfLivePolicy) && nfLivePolicy.includes('netflix.com'),
      `getExtensionPolicy(uBlock0@raymondhill.net).toAdd.trustedSiteDirectives=${JSON.stringify(nfLivePolicy)}`
    );
    check(
      'Netflix sign-in page: Netflix log requests (logs.netflix.com) are sent and answered with HTTP 200, with no blocking/CORS errors',
      nfLogs.length > 0 && nfLogs.every((e) => e.status === 200) && (!nf.blockedLogs || nf.blockedLogs.length === 0),
      `logs=${nfLogs.length}${nfLogs.length ? ' (' + nfLogs.map((e) => `${e.status}:${e.name.replace(/^https?:\/\//, '').slice(0, 55)}`).slice(0, 3).join(', ') + ')' : ''}, blockedErrors=${(nf.blockedLogs || []).length}${nf.blockedLogs && nf.blockedLogs.length ? ' (' + nf.blockedLogs[0] + ')' : ''}`
    );
  } catch (error) {
    note('Netflix sign-in page third-party cookies', `check could not run: ${String((error && error.message) || error).slice(0, 160)}`);
  }

  /* 6d. TLS fingerprint best-effort: the TLS ClientHello must match stock Firefox ESR 153,
   * not LibreWolf's CNSA 2.0 profile (ML-KEM-1024 key share = group 514, ML-DSA signature
   * schemes 0x0904-0x0906). Measured with tls.peet.ws/api/all; the expected JA3, JA4 and
   * peetprint are those of stock Firefox ESR 153.9.0 on the same PC. */
  try {
    const FF_JA3 = '424f6d9c8b8928c0a0489a4f1a0f3e89';
    const FF_JA4 = 't13d1517h2_8daaf6152771_3cbfd9057e0d';
    const FF_PEET = '252fdf300c76f2fc5361d71a55bc85a1';
    await goto('https://tls.peet.ws/api/all', 2500);
    let fp = null;
    for (let i = 0; i < 8 && !fp; i++) {
      await sleep(700);
      try {
        const raw = await asyncEval('const tab = document.querySelector(".tabs-menu-item.rawdata a"); if (tab) tab.click(); await new Promise((r) => setTimeout(r, 300)); const el = document.querySelector("#rawdata-panel, .rawdata-panel, [id*=raw]"); const t = document.body.innerText || ""; return { raw: el ? (el.innerText || "") : "", text: t };');
        const cand = /^\s*\{/.test(raw.raw || '') ? raw.raw : raw.text;
        const s = cand.indexOf('{');
        const e = cand.lastIndexOf('}');
        if (s >= 0 && e > s) fp = JSON.parse(cand.slice(s, e + 1));
      } catch {}
    }
    if (!fp || !fp.tls) {
      note('TLS fingerprint (tls.peet.ws)', 'check could not run: tls.peet.ws/api/all did not load (offline?)');
    } else {
      const t = fp.tls;
      const groups = (t.extensions || []).filter((x) => /supported_groups/.test(x.name || '')).flatMap((x) => x.supported_groups || []).join(',');
      const sigalgs = (t.extensions || []).filter((x) => /signature_algorithms/.test(x.name || '')).flatMap((x) => x.signature_algorithms || []).join(',');
      check(
        'TLS ClientHello matches stock Firefox ESR 153 (JA3, JA4, peetprint; no ML-KEM-1024 group and no ML-DSA signatures from LibreWolf)',
        t.ja3_hash === FF_JA3 && t.ja4 === FF_JA4 && t.peetprint_hash === FF_PEET && !/Unknown curve 514|MLKEM1024/.test(groups) && !/0x90[456]/i.test(sigalgs),
        `JA3=${t.ja3_hash}, JA4=${t.ja4}, peetprint=${t.peetprint_hash}; groups: ${groups}; sigalgs: ${sigalgs}`
      );
    }
  } catch (error) {
    note('TLS fingerprint (tls.peet.ws)', `check could not run: ${String((error && error.message) || error).slice(0, 160)}`);
  }

  /* 7. uBlock Origin blocks ads/trackers on a live page; no bundled add-on rewrites links
   * (ClearURLs is gone; uBlock Origin's own default filters remove tracking tags such as
   * utm_* and tctx on many links, and the engine's query-stripping list does not touch
   * Netflix parameters).
   * Scripts injected by WebDriver itself (and pages served from loopback) are not
   * filtered by uBlock Origin or Enhanced Tracking Protection - stock LibreWolf behaves
   * the same way - so the ad-block check uses a normal HTTPS page that loads its own
   * bait requests and prints a score. */
  let adScore = null;
  let blockPageLoaded = false;
  for (let attempt = 1; attempt <= 3 && adScore === null; attempt++) {
    try {
      await goto('https://adblock-tester.com/', 3000);
    } catch (error) {
      note('uBlock Origin test page load', String((error && error.message) || error));
    }
    for (let poll = 0; poll < 6; poll++) {
      let text = '';
      try {
        text = await asyncEval('return document.body ? document.body.innerText : "";');
      } catch {
        text = '';
      }
      if (/AdBlock Tester/i.test(text)) blockPageLoaded = true;
      const m = /(\d+)\s*points out of 100/i.exec(text);
      if (m) {
        adScore = Number(m[1]);
        break;
      }
      await sleep(2000);
    }
    if (adScore === null && attempt < 3) await sleep(2000);
  }
  if (blockPageLoaded) {
    check('uBlock Origin blocks ads and trackers (live adblock-tester.com page)', adScore !== null && adScore >= 90, adScore === null ? 'score did not appear on the page' : `${adScore} points out of 100`);
  } else {
    note('uBlock Origin live blocking test', 'skipped: adblock-tester.com did not load (no internet connection from the browser?)');
  }

  // uBlock Origin's default filters drop tracking tags such as utm_source and tctx
  // (the engine's query-stripping list does not: with uBlock Origin off, a netflix.com
  // link kept every parameter in the 0.3.10 check). What must survive is Netflix's
  // episode/season selector jbv (which ClearURLs removed) together with ordinary
  // parameters.
  await goto('https://example.com/?utm_source=veilfinch&utm_campaign=test&jbv=80057281&tctx=abc123&keep=1', 2500);
  const keptUrl = await currentUrl();
  check(
    'No add-on rewrites links: Netflix-style jbv and ordinary parameters survive (ClearURLs gone)',
    /[?&]jbv=80057281/.test(keptUrl) && /[?&]keep=1/.test(keptUrl),
    keptUrl
  );

  /* 8. Saved password storage + autofill in a login form */
  const loginOrigin = BASE;
  // WebDriver forced the password prefs off on the default branch; turn them back on
  // on the user branch so the real login manager and autofill code run in this session.
  const stored = await chromeEval(
    `Services.prefs.setBoolPref("signon.rememberSignons", true);
     Services.prefs.setBoolPref("signon.autofillForms", true);
     const existing = await Services.logins.searchLoginsAsync({ origin: __a[0] });
     for (const l of existing) { await Services.logins.removeLogin(l); }
     const login = Components.classes["@mozilla.org/login-manager/loginInfo;1"].createInstance(Components.interfaces.nsILoginInfo);
     login.init(__a[0], __a[0], null, "finch@example.org", "correct-horse-42", "user", "pass");
     await Services.logins.addLoginAsync(login);
     const found = await Services.logins.searchLoginsAsync({ origin: __a[0] });
     const count = await Services.logins.countLoginsAsync(__a[0], __a[0], null);
     return { count: found.length, countAll: count, prefs: { remember: Services.prefs.getBoolPref("signon.rememberSignons"), autofill: Services.prefs.getBoolPref("signon.autofillForms") } };`,
    [loginOrigin]
  );
  check('Password manager stores a saved login', stored.count === 1 && stored.countAll === 1, `${stored.count} login(s) for ${loginOrigin}`);

  await goto(`${BASE}/login`, 3000);
  const autofill = await asyncEval(
    `const u = document.getElementById("user"); const p = document.getElementById("pass");
     return { user: u ? u.value : null, pass: p ? p.value : null, focused: document.activeElement ? document.activeElement.id : null };`
  );
  check('Saved login autofills the login form', autofill.user === 'finch@example.org' && autofill.pass === 'correct-horse-42', `user="${autofill.user}", password ${autofill.pass ? 'filled' : 'empty'}`);

  /* 9. Bookmarks, cookies, history during the session */
  const bookmarkGuid = await chromeEval(
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     const inserted = await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/veilfinch-bookmark", title: "Veilfinch bookmark check" });
     const guid = typeof inserted === "string" ? inserted : inserted.guid;
     const entry = await PlacesUtils.bookmarks.fetch(guid);
     return { guid, title: entry && entry.title, url: entry && entry.url && entry.url.href };`
  );
  check('Bookmark saved to the bookmarks toolbar', bookmarkGuid.title === 'Veilfinch bookmark check' && bookmarkGuid.url === 'https://example.org/veilfinch-bookmark', bookmarkGuid.guid);

  await goto(`${BASE}/setcookie`, 1800);
  await goto('https://example.com/', 1800);
  let visitsBefore = null;
  try {
    visitsBefore = queryDb('places.sqlite', "select count(*) c from moz_historyvisits v join moz_places p on p.id = v.place_id where p.url like 'https://example.com/%'")[0].c;
  } catch (error) {
    note('History read before shutdown', `could not read places.sqlite while running: ${error.message}`);
  }

  /* 10. Shut down cleanly, then inspect the profile on disk */
  await endSession();
  let visitsAfter = -1;
  try {
    visitsAfter = queryDb('places.sqlite', "select count(*) c from moz_historyvisits v join moz_places p on p.id = v.place_id where p.url like 'https://example.com/%' or p.url like 'http://127.0.0.1:%'")[0].c;
  } catch (error) {
    note('History read after shutdown', error.message);
  }
  check('Browsing history is KEPT after a clean shutdown (normal mode)', visitsAfter > 0 && (visitsBefore === null || (visitsBefore > 0 && visitsAfter >= visitsBefore)), visitsBefore === null ? `visits after shutdown: ${visitsAfter}` : `visits before ${visitsBefore} -> after ${visitsAfter}`);
  let cookieRows = [];
  try {
    cookieRows = queryDb('cookies.sqlite', "select name, value, expiry from moz_cookies where name = 'vf_cookie'");
  } catch (error) {
    note('Cookie database read', error.message);
  }
  check(
    'Login cookie (HttpOnly, with its own expiry) is kept after shutdown',
    cookieRows.length === 1 && cookieRows[0].value === 'persist1' && Number(cookieRows[0].expiry) > Date.now(),
    cookieRows.length ? `vf_cookie=persist1, expiry ${new Date(Number(cookieRows[0].expiry)).toISOString().slice(0, 10)}` : 'cookie not found'
  );
  let bookmarkRows = [];
  try {
    bookmarkRows = queryDb('places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Veilfinch bookmark check'");
  } catch (error) {
    note('Bookmark database read', error.message);
  }
  check('Bookmark is stored on disk after shutdown', bookmarkRows.length === 1 && bookmarkRows[0].url === 'https://example.org/veilfinch-bookmark', bookmarkRows.length ? bookmarkRows[0].url : 'not found');
  check('Profile keeps logins.db and key4.db', existsSync(join(profileDir, 'logins.db')) && existsSync(join(profileDir, 'key4.db')), '');

  /* 11. Restart: bookmark, saved login, history and cookies survive */
  await startSession();
  await setContext('content');
  const persisted = await chromeEval(
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     const entry = await PlacesUtils.bookmarks.fetch(__a[0]);
     const logins = await Services.logins.searchLoginsAsync({ origin: __a[1] });
     return { bookmark: entry ? entry.title : null, loginCount: logins.length, loginUser: logins[0] ? logins[0].username : null };`,
    [bookmarkGuid.guid, loginOrigin]
  );
  check('Bookmark survives a restart', persisted.bookmark === 'Veilfinch bookmark check', String(persisted.bookmark));
  check('Saved login survives a restart', persisted.loginCount === 1 && persisted.loginUser === 'finch@example.org', `${persisted.loginCount} login(s)`);

  // Website state that keeps a normal site signed in: the script-visible cookie and
  // localStorage written on the local test page must still be there after the restart.
  await goto(`${BASE}/`, 1200);
  const webState = await asyncEval('return { cookie: document.cookie, ls: localStorage.getItem("vf_login") };');
  check(
    'Website stays signed in after a restart (script cookie and localStorage kept)',
    webState.cookie.includes('vf_js_cookie=persistjs') && webState.ls === 'keep',
    `cookie="${String(webState.cookie).slice(0, 80)}", localStorage=${webState.ls}`
  );
  await goto(`${BASE}/whoami`, 1200);
  const sentCookie = await asyncEval('const el = document.getElementById("cookie"); return el ? el.textContent : "";');
  check(
    'HttpOnly login cookie is still stored and sent to the site after a restart',
    String(sentCookie).includes('vf_cookie=persist1'),
    `server received: ${String(sentCookie).slice(0, 120)}`
  );

  /* 11b. Real Private window: private to cookies, history, search/form history.
   * Opens a Private window through WebDriver, visits pages there, closes it, and checks
   * that nothing from it reached places.sqlite / cookies.sqlite. Best-effort: if the
   * driver cannot open a private window the remaining checks report an INFO note. */
  let privateTested = false;
  let privateIsPrivate = null;
  let privatePlay = null;
  let privateChromeCss = null;
  let privatePageCss = null;
  let normalGpc = null;
  let privateGpc = null;
  let normalStartChrome = null;
  let normalStartBookmarks = null;
  let privateBookmarksChrome = null;
  let privateStartBookmarks = null;
  let privateSuggestPrefs = null;
  try {
    // Sec-GPC in a normal window: Firefox 162 sends no Sec-GPC header there.
    try {
      await goto(`${BASE}/gpc`, 700);
      normalGpc = String(await asyncEval('return document.body ? document.body.innerText : "";')).trim();
    } catch { normalGpc = null; }
    // 0.4.18: the normal start page keeps the bookmarks toolbar and bookmark cards.
    // WebDriver sets browser.toolbars.bookmarks.visibility=never for automation;
    // clear that test override so the shipped default (newtab) applies here.
    try {
      await chromeEval('Services.prefs.clearUserPref("browser.toolbars.bookmarks.visibility"); return true;');
      await goto(`${BASE}/`, 500);
      await goto(prime.homePage, 1400);
      await sleep(600);
      normalStartChrome = await chromeEval(
        `const tb = document.getElementById("PersonalToolbar"); const cs = tb ? getComputedStyle(tb) : null; const r = tb ? tb.getBoundingClientRect() : null; return { display: cs ? cs.display : null, collapsed: tb ? tb.collapsed : null, height: r ? r.height : 0 };`
      );
      normalStartBookmarks = await asyncEval(
        `const sec = document.querySelector(".bookmarks-section"); const cards = sec ? sec.querySelectorAll(".bm") : []; return { sectionHidden: sec ? sec.hidden : null, display: sec ? getComputedStyle(sec).display : null, cards: cards.length };`
      );
    } catch (error) { note('Normal start page bookmarks toolbar check', String((error && error.message) || error).slice(0, 160)); }
    // geckodriver's "new window" command is disabled for non-Mozilla app names, so the
    // Private window is opened through the browser's own OpenBrowserWindow() in chrome
    // context; WebDriver then switches to the new window handle.
    const before = await wd('GET', `/session/${sessionId}/window/handles`);
    await chromeEval('OpenBrowserWindow({ private: true }); return true;');
    let after = before;
    for (let i = 0; i < 25 && after.length <= before.length; i++) {
      await sleep(400);
      after = await wd('GET', `/session/${sessionId}/window/handles`);
    }
    const newHandle = after.find((h) => !before.includes(h));
    if (!newHandle) throw new Error('no new window handle appeared');
    await wd('POST', `/session/${sessionId}/window`, { handle: newHandle });
    await sleep(800);
    privateIsPrivate = await chromeEval('return PrivateBrowsingUtils.isWindowPrivate(window);');
    // 0.4.18: the Private start page and Private chrome hide personal bookmarks:
    // no bookmarks toolbar, no start-page bookmarks section/cards, and address-bar
    // bookmark/history suggestions are off while the Private window is active.
    try {
      await goto(prime.homePage, 1400);
      await sleep(1900);
      privateBookmarksChrome = await chromeEval(
        `const tb = document.getElementById("PersonalToolbar"); const cs = tb ? getComputedStyle(tb) : null; const r = tb ? tb.getBoundingClientRect() : null; return { display: cs ? cs.display : null, collapsed: tb ? tb.collapsed : null, height: r ? r.height : 0 };`
      );
      privateStartBookmarks = await asyncEval(
        `const b = document.body; const sec = document.querySelector(".bookmarks-section"); const w = document.getElementById("welcome"); const cards = sec ? sec.querySelectorAll(".bm") : []; const t = document.getElementById("tagline"); return { bodyPrivate: b ? b.classList.contains("private") : false, sectionHidden: sec ? sec.hidden : null, display: sec ? getComputedStyle(sec).display : null, welcomeHidden: w ? w.hidden : null, welcomeDisplay: w ? getComputedStyle(w).display : null, cards: cards.length, tagline: t ? t.textContent : "" };`
      );
      privateSuggestPrefs = await chromeEval(
        `const d = Services.prefs.getDefaultBranch(""); return { bookmark: d.getBoolPref("browser.urlbar.suggest.bookmark", true), history: d.getBoolPref("browser.urlbar.suggest.history", true), openpage: d.getBoolPref("browser.urlbar.suggest.openpage", true), recentsearches: d.getBoolPref("browser.urlbar.suggest.recentsearches", true), topsites: d.getBoolPref("browser.urlbar.suggest.topsites", true) };`
      );
    } catch (error) { note('Private window bookmarks check', String((error && error.message) || error).slice(0, 160)); }
    // 0.4.13: the Private window chrome must use the Veilfinch green gradient.
    try {
      privateChromeCss = await chromeEval('const s = getComputedStyle(document.documentElement); return { tabpanel: s.getPropertyValue("--tabpanel-background-color").trim() };');
    } catch (error) { privateChromeCss = { error: String(error).slice(0, 180) }; }
    // 0.4.13: the about:privatebrowsing page must use the green Night Ink colours.
    try {
      await goto('about:privatebrowsing', 1200);
      privatePageCss = await asyncEval('const s = getComputedStyle(document.documentElement); const l = document.querySelector("a, button, .primary"); return { bg: s.backgroundImage, bgColor: s.backgroundColor, color: l ? getComputedStyle(l).color : "" };');
    } catch (error) { privatePageCss = { error: String(error).slice(0, 180) }; }
    // Sec-GPC in a Private window: Firefox 162 sends "Sec-GPC: 1" there.
    try {
      await goto(`${BASE}/gpc`, 700);
      privateGpc = String(await asyncEval('return document.body ? document.body.innerText : "";')).trim();
    } catch { privateGpc = null; }
    // Video playback inside the real Private window (the media cache lives in
    // memory only there): same local MP4 and WebM files as the normal check.
    try {
      privatePlay = {};
      for (const [key, file] of [['mp4', '/flower.mp4'], ['webm', '/flower.webm']]) {
        await goto(`${BASE}/`, 400);
        privatePlay[key] = await asyncEval(
          `const v = document.createElement("video");
           v.muted = true; v.playsInline = true; v.src = __a[0]; v.style.width = "160px";
           document.body.appendChild(v);
           let playError = null;
           try { await v.play(); } catch (e) { playError = String(e); }
           await new Promise((r) => setTimeout(r, 1600));
           const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
           const out = { t: v.currentTime, width: v.videoWidth, height: v.videoHeight, ready: v.readyState, paused: v.paused, playError, total: q ? q.totalVideoFrames : null, dropped: q ? q.droppedVideoFrames : null };
           v.pause(); v.remove();
           return out;`,
          [file]
        );
      }
    } catch (error) {
      privatePlay = null;
      note('Private window video playback', String((error && error.message) || error).slice(0, 160));
    }
    await goto(`${BASE}/setcookie`, 1200);
    await goto('https://example.com/?vf_private_visit=1', 1800);
    await wd('DELETE', `/session/${sessionId}/window`);
    await sleep(600);
    const rest = await wd('GET', `/session/${sessionId}/window/handles`);
    if (rest.length) await wd('POST', `/session/${sessionId}/window`, { handle: rest[0] });
    await setContext('content');
    privateTested = rest.length > 0;
  } catch (error) {
    note('Private window test', `could not open/close a Private window through WebDriver: ${String((error && error.message) || error).slice(0, 160)}`);
  }
  await endSession();
  if (privateTested) {
    check('New private window reports itself as a Private window', privateIsPrivate === true, `isWindowPrivate=${privateIsPrivate}`);
    check(
      'Private window hides the personal bookmarks toolbar (no bookmarks bar under the address bar)',
      privateBookmarksChrome && privateBookmarksChrome.display === 'none' && privateBookmarksChrome.height === 0,
      JSON.stringify(privateBookmarksChrome)
    );
    check(
      'Private start page hides the bookmarks section and welcome card and loads no bookmark cards',
      privateStartBookmarks && privateStartBookmarks.bodyPrivate === true && privateStartBookmarks.sectionHidden === true && privateStartBookmarks.display === 'none' && privateStartBookmarks.welcomeHidden === true && privateStartBookmarks.welcomeDisplay === 'none' && privateStartBookmarks.cards === 0,
      JSON.stringify(privateStartBookmarks)
    );
    check(
      'Private window turns off address-bar bookmark, history, open-tab, top-site and recent-search suggestions',
      privateSuggestPrefs && privateSuggestPrefs.bookmark === false && privateSuggestPrefs.history === false && privateSuggestPrefs.openpage === false && privateSuggestPrefs.recentsearches === false && privateSuggestPrefs.topsites === false,
      JSON.stringify(privateSuggestPrefs)
    );
    if (normalStartChrome && normalStartBookmarks) {
      check(
        'Normal start page keeps the bookmarks toolbar and bookmark cards (bookmarks still carry over to new tabs)',
        normalStartChrome.display !== 'none' && normalStartChrome.collapsed !== true && normalStartChrome.height > 0 && normalStartBookmarks.sectionHidden === false && normalStartBookmarks.display !== 'none' && normalStartBookmarks.cards >= 1,
        `toolbar=${JSON.stringify(normalStartChrome)}, start=${JSON.stringify(normalStartBookmarks)}`
      );
    } else {
      note('Normal start page bookmarks toolbar check', 'skipped: could not read normal start page');
    }
    const purpleRgb = /114,\s*34,\s*145|69,\s*39,\s*141|57,\s*52,\s*115|149,\s*43,\s*185|50,\s*3,\s*62/i;
    check(
      'Private window chrome uses Veilfinch Night Ink green, not Firefox purple',
      privateChromeCss && /#0c1712|rgb\(12,\s*23,\s*18\)/.test(privateChromeCss.tabpanel || '') && /#1f4a35|rgb\(31,\s*74,\s*53\)/.test(privateChromeCss.tabpanel || '') && !purpleRgb.test(privateChromeCss.tabpanel || ''),
      JSON.stringify(privateChromeCss)
    );
    check(
      'about:privatebrowsing page uses Veilfinch green colours and lime accent, not Firefox purple',
      privatePageCss && /rgb\(12,\s*23,\s*18\)/.test((privatePageCss.bg || '') + ' ' + (privatePageCss.bgColor || '')) && !purpleRgb.test((privatePageCss.bg || '') + ' ' + (privatePageCss.bgColor || '') + ' ' + (privatePageCss.color || '')),
      JSON.stringify(privatePageCss)
    );
    if (normalGpc !== null && privateGpc !== null) {
      check(
        'Sec-GPC header (live requests to the local test server): none in a normal window, "Sec-GPC: 1" in a Private window (Firefox 162 behaviour)',
        normalGpc === '' && privateGpc === '1',
        `normal window sent ${JSON.stringify(normalGpc)}, Private window sent ${JSON.stringify(privateGpc)}`
      );
    } else {
      note('Sec-GPC header', 'skipped: the local test server did not answer /gpc in both window types');
    }
    if (privatePlay) {
      const p = privatePlay;
      check(
        'Real playback in a Private window: MP4 (H.264/AAC) and WebM (VP9/Opus) play with no dropped frames',
        p.mp4 && p.webm && p.mp4.t > 0.15 && p.mp4.width > 0 && p.mp4.paused === false && p.mp4.total > 10 && p.mp4.dropped === 0 && p.webm.t > 0.15 && p.webm.width > 0 && p.webm.paused === false && p.webm.total > 10 && p.webm.dropped === 0,
        `MP4 t=${p.mp4.t.toFixed(2)}s ${p.mp4.width}x${p.mp4.height} frames=${p.mp4.total} dropped=${p.mp4.dropped}; WebM t=${p.webm.t.toFixed(2)}s ${p.webm.width}x${p.webm.height} frames=${p.webm.total} dropped=${p.webm.dropped}`
      );
    } else {
      note('Private window video playback', 'not measured');
    }
    // Count only the page opened in the Private window (example.com/?vf_private_visit=1).
    // Normal-mode pages visited before and after the restart are still in history and
    // do not affect this check.
    let privateMarkerVisits = -1;
    try {
      privateMarkerVisits = queryDb('places.sqlite', "select count(*) c from moz_historyvisits v join moz_places p on p.id = v.place_id where p.url like '%vf_private_visit%'")[0].c;
    } catch (error) {
      note('Places read after private window', error.message);
    }
    check('Private window visits were NOT written to history', privateMarkerVisits === 0, `visits to the Private-window marker page: ${privateMarkerVisits} (normal-mode history rows: ${visitsAfter})`);
    let privateCookies = [];
    try {
      privateCookies = queryDb('cookies.sqlite', "select name, value from moz_cookies where name = 'vf_cookie'");
    } catch (error) {
      note('Cookie database read after private window', error.message);
    }
    check('Cookies set in a Private window were NOT saved', privateCookies.length === 1 && privateCookies[0].value === 'persist1', `${privateCookies.length} persisted vf_cookie row(s)`);
    check('Normal-mode history and cookies still present after Private window', privateMarkerVisits === 0 && privateCookies.length === 1 && visitsAfter > 0, '');
  }

  }
  if (RESTART_ONLY) await startGeckodriver();
  /* 12. Updater CLI on a copy of the launcher: --check-update / --apply-update against
   * the local test server (uptodate, bad checksum, good update, apply, no pending). */
  updateWork = mkdtempSync(join(tmpdir(), 'vf-verify-update-'));
  {
    const fakeApp = join(updateWork, 'app');
    const fakeExe = join(fakeApp, 'Veilfinch.exe');
    mkdirSync(join(fakeApp, 'Profiles', 'Default'), { recursive: true });
    copyFileSync(LAUNCHER, fakeExe);
    writeFileSync(join(fakeApp, 'marker.txt'), 'old');
    writeFileSync(join(fakeApp, 'Profiles', 'Default', 'keep.txt'), 'keep');
    updateZipPath = join(updateWork, 'update.zip');
    // The test payload mirrors the shipped update zip: it has a real Veilfinch.exe
    // at its root (so applying must replace the running launcher), plus engine files
    // and a Profiles/ entry that must be ignored.
    const zipPy = [
      'import sys, zipfile',
      'z = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED)',
      'z.write(sys.argv[2], "Veilfinch.exe")',
      'z.writestr("marker.txt", "new 9.9.9")',
      'z.writestr("engine/updater-probe.txt", "applied")',
      'z.writestr("Profiles/Default/evil.txt", "must not be written")',
      'z.close()',
    ].join('\n');
    const zipRun = spawnSync('python', ['-c', zipPy, updateZipPath, fakeExe], { encoding: 'utf8' });
    const zipOk = zipRun.status === 0 && existsSync(updateZipPath);
    const sha = zipOk ? createHash('sha256').update(readFileSync(updateZipPath)).digest('hex') : '';
    const fullZip = readFileSync(updateZipPath);
    const pingExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe');
    const latePing = existsSync(pingExe);
    const readAt = (root, rel) => {
      try { return readFileSync(join(root, rel), 'utf8').trim(); } catch { return ''; }
    };
    const mk = (version, hash) => JSON.stringify({ version, url: `${BASE}/update.zip`, sha256: hash, notes: 'test update' });
    updateManifests['/updates/uptodate.json'] = mk('0.4.20', sha);
    updateManifests['/updates/bad.json'] = mk('9.9.9', '0'.repeat(64));
    updateManifests['/updates/good.json'] = mk('9.9.9', sha);
    updateManifests['/updates/slow-good.json'] = mk('9.9.9', sha);
    updateDelay['/updates/slow-good.json'] = 2800;
    updateManifests['/updates/slow-zip.json'] = JSON.stringify({ version: '9.9.9', url: `${BASE}/slow-update.zip`, sha256: sha, notes: 'test slow zip' });
    updateDelay['/updates/slow-zip.json'] = 150;
    updateManifests['/updates/nosha.json'] = JSON.stringify({ version: '9.9.9', url: `${BASE}/update.zip`, notes: 'test update without checksum' });
    updateManifests['/updates/badurl.json'] = JSON.stringify({ version: '9.9.9', url: 'http://example.com/update.zip', sha256: sha, notes: 'test update with plain http url' });
    updateManifests['/updates/redirect-zip.json'] = JSON.stringify({ version: '9.9.9', url: `${BASE}/redirect.zip`, sha256: sha, notes: 'test update whose zip redirects to plain http' });
    // Must be async: the update manifest is served by this same Node process, so the
    // event loop has to stay free while the launcher runs.
    const runUpd = (args, manifest) =>
      new Promise((resolve) => {
        const child = spawn(fakeExe, args, {
          windowsHide: true,
          env: { ...process.env, VEILFINCH_UPDATE_URL: `${BASE}/updates/${manifest}`, VEILFINCH_NO_TRAY: '1' },
        });
        const timer = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
        }, 40000);
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({ status: code });
        });
        child.on('error', () => {
          clearTimeout(timer);
          resolve({ status: -1 });
        });
      });
    const readTxt = (rel) => {
      try {
        return readFileSync(join(fakeApp, rel), 'utf8').trim();
      } catch {
        return '';
      }
    };

    const runLauncher = (exe, args, env, timeoutMs) =>
      new Promise((resolve) => {
        const started = Date.now();
        const child = spawn(exe, args, { windowsHide: true, env: { ...process.env, VEILFINCH_NO_TRAY: '1', ...env } });
        const timer = setTimeout(() => { try { child.kill(); } catch {} }, timeoutMs);
        child.on('close', (code) => { clearTimeout(timer); resolve({ status: code, ms: Date.now() - started }); });
        child.on('error', () => { clearTimeout(timer); resolve({ status: -1, ms: Date.now() - started }); });
      });
    if (!RESTART_ONLY) {
    const rUp = await runUpd(['--check-update'], 'uptodate.json');
    check('Updater: current version reports "uptodate"', rUp.status === 0 && readTxt('updates/status.txt') === 'uptodate:0.4.20', `exit ${rUp.status}, status "${readTxt('updates/status.txt')}"`);

    const rNoSha = await runUpd(['--check-update'], 'nosha.json');
    check(
      'Updater: manifest without sha256 is rejected as bad-manifest',
      rNoSha.status === 2 && readTxt('updates/status.txt') === 'error:bad-manifest' && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')),
      `exit ${rNoSha.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rBadUrl = await runUpd(['--check-update'], 'badurl.json');
    check(
      'Updater: plain-http URL outside loopback is rejected as bad-manifest',
      rBadUrl.status === 2 && readTxt('updates/status.txt') === 'error:bad-manifest' && !existsSync(join(fakeApp, 'updates', 'pending.zip')),
      `exit ${rBadUrl.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rRedirManifest = await runUpd(['--check-update'], 'redirect-manifest.json');
    check(
      'Updater: a manifest redirect to a plain-http host is refused',
      rRedirManifest.status === 2 && /^error:/.test(readTxt('updates/status.txt')) && /redirected|insecure/i.test(readTxt('updates/status.txt')) && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')),
      `exit ${rRedirManifest.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rRedirZip = await runUpd(['--check-update'], 'redirect-zip.json');
    check(
      'Updater: a zip redirect to a plain-http host is refused and leaves nothing pending',
      rRedirZip.status === 2 && /^error:/.test(readTxt('updates/status.txt')) && /redirected|insecure/i.test(readTxt('updates/status.txt')) && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')) && !existsSync(join(fakeApp, 'updates', 'pending.zip.part')),
      `exit ${rRedirZip.status}, status "${readTxt('updates/status.txt')}"`
    );

    // 0.3.7: a manifest URL with a user name is rejected before any request is made.
    const noCredUrl = `http://user:pass@127.0.0.1:${server.address().port}/updates/good.json`;
    const rUserInfo = await new Promise((resolve) => {
      const child = spawn(fakeExe, ['--check-update'], {
        windowsHide: true,
        env: { ...process.env, VEILFINCH_UPDATE_URL: noCredUrl, VEILFINCH_NO_TRAY: '1' },
      });
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }, 40000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ status: code });
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve({ status: -1 });
      });
    });
    check(
      'Updater: a manifest URL with a user name is rejected as bad-manifest',
      rUserInfo.status === 2 && readTxt('updates/status.txt') === 'error:bad-manifest' && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')),
      `exit ${rUserInfo.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rBad = await runUpd(['--check-update'], 'bad.json');
    check(
      'Updater: wrong SHA-256 is rejected (exit 2, nothing pending)',
      rBad.status === 2 && readTxt('updates/status.txt') === 'error:sha-mismatch' && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')),
      `exit ${rBad.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rGood = await runUpd(['--check-update'], 'good.json');
    check(
      'Updater: downloads a newer version, verifies SHA-256 and marks it pending',
      rGood.status === 0 && readTxt('updates/status.txt') === 'pending:9.9.9' && readTxt('updates/pending.txt') === '9.9.9' && readTxt('updates/pending.sha256') === sha && existsSync(join(fakeApp, 'updates', 'pending.zip')),
      `exit ${rGood.status}, status "${readTxt('updates/status.txt')}"`
    );

    const rApply = await runUpd(['--apply-update'], 'good.json');
    check(
      'Updater: applies the pending update over the app files',
      rApply.status === 0 && readTxt('updates/apply-status.txt') === 'applied:9.9.9' && readTxt('marker.txt') === 'new 9.9.9' && readTxt('engine/updater-probe.txt') === 'applied' && readTxt('updates/applied.txt').startsWith('9.9.9') && readTxt('updates/status.txt') === 'uptodate:9.9.9' && !existsSync(join(fakeApp, 'updates', 'pending.zip')) && !existsSync(join(fakeApp, 'updates', 'pending.txt')),
      `exit ${rApply.status}, status "${readTxt('updates/apply-status.txt')}", marker "${readTxt('marker.txt')}"`
    );
    check(
      'Updater: replaces the running Veilfinch.exe (old launcher renamed to Veilfinch.exe.old)',
      existsSync(join(fakeApp, 'Veilfinch.exe')) && existsSync(join(fakeApp, 'Veilfinch.exe.old')),
      `new launcher ${existsSync(join(fakeApp, 'Veilfinch.exe')) ? 'present' : 'missing'}, .old ${existsSync(join(fakeApp, 'Veilfinch.exe.old')) ? 'present' : 'missing'}`
    );
    check(
      'Updater: keeps Profiles and the updates folder (payload cannot overwrite user data)',
      readTxt('Profiles/Default/keep.txt') === 'keep' && !existsSync(join(fakeApp, 'Profiles', 'Default', 'evil.txt')) && existsSync(join(fakeApp, 'updates')) && existsSync(join(fakeApp, 'Veilfinch.exe')),
      'Profiles kept, evil.txt absent, launcher still present'
    );

    // 0.3.6 hardening: a pending zip that no longer matches the saved SHA-256 is refused
    // before unpacking and dropped, so a corrupt or replaced update is never applied.
    const tamperApp = join(updateWork, 'tamper-app');
    mkdirSync(join(tamperApp, 'updates'), { recursive: true });
    copyFileSync(LAUNCHER, join(tamperApp, 'Veilfinch.exe'));
    writeFileSync(join(tamperApp, 'marker.txt'), 'old');
    const tamperedZip = Buffer.from(fullZip);
    tamperedZip[tamperedZip.length - 1] ^= 0xff;
    writeFileSync(join(tamperApp, 'updates', 'pending.zip'), tamperedZip);
    writeFileSync(join(tamperApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(tamperApp, 'updates', 'pending.sha256'), sha);
    const rTamper = spawnSync(join(tamperApp, 'Veilfinch.exe'), ['--apply-update'], { windowsHide: true, env: { ...process.env, VEILFINCH_NO_TRAY: '1' }, encoding: 'utf8' });
    const tamperStatus = (() => { try { return readFileSync(join(tamperApp, 'updates', 'apply-status.txt'), 'utf8').trim(); } catch { return ''; } })();
    const tamperLog = (() => { try { return readFileSync(join(tamperApp, 'updates', 'apply.log'), 'utf8'); } catch { return ''; } })();
    const tamperState = (() => { try { return readFileSync(join(tamperApp, 'updates', 'status.txt'), 'utf8').trim(); } catch { return ''; } })();
    check(
      'Updater: a pending zip that no longer matches the saved SHA-256 is refused and dropped',
      rTamper.status === 1 && tamperStatus === 'failed' && readFileSync(join(tamperApp, 'marker.txt'), 'utf8').trim() === 'old' &&
        !existsSync(join(tamperApp, 'updates', 'pending.zip')) && !existsSync(join(tamperApp, 'updates', 'pending.txt')) && !existsSync(join(tamperApp, 'updates', 'pending.sha256')) &&
        tamperState === 'error:sha-mismatch' && /checksum mismatch/.test(tamperLog),
      `exit ${rTamper.status}, apply-status "${tamperStatus}", marker "${readFileSync(join(tamperApp, 'marker.txt'), 'utf8').trim()}", status "${tamperState}"`
    );

    // A validly checksummed archive must still not write outside updates\unpack (zip-slip).
    const slipApp = join(updateWork, 'zipslip-app');
    const slipEngine = join(slipApp, 'engine');
    mkdirSync(join(slipApp, 'updates'), { recursive: true });
    mkdirSync(slipEngine, { recursive: true });
    copyFileSync(LAUNCHER, join(slipApp, 'Veilfinch.exe'));
    for (const engineFile of ['veilfinch-engine.exe', 'firefox.exe', 'xul.dll', 'CoreMessagingXP.dll', 'nss3.dll', 'gkcodecs.dll', 'mozavcodec.dll']) {
      writeFileSync(join(slipEngine, engineFile), 'stub');
    }
    writeFileSync(join(slipApp, 'marker.txt'), 'old');
    const slipZip = join(updateWork, 'slip.zip');
    const slipPy = [
      'import sys, zipfile',
      'z = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED)',
      'z.writestr("../escaped.txt", "must not be written")',
      'z.writestr("marker.txt", "new")',
      'z.close()',
    ].join('\n');
    const slipRun = spawnSync('python', ['-c', slipPy, slipZip], { encoding: 'utf8' });
    const slipSha = slipRun.status === 0 ? createHash('sha256').update(readFileSync(slipZip)).digest('hex') : '';
    writeFileSync(join(slipApp, 'updates', 'pending.zip'), existsSync(slipZip) ? readFileSync(slipZip) : Buffer.from('no zip'));
    writeFileSync(join(slipApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(slipApp, 'updates', 'pending.sha256'), slipSha);
    const rSlip = spawnSync(join(slipApp, 'Veilfinch.exe'), ['--apply-update'], { windowsHide: true, env: { ...process.env, VEILFINCH_NO_TRAY: '1' }, encoding: 'utf8' });
    const slipStatus = (() => { try { return readFileSync(join(slipApp, 'updates', 'apply-status.txt'), 'utf8').trim(); } catch { return ''; } })();
    const slipLog = (() => { try { return readFileSync(join(slipApp, 'updates', 'apply.log'), 'utf8'); } catch { return ''; } })();
    check(
      'Updater: an archive path that escapes the unpack folder (zip-slip) is refused before extraction',
      slipRun.status === 0 && rSlip.status === 1 && slipStatus === 'failed' && readFileSync(join(slipApp, 'marker.txt'), 'utf8').trim() === 'old' &&
        !existsSync(join(updateWork, 'escaped.txt')) && !existsSync(join(slipApp, 'updates', 'escaped.txt')) && /unsafe path/.test(slipLog) && existsSync(join(slipApp, 'updates', 'pending.zip')),
      `exit ${rSlip.status}, apply-status "${slipStatus}", log: ${slipLog.split('\n').filter(Boolean).pop()?.slice(0, 120) || ''}`
    );

    // 0.4.20: Windows ignores trailing dots and spaces, so ".. " acts as "..". The
    // updater must refuse such an entry before extraction, like a plain ".." path.
    const dotSlipApp = join(updateWork, 'dotslip-app');
    const dotSlipEngine = join(dotSlipApp, 'engine');
    mkdirSync(join(dotSlipApp, 'updates'), { recursive: true });
    mkdirSync(dotSlipEngine, { recursive: true });
    copyFileSync(LAUNCHER, join(dotSlipApp, 'Veilfinch.exe'));
    for (const engineFile of ['veilfinch-engine.exe', 'firefox.exe', 'xul.dll', 'CoreMessagingXP.dll', 'nss3.dll', 'gkcodecs.dll', 'mozavcodec.dll']) {
      writeFileSync(join(dotSlipEngine, engineFile), 'stub');
    }
    writeFileSync(join(dotSlipApp, 'marker.txt'), 'old');
    const dotSlipZip = join(updateWork, 'dotslip.zip');
    const dotSlipPy = [
      'import sys, zipfile',
      'z = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED)',
      'z.writestr(".. \\\\escaped.txt", "must not be written")',
      'z.writestr("CON.txt", "must not be written")',
      'z.writestr("marker.txt", "new")',
      'z.close()',
    ].join('\n');
    const dotSlipRun = spawnSync('python', ['-c', dotSlipPy, dotSlipZip], { encoding: 'utf8' });
    const dotSlipSha = dotSlipRun.status === 0 ? createHash('sha256').update(readFileSync(dotSlipZip)).digest('hex') : '';
    writeFileSync(join(dotSlipApp, 'updates', 'pending.zip'), existsSync(dotSlipZip) ? readFileSync(dotSlipZip) : Buffer.from('no zip'));
    writeFileSync(join(dotSlipApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(dotSlipApp, 'updates', 'pending.sha256'), dotSlipSha);
    const rDotSlip = spawnSync(join(dotSlipApp, 'Veilfinch.exe'), ['--apply-update'], { windowsHide: true, env: { ...process.env, VEILFINCH_NO_TRAY: '1' }, encoding: 'utf8' });
    const dotSlipStatus = (() => { try { return readFileSync(join(dotSlipApp, 'updates', 'apply-status.txt'), 'utf8').trim(); } catch { return ''; } })();
    const dotSlipLog = (() => { try { return readFileSync(join(dotSlipApp, 'updates', 'apply.log'), 'utf8'); } catch { return ''; } })();
    check(
      'Updater: an archive path with a trailing-dot ".. " segment or a reserved device name (CON.txt) is refused before extraction (0.4.20)',
      dotSlipRun.status === 0 && rDotSlip.status === 1 && dotSlipStatus === 'failed' && readFileSync(join(dotSlipApp, 'marker.txt'), 'utf8').trim() === 'old' &&
        !existsSync(join(dotSlipApp, 'updates', 'escaped.txt')) && /unsafe path/.test(dotSlipLog) && existsSync(join(dotSlipApp, 'updates', 'pending.zip')),
      `exit ${rDotSlip.status}, apply-status "${dotSlipStatus}", log: ${dotSlipLog.split('\n').filter(Boolean).pop()?.slice(0, 120) || ''}`
    );

    const rNone = await runUpd(['--apply-update'], 'good.json');
    check(
      'Updater: replaced launcher runs and deletes Veilfinch.exe.old on start; nothing pending reports "none"',
      rNone.status === 0 && readTxt('updates/apply-status.txt') === 'none' && !existsSync(join(fakeApp, 'Veilfinch.exe.old')),
      `exit ${rNone.status}, status "${readTxt('updates/apply-status.txt')}", .old ${existsSync(join(fakeApp, 'Veilfinch.exe.old')) ? 'still present' : 'removed'}`
    );

    // A pending update that is not newer than the app (for example left over from
    // before a manual install of a newer Setup) must be dropped, not applied.
    const staleApp = join(updateWork, 'stale-pending');
    mkdirSync(join(staleApp, 'updates'), { recursive: true });
    mkdirSync(join(staleApp, 'engine'), { recursive: true });
    copyFileSync(LAUNCHER, join(staleApp, 'Veilfinch.exe'));
    for (const engineFile of ['veilfinch-engine.exe', 'firefox.exe', 'xul.dll', 'CoreMessagingXP.dll', 'nss3.dll', 'gkcodecs.dll', 'mozavcodec.dll']) {
      writeFileSync(join(staleApp, 'engine', engineFile), 'stub');
    }
    writeFileSync(join(staleApp, 'marker.txt'), 'old');
    writeFileSync(join(staleApp, 'updates', 'pending.txt'), '0.3.5');
    writeFileSync(join(staleApp, 'updates', 'pending.zip'), 'not a real zip');
    const rStalePending = spawnSync(join(staleApp, 'Veilfinch.exe'), ['--apply-update'], { windowsHide: true, env: { ...process.env, VEILFINCH_NO_TRAY: '1' }, encoding: 'utf8' });
    const staleApply = readFileSync(join(staleApp, 'updates', 'apply-status.txt'), 'utf8').trim();
    check(
      'Updater: a pending update that is not newer than the app is dropped and never applied',
      rStalePending.status === 0 && staleApply === 'none' && readFileSync(join(staleApp, 'marker.txt'), 'utf8').trim() === 'old' && !existsSync(join(staleApp, 'updates', 'pending.txt')) && !existsSync(join(staleApp, 'updates', 'pending.zip')) && readFileSync(join(staleApp, 'updates', 'status.txt'), 'utf8').trim() === 'uptodate:0.4.20',
      `exit ${rStalePending.status}, apply-status "${staleApply}", marker "${readFileSync(join(staleApp, 'marker.txt'), 'utf8').trim()}"`
    );

    // Real HTTPS: the updater must reach the live feed. Regression test for .NET
    // Framework's HttpWebRequest, which defaulted to old TLS and failed with
    // "Could not create SSL/TLS secure channel" against Cloudflare (why 0.3.0 never
    // updated). A live version newer than this build would download into fakeApp only.
    const rLive = await new Promise((resolve) => {
      const child = spawn(fakeExe, ['--check-update'], {
        windowsHide: true,
        env: { ...process.env, VEILFINCH_UPDATE_URL: 'https://veilfinch.com/updates/stable.json', VEILFINCH_NO_TRAY: '1' },
      });
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }, 150000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ status: code });
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve({ status: -1 });
      });
    });
    const liveStatus = readTxt('updates/status.txt');
    check(
      'Updater: reaches the live update feed over HTTPS (TLS 1.2 or newer)',
      rLive.status === 0 && /^(uptodate|pending):/.test(liveStatus),
      `exit ${rLive.status}, status "${liveStatus.slice(0, 120)}"`
    );

    // Resume: an interrupted pending.zip.part continues from where it stopped (HTTP
    // Range, 206) and the finished file verifies. Only the missing half is served.
    const half = Math.floor(fullZip.length / 2);
    const runResume = async (name, part) => {
      const dir = join(updateWork, name);
      mkdirSync(join(dir, 'updates'), { recursive: true });
      copyFileSync(LAUNCHER, join(dir, 'Veilfinch.exe'));
      writeFileSync(join(dir, 'updates', 'pending.zip.part'), part);
      const result = await new Promise((resolve) => {
        const child = spawn(join(dir, 'Veilfinch.exe'), ['--check-update'], {
          windowsHide: true,
          env: { ...process.env, VEILFINCH_UPDATE_URL: `${BASE}/updates/good.json`, VEILFINCH_NO_TRAY: '1' },
        });
        const timer = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
        }, 40000);
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({ status: code });
        });
        child.on('error', () => {
          clearTimeout(timer);
          resolve({ status: -1 });
        });
      });
      let status = '';
      try {
        status = readFileSync(join(dir, 'updates', 'status.txt'), 'utf8').trim();
      } catch {
        status = '';
      }
      return {
        status,
        exit: result.status,
        pending: existsSync(join(dir, 'updates', 'pending.zip')),
        partGone: !existsSync(join(dir, 'updates', 'pending.zip.part')),
      };
    };
    const resumed = await runResume('resume', fullZip.subarray(0, half));
    check(
      'Updater: an interrupted download resumes from the partial file and verifies',
      resumed.exit === 0 && resumed.status === 'pending:9.9.9' && resumed.pending && resumed.partGone,
      `exit ${resumed.exit}, status "${resumed.status}" (part was ${half} of ${fullZip.length} bytes)`
    );
    const rebuilt = await runResume('rebuild', Buffer.from('not the real update zip'));
    check(
      'Updater: a corrupt partial file is thrown away and the download starts again',
      rebuilt.exit === 0 && rebuilt.status === 'pending:9.9.9' && rebuilt.pending && rebuilt.partGone,
      `exit ${rebuilt.exit}, status "${rebuilt.status}"`
    );

    // Background helper mode (--download-update) and its single-instance mutex.
    const helperDir = join(updateWork, 'helper');
    mkdirSync(helperDir, { recursive: true });
    const helperExe = join(helperDir, 'Veilfinch.exe');
    copyFileSync(LAUNCHER, helperExe);
    const helperRead = (rel) => {
      try {
        return readFileSync(join(helperDir, rel), 'utf8').trim();
      } catch {
        return '';
      }
    };
    const hUp = await runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/uptodate.json` }, 40000);
    check(
      'Updater helper: --download-update reports uptodate and leaves nothing pending',
      hUp.status === 0 && helperRead('updates/status.txt') === 'uptodate:0.4.20' && !existsSync(join(helperDir, 'updates', 'pending.txt')),
      `exit ${hUp.status}, status "${helperRead('updates/status.txt')}"`
    );
    const firstHelper = runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/slow-good.json` }, 40000);
    await sleep(300);
    const secondHelper = await runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/uptodate.json` }, 40000);
    const firstResult = await firstHelper;
    check(
      'Updater helper: one helper per folder - a second helper exits quickly while the first is still working and leaves the pending result to the first',
      firstResult.status === 0 && secondHelper.status === 0 && secondHelper.ms >= 400 && secondHelper.ms < 4000 && firstResult.ms >= 2000 && helperRead('updates/status.txt') === 'pending:9.9.9' && helperRead('updates/pending.txt') === '9.9.9' && helperRead('updates/pending.sha256') === sha && existsSync(join(helperDir, 'updates', 'pending.zip')),
      `first exit ${firstResult.status} in ${firstResult.ms} ms, second exit ${secondHelper.status} in ${secondHelper.ms} ms, status "${helperRead('updates/status.txt')}"`
    );
    // A later helper with nothing pending reports the fresh check result, even when a
    // pending update was already applied.
    rmSync(join(helperDir, 'updates', 'pending.txt'), { force: true });
    rmSync(join(helperDir, 'updates', 'pending.zip'), { force: true });
    rmSync(join(helperDir, 'updates', 'pending.sha256'), { force: true });
    const thirdHelper = await runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/uptodate.json` }, 40000);
    check(
      'Updater helper: after the pending files are gone, a new helper reports a fresh uptodate status',
      thirdHelper.status === 0 && helperRead('updates/status.txt') === 'uptodate:0.4.20',
      `exit ${thirdHelper.status}, status "${helperRead('updates/status.txt')}"`
    );

    // Slow download: status shows checking and downloading:<version>:<percent>; a
    // second check while the download is active exits quickly and cannot overwrite
    // the owner's progress or its final pending status.
    const seenProgress = [];
    let slowDone = false;
    let secondDuringSlow = null;
    const slowStart = Date.now();
    const slowFirstP = runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/slow-zip.json` }, 40000).then((r) => {
      slowDone = true;
      return r;
    });
    while (!slowDone) {
      const s = helperRead('updates/status.txt');
      if (s && seenProgress[seenProgress.length - 1] !== s) seenProgress.push(s);
      if (!secondDuringSlow && Date.now() - slowStart >= 300) {
        secondDuringSlow = runLauncher(helperExe, ['--download-update'], { VEILFINCH_UPDATE_URL: `${BASE}/updates/uptodate.json` }, 40000);
      }
      await sleep(25);
    }
    const slowFirstR = await slowFirstP;
    const secondSlowR = await secondDuringSlow;
    const finalSlow = helperRead('updates/status.txt');
    if (finalSlow && seenProgress[seenProgress.length - 1] !== finalSlow) seenProgress.push(finalSlow);
    const dlPct = seenProgress.filter((s) => /^downloading:9\.9\.9:\d+$/.test(s)).map((s) => parseInt(s.split(':')[2], 10));
    check(
      'Updater helper: status shows checking then downloading percent; a second check exits quickly and leaves the result to the first',
      slowFirstR.status === 0 && secondSlowR && secondSlowR.status === 0 && secondSlowR.ms < 4000 && finalSlow === 'pending:9.9.9' && seenProgress.includes('checking') && dlPct.some((p) => p > 0 && p < 100) && helperRead('updates/pending.txt') === '9.9.9' && !seenProgress.some((s) => /already running/i.test(s)),
      `first exit ${slowFirstR.status} in ${slowFirstR.ms} ms, second exit ${secondSlowR && secondSlowR.status} in ${secondSlowR && secondSlowR.ms} ms, seen ${JSON.stringify(seenProgress.slice(0, 12))}, final "${finalSlow}"`
    );
    rmSync(join(helperDir, 'updates', 'pending.txt'), { force: true });
    rmSync(join(helperDir, 'updates', 'pending.zip'), { force: true });
    rmSync(join(helperDir, 'updates', 'pending.sha256'), { force: true });

    // 0.3.4/0.3.5 hardening: a locked engine file defers the apply instead of half-replacing
    // the install; a stale unpack folder is removed; the retry applies cleanly.
    const lockApp = join(updateWork, 'locked-app');
    const lockEngine = join(lockApp, 'engine');
    mkdirSync(join(lockEngine, 'updates-unused'), { recursive: true });
    mkdirSync(join(lockApp, 'updates', 'unpack'), { recursive: true });
    copyFileSync(LAUNCHER, join(lockApp, 'Veilfinch.exe'));
    writeFileSync(join(lockEngine, 'xul.dll'), 'locked dll');
    writeFileSync(join(lockApp, 'marker.txt'), 'old');
    writeFileSync(join(lockApp, 'updates', 'unpack', 'stale.txt'), 'stale');
    writeFileSync(join(lockApp, 'updates', 'pending.zip'), fullZip);
    writeFileSync(join(lockApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(lockApp, 'updates', 'pending.sha256'), sha);
    const lockPath = join(lockEngine, 'xul.dll').replace(/'/g, "''");
    const locker = spawn('powershell.exe', ['-NoProfile', '-Command', `$fs = [IO.File]::Open('${lockPath}', 'Open', 'ReadWrite', 'None'); Start-Sleep -Seconds 12; $fs.Close()`], { windowsHide: true });
    await sleep(1600);
    const rLocked = await runLauncher(join(lockApp, 'Veilfinch.exe'), ['--apply-update'], {}, 30000);
    const lockedLog = readAt(lockApp, 'updates/apply.log');
    try { locker.kill(); } catch {}
    await sleep(800);
    const lockDeferred =
      rLocked.status === 1 && readAt(lockApp, 'updates/apply-status.txt') === 'failed' && readAt(lockApp, 'marker.txt') === 'old' &&
      existsSync(join(lockApp, 'updates', 'pending.zip')) && readAt(lockApp, 'updates/pending.txt') === '9.9.9' &&
      /apply deferred: engine\\xul\.dll is locked/.test(lockedLog) && !existsSync(join(lockApp, 'updates', 'unpack'));
    const rLockedRetry = await runLauncher(join(lockApp, 'Veilfinch.exe'), ['--apply-update'], {}, 30000);
    check(
      'Updater: applying is deferred (and the unpack folder cleaned) while an engine file is locked; the retry applies it',
      lockDeferred && rLockedRetry.status === 0 && readAt(lockApp, 'updates/apply-status.txt') === 'applied:9.9.9' && readAt(lockApp, 'marker.txt') === 'new 9.9.9',
      `locked run: exit ${rLocked.status}, marker "${readAt(lockApp, 'marker.txt')}"; log: ${lockedLog.split('\n').slice(-2).join(' | ').slice(0, 180)}; retry: exit ${rLockedRetry.status}`
    );

    // --restart-to-update (the in-browser "Restart to Update" helper): applies the
    // pending update and reports uptodate. VEILFINCH_NO_RELAUNCH keeps the test on the
    // fake folder instead of starting a browser.
    const restartApp = join(updateWork, 'restart-app');
    mkdirSync(join(restartApp, 'updates'), { recursive: true });
    mkdirSync(join(restartApp, 'engine'), { recursive: true });
    copyFileSync(LAUNCHER, join(restartApp, 'Veilfinch.exe'));
    writeFileSync(join(restartApp, 'engine', 'veilfinch-engine.exe'), 'fake engine');
    writeFileSync(join(restartApp, 'marker.txt'), 'old');
    writeFileSync(join(restartApp, 'updates', 'pending.zip'), fullZip);
    writeFileSync(join(restartApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(restartApp, 'updates', 'pending.sha256'), sha);
    const rRestart = await runLauncher(join(restartApp, 'Veilfinch.exe'), ['--restart-to-update'], { VEILFINCH_NO_RELAUNCH: '1' }, 40000);
    check(
      'Updater: --restart-to-update applies the pending update, marks it uptodate and clears pending files',
      rRestart.status === 0 && readAt(restartApp, 'marker.txt') === 'new 9.9.9' && readAt(restartApp, 'updates/status.txt') === 'uptodate:9.9.9' && readAt(restartApp, 'updates/applied.txt').startsWith('9.9.9') && !existsSync(join(restartApp, 'updates', 'pending.zip')) && /restart-to-update applied 9\.9\.9/.test(readAt(restartApp, 'updates/apply.log')),
      `exit ${rRestart.status}, marker "${readAt(restartApp, 'marker.txt')}", status "${readAt(restartApp, 'updates/status.txt')}"`
    );

    // A restart helper that finds no pending update must leave a running browser open and
    // return at once (a late or repeated "Restart to update" call), and a helper whose
    // start time is older than the last restart marker must not apply or restart again.
    const lateApp = join(updateWork, 'restart-late');
    const lateEngine = join(lateApp, 'engine');
    mkdirSync(join(lateApp, 'updates'), { recursive: true });
    mkdirSync(lateEngine, { recursive: true });
    copyFileSync(LAUNCHER, join(lateApp, 'Veilfinch.exe'));
    if (latePing) copyFileSync(pingExe, join(lateEngine, 'veilfinch-engine.exe'));
    else writeFileSync(join(lateEngine, 'veilfinch-engine.exe'), 'fake engine');
    const lateEngineProc = latePing ? spawn(join(lateEngine, 'veilfinch-engine.exe'), ['-n', '30', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' }) : null;
    await sleep(700);
    const rLate = await runLauncher(join(lateApp, 'Veilfinch.exe'), ['--restart-to-update'], { VEILFINCH_NO_RELAUNCH: '1' }, 40000);
    let lateStillRunning = false;
    if (lateEngineProc) { try { lateStillRunning = lateEngineProc.exitCode === null; } catch {} try { lateEngineProc.kill(); } catch {} }
    await sleep(300);
    const lateLog = readAt(lateApp, 'updates/apply.log');
    check(
      'Updater: a restart helper with nothing pending leaves a running browser open and returns at once',
      rLate.status === 0 && rLate.ms < 4500 && /nothing pending, browser left running/.test(lateLog) && (!lateEngineProc || lateStillRunning),
      `exit ${rLate.status}, ${rLate.ms} ms, engine still running=${lateStillRunning}, log: ${lateLog.split('\n').slice(-1)[0].slice(0, 120)}`
    );

    }
    // The helper must respect a cancelled browser request and leave the update pending.
    const unconfirmedApp = join(updateWork, 'restart-unconfirmed');
    const unconfirmedEngine = join(unconfirmedApp, 'engine');
    mkdirSync(join(unconfirmedApp, 'updates'), { recursive: true });
    mkdirSync(unconfirmedEngine, { recursive: true });
    copyFileSync(LAUNCHER, join(unconfirmedApp, 'Veilfinch.exe'));
    if (latePing) copyFileSync(pingExe, join(unconfirmedEngine, 'veilfinch-engine.exe'));
    writeFileSync(join(unconfirmedApp, 'updates', 'pending.zip'), fullZip);
    writeFileSync(join(unconfirmedApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(unconfirmedApp, 'updates', 'pending.sha256'), sha);
    const request = 'c'.repeat(32);
    const requestFile = join(unconfirmedApp, 'updates', `restart-request-${request}.txt`);
    const unconfirmedEngineProc = latePing ? spawn(join(unconfirmedEngine, 'veilfinch-engine.exe'), ['-n', '30', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' }) : null;
    await sleep(700);
    const unconfirmedPromise = runLauncher(join(unconfirmedApp, 'Veilfinch.exe'), ['--restart-to-update', `--restart-request=${request}`], { VEILFINCH_NO_RELAUNCH: '1' }, 30000);
    let sawAccepted = false;
    for (let i = 0; i < 40; i++) {
      if (readAt(unconfirmedApp, `updates/restart-request-${request}.txt`) === 'accepted') { sawAccepted = true; break; }
      await sleep(100);
    }
    if (sawAccepted) writeFileSync(requestFile, 'cancelled');
    const unconfirmedResult = await unconfirmedPromise;
    const engineStayed = unconfirmedEngineProc && unconfirmedEngineProc.exitCode === null;
    if (unconfirmedEngineProc) { try { unconfirmedEngineProc.kill(); } catch {} }
    check('Updater: a cancelled restart request leaves the browser running and the update pending',
      latePing && sawAccepted && unconfirmedResult.status === 1 && engineStayed && !existsSync(requestFile) && existsSync(join(unconfirmedApp, 'updates', 'pending.zip')),
      `accepted=${sawAccepted}, exit=${unconfirmedResult.status}, engine running=${engineStayed}`);

    if (!RESTART_ONLY) {
    const markerApp = join(updateWork, 'restart-marker');
    mkdirSync(join(markerApp, 'updates'), { recursive: true });
    mkdirSync(join(markerApp, 'engine'), { recursive: true });
    copyFileSync(LAUNCHER, join(markerApp, 'Veilfinch.exe'));
    writeFileSync(join(markerApp, 'engine', 'veilfinch-engine.exe'), 'fake engine');
    writeFileSync(join(markerApp, 'marker.txt'), 'old');
    writeFileSync(join(markerApp, 'updates', 'pending.zip'), fullZip);
    writeFileSync(join(markerApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(markerApp, 'updates', 'pending.sha256'), sha);
    const future = new Date(Date.now() + 3600 * 1000);
    writeFileSync(join(markerApp, 'updates', 'restart.marker'), 'done');
    utimesSync(join(markerApp, 'updates', 'restart.marker'), future, future);
    const rMarker = await runLauncher(join(markerApp, 'Veilfinch.exe'), ['--restart-to-update'], { VEILFINCH_NO_RELAUNCH: '1' }, 40000);
    check(
      'Updater: a restart helper that started before the last restart marker exits without applying or restarting again',
      rMarker.status === 0 && rMarker.ms < 4500 && readAt(markerApp, 'marker.txt') === 'old' && existsSync(join(markerApp, 'updates', 'pending.zip')) && !/restart-to-update/.test(readAt(markerApp, 'updates/apply.log')),
      `exit ${rMarker.status}, ${rMarker.ms} ms, marker "${readAt(markerApp, 'marker.txt')}", pending=${existsSync(join(markerApp, 'updates', 'pending.zip'))}`
    );

    // Startup must not apply an update while a browser from this folder is running
    // (the bug that left a half-copied engine and a stale unpack folder in 0.3.3).
    const runApp = join(updateWork, 'running-app');
    const runEngine = join(runApp, 'engine');
    const runProfile = join(updateWork, 'running-profile');
    mkdirSync(join(runEngine, 'distribution'), { recursive: true });
    mkdirSync(join(runApp, 'updates'), { recursive: true });
    mkdirSync(runProfile, { recursive: true });
    copyFileSync(LAUNCHER, join(runApp, 'Veilfinch.exe'));
    let pingCopied = false;
    const pingSrc = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe');
    if (existsSync(pingSrc)) {
      copyFileSync(pingSrc, join(runEngine, 'veilfinch-engine.exe'));
      pingCopied = true;
    } else {
      writeFileSync(join(runEngine, 'veilfinch-engine.exe'), 'fake engine');
    }
    writeFileSync(join(runEngine, 'distribution', 'policies.template.json'), JSON.stringify({ policies: {} }));
    mkdirSync(join(runEngine, 'distribution', 'veilfinch', 'extensions'), { recursive: true });
    writeFileSync(join(runEngine, 'distribution', 'veilfinch', 'extensions', 'clearurls.xpi'), 'old bundled add-on left by an in-place update');
    writeFileSync(join(runApp, 'marker.txt'), 'old');
    writeFileSync(join(runApp, 'updates', 'pending.zip'), fullZip);
    writeFileSync(join(runApp, 'updates', 'pending.txt'), '9.9.9');
    writeFileSync(join(runApp, 'updates', 'pending.sha256'), sha);
    writeFileSync(join(runProfile, 'extensions.json'), JSON.stringify({ addons: [] }));
    writeFileSync(join(runProfile, 'prefs.js'), 'user_pref("extensions.webextensions.uuids", "{\\"veilfinch-start@veilfinch.local\\":\\"11111111-1111-1111-1111-111111111111\\"}");\n');
    const fakeEngine = pingCopied
      ? spawn(join(runEngine, 'veilfinch-engine.exe'), ['-n', '20', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' })
      : null;
    await sleep(700);
    const rStartWhileRunning = await runLauncher(join(runApp, 'Veilfinch.exe'), ['--prepare-only'], { VEILFINCH_PROFILE_DIR: runProfile, VEILFINCH_NO_UPDATE_CHECK: '1', VEILFINCH_SHORTCUT_ROOT: join(updateWork, 'lnk-root') }, 40000);
    if (fakeEngine) { try { fakeEngine.kill(); } catch {} }
    await sleep(500);
    const startWhileRunning =
      rStartWhileRunning.status === 0 && readAt(runApp, 'marker.txt') === 'old' && readAt(runApp, 'updates/pending.txt') === '9.9.9' &&
      existsSync(join(runApp, 'updates', 'pending.zip')) && !/applied 9\.9\.9/.test(readAt(runApp, 'updates/apply.log')) && existsSync(join(runApp, 'engine', 'veilfinch-engine.exe'));
    const rAfterRun = await runLauncher(join(runApp, 'Veilfinch.exe'), ['--apply-update'], {}, 30000);
    check(
      'Updater: startup does not apply a pending update while a browser from this folder is running; it applies on the next start',
      startWhileRunning && rAfterRun.status === 0 && readAt(runApp, 'marker.txt') === 'new 9.9.9',
      `running start: exit ${rStartWhileRunning.status}, marker "${readAt(runApp, 'marker.txt')}", pending=${existsSync(join(runApp, 'updates', 'pending.zip'))}; after close: exit ${rAfterRun.status}, marker "${readAt(runApp, 'marker.txt')}"`
    );
    check(
      'Launcher deletes the old bundled clearurls.xpi from the engine folder on start (an in-place update never deletes dropped files)',
      !existsSync(join(runEngine, 'distribution', 'veilfinch', 'extensions', 'clearurls.xpi')),
      `exists after start=${existsSync(join(runEngine, 'distribution', 'veilfinch', 'extensions', 'clearurls.xpi'))}`
    );

    }
    /* Restart through the browser UI and check that the updated browser starts again and
     * restores its tab. The app, profile, helper and all processes use only temp paths. */
  {
    const liveApp = join(updateWork, 'restart-live-app');
    const liveProfile = join(liveApp, 'Profiles', 'Default');
    const stopScript = join(updateWork, 'stop-restart-live.ps1');
    const liveLog = () => {
      try { return readFileSync(join(liveApp, 'updates', 'apply.log'), 'utf8'); } catch { return ''; }
    };
    writeFileSync(stopScript, [
      'param([string]$App)',
      '$p = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($App + "\\", [StringComparison]::OrdinalIgnoreCase) }',
      '$p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
    ].join('\r\n'));
    let restartResult = null;
    let restartBrowserGone = false;
    try {
      cpSync(STAGE, liveApp, { recursive: true });
      // Do not apply any pending update copied from the stage during preparation.
      rmSync(join(liveApp, 'updates'), { recursive: true, force: true });
      rmSync(join(liveApp, 'Profiles'), { recursive: true, force: true });
      mkdirSync(liveProfile, { recursive: true });
      const prepare = spawnSync(join(liveApp, 'Veilfinch.exe'), ['--prepare-only'], {
        timeout: 90000, windowsHide: true,
        env: { ...process.env, VEILFINCH_PROFILE_DIR: liveProfile, VEILFINCH_SHORTCUT_ROOT: join(updateWork, 'lnk-root') },
      });
      if (prepare.status !== 0) throw new Error(`profile preparation exited ${prepare.status}`);
      mkdirSync(join(liveApp, 'updates'), { recursive: true });
      rmSync(join(liveApp, 'updates', 'apply.log'), { force: true });
      rmSync(join(liveApp, 'updates', 'restart.marker'), { force: true });
      writeFileSync(join(liveApp, 'updates', 'pending.zip'), fullZip);
      writeFileSync(join(liveApp, 'updates', 'pending.txt'), '9.9.9');
      writeFileSync(join(liveApp, 'updates', 'pending.sha256'), sha);
      const value = await wd('POST', '/session', { capabilities: { alwaysMatch: {
        browserName: 'firefox',
        'moz:firefoxOptions': {
          binary: join(liveApp, 'engine', 'veilfinch-engine.exe'),
          args: ['-headless', '-profile', liveProfile],
          env: { MOZ_HEADLESS: '1', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1', VEILFINCH_PROFILE_DIR: liveProfile, VEILFINCH_NO_UPDATE_CHECK: '1', VEILFINCH_SHORTCUT_ROOT: join(updateWork, 'lnk-root') },
        },
      } } });
      sessionId = value.sessionId;
      restartProbeVisits = 0;
      await goto(`${BASE}/restart-probe`, 15000);
      await setContext('chrome');
      const inherited = await wd('POST', `/session/${sessionId}/execute/sync`, {
        script: 'Services.env.set("VEILFINCH_PROFILE_DIR", arguments[0]); Services.env.set("VEILFINCH_NO_UPDATE_CHECK", "1"); Services.env.set("VEILFINCH_SHORTCUT_ROOT", arguments[1]); Services.env.set("MOZ_HEADLESS", "1"); return Services.env.get("VEILFINCH_PROFILE_DIR");',
        args: [liveProfile, join(updateWork, 'lnk-root')],
      });
      if (inherited !== liveProfile) throw new Error('could not set isolated restart profile');
      const cancelled = await wd('POST', `/session/${sessionId}/execute/async`, {
        script: `const cb = arguments[arguments.length - 1];
          const observer = subject => { subject.QueryInterface(Ci.nsISupportsPRBool).data = true; };
          Services.obs.addObserver(observer, "quit-application-requested");
          window.VeilfinchUpdates.lib.restartToUpdate().then(result => {
            Services.obs.removeObserver(observer, "quit-application-requested");
            cb({ started: result.started, text: result.text });
          }, error => { Services.obs.removeObserver(observer, "quit-application-requested"); cb({ error: String(error) }); });`,
        args: [],
      });
      check('Updater: a cancelled browser quit leaves the browser open and the update pending',
        cancelled && cancelled.started === false && /cancelled/i.test(cancelled.text || '') && existsSync(join(liveApp, 'updates', 'pending.zip')),
        JSON.stringify(cancelled));
      await sleep(600);
      await wd('POST', `/session/${sessionId}/execute/sync`, {
        script: 'setTimeout(() => { window.VeilfinchUpdates.refresh().then(() => document.getElementById("menu_checkUpdates").doCommand()); }, 0); return true;', args: [],
      });
      // Wait for the original WebDriver session to end. Never delete the later
      // browser, which is started separately by the restart helper.
      for (let i = 0; i < 80; i++) {
        try { await wd('GET', `/session/${sessionId}/window/handles`); }
        catch { restartBrowserGone = true; break; }
        await sleep(250);
      }
      for (let i = 0; i < 120; i++) {
        if (restartProbeVisits >= 2 && /restart-to-update: launcher started/.test(liveLog())) break;
        await sleep(500);
      }
      restartResult = {
        visits: restartProbeVisits,
        oldClosed: restartBrowserGone,
        log: liveLog().trim(),
        pending: existsSync(join(liveApp, 'updates', 'pending.zip')),
        marker: readAt(liveApp, 'marker.txt'),
      };
      check('Updater: browser Restart to Update applies the update, reopens the browser and restores its tab',
        restartResult.oldClosed && restartResult.visits >= 2 && !restartResult.pending && restartResult.marker === 'new 9.9.9' &&
        /restart-to-update applied 9\.9\.9/.test(restartResult.log) && /restart-to-update: launcher started/.test(restartResult.log),
        `old closed=${restartResult.oldClosed}, visits=${restartResult.visits}, pending=${restartResult.pending}, marker=${restartResult.marker}, log=${restartResult.log.slice(-240)}`);
    } catch (error) {
      check('Updater: browser Restart to Update applies the update, reopens the browser and restores its tab', false, String(error && error.message || error));
    } finally {
      if (sessionId && !restartBrowserGone) {
        try { await wd('DELETE', `/session/${sessionId}`); } catch {}
      }
      sessionId = null;
      spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stopScript, liveApp], { windowsHide: true, timeout: 30000 });
      await sleep(1000);
    }
    }
  }

  if (!RESTART_ONLY) {
  /* 12b. A profile made by 0.3.7 or earlier still has the bundled ClearURLs add-on: the
   * 0.3.8 policy stopped installing it, but Firefox keeps an add-on that is already
   * installed. The launcher must run the hidden primer once to uninstall it with
   * AddonManager (and delete the add-on file), and the next start must skip the primer. */
  try {
    const amoXpi = join(updateWork, 'clearurls.xpi');
    let xpiOk = false;
    try {
      const r = spawnSync('curl', ['-sSL', '-m', '90', '-o', amoXpi, 'https://addons.mozilla.org/firefox/downloads/latest/clearurls/latest.xpi'], { windowsHide: true, encoding: 'utf8' });
      xpiOk = r.status === 0 && existsSync(amoXpi) && statSync(amoXpi).size > 100000;
    } catch {
      xpiOk = false;
    }
    if (!xpiOk) {
      check('Legacy ClearURLs cleanup: the ClearURLs test XPI downloads from addons.mozilla.org', false, 'download failed (no internet?)');
    } else {
      const legacyProfile = mkdtempSync(join(tmpdir(), 'vf-verify-legacy-'));
      const legacyRead = (name) => { try { return readFileSync(join(legacyProfile, name), 'utf8'); } catch { return ''; } };
      const legacyPrepare = () => {
        const started = Date.now();
        const r = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: legacyProfile } });
        return { status: r.status, ms: Date.now() - started };
      };
      const first = legacyPrepare();
      const second = legacyPrepare();
      mkdirSync(join(legacyProfile, 'extensions'), { recursive: true });
      // Firefox installs an XPI dropped into the profile extensions folder on the next
      // start, the same way 0.3.7's launcher installed the bundled ClearURLs.
      copyFileSync(amoXpi, join(legacyProfile, 'extensions', CLEARURLS_ID + '.xpi'));
      const legacySession = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', legacyProfile] } } } });
      let oldAddon = null;
      try {
        await sleep(3000);
        await wd('POST', `/session/${legacySession.sessionId}/moz/context`, { context: 'chrome' });
        const res = await wd('POST', `/session/${legacySession.sessionId}/execute/async`, {
          script: 'const cb = arguments[arguments.length - 1]; (async () => { const AddonManager = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager; const a = await AddonManager.getAddonByID("' + CLEARURLS_ID + '"); cb({ ok: true, v: a ? { active: a.isActive, version: a.version } : null }); })().catch(e => cb({ ok: false, e: String(e) }));',
          args: [],
        });
        oldAddon = res.ok ? res.v : null;
      } finally {
        try { await wd('DELETE', `/session/${legacySession.sessionId}`); } catch {}
        await sleep(1200);
      }
      const hadAddon = !!oldAddon && oldAddon.active === true && existsSync(join(legacyProfile, 'extensions', CLEARURLS_ID + '.xpi')) && legacyRead('extensions.json').includes('74145f27');
      const cleanup = legacyPrepare();
      const legacyPrefs = legacyRead('prefs.js');
      const removed =
        !existsSync(join(legacyProfile, 'extensions', CLEARURLS_ID + '.xpi')) &&
        !legacyRead('extensions.json').includes('74145f27') &&
        /veilfinch\.prime\.legacy", "removed [^"]+"/.test(legacyPrefs) &&
        existsSync(join(legacyProfile, '.veilfinch-legacy-cleanup'));
      const prefsBefore = statSync(join(legacyProfile, 'prefs.js')).mtimeMs;
      const again = legacyPrepare();
      const prefsSame = statSync(join(legacyProfile, 'prefs.js')).mtimeMs === prefsBefore;
      check(
        'Legacy profile: the bundled ClearURLs add-on is uninstalled on start (hidden primer), and later starts skip the primer',
        first.status === 0 && second.status === 0 && hadAddon && cleanup.status === 0 && removed && again.status === 0 && again.ms < 1000 && prefsSame,
        `addon before=${JSON.stringify(oldAddon)}, cleanup exit ${cleanup.status} (${cleanup.ms} ms), removed=${removed}, next start ${again.ms} ms, prefs unchanged=${prefsSame}`
      );
      // Cleanup runs once (marker): a ClearURLs that the user installs later must stay.
      copyFileSync(amoXpi, join(legacyProfile, 'extensions', CLEARURLS_ID + '.xpi'));
      const later = legacyPrepare();
      const userXpiStays = existsSync(join(legacyProfile, 'extensions', CLEARURLS_ID + '.xpi'));
      check(
        'Legacy profile: a ClearURLs that the user installs after the one-time cleanup stays installed',
        later.status === 0 && later.ms < 1000 && userXpiStays,
        `exit ${later.status} (${later.ms} ms), xpi exists=${userXpiStays}`
      );
      try { rmSync(legacyProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch {}
    }
  } catch (error) {
    check('Legacy ClearURLs cleanup check ran', false, String((error && error.message) || error).slice(0, 300));
  }

  /* 12c. "Run in Private Windows" for a user-installed add-on that is not in Veilfinch's
   * policy, following the same flow a user does: install an add-on from
   * addons.mozilla.org with the "Allow this extension to run in private windows" box
   * ticked. The add-on must be active and allowed at once, run in a real Private window
   * without a restart, the about:addons Run in Private Windows controls (Allow / Don't
   * Allow clicked on the add-on's detail page, as a user does) must be visible and
   * switch it off and on, and it must stay allowed after a restart. */
  try {
    const PB_ADDON = 'idcac-pub@guus.ninja'; // "I still don't care about cookies" on addons.mozilla.org
    const PB_URL = 'https://addons.mozilla.org/firefox/downloads/latest/istilldontcareaboutcookies/latest.xpi';
    const pbProfile = mkdtempSync(join(tmpdir(), 'vf-verify-pb-'));
    const pbRead = (name) => { try { return readFileSync(join(pbProfile, name), 'utf8'); } catch { return ''; } };
    const prep = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: pbProfile } });
    const pbStart = async () => {
      const r = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', pbProfile] } } } });
      await sleep(3500);
      return r.sessionId;
    };
    const pbEval = async (sessId, body) => {
      await wd('POST', `/session/${sessId}/moz/context`, { context: 'chrome' });
      const res = await wd('POST', `/session/${sessId}/execute/async`, {
        script: 'const cb = arguments[arguments.length - 1]; (async () => { const AddonManager = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager; const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs"); const ID = ' + JSON.stringify(PB_ADDON) + '; ' + body + ' })().then((v) => cb({ ok: true, v: v === undefined ? null : v }), (e) => cb({ ok: false, e: String((e && e.stack) || e) }));',
        args: [],
      });
      if (!res.ok) throw new Error(res.e);
      return res.v;
    };
    let sess = null;
    try {
      sess = await pbStart();
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/timeouts`, { pageLoad: 6000, script: 30000 });
      try { await wd('POST', `/session/${sess}/url`, { url: PB_URL }); } catch { /* the XPI download aborts the navigation; the install panel opens instead */ }
      // The install panel lives in the browser window (chrome document). Wait for it,
      // tick "Allow this extension to run in private windows", then press Add.
      let prompt = null;
      for (let i = 0; i < 30 && !prompt; i++) {
        await sleep(700);
        prompt = await pbEval(sess, 'const p = document.getElementById("addon-webext-permissions-notification"); const b = p && p.querySelector(".popup-notification-primary-button"); if (!p || !b || p.hidden) return null; const cb = p.querySelector("moz-checkbox"); const label = cb ? (cb.textContent || "").replace(/\\s+/g, " ").trim() : null; const had = cb ? cb.checked === true : null; if (cb) { cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); } b.click(); return { checkbox: !!cb, before: had, after: cb ? cb.checked === true : null, label: label ? label.slice(0, 90) : null };');
      }
      let st = null;
      for (let i = 0; i < 30 && !st; i++) {
        await sleep(700);
        st = await pbEval(sess, 'const a = await AddonManager.getAddonByID(ID); const p = WebExtensionPolicy.getByID(ID); if (!a || !a.isActive) return null; const s = Services.policies.getExtensionSettings(ID); return { active: a.isActive, version: a.version, allowed: p ? p.privateBrowsingAllowed : null, changeable: !(s && "private_browsing" in s) };');
      }
      check(
        'User-installed add-on: off in Private windows by default; ticking "Allow ... in private windows" in the addons.mozilla.org install panel makes it active and allowed at once; the setting is not locked by policy',
        prep.status === 0 && !!prompt && prompt.checkbox === true && prompt.before === false && prompt.after === true && !!st && st.active === true && st.allowed === true && st.changeable === true,
        prompt ? `install panel checkbox=${prompt.checkbox} default=${prompt.before} ticked=${prompt.after} ("${prompt.label || ''}"), addon=${st ? 'v' + st.version + ' active=' + st.active : 'not installed'}, privateBrowsingAllowed=${st ? st.allowed : null}, changeable=${st ? st.changeable : null}` : 'install panel did not appear (AMO download slow or offline?)'
      );
      if (st) {
        await wd('POST', `/session/${sess}/moz/context`, { context: 'chrome' });
        await wd('POST', `/session/${sess}/execute/async`, { script: 'const cb = arguments[arguments.length - 1]; OpenBrowserWindow({ private: true }); cb(true);', args: [] });
        let handles = [];
        for (let i = 0; i < 25; i++) { await sleep(400); handles = await wd('GET', `/session/${sess}/window/handles`); if (handles.length > 1) break; }
        let inWin = null;
        if (handles.length > 1) {
          await wd('POST', `/session/${sess}/window`, { handle: handles[handles.length - 1] });
          await sleep(800);
          inWin = await pbEval(sess, 'const p = WebExtensionPolicy.getByID(ID); return { isPrivate: PrivateBrowsingUtils.isWindowPrivate(window), canAccess: p ? p.canAccessWindow(window) : null, listed: typeof gUnifiedExtensions !== "undefined" && gUnifiedExtensions.getActivePolicies().some((x) => x.id === ID) };');
          await wd('DELETE', `/session/${sess}/window`);
          await sleep(600);
          const rest = await wd('GET', `/session/${sess}/window/handles`);
          if (rest.length) await wd('POST', `/session/${sess}/window`, { handle: rest[0] });
        }
        check(
          'User-installed add-on: it runs in a real Private window at once (canAccessWindow true and listed as active) without a restart',
          !!inWin && inWin.isPrivate === true && inWin.canAccess === true && inWin.listed === true,
          inWin ? `private=${inWin.isPrivate}, canAccessWindow=${inWin.canAccess}, listed in the Private window=${inWin.listed}` : 'private window did not open'
        );
        // about:addons "Run in Private Windows": click the real Allow / Don't Allow controls on the
        // add-on's detail page (the same click a user makes in Settings > Extensions).
        const ui = await pbEval(sess, `
          const main = Services.wm.getMostRecentWindow("navigator:browser");
          const tab = main.gBrowser.addTab("about:addons", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
          main.gBrowser.selectedTab = tab;
          let doc = null;
          for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); try { doc = tab.linkedBrowser.contentDocument; } catch (e) {} if (doc && doc.defaultView && doc.defaultView.gViewController && doc.querySelector("#main")) break; }
          if (!doc) return { error: "about:addons did not load" };
          doc.defaultView.gViewController.loadView("detail/" + ID);
          const find = () => { const card = doc.querySelector("#main addon-card"); const d = card && card.querySelector("addon-details"); return { d, r: d && d.querySelector(".addon-detail-row-private-browsing"), a: d && d.querySelector('input[name="private-browsing"][value="1"]'), n: d && d.querySelector('input[name="private-browsing"][value="0"]'), req: d && d.querySelector(".addon-detail-row-private-browsing-required") }; };
          let f = null;
          for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); f = find(); if (f.r && f.a && f.n) break; }
          if (!f || !f.r || !f.a || !f.n) return { error: "Run in Private Windows row not found", card: !!doc.querySelector("#main addon-card") };
          const visible = !f.r.hidden && f.r.getClientRects().length > 0;
          const requiredShown = !!f.req && !f.req.hidden;
          const before = { allow: f.a.checked, deny: f.n.checked };
          const waitFor = async (want) => { for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); const p = WebExtensionPolicy.getByID(ID); if (p && p.privateBrowsingAllowed === want) return p.privateBrowsingAllowed; } const p = WebExtensionPolicy.getByID(ID); return p ? p.privateBrowsingAllowed : null; };
          f.n.click();
          const off = await waitFor(false);
          await new Promise((r) => setTimeout(r, 800));
          const f2 = find();
          if (f2.a) f2.a.click();
          const on = await waitFor(true);
          try { main.gBrowser.removeTab(tab); } catch (e) {}
          return { visible, requiredShown, before, off, on };
        `);
        check(
          'User-installed add-on: the about:addons Run in Private Windows row is visible, shows Allow for the allowed add-on and is not locked by policy',
          !!ui && ui.visible === true && ui.requiredShown === false && !!ui.before && ui.before.allow === true && ui.before.deny === false,
          ui ? JSON.stringify(ui).slice(0, 200) : 'no result'
        );
        check(
          'User-installed add-on: clicking Don\'t Allow then Allow on the about:addons page switches the add-on off and on again at once',
          !!ui && ui.off === false && ui.on === true,
          ui ? `after Don't Allow=${ui.off}, after Allow=${ui.on}` : 'no result'
        );
        // The user's path end to end: after the Allow click above, a Private window opened next
        // can run the add-on at once, without a restart.
        let afterAllow = null;
        {
          await wd('POST', `/session/${sess}/moz/context`, { context: 'chrome' });
          await wd('POST', `/session/${sess}/execute/async`, { script: 'const cb = arguments[arguments.length - 1]; OpenBrowserWindow({ private: true }); cb(true);', args: [] });
          let handles = [];
          for (let i = 0; i < 25; i++) { await sleep(400); handles = await wd('GET', `/session/${sess}/window/handles`); if (handles.length > 1) break; }
          if (handles.length > 1) {
            await wd('POST', `/session/${sess}/window`, { handle: handles[handles.length - 1] });
            await sleep(800);
            afterAllow = await pbEval(sess, 'const p = WebExtensionPolicy.getByID(ID); return { isPrivate: PrivateBrowsingUtils.isWindowPrivate(window), canAccess: p ? p.canAccessWindow(window) : null, listed: typeof gUnifiedExtensions !== "undefined" && gUnifiedExtensions.getActivePolicies().some((x) => x.id === ID) };');
            await wd('DELETE', `/session/${sess}/window`);
            await sleep(600);
            const rest = await wd('GET', `/session/${sess}/window/handles`);
            if (rest.length) await wd('POST', `/session/${sess}/window`, { handle: rest[0] });
          }
        }
        check(
          'User-installed add-on: after Allow in about:addons a Private window opened next can run the add-on at once, without a restart',
          !!afterAllow && afterAllow.isPrivate === true && afterAllow.canAccess === true && afterAllow.listed === true,
          afterAllow ? `private=${afterAllow.isPrivate}, canAccessWindow=${afterAllow.canAccess}, listed=${afterAllow.listed}` : 'private window did not open'
        );
        // Real behaviour check for the same user-installed cookie add-on in a real
        // Private window: its webRequest rule must block a cookie-banner script
        // (/cookie/onetrust/). If the add-on did not run in Private, the local
        // server would receive the request and window.__vfIdcacScriptLoaded be set.
        let idcacPrivate = null;
        let idcacHitsBefore = 0;
        {
          idcacHitsBefore = idcacScriptHits;
          const mainHandles = await wd('GET', `/session/${sess}/window/handles`);
          await wd('POST', `/session/${sess}/moz/context`, { context: 'chrome' });
          await wd('POST', `/session/${sess}/execute/async`, { script: 'const cb = arguments[arguments.length - 1]; OpenBrowserWindow({ private: true }); cb(true);', args: [] });
          let handles = mainHandles;
          for (let i = 0; i < 25 && handles.length <= mainHandles.length; i++) { await sleep(400); handles = await wd('GET', `/session/${sess}/window/handles`); }
          if (handles.length > mainHandles.length) {
            const privHandle = handles[handles.length - 1];
            await wd('POST', `/session/${sess}/window`, { handle: privHandle });
            await sleep(700);
            await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
            try { await wd('POST', `/session/${sess}/url`, { url: `${BASE}/idcac-test` }); } catch {}
            await sleep(1500);
            let page = null;
            try { page = await wd('POST', `/session/${sess}/execute/sync`, { script: 'return { loaded: window.__vfIdcacScriptLoaded === true, href: location.href };', args: [] }); } catch (e) { page = { error: String(e) }; }
            idcacPrivate = { page, hits: idcacScriptHits - idcacHitsBefore };
            await wd('DELETE', `/session/${sess}/window`);
            await sleep(600);
            const rest = await wd('GET', `/session/${sess}/window/handles`);
            if (rest.length) await wd('POST', `/session/${sess}/window`, { handle: rest[0] });
          }
        }
        check(
          'User-installed cookie add-on actually blocks a cookie-banner script in a real Private window',
          !!idcacPrivate && idcacPrivate.hits === 0 && idcacPrivate.page && /\/idcac-test/.test(String(idcacPrivate.page.href || '')) && idcacPrivate.page.loaded === false,
          idcacPrivate ? `server hits=${idcacPrivate.hits}, script loaded=${idcacPrivate.page.loaded}, href=${String(idcacPrivate.page.href || '').replace(/^http:\/\/[^/]+/, '')}` : 'private window did not open'
        );
      }
    } finally {
      if (sess) { try { await wd('DELETE', `/session/${sess}`); } catch {} await sleep(1200); sess = null; }
    }
    let after = null;
    try {
      sess = await pbStart();
      after = await pbEval(sess, 'const a = await AddonManager.getAddonByID(ID); const p = WebExtensionPolicy.getByID(ID); return { active: a ? a.isActive : false, allowed: p ? p.privateBrowsingAllowed : null };');
    } finally {
      if (sess) { try { await wd('DELETE', `/session/${sess}`); } catch {} await sleep(1200); sess = null; }
    }
    const stored = /"idcac-pub@guus\.ninja"[^}]*internal:privateBrowsingAllowed/.test(pbRead('extension-preferences.json'));
    check(
      'User-installed add-on: Run in Private Windows stays allowed after a restart',
      stored && !!after && after.active === true && after.allowed === true,
      `extension-preferences.json=${stored}, active=${after ? after.active : null}, privateBrowsingAllowed=${after ? after.allowed : null}`
    );
    try { rmSync(pbProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch {}
  } catch (error) {
    check('User add-on in Private windows check ran', false, String((error && error.message) || error).slice(0, 300));
  }

  /* 12c2. Generic user-installed extension (not a cookie add-on and not in Veilfinch's
   * policy): pack a small unsigned XPI and install it as a normal add-on without ticking
   * anything. Since 0.4.17 it must be OFF in Private windows by default (no automatic
   * grant), stay out of a Private window that was already open, switch on and off with
   * the real about:addons Run in Private Windows Allow / Don't Allow controls, and run
   * its content script only after Allow. It must stay allowed after a restart. Then a
   * simulated 0.4.16 profile (granted list + permission) checks the one-time migration. */
  try {
    const GP_ID = 'generic-probe@veilfinch.test';
    const gpDir = mkdtempSync(join(tmpdir(), 'vf-verify-generic-pb-'));
    const gpSrc = join(gpDir, 'src');
    mkdirSync(gpSrc);
    writeFileSync(join(gpSrc, 'manifest.json'), JSON.stringify({
      manifest_version: 2,
      name: 'Generic Private Window Probe',
      version: '1.0',
      browser_specific_settings: { gecko: { id: GP_ID } },
      content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['probe.js'], run_at: 'document_start' }],
    }));
    writeFileSync(join(gpSrc, 'probe.js'), 'if (location.pathname === "/generic-probe") { document.documentElement.setAttribute("data-vf-generic-probe", "ran"); }');
    const gpXpi = join(gpDir, 'generic-probe.xpi');
    const gpZip = ['import sys, zipfile, os', 'z = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED)', 'for n in ["manifest.json", "probe.js"]: z.write(os.path.join(sys.argv[2], n), n)', 'z.close()'].join('\n');
    const gpZipRun = spawnSync('python', ['-c', gpZip, gpXpi, gpSrc], { encoding: 'utf8' });
    const gpProfile = join(gpDir, 'profile');
    mkdirSync(gpProfile);
    const gpPrep = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 90000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: gpProfile } });
    const gpRead = (name) => { try { return readFileSync(join(gpProfile, name), 'utf8'); } catch { return ''; } };
    const gpStart = async () => {
      const r = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', gpProfile] } } } });
      await sleep(3500);
      return r.sessionId;
    };
    const gpEval = async (sessId, body, args = []) => {
      await wd('POST', `/session/${sessId}/moz/context`, { context: 'chrome' });
      const script = 'const cb = arguments[arguments.length - 1]; const __a = Array.prototype.slice.call(arguments, 0, arguments.length - 1); (async () => { const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"); const ID = ' + JSON.stringify(GP_ID) + '; ' + body + ' })().then((v) => cb({ ok: true, v: v === undefined ? null : v }), (e) => cb({ ok: false, e: String((e && e.stack) || e) }));';
      const res = await wd('POST', `/session/${sessId}/execute/async`, { script, args });
      if (!res.ok) throw new Error(res.e);
      return res.v;
    };
    let gpSess = null;
    try {
      if (gpZipRun.status !== 0) throw new Error('could not pack generic probe XPI: ' + (gpZipRun.stderr || '').slice(0, 120));
      gpSess = await gpStart();
      // 0.4.8: open a Private window BEFORE the add-on is installed. The grant must
      // reload the add-on so it also lands in Private windows that are already open.
      await wd('POST', `/session/${gpSess}/moz/context`, { context: 'chrome' });
      const gpMainHandle = (await wd('GET', `/session/${gpSess}/window/handles`))[0];
      await wd('POST', `/session/${gpSess}/execute/async`, { script: 'const cb = arguments[arguments.length - 1]; OpenBrowserWindow({ private: true }); cb(true);', args: [] });
      for (let i = 0; i < 30; i++) { await sleep(400); const hs = await wd('GET', `/session/${gpSess}/window/handles`); if (hs.length > 1) break; }
      await wd('POST', `/session/${gpSess}/window`, { handle: gpMainHandle });
      const installed = await gpEval(gpSess, `
        const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        file.initWithPath(__a[0]);
        try { const install = await AddonManager.getInstallForFile(file); await install.install(); } catch (e) { return { error: String((e && e.message) || e) }; }
        let a = null;
        let allowed = null;
        for (let i = 0; i < 60; i++) { a = await AddonManager.getAddonByID(ID); const p = WebExtensionPolicy.getByID(ID); allowed = p ? p.privateBrowsingAllowed : null; if (a && a.isActive && allowed === false) break; await new Promise((r) => setTimeout(r, 250)); }
        return { installed: !!a, active: a ? a.isActive : false, temporary: a ? a.temporarilyInstalled : null, allowed };`, [gpXpi]);
      check('Generic user-installed extension: synthetic XPI installs as a normal (not temporary) add-on and is OFF in Private windows by default (no automatic grant)', gpPrep.status === 0 && installed.installed === true && installed.active === true && installed.temporary === false && installed.allowed === false, JSON.stringify(installed));
      const existingPrivate = await gpEval(gpSess, `
        const wins = Services.wm.getEnumerator("navigator:browser");
        let pb = null;
        while (wins.hasMoreElements()) { const w = wins.getNext(); if (PrivateBrowsingUtils.isWindowPrivate(w)) pb = w; }
        if (!pb) return { error: "no open private window" };
        const p = WebExtensionPolicy.getByID(ID);
        return { canAccess: p ? p.canAccessWindow(pb) : null };`);
      check('Generic user-installed extension: does not run in a Private window that was already open before the install (no automatic Private grant)', !!existingPrivate && existingPrivate.canAccess === false, JSON.stringify(existingPrivate));
      const enabled = await gpEval(gpSess, `
        const main = Services.wm.getMostRecentWindow("navigator:browser");
        const tab = main.gBrowser.addTab("about:addons", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        main.gBrowser.selectedTab = tab;
        let doc = null;
        for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); try { doc = tab.linkedBrowser.contentDocument; } catch (e) {} if (doc && doc.defaultView && doc.defaultView.gViewController && doc.querySelector("#main")) break; }
        if (!doc) return { error: "about:addons did not load" };
        doc.defaultView.gViewController.loadView("detail/" + ID);
        const find = () => { const card = doc.querySelector("#main addon-card"); const d = card && card.querySelector("addon-details"); return { row: d && d.querySelector(".addon-detail-row-private-browsing"), allow: d && d.querySelector('input[name="private-browsing"][value="1"]'), deny: d && d.querySelector('input[name="private-browsing"][value="0"]') }; };
        let f = null;
        for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); f = find(); if (f.row && f.allow && f.deny) break; }
        if (!f || !f.row || !f.allow || !f.deny) return { error: "Run in Private Windows row not found" };
        const visible = !f.row.hidden && f.row.getClientRects().length > 0;
        const before = { allow: f.allow.checked, deny: f.deny.checked };
        const waitFor = async (want) => { let got = null; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); const p = WebExtensionPolicy.getByID(ID); got = p ? p.privateBrowsingAllowed : null; if (got === want) break; } return got; };
        f.allow.click();
        const on1 = await waitFor(true);
        await new Promise((r) => setTimeout(r, 700));
        const f2 = find();
        if (f2.deny) f2.deny.click();
        const off = await waitFor(false);
        await new Promise((r) => setTimeout(r, 700));
        const f3 = find();
        if (f3.allow) f3.allow.click();
        const on2 = await waitFor(true);
        try { main.gBrowser.removeTab(tab); } catch (e) {}
        return { visible, before, on1, off, on2 };`);
      check('Generic user-installed extension: about:addons Run in Private Windows starts on Don\'t Allow, and Allow then Don\'t Allow then Allow switches it on, off and on at once', !!enabled && enabled.visible === true && enabled.before && enabled.before.allow === false && enabled.before.deny === true && enabled.on1 === true && enabled.off === false && enabled.on2 === true, JSON.stringify(enabled).slice(0, 240));
      // Open a real Private window and load the local probe page there.
      await wd('POST', `/session/${gpSess}/moz/context`, { context: 'chrome' });
      const mainHandle = (await wd('GET', `/session/${gpSess}/window/handles`))[0];
      await wd('POST', `/session/${gpSess}/execute/async`, { script: 'const cb = arguments[arguments.length - 1]; OpenBrowserWindow({ private: true }); cb(true);', args: [] });
      let gpHandles = [];
      for (let i = 0; i < 30; i++) { await sleep(400); gpHandles = await wd('GET', `/session/${gpSess}/window/handles`); if (gpHandles.length > 1) break; }
      let gpPriv = null;
      let gpPage = null;
      if (gpHandles.length > 1) {
        const privHandle = gpHandles.find((h) => h !== mainHandle) || gpHandles[gpHandles.length - 1];
        await wd('POST', `/session/${gpSess}/window`, { handle: privHandle });
        await sleep(900);
        gpPriv = await gpEval(gpSess, 'const p = WebExtensionPolicy.getByID(ID); return { isPrivate: PrivateBrowsingUtils.isWindowPrivate(window), canAccess: p ? p.canAccessWindow(window) : null };');
        await wd('POST', `/session/${gpSess}/moz/context`, { context: 'content' });
        try { await wd('POST', `/session/${gpSess}/url`, { url: `${BASE}/generic-probe` }); } catch {}
        await sleep(1200);
        try { gpPage = await wd('POST', `/session/${gpSess}/execute/sync`, { script: 'return { url: location.href, marker: document.documentElement.getAttribute("data-vf-generic-probe") };', args: [] }); } catch (e) { gpPage = { error: String(e) }; }
        await wd('DELETE', `/session/${gpSess}/window`);
        await sleep(600);
        const rest = await wd('GET', `/session/${gpSess}/window/handles`);
        if (rest.length) await wd('POST', `/session/${gpSess}/window`, { handle: rest[0] });
      }
      check('Generic user-installed extension: it runs in a real Private window (canAccessWindow true and content script sets its page marker)', !!gpPriv && gpPriv.isPrivate === true && gpPriv.canAccess === true && !!gpPage && gpPage.marker === 'ran', `private=${JSON.stringify(gpPriv)}, page=${JSON.stringify(gpPage)}`);
    } finally {
      if (gpSess) { try { await wd('DELETE', `/session/${gpSess}`); } catch {} await sleep(1200); gpSess = null; }
    }
    let gpAfter = null;
    try {
      gpSess = await gpStart();
      gpAfter = await gpEval(gpSess, 'const a = await AddonManager.getAddonByID(ID); const p = WebExtensionPolicy.getByID(ID); return { active: a ? a.isActive : false, allowed: p ? p.privateBrowsingAllowed : null };');
    } finally {
      if (gpSess) { try { await wd('DELETE', `/session/${gpSess}`); } catch {} await sleep(1200); gpSess = null; }
    }
    const gpStored = /"generic-probe@veilfinch\.test"[^}]*internal:privateBrowsingAllowed/.test(gpRead('extension-preferences.json'));
    check('Generic user-installed extension: Run in Private Windows stays allowed after a restart', gpStored && !!gpAfter && gpAfter.active === true && gpAfter.allowed === true, `extension-preferences.json=${gpStored}, ${JSON.stringify(gpAfter)}`);
    // 0.4.17 upgrade step: simulate a profile made by 0.4.16 where Veilfinch granted
    // Private window access on its own and listed the add-on in the granted pref. On the
    // next start veilfinch-private.js must remove that automatic permission once.
    let mig = null;
    try {
      gpSess = await gpStart();
      mig = await gpEval(gpSess, `
        Services.prefs.setStringPref("veilfinch.private.extensions.granted", JSON.stringify([ID]));
        Services.prefs.setStringPref("veilfinch.private.extensions.optedOut", "[]");
        Services.prefs.setIntPref("veilfinch.private.extensions.autoGrantRemoved", 0);
        const p = WebExtensionPolicy.getByID(ID);
        return { allowedBefore: p ? p.privateBrowsingAllowed : null };`);
    } finally {
      if (gpSess) { try { await wd('DELETE', `/session/${gpSess}`); } catch {} await sleep(1200); gpSess = null; }
    }
    let migAfter = null;
    try {
      gpSess = await gpStart();
      for (let i = 0; i < 24; i++) {
        migAfter = await gpEval(gpSess, `
          const p = WebExtensionPolicy.getByID(ID);
          const a = await AddonManager.getAddonByID(ID);
          return { allowed: p ? p.privateBrowsingAllowed : null, active: a ? a.isActive : false, migrated: Services.prefs.getIntPref("veilfinch.private.extensions.autoGrantRemoved", 0), granted: Services.prefs.getStringPref("veilfinch.private.extensions.granted", "[]") };`);
        if (migAfter && migAfter.allowed === false && migAfter.active === true && migAfter.migrated >= 2) break;
        await sleep(500);
      }
    } finally {
      if (gpSess) { try { await wd('DELETE', `/session/${gpSess}`); } catch {} await sleep(1200); gpSess = null; }
    }
    const migStored = /"generic-probe@veilfinch\.test"[^}]*internal:privateBrowsingAllowed/.test(gpRead('extension-preferences.json'));
    check('Private add-on migration (0.4.17): the automatic Private window grant recorded by 0.4.7 to 0.4.16 is removed once on the next start and the add-on stays installed and active', !!mig && mig.allowedBefore === true && !!migAfter && migAfter.allowed === false && migAfter.active === true && migAfter.migrated >= 2 && migAfter.granted === '[]' && !migStored, `before=${mig ? mig.allowedBefore : null}, after=${JSON.stringify(migAfter)}, storedPermission=${migStored}`);
    try { rmSync(gpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch {}
  } catch (error) {
    check('Generic user add-on in Private windows check ran', false, String((error && error.message) || error).slice(0, 300));
  }

  /* 12d. Netflix data is reset once, then kept (0.4.9): seed a synthetic netflix.com
   * cookie, a localStorage item and an IndexedDB database through a local HTTP proxy on the
   * real netflix.com origin (no Netflix account, no real cookies). A fresh profile runs the
   * one-time reset and stores the fixed mark Q7111; a later start with the mark must keep
   * all three. With the mark removed again (a profile from an earlier version), the next
   * start must clear the seeded data once and write the mark back. 12e then checks the
   * bundled "Forget this site" popup in a real Private window: manual clear only. */
  try {
    const nfProfile = mkdtempSync(join(tmpdir(), 'vf-verify-nf-'));
    const NF_KEY = 'veilfinch.start.netflixDataReset';
    const nfRead = (name) => { try { return readFileSync(join(nfProfile, name), 'utf8'); } catch { return ''; } };
    const prep = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: nfProfile } });
    const nfUuid = (/veilfinch-start@veilfinch\.local\\":\\"([0-9a-fA-F-]{36})/.exec(nfRead('prefs.js')) || [])[1];
    const nfHome = nfUuid ? `moz-extension://${nfUuid}/start.html` : null;
    let sess = null;
    const nfEval = async (body, chrome = false, args = []) => {
      await wd('POST', `/session/${sess}/moz/context`, { context: chrome ? 'chrome' : 'content' });
      const script = 'const __cb = arguments[arguments.length - 1]; const __a = Array.prototype.slice.call(arguments, 0, arguments.length - 1); (async () => { ' + body + ' })().then((v) => __cb({ ok: true, v: v === undefined ? null : v }), (e) => __cb({ ok: false, e: String((e && e.stack) || e) }));';
      const res = await wd('POST', `/session/${sess}/execute/async`, { script, args });
      if (!res.ok) throw new Error(res.e);
      return res.v;
    };
    try {
      const started = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', nfProfile] } } } });
      sess = started.sessionId;
      await sleep(3500);
      await wd('POST', `/session/${sess}/timeouts`, { pageLoad: 15000, script: 30000 });
      await nfEval(
        `Services.prefs.setBoolPref('network.stricttransportsecurity.preloadlist', false);
         Services.prefs.setBoolPref('dom.security.https_first', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode_ever_enabled', false);
         Services.prefs.setIntPref('network.proxy.type', 1);
         Services.prefs.setStringPref('network.proxy.http', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.http_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.ssl', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.ssl_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.no_proxies_on', 'localhost, 127.0.0.1, ::1');
         return true;`,
        true,
        [server.address().port]
      );
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/url`, { url: 'http://netflix.com/netflix-seed' });
      let seededPage = null;
      for (let i = 0; i < 30; i++) {
        await sleep(300);
        seededPage = await nfEval(
          `const dbs = indexedDB.databases ? await indexedDB.databases() : [];
           return { host: location.hostname, title: document.title, cookie: document.cookie, ls: localStorage.getItem('vf_netflix_seed'), db: dbs.some((d) => d.name === 'vf-netflix-seed'), done: !!window.__vfNetflixSeeded, err: window.__vfNetflixSeedError || null };`
        );
        if (seededPage.host === 'netflix.com' && seededPage.ls === 'seed-ls' && seededPage.db && seededPage.done) break;
      }
      const seededCookies = await nfEval("return Array.from(Services.cookies.getCookiesFromHost('netflix.com', {})).map((c) => c.name).sort();", true);
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/url`, { url: nfHome });
      await sleep(1400);
      const beforeRestart = await nfEval(
        `const r = await browser.storage.local.get(__a[0]);
         return { href: location.href, legacyFlag: (r && r[__a[0]]) || null };`,
        false,
        [NF_KEY]
      );
      /* 12e. "Forget this site" in a real Private window. */
      try {
        const mainHandles = await wd('GET', `/session/${sess}/window/handles`);
        await nfEval('OpenBrowserWindow({ private: true }); return true;', true);
        let handles = mainHandles;
        for (let i = 0; i < 25 && handles.length <= mainHandles.length; i++) {
          await sleep(400);
          handles = await wd('GET', `/session/${sess}/window/handles`);
        }
        let privHandle = null;
        for (const h of handles) {
          await wd('POST', `/session/${sess}/window`, { handle: h });
          await sleep(350);
          if (await nfEval('return PrivateBrowsingUtils.isWindowPrivate(window);', true)) {
            privHandle = h;
            break;
          }
        }
        if (!privHandle) throw new Error('private window did not open');
        await sleep(600);
        await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
        await wd('POST', `/session/${sess}/url`, { url: `${BASE}/whoami` });
        await sleep(700);
        const pbSetup = await nfEval(
          `const sys = Services.scriptSecurityManager.getSystemPrincipal();
           const host = WebExtensionPolicy.getByID(__a[0]).mozExtensionHostname;
           const popupUrl = 'moz-extension://' + host + '/popup.html';
           const tabX = gBrowser.selectedTab;
           const siteTab = gBrowser.addTab(__a[1] + '/setcookie', { triggeringPrincipal: sys });
           gBrowser.selectedTab = siteTab;
           await new Promise((r) => setTimeout(r, 1400));
           const siteCookies = Array.from(Services.cookies.getCookiesFromHost('127.0.0.1', { privateBrowsingId: 1 })).map((c) => c.name).sort();
           siteTab.linkedBrowser.loadURI(Services.io.newURI(__a[1] + '/whoami'), { triggeringPrincipal: sys });
           await new Promise((r) => setTimeout(r, 900));
           tabX.linkedBrowser.loadURI(Services.io.newURI(popupUrl), { triggeringPrincipal: sys });
           return { isPrivate: PrivateBrowsingUtils.isWindowPrivate(window), host, popupUrl, siteCookies };`,
          true,
          [START_ID, BASE]
        );
        let popupUi = null;
        for (let i = 0; i < 25 && !(popupUi && popupUi.site === '127.0.0.1' && popupUi.buttonVisible); i++) {
          await sleep(300);
          try {
            popupUi = await nfEval(
              `const s = document.getElementById('site'); const b = document.getElementById('forget'); const st = document.getElementById('status');
               return s ? { href: location.href, site: s.textContent.trim(), buttonVisible: b && b.hidden === false, status: st ? st.textContent.trim() : '' } : { href: location.href, popup: false, site: '', buttonVisible: false };`
            );
          } catch {
            popupUi = null;
          }
        }
        let click = null;
        if (popupUi && popupUi.buttonVisible) {
          click = await nfEval(
            `const b = document.getElementById('forget'); const st = document.getElementById('status'); const out = { clicked: true };
             b.click();
             for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); out.status = st.textContent.trim(); if (/Cleared|Could not/.test(out.status)) break; }
             await new Promise((r) => setTimeout(r, 800)); out.buttonHidden = b.hidden;
             return out;`
          );
        }
        const pbCookies = await nfEval(
          `const priv = (oa) => Array.from(Services.cookies.getCookiesFromHost('127.0.0.1', oa)).map((c) => c.name).sort();
           return { priv: priv({ privateBrowsingId: 1 }), plain: priv({}) };`,
          true
        );
        await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
        await wd('POST', `/session/${sess}/url`, { url: `${BASE}/whoami` });
        await sleep(800);
        const pbPage = await nfEval('return { href: location.href, cookie: document.cookie, ls: localStorage.getItem("vf_login") };');
        check(
          'Forget this site (live, Private window): clears the private cookie with cookieStoreId firefox-private and says private window site storage clears on close',
          pbSetup.isPrivate === true && ['vf_cookie', 'vf_js_cookie'].every((n) => pbSetup.siteCookies.includes(n)) && !!popupUi && popupUi.site === '127.0.0.1' && popupUi.buttonVisible === true && !!click && /^Cleared cookies for 127\.0\.0\.1\. Private window site storage clears when you close the window\.$/.test(click.status || '') && click.buttonHidden === true && pbCookies.priv.length === 0 && pbCookies.plain.length === 0 && pbPage.cookie === '' && (pbPage.ls === 'keep' || pbPage.ls === null),
          JSON.stringify({ pbSetup, popupUi, click, pbCookies, pbPage }).slice(0, 500)
        );
        await wd('DELETE', `/session/${sess}/window`);
        await sleep(600);
        const restHandles = await wd('GET', `/session/${sess}/window/handles`);
        if (restHandles.length) await wd('POST', `/session/${sess}/window`, { handle: restHandles[0] });
        await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      } catch (error) {
        check('Forget this site (live, Private window) check ran', false, String((error && error.message) || error).slice(0, 300));
      }
      // Close and start the browser again on the same profile. The one-time mark Q7111
      // is already stored, so the reset does not run again: the seeded cookie,
      // localStorage item and IndexedDB entry must survive.
      await wd('DELETE', `/session/${sess}`);
      sess = null;
      await sleep(1200);
      const again = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', nfProfile] } } } });
      sess = again.sessionId;
      await sleep(3500);
      await wd('POST', `/session/${sess}/timeouts`, { pageLoad: 15000, script: 30000 });
      await nfEval(
        `Services.prefs.setBoolPref('network.stricttransportsecurity.preloadlist', false);
         Services.prefs.setBoolPref('dom.security.https_first', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode_ever_enabled', false);
         Services.prefs.setIntPref('network.proxy.type', 1);
         Services.prefs.setStringPref('network.proxy.http', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.http_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.ssl', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.ssl_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.no_proxies_on', 'localhost, 127.0.0.1, ::1');
         return true;`,
        true,
        [server.address().port]
      );
      let flagAfter = 'not checked';
      try {
        await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
        await wd('POST', `/session/${sess}/url`, { url: nfHome });
        await sleep(1200);
        flagAfter = await nfEval(`const r = await browser.storage.local.get(__a[0]); return (r && r[__a[0]]) || null;`, false, [NF_KEY]);
      } catch {
        await sleep(800);
      }
      const cookiesAfter = await nfEval("return Array.from(Services.cookies.getCookiesFromHost('netflix.com', {})).map((c) => c.name).sort();", true);
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/url`, { url: 'http://netflix.com/netflix-whoami' });
      await sleep(1400);
      const afterPage = await nfEval(
        `const dbs = indexedDB.databases ? await indexedDB.databases() : [];
         const el = document.getElementById('cookie');
         return { host: location.hostname, cookie: document.cookie, sawCookieHeader: el ? el.textContent : '', ls: localStorage.getItem('vf_netflix_seed'), db: dbs.some((d) => d.name === 'vf-netflix-seed') };`
      );
      const nfResult = { prep: prep.status, seededPage, seededCookies, beforeRestart, flagAfter, cookiesAfter, afterPage };
      check(
        'Netflix data is kept across a browser restart (live): with the one-time mark Q7111 stored, the seeded netflix.com cookie, localStorage item and IndexedDB entry stay and the mark never changes with the version',
        prep.status === 0 && !!seededPage && seededPage.host === 'netflix.com' && seededPage.ls === 'seed-ls' && seededPage.db === true && seededPage.cookie.includes('vf_netflix_js=seedjs') && ['vf_netflix_cookie', 'vf_netflix_js'].every((n) => seededCookies.includes(n)) && beforeRestart.legacyFlag === 'Q7111' && flagAfter === 'Q7111' && ['vf_netflix_cookie', 'vf_netflix_js'].every((n) => cookiesAfter.includes(n)) && !!afterPage && afterPage.host === 'netflix.com' && afterPage.cookie.includes('vf_netflix_js=seedjs') && afterPage.sawCookieHeader.includes('vf_netflix_cookie=seed1') && afterPage.sawCookieHeader.includes('vf_netflix_js=seedjs') && afterPage.ls === 'seed-ls' && afterPage.db === true,
        JSON.stringify(nfResult).slice(0, 500)
      );

      // 0.4.9: remove the one-time mark (as on a profile that still has old Netflix data
      // from an earlier version) and start the browser again. The reset must clear the
      // seeded netflix.com cookies, localStorage item and IndexedDB entry once and write
      // the fixed mark Q7111 back.
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/url`, { url: nfHome });
      await sleep(900);
      await nfEval(`return browser.storage.local.remove(__a[0]).then(() => true);`, false, [NF_KEY]);
      await wd('DELETE', `/session/${sess}`);
      sess = null;
      await sleep(1200);
      const third = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', nfProfile] } } } });
      sess = third.sessionId;
      await sleep(3500);
      await wd('POST', `/session/${sess}/timeouts`, { pageLoad: 15000, script: 30000 });
      await nfEval(
        `Services.prefs.setBoolPref('network.stricttransportsecurity.preloadlist', false);
         Services.prefs.setBoolPref('dom.security.https_first', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode', false);
         Services.prefs.setBoolPref('dom.security.https_only_mode_ever_enabled', false);
         Services.prefs.setIntPref('network.proxy.type', 1);
         Services.prefs.setStringPref('network.proxy.http', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.http_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.ssl', '127.0.0.1');
         Services.prefs.setIntPref('network.proxy.ssl_port', __a[0]);
         Services.prefs.setStringPref('network.proxy.no_proxies_on', 'localhost, 127.0.0.1, ::1');
         return true;`,
        true,
        [server.address().port]
      );
      let cleared = null;
      for (let i = 0; i < 40; i++) {
        await sleep(400);
        cleared = await nfEval("return { cookies: Array.from(Services.cookies.getCookiesFromHost('netflix.com', {})).map((c) => c.name).sort() };", true);
        if (cleared.cookies.length === 0) break;
      }
      let thirdFlag = null;
      try {
        await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
        await wd('POST', `/session/${sess}/url`, { url: nfHome });
        await sleep(1000);
        thirdFlag = await nfEval(`const r = await browser.storage.local.get(__a[0]); return (r && r[__a[0]]) || null;`, false, [NF_KEY]);
      } catch {}
      await wd('POST', `/session/${sess}/moz/context`, { context: 'content' });
      await wd('POST', `/session/${sess}/url`, { url: 'http://netflix.com/netflix-whoami' });
      await sleep(1400);
      const thirdPage = await nfEval(
        `const dbs = indexedDB.databases ? await indexedDB.databases() : [];
         const el = document.getElementById('cookie');
         return { host: location.hostname, cookie: document.cookie, sawCookieHeader: el ? el.textContent : '', ls: localStorage.getItem('vf_netflix_seed'), db: dbs.some((d) => d.name === 'vf-netflix-seed') };`
      );
      check(
        'One-time Netflix data reset (live): with the mark missing, the next start clears the saved netflix.com cookies, localStorage item and IndexedDB entry once and writes the fixed mark Q7111 back',
        !!cleared && cleared.cookies.length === 0 && thirdFlag === 'Q7111' && !!thirdPage && thirdPage.host === 'netflix.com' && !thirdPage.cookie.includes('vf_netflix_js') && !thirdPage.sawCookieHeader.includes('vf_netflix_cookie') && thirdPage.ls === null && thirdPage.db === false,
        JSON.stringify({ cleared, thirdFlag, thirdPage }).slice(0, 500)
      );

    } finally {
      if (sess) { try { await wd('DELETE', `/session/${sess}`); } catch {} await sleep(1200); sess = null; }
      try { rmSync(nfProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch {}
    }
  } catch (error) {
    check('Netflix refresh live check ran', false, String((error && error.message) || error).slice(0, 300));
  }

  /* 13. Cleanup of old LibreWolf branding on start: engine\librewolf.ico, engine\librewolf.exe,
   * and LibreWolf shortcuts on the Desktop, in the Start menu and on the taskbar (User Pinned).
   * VEILFINCH_SHORTCUT_ROOT makes the launcher scan a test folder instead of real pins. */
  {
    const cleanApp = join(updateWork, 'clean-app');
    const cleanEngine = join(cleanApp, 'engine');
    mkdirSync(cleanEngine, { recursive: true });
    copyFileSync(LAUNCHER, join(cleanApp, 'Veilfinch.exe'));
    writeFileSync(join(cleanEngine, 'firefox.exe'), 'fake engine');
    writeFileSync(join(cleanEngine, 'veilfinch.ico'), 'icon');
    writeFileSync(join(cleanEngine, 'librewolf.ico'), 'old icon');
    writeFileSync(join(cleanEngine, 'librewolf.exe'), 'old exe');
    const lnkRoot = join(updateWork, 'lnk-root');
    for (const sub of ['Desktop', 'Programs', 'TaskBar', join('ImplicitAppShortcuts', 'hash01'), join('ImplicitAppShortcuts', 'hash02'), join('ImplicitAppShortcuts', 'hash03'), join('ImplicitAppShortcuts', 'hash04')]) mkdirSync(join(lnkRoot, sub), { recursive: true });
    const mkLnk = (lnkPath, target) => {
      const ps =
        "$ws = New-Object -ComObject WScript.Shell; " +
        "$s = $ws.CreateShortcut('" + lnkPath.replace(/'/g, "''") + "'); " +
        "$s.TargetPath = '" + target.replace(/'/g, "''") + "'; $s.Save()";
      const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 20000 });
      return r.status === 0 && existsSync(lnkPath);
    };
    const readLnk = (lnkPath) => {
      const ps =
        "$ws = New-Object -ComObject WScript.Shell; " +
        "$s = $ws.CreateShortcut('" + lnkPath.replace(/'/g, "''") + "'); " +
        "[Console]::Out.Write($s.TargetPath); [Console]::Out.Write([char]10); [Console]::Out.Write($s.IconLocation)";
      const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 20000 });
      const lines = r.status === 0 ? String(r.stdout || '').replace(/\r/g, '').split('\n') : [];
      return { ok: r.status === 0, target: (lines[0] || '').trim(), icon: (lines[1] || '').trim() };
    };
    const tempOld = join(tmpdir(), 'vf-old-build-test', 'Veilfinch', 'engine', 'private_browsing.exe');
    const tempOldExe = join(tmpdir(), 'vf-old-build-test', 'Veilfinch', 'Veilfinch.exe');
    const cleanExe = join(cleanApp, 'Veilfinch.exe');
    const implicit = join(lnkRoot, 'ImplicitAppShortcuts');
    const lnkSpecs = [
      [join(lnkRoot, 'Desktop', 'LibreWolf.lnk'), join(cleanEngine, 'firefox.exe'), false],
      [join(lnkRoot, 'Programs', 'LibreWolf Private Browsing.lnk'), join(cleanEngine, 'private_browsing.exe'), false],
      [join(lnkRoot, 'TaskBar', 'LibreWolf.lnk'), join(cleanEngine, 'firefox.exe'), false],
      [join(implicit, 'hash01', 'LibreWolf.lnk'), join(cleanEngine, 'firefox.exe'), false],
      [join(lnkRoot, 'TaskBar', 'Veilfinch Private Browsing.lnk'), tempOld, false],
      [join(implicit, 'hash02', 'Veilfinch.lnk'), tempOldExe, true],
      [join(implicit, 'hash03', 'Veilfinch.lnk'), cleanExe, true],
      [join(implicit, 'hash04', 'Veilfinch.lnk'), 'C:\\Program Files\\Veilfinch\\Veilfinch.exe', true],
      [join(lnkRoot, 'Programs', 'LibreWolf.lnk'), 'C:\\Program Files\\LibreWolf\\librewolf.exe', true],
      [join(lnkRoot, 'TaskBar', 'Firefox.lnk'), 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', true],
      [join(lnkRoot, 'Desktop', 'Veilfinch.lnk'), cleanExe, true],
    ];
    const lnkMade = lnkSpecs.map(([p, t]) => mkLnk(p, t));
    const cleanRun = await new Promise((resolve) => {
      const child = spawn(join(cleanApp, 'Veilfinch.exe'), ['--prepare-only'], {
        windowsHide: true,
        env: {
          ...process.env,
          VEILFINCH_NO_TRAY: '1',
          VEILFINCH_NO_UPDATE_CHECK: '1',
          VEILFINCH_SHORTCUT_ROOT: lnkRoot,
          VEILFINCH_PROFILE_DIR: join(updateWork, 'clean-profile'),
        },
      });
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }, 30000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ status: code });
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve({ status: -1 });
      });
    });
    const lnkState = lnkSpecs.map(([p, , keep]) => `${keep ? 'keep' : 'remove'} ${existsSync(p) === keep ? 'ok' : 'WRONG'} ${p.replace(lnkRoot, '')}`);
    check(
      'Cleanup: LibreWolf shortcuts on Desktop, Start menu and taskbar that start this app are removed; other shortcuts stay',
      lnkMade.every(Boolean) && cleanRun.status === 0 && lnkSpecs.every(([p, , keep]) => existsSync(p) === keep),
      `exit ${cleanRun.status}, ${lnkState.join('; ')}`
    );
    const pinTask = readLnk(join(lnkRoot, 'TaskBar', 'Veilfinch.lnk'));
    const pinImplicit = readLnk(join(implicit, 'hash01', 'Veilfinch.lnk'));
    const pinRepair = readLnk(join(implicit, 'hash02', 'Veilfinch.lnk'));
    const pinKept = readLnk(join(implicit, 'hash03', 'Veilfinch.lnk'));
    const pinOther = readLnk(join(implicit, 'hash04', 'Veilfinch.lnk'));
    const samePath = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    check(
      'Cleanup: old LibreWolf taskbar/Start pins become Veilfinch pins; existing Veilfinch pins stay and broken ones are repaired',
      cleanRun.status === 0 &&
        pinTask.ok && samePath(pinTask.target, cleanExe) && /veilfinch\.ico,0$/i.test(pinTask.icon) &&
        pinImplicit.ok && samePath(pinImplicit.target, cleanExe) && /veilfinch\.ico,0$/i.test(pinImplicit.icon) &&
        pinRepair.ok && samePath(pinRepair.target, cleanExe) &&
        pinKept.ok && samePath(pinKept.target, cleanExe) &&
        pinOther.ok && samePath(pinOther.target, 'C:\\Program Files\\Veilfinch\\Veilfinch.exe') &&
        !existsSync(join(lnkRoot, 'Programs', 'Veilfinch.lnk')),
      `taskbar=${pinTask.target || 'missing'} icon=${pinTask.icon || '-'}; implicit=${pinImplicit.target || 'missing'}; repaired=${pinRepair.target || 'missing'}; other=${pinOther.target || 'missing'}`
    );
    check(
      'Cleanup: old branding files engine\\librewolf.ico and engine\\librewolf.exe are removed',
      cleanRun.status === 0 && !existsSync(join(cleanEngine, 'librewolf.ico')) && !existsSync(join(cleanEngine, 'librewolf.exe')),
      `ico ${existsSync(join(cleanEngine, 'librewolf.ico')) ? 'still there' : 'gone'}, exe ${existsSync(join(cleanEngine, 'librewolf.exe')) ? 'still there' : 'gone'}`
    );
  }
  /* 12b. Automated engine security update check (scripts/check-engine-updates.mjs). */
  {
    const upd = spawnSync(process.execPath, [join(HERE, 'check-engine-updates.mjs')], { encoding: 'utf8', timeout: 90000 });
    const updOut = (upd.stdout || '').trim();
    const updOk = upd.status === 0 || upd.status === 1;
    check(
      'Engine security update check runs (compares bundled engine with Firefox ESR releases)',
      updOk && /Firefox ESR latest:/.test(updOut) && /Newest Firefox security advisory:/.test(updOut) && /RESULT:/.test(updOut),
      upd.status === 0 ? 'engine current' : upd.status === 1 ? 'update due' : `exit ${upd.status}: ${(upd.stderr || updOut).slice(0, 160)}`
    );
    if (upd.status === 1) note('Engine security update due', updOut.split('\n').filter((l) => /^  - /.test(l)).join(' | ').slice(0, 300));
  }

  /* 13. Widevine/DRM with a direct launch (no WebDriver). geckodriver forces
   * media.gmp-manager.updateEnabled=false, which stops the on-demand CDM download
   * (stock Firefox fails the same way inside WebDriver), so the browser is started
   * directly on a launcher-prepared profile and a local page reports the result. */
  {
    const wvProfile = mkdtempSync(join(tmpdir(), 'vf-verify-widevine-'));
    try {
      const prep = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 90000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: wvProfile } });
      const readCdm = () => {
        let cdm = null;
        try {
          for (const version of readdirSync(join(wvProfile, 'gmp-widevinecdm'))) {
            const dll = join(wvProfile, 'gmp-widevinecdm', version, 'widevinecdm.dll');
            if (existsSync(dll)) cdm = { version, bytes: statSync(dll).size };
          }
        } catch {
          // no gmp-widevinecdm folder yet
        }
        return cdm;
      };
      // The CDM download runs while the probe waits for EME. A slow network can take
      // longer than two minutes on a fresh profile, so give it 180 s; if the probe still
      // fails (or the CDM files are not complete), start once more on the same profile:
      // an already downloaded CDM then answers in a few hundred milliseconds.
      const probeOnce = async (timeoutMs) => {
        const waiter = waitForWidevineResult(timeoutMs);
        const child = spawn(ENGINE, ['-headless', '-no-remote', '-profile', wvProfile, `${BASE}/widevine-probe`], { stdio: 'ignore', windowsHide: true });
        const result = await waiter;
        try {
          spawnSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        } catch {
          // process may already be gone
        }
        await sleep(800);
        return result;
      };
      let result = null;
      let cdm = null;
      let attempts = 0;
      for (let attempt = 1; attempt <= 2; attempt++) {
        attempts = attempt;
        result = await probeOnce(attempt === 1 ? 180000 : 120000);
        cdm = readCdm();
        if (result && result.status === 'granted' && result.hasKeys === '1' && cdm && cdm.bytes > 10000000) break;
        if (attempt === 1) {
          note('Widevine direct-launch probe', result ? `attempt 1: EME ${result.status}${result.error ? ` (${result.error})` : ''} in ${result.ms} ms; retrying` : 'attempt 1: no result within 180 s; retrying');
        }
      }
      check(
        'Widevine DRM: CDM downloads on demand and EME key system is granted (direct launch)',
        prep.status === 0 && Boolean(result) && result.status === 'granted' && result.hasKeys === '1' && Boolean(cdm) && cdm.bytes > 10000000,
        result
          ? `EME ${result.status}${result.error ? ` (${result.error})` : ''} in ${result.ms} ms (attempt ${attempts} of 2)` + (cdm ? `, CDM ${cdm.version} (${cdm.bytes} bytes)` : ', CDM files not found after result')
          : 'no result from the browser after 2 attempts (180 s + 120 s; needs internet)'
      );
    } catch (error) {
      note('Widevine direct-launch probe', String((error && error.message) || error).slice(0, 200));
    } finally {
      try {
        rmSync(wvProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
      } catch {
        // A leftover temp folder is harmless.
      }
    }
  }
  }
} catch (error) {
  check('Verification script completed without errors', false, String(error && error.message ? error.message : error));
} finally {
  try {
    await endSession();
  } catch {
    // ignore
  }
  if (geckodriver) {
    try {
      geckodriver.kill();
    } catch {
      // ignore
    }
  }
  server.close();
  for (const key of ['HKCU\\Software\\Mozilla\\Veilfinch\\TaskBarIDs', 'HKCU\\Software\\Mozilla\\Firefox\\TaskBarIDs']) {
    try { spawnSync('reg', ['delete', key, '/v', join(STAGE, 'engine'), '/f'], { windowsHide: true, stdio: 'ignore' }); } catch {}
  }
  for (const dir of [profileDir, updateWork]) {
    if (!dir) continue;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
    } catch {
      // A leftover temp folder is harmless.
    }
  }
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed, ${notes.length} note(s).`);
exitCode = failed.length ? 1 : 0;
process.exit(exitCode);
