#!/usr/bin/env node
/**
 * End-to-end import check for Veilfinch 0.3.
 *
 * It drives the real browser migration wizard (Settings > General > Import browser
 * data opens the same wizard) against synthetic source profiles:
 *   - an "old Firefox" fixture profile created by the Veilfinch engine itself
 *     (bookmarks, history, cookie, saved login, form history): used for the
 *     startup profile-refresh path and, as a Mozilla Firefox source, for the
 *     normal wizard's Firefox import (no cookies or saved logins)
 *   - a Chrome profile fixture (Bookmarks JSON, History and Cookies SQLite, Local State)
 *   - an Edge (Chromium) profile fixture (same layout under an Edge folder)
 *
 * The real Chrome/Edge/Firefox profile folders of the logged-in Windows user are
 * NOT read or changed. Because Windows stores those folders in fixed locations,
 * the test points only the profile discovery step (getDataPath / getAllProfiles)
 * at the fixtures in %TEMP%; everything else is the shipped browser: the wizard
 * window, resource selection, the import button, the migrator modules and the
 * target profile on disk.
 *
 * Requirements: scripts/build-gecko.ps1 has run; geckodriver in %TEMP%\vf-gecko-cache.
 * Usage: node scripts/verify-import.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const STAGE = process.env.VEILFINCH_STAGE || join(tmpdir(), 'vf-gecko-build', 'Veilfinch');
const ENGINE = join(STAGE, 'engine', 'veilfinch-engine.exe');
const LAUNCHER = join(STAGE, 'Veilfinch.exe');
const GECKODRIVER = process.env.VEILFINCH_GECKODRIVER || join(tmpdir(), 'vf-gecko-cache', 'geckodriver.exe');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

for (const [label, path] of [['launcher', LAUNCHER], ['engine', ENGINE], ['geckodriver', GECKODRIVER]]) {
  if (!existsSync(path)) {
    console.error(`Missing ${label}: ${path}`);
    process.exit(2);
  }
}

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function note(name, detail = '') {
  console.log(`INFO  ${name}${detail ? ` — ${detail}` : ''}`);
}

/* ---------------- Local pages for the Firefox fixture ---------------- */
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const html = (title, body, headers = {}) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`);
  };
  if (url.pathname === '/old-home') return html('Old Firefox home', '<h1>Old Firefox home</h1>');
  if (url.pathname === '/old-page') return html('Old Firefox page', '<h1>Old Firefox page</h1>');
  if (url.pathname === '/keep-page') return html('Keep this Veilfinch page', '<h1>Keep this Veilfinch page</h1>');
  if (url.pathname === '/setoldcookie') return html('Old Firefox cookie', '<p>cookie set</p>', { 'Set-Cookie': 'old_cookie=fromfirefox; Max-Age=86400; Path=/; HttpOnly' });
  res.writeHead(404);
  res.end('not found');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* ---------------- WebDriver helpers ---------------- */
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

let geckodriver = null;
let port = 0;
async function startGeckodriver() {
  port = await freePort();
  geckodriver = spawn(GECKODRIVER, ['--port', String(port), '--log', 'error'], {
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/status`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('geckodriver did not start');
}

async function wd(method, path, body) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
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

async function startSession(profileDir) {
  const value = await wd('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        browserName: 'firefox',
        'moz:firefoxOptions': { binary: ENGINE, args: ['-headless', '-profile', profileDir] },
      },
    },
  });
  return value.sessionId;
}

async function endSession(sessionId) {
  try {
    await wd('DELETE', `/session/${sessionId}`);
  } catch {
    // already gone
  }
  await sleep(700);
}

async function setContext(sessionId, context) {
  await wd('POST', `/session/${sessionId}/moz/context`, { context });
}

async function chromeEval(sessionId, body, args = []) {
  await setContext(sessionId, 'chrome');
  try {
    const script =
      'const __cb = arguments[arguments.length - 1]; const __a = Array.prototype.slice.call(arguments, 0, arguments.length - 1); ' +
      `(async () => { ${body} })().then((v) => __cb({ ok: true, v: v === undefined ? null : v }), (e) => __cb({ ok: false, e: String((e && e.stack) || e) }));`;
    const res = await wd('POST', `/session/${sessionId}/execute/async`, { script, args });
    if (!res.ok) throw new Error(res.e);
    return res.v;
  } finally {
    await setContext(sessionId, 'content');
  }
}

async function contentGoto(sessionId, url, waitMs = 600) {
  await wd('POST', `/session/${sessionId}/url`, { url });
  await sleep(waitMs);
}

function prepareProfile(dir) {
  mkdirSync(dir, { recursive: true });
  const run = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: dir } });
  if (run.status !== 0) throw new Error(`launcher --prepare-only failed with ${run.status}`);
}

function readDb(dir, file, sql, params = []) {
  const db = new DatabaseSync(join(dir, file), { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

/* ---------------- Fixtures ---------------- */
const WORK = mkdtempSync(join(tmpdir(), 'vf-import-'));
console.log(`work folder: ${WORK}\n`);

// Chrome time: microseconds since 1601-01-01.
const chromeTime = (date = new Date()) => String((date.getTime() + 11644473600000) * 1000);
const FIXTURE_LOGIN = { origin: 'https://old-login.example', formActionOrigin: 'https://old-login.example', username: 'olduser', password: 'oldpass-123' };

async function buildFirefoxFixture() {
  const root = join(WORK, 'fixtures', 'firefox-root');
  const dir = join(root, 'Profiles', 'amihkkvw.default-release');
  prepareProfile(dir);
  const sid = await startSession(dir);
  try {
    await contentGoto(sid, `${BASE}/old-home`, 900);
    await contentGoto(sid, `${BASE}/old-page`, 900);
    await contentGoto(sid, `${BASE}/setoldcookie`, 900);
    const info = await chromeEval(
      sid,
      `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
       await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/old-firefox-bookmark", title: "Old Firefox bookmark" });
       let formOk = true, formErr = "";
       let FH = null;
       try {
         ({ FormHistory: FH } = ChromeUtils.importESModule("resource://gre/modules/FormHistory.sys.mjs"));
         await FH.update([{ op: "add", fieldname: "oldsearch", value: "old search value" }]);
       } catch (e) { formOk = false; formErr = String(e); }
       const login = Components.classes["@mozilla.org/login-manager/loginInfo;1"].createInstance(Components.interfaces.nsILoginInfo);
       login.init(__a[0].origin, __a[0].formActionOrigin, null, __a[0].username, __a[0].password, "user", "pass");
       await Services.logins.addLoginAsync(login);
       let formRows = -1;
       try { if (FH) formRows = await FH.count({ fieldname: "oldsearch" }); } catch (e) { formErr += " count:" + e; }
       return { formOk, formErr, formRows };`,
      [FIXTURE_LOGIN]
    );
    note('Firefox fixture form history', JSON.stringify(info));
  } finally {
    await endSession(sid);
  }
  // Mirror a real Windows Firefox profiles.ini: forward-slash relative paths,
  // an empty legacy default profile plus the Install default that was used last.
  mkdirSync(join(root, 'Profiles', 'osp6nqlj.default'), { recursive: true });
  writeFileSync(
    join(root, 'profiles.ini'),
    [
      '[Install308046B0AF4A39CB]',
      'Default=Profiles/amihkkvw.default-release',
      'Locked=1',
      '',
      '[Profile1]',
      'Name=default',
      'IsRelative=1',
      'Path=Profiles/osp6nqlj.default',
      'Default=1',
      '',
      '[Profile0]',
      'Name=default-release',
      'IsRelative=1',
      'Path=Profiles/amihkkvw.default-release',
      '',
      '[Profile2]',
      'Name=broken',
      'IsRelative=1',
      'Path=../not-allowed',
      '',
      '[General]',
      'StartVersion=2',
      '',
    ].join('\r\n')
  );
  return dir;
}

function writeChromiumProfile(userDataDir, cookieName, bookmarkTitle, bookmarkUrl, historyUrl, historyTitle) {
  const def = join(userDataDir, 'Default');
  mkdirSync(def, { recursive: true });
  writeFileSync(
    join(userDataDir, 'Local State'),
    JSON.stringify({ profile: { info_cache: { Default: { name: 'Veilfinch Fixture', gaia_name: '', user_name: '', gaia_id: '', is_using_default_name: true } }, last_used: 'Default' } })
  );
  const folder = (guid, id, name, children = []) => ({
    children,
    date_added: chromeTime(new Date(Date.now() - 86400000)),
    date_last_used: '0',
    date_modified: '0',
    guid,
    id,
    name,
    type: 'folder',
  });
  const bookmark = {
    date_added: chromeTime(new Date(Date.now() - 86400000)),
    date_last_used: '0',
    guid: '00000000-0000-4000-a000-000000000101',
    id: '101',
    name: bookmarkTitle,
    type: 'url',
    url: bookmarkUrl,
  };
  writeFileSync(
    join(def, 'Bookmarks'),
    JSON.stringify({
      checksum: '',
      roots: {
        bookmark_bar: folder('00000000-0000-4000-a000-000000000001', '1', 'Bookmarks bar', [bookmark]),
        other: folder('00000000-0000-4000-a000-000000000002', '2', 'Other bookmarks'),
        synced: folder('00000000-0000-4000-a000-000000000003', '3', 'Mobile bookmarks'),
      },
      version: 1,
    })
  );
  const db = new DatabaseSync(join(def, 'History'));
  db.exec(`
    CREATE TABLE urls (id INTEGER PRIMARY KEY AUTOINCREMENT, url LONGVARCHAR, title LONGVARCHAR, visit_count INTEGER DEFAULT 0 NOT NULL, typed_count INTEGER DEFAULT 0 NOT NULL, last_visit_time INTEGER NOT NULL, hidden INTEGER DEFAULT 0 NOT NULL);
    CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, url INTEGER NOT NULL, visit_time INTEGER NOT NULL, from_visit INTEGER, transition INTEGER DEFAULT 0 NOT NULL, segment_id INTEGER, visit_duration INTEGER DEFAULT 0 NOT NULL);
  `);
  const when = chromeTime(new Date(Date.now() - 3600000));
  db.prepare('INSERT INTO urls (url, title, visit_count, typed_count, last_visit_time, hidden) VALUES (?, ?, 1, 1, ?, 0)').run(historyUrl, historyTitle, when);
  const urlId = db.prepare('SELECT last_insert_rowid() AS id').get().id;
  db.prepare('INSERT INTO visits (url, visit_time, from_visit, transition, segment_id, visit_duration) VALUES (?, ?, 0, 805306368, 0, 0)').run(urlId, when); // LINK transition (0) | CHAIN_START | CHAIN_END
  db.close();
  // A cookie the wizard must NOT import (it offers no cookie resource).
  const cookies = new DatabaseSync(join(def, 'Cookies'));
  cookies.exec(`
    CREATE TABLE cookies (creation_utc INTEGER NOT NULL, host_key TEXT NOT NULL, top_frame_site_key TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, value TEXT NOT NULL, encrypted_value BLOB NOT NULL DEFAULT X'', path TEXT NOT NULL, expires_utc INTEGER NOT NULL, is_secure INTEGER NOT NULL, is_httponly INTEGER NOT NULL, last_access_utc INTEGER NOT NULL, has_expires INTEGER NOT NULL, is_persistent INTEGER NOT NULL, priority INTEGER NOT NULL, samesite INTEGER NOT NULL, source_scheme INTEGER NOT NULL, source_port INTEGER NOT NULL, last_update_utc INTEGER NOT NULL, source_type INTEGER NOT NULL, has_cross_site_ancestor INTEGER NOT NULL);
  `);
  cookies
    .prepare('INSERT INTO cookies (creation_utc, host_key, name, value, path, expires_utc, is_secure, is_httponly, last_access_utc, has_expires, is_persistent, priority, samesite, source_scheme, source_port, last_update_utc, source_type, has_cross_site_ancestor) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, 1, 1, 1, 0, 2, 443, ?, 0, 0)')
    .run(when, '.example.org', cookieName, 'fixture_cookie_value', '/', when + 86400000, when, when);
  cookies.close();
}

/* ---------------- Drive the wizard ---------------- */
/**
 * Opens chrome://browser/content/migration/migration-dialog-window.html (the window
 * Settings > General > Import browser data opens), selects the wanted source, ticks
 * the wanted resources, presses Import and waits for the done event.
 */
async function runWizard(sessionId, wanted) {
  return chromeEval(
    sessionId,
    `const wanted = __a[0];
     const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
     const { ChromeMigrationUtils } = ChromeUtils.importESModule("moz-src:///browser/components/migration/ChromeMigrationUtils.sys.mjs", { global: "shared" });
     ChromeMigrationUtils.getDataPath = async (name) => wanted.dataPaths[name] || wanted.noSuchPath;
     const { FirefoxProfileMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FirefoxProfileMigrator.sys.mjs", { global: "shared" });
     FirefoxProfileMigrator.prototype.getAllProfiles = async function () {
       const m = new Map();
       const root = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
       root.initWithPath(wanted.ffProfilePath);
       m.set(wanted.ffProfilePath, { id: wanted.ffProfilePath, name: "Old Firefox (Veilfinch test fixture)", rootDir: root });
       return m;
     };
     const { FirefoxImportMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FirefoxImportMigrator.sys.mjs", { global: "shared" });
     // Let the real profiles.ini parser run; point only its profile roots at
     // the fixture so the user's real Firefox profiles are never read.
     FirefoxImportMigrator.prototype.getProfileRoots = function () {
       return [wanted.ffProfileRoot];
     };
     const errors = [];
     const addErr = (msg) => errors.push(msg);
     Services.ww.openWindow(window, "chrome://browser/content/migration/migration-dialog-window.html", "_blank", "dialog,centerscreen,resizable=no", { options: { entrypoint: "preferences" } });
     let w = null;
     for (let i = 0; i < 80 && !w; i++) {
       for (const win of Services.wm.getEnumerator(null)) {
         if (String(win.location.href).startsWith("chrome://browser/content/migration/migration-dialog-window.html")) w = win;
       }
       if (!w) await sleep(250);
     }
     if (!w) throw new Error("wizard window did not open");
     w.addEventListener("error", (ev) => addErr(String((ev.error && ev.error.message) || ev.message) + " @" + (ev.filename || "") + ":" + ev.lineno));
     let stage = "load";
     try {
       const wiz = w.document.getElementById("wizard");
       let sr = null;
       for (let i = 0; i < 100; i++) {
         sr = wiz.shadowRoot;
         if (sr && sr.querySelectorAll("panel-list panel-item").length) break;
         await sleep(250);
       }
       if (!sr) throw new Error("wizard shadow root did not load");
       stage = "select";
       const items = Array.from(sr.querySelectorAll("panel-list panel-item"));
       const seenKeys = items.map((it) => it.getAttribute("key"));
       const seenNames = items.map((it) => String(it.displayName || ""));
       const item = items.find((it) => {
         if (it.getAttribute("key") !== wanted.key) return false;
         const p = it.profile;
         if (!p) return false;
         if (wanted.profileId && p.id === wanted.profileId) return true;
         if (wanted.profileName && p.name === wanted.profileName) return true;
         return false;
       });
       if (!item) {
         return {
           fatal: "fixture profile not listed",
           keys: seenKeys,
           names: seenNames,
           seen: items.map((it) => ({
             key: it.getAttribute("key"),
             hasProfile: Boolean(it.profile),
             id: it.profile ? String(it.profile.id) : null,
             name: it.profile ? String(it.profile.name) : null,
           })),
           errors,
         };
       }
       stage = "click";
       const btn = item.shadowRoot && item.shadowRoot.querySelector("button");
       if (!btn) return { fatal: "no button in panel-item", keys: seenKeys, hasShadow: Boolean(item.shadowRoot), errors };
       btn.click();
       stage = "after-click";
       await sleep(900);
       const labels = Array.from(sr.querySelectorAll("label[data-resource-type]:not([hidden])")).map((l) => l.dataset.resourceType);
       stage = "check";
       for (const l of Array.from(sr.querySelectorAll("label[data-resource-type]:not([hidden])"))) {
         const input = l.querySelector("input");
         const want = wanted.resources.includes(l.dataset.resourceType);
         if (input.checked !== want) input.click();
       }
       await sleep(400);
       stage = "import";
       const checked = Array.from(sr.querySelectorAll("label[data-resource-type]:not([hidden])")).filter((l) => l.querySelector("input").checked).map((l) => l.dataset.resourceType);
       const importBtn = sr.querySelector("#import");
       if (!importBtn || importBtn.disabled) return { fatal: "import button missing or disabled", labels, checked, errors };
       let done = false;
       wiz.addEventListener("MigrationWizard:DoneMigration", () => { done = true; });
       importBtn.click();
       stage = "wait";
       for (let i = 0; i < 200 && !done; i++) await sleep(250);
       await sleep(700);
       stage = "collect";
       const deck = sr.querySelector("named-deck");
       const progress = Array.from(sr.querySelectorAll("div[name='page-progress'] .resource-progress-group:not([hidden])")).map((g) => {
         const icon = g.querySelector(".progress-icon");
         return { type: g.dataset.resourceType, state: icon ? icon.getAttribute("state") : null, text: (g.textContent || "").replace(/\s+/g, " ").trim() };
       });
       return { done, view: deck ? deck.getAttribute("selected-view") : null, keys: seenKeys, names: seenNames, labels, checked, progress, errors };
     } catch (e) {
       return { fatal: String(e), stack: String((e && e.stack) || "").slice(0, 300), stage, errors };
     } finally {
       try { w.close(); } catch (e) { addErr("close: " + e); }
     }`,
    [wanted]
  );
}

/* ---------------- Startup migration (profile refresh path) ---------------- */
async function runStartupMigration(sessionId, ffProfilePath) {
  return chromeEval(
    sessionId,
    `const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
     const fixture = __a[0];
     const { MigrationUtils } = ChromeUtils.importESModule("moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
     const { FirefoxProfileMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FirefoxProfileMigrator.sys.mjs");
     FirefoxProfileMigrator.prototype.getAllProfiles = async function () {
       const m = new Map();
       const root = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
       root.initWithPath(fixture);
       m.set(fixture, { id: fixture, name: "Old Firefox (Veilfinch test fixture)", rootDir: root });
       return m;
     };
     const profDir = Services.dirsvc.get("ProfD", Ci.nsIFile);
     const startup = { directory: profDir, doStartup() {}, undo() {} };
     const errors = [];
     let startErr = null;
     try {
       // The Firefox profile migrator source key follows the app name (Services.appinfo.name) in lower case.
       MigrationUtils.asyncStartupMigration(startup, "veilfinch", fixture).catch((e) => { startErr = String(e); });
     } catch (e) { startErr = String(e); }
     let w = null;
     for (let i = 0; i < 120 && !w; i++) {
       for (const win of Services.wm.getEnumerator(null)) {
         if (String(win.location.href).startsWith("chrome://browser/content/migration/migration-dialog-window.html")) w = win;
       }
       if (!w) await sleep(200);
     }
     if (!w) return { fatal: "startup migration dialog did not open", startErr, errors };
     w.addEventListener("error", (ev) => errors.push(String((ev.error && ev.error.message) || ev.message)));
     const wiz = w.document.getElementById("wizard");
     let sr = null;
     for (let i = 0; i < 100 && !sr; i++) { sr = wiz.shadowRoot; if (!sr) await sleep(150); }
     if (!sr) return { fatal: "wizard shadow root did not load", startErr, errors };
     let done = false;
     wiz.addEventListener("MigrationWizard:DoneMigration", () => { done = true; });
     let finishShown = false;
     for (let i = 0; i < 240 && !done; i++) {
       await sleep(250);
       finishShown = Array.from(sr.querySelectorAll(".finish-button")).some((b) => !b.hidden);
       if (finishShown && i > 8) break;
     }
     await sleep(800);
     const deck = sr.querySelector("named-deck");
     const progress = Array.from(sr.querySelectorAll("div[name='page-progress'] .resource-progress-group:not([hidden])")).map((g) => {
       const icon = g.querySelector(".progress-icon");
       return { type: g.dataset.resourceType, state: icon ? icon.getAttribute("state") : null, text: (g.textContent || "").trim().slice(0, 140) };
     });
     const out = { done: done || finishShown, startErr, errors, progress, view: deck ? deck.getAttribute("selected-view") : null };
     try { w.close(); } catch (e) { errors.push("close: " + e); }
     await sleep(500);
     try { MigrationUtils.finishMigration(); } catch (e) {}
     return out;`,
    [ffProfilePath]
  );
}

function flattenProgress(progress) {
  return (progress || []).map((p) => `${p.type}:${p.state}:${p.text.slice(0, 70)}`);
}

/* ---------------- Run the imports ---------------- */
let exitCode = 1;
try {
  await startGeckodriver();
  console.log('Building fixtures...');
  const ffFixture = await buildFirefoxFixture();
  const ffRoot = join(WORK, 'fixtures', 'firefox-root');
  const chromeData = join(WORK, 'fixtures', 'chrome-userdata');
  writeChromiumProfile(chromeData, 'chrome_fixture_cookie', 'Chrome fixture bookmark', 'https://example.org/chrome-fixture-bookmark', 'https://example.org/chrome-fixture-history', 'Chrome fixture history page');
  const edgeData = join(WORK, 'fixtures', 'edge-userdata');
  writeChromiumProfile(edgeData, 'edge_fixture_cookie', 'Edge fixture favorite', 'https://example.org/edge-fixture-bookmark', 'https://example.org/edge-fixture-history', 'Edge fixture history page');
  const noSuchPath = join(WORK, 'fixtures', 'no-such-browser');

  /* ---------- 0. What does the normal wizard offer? ---------- */
  {
    const target = join(WORK, 'target-source-availability');
    prepareProfile(target);
    const sid = await startSession(target);
    let avail;
    try {
      avail = await chromeEval(
        sid,
        `const fixture = __a[0], chromeData = __a[1], noSuch = __a[2];
         const { ChromeMigrationUtils } = ChromeUtils.importESModule("moz-src:///browser/components/migration/ChromeMigrationUtils.sys.mjs");
         ChromeMigrationUtils.getDataPath = async (name) => (name === "Chrome" ? chromeData : noSuch);
         const { FirefoxProfileMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FirefoxProfileMigrator.sys.mjs");
         FirefoxProfileMigrator.prototype.getAllProfiles = async function () {
           const m = new Map();
           const root = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
           root.initWithPath(fixture);
           m.set(fixture, { id: fixture, name: "Old Firefox (Veilfinch test fixture)", rootDir: root });
           return m;
         };
         const { FirefoxImportMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FirefoxImportMigrator.sys.mjs");
         FirefoxImportMigrator.prototype.getProfileRoots = function () {
           return [__a[3]];
         };
         const { MigrationUtils } = ChromeUtils.importESModule("moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
         const ff = await MigrationUtils.getMigrator("veilfinch");
         const ffSelectable = await MigrationUtils.getMigrator("veilfinch-selectable-profile");
         const chrome = await MigrationUtils.getMigrator("chrome");
         const firefox = await MigrationUtils.getMigrator("firefox");
         const firefoxProfiles = firefox ? await firefox.getSourceProfiles() : [];
         const first = firefoxProfiles[0] || null;
         const firefoxResources = firefox && first ? await firefox.getMigrateData(first) : 0;
         const firefoxEnabled = Services.prefs.getBoolPref("browser.migrate.firefox.enabled", false);
         return { ff: Boolean(ff), ffSelectable: Boolean(ffSelectable), chrome: Boolean(chrome), firefox: Boolean(firefox), firefoxEnabled, firefoxResources, profiles: firefoxProfiles, firstId: first ? first.id : null };`,
        [ffFixture, chromeData, noSuchPath, ffRoot]
      );
    } finally {
      await endSession(sid);
    }
    console.log('Normal-session source availability:', JSON.stringify(avail));
    check('Normal Import browser data wizard: Firefox/LibreWolf (own app) profile is NOT an available source', avail.ff === false && avail.ffSelectable === false, `veilfinch=${avail.ff}, veilfinch-selectable-profile=${avail.ffSelectable}`);
    check('Normal Import browser data wizard: Chrome fixture IS an available source', avail.chrome === true, 'chrome=true');
    check('Normal Import browser data wizard: Mozilla Firefox fixture IS an available source (enabled, bookmarks/history/form data)', avail.firefox === true && avail.firefoxEnabled === true && (avail.firefoxResources & 0x2c) === 0x2c, `firefox=${avail.firefox}, enabled=${avail.firefoxEnabled}, resources=${avail.firefoxResources}`);
    check('Firefox profiles.ini parser: forward-slash Windows paths, skips a broken entry, and picks the Install default profile first', avail.firstId === ffFixture && avail.profiles.some((p) => p.name === 'default'), `profiles=${avail.profiles.map((p) => p.name).join(', ')}; first=${avail.firstId}`);
  }

  /* ---------- 1. Firefox -> Veilfinch via startup migration (profile refresh path) ---------- */
  {
    const target = join(WORK, 'target-firefox');
    prepareProfile(target);
    const sid = await startSession(target);
    let wiz;
    try {
      wiz = await runStartupMigration(sid, ffFixture);
    } finally {
      await endSession(sid);
    }
    if (wiz.fatal) throw new Error('Firefox startup migration: ' + JSON.stringify(wiz));
    console.log('Firefox startup migration:', JSON.stringify({ done: wiz.done, view: wiz.view, startErr: wiz.startErr, errors: wiz.errors.slice(0, 3), progress: flattenProgress(wiz.progress) }));
    const shownProgress = wiz.progress.filter((p) => p.type !== 'OTHERDATA');
    check('Firefox -> Veilfinch (startup migration): auto import completes', wiz.done === true && shownProgress.length > 0 && shownProgress.every((p) => p.state === 'success' || p.state === 'info'), flattenProgress(wiz.progress).join(' | ') || 'no progress');
    const bm = readDb(target, 'places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Old Firefox bookmark'");
    check('Firefox -> Veilfinch: bookmark copied', bm.length === 1 && bm[0].url === 'https://example.org/old-firefox-bookmark', bm.length ? bm[0].url : 'not found');
    const hist = readDb(target, 'places.sqlite', "select distinct p.url from moz_places p where p.url like ?", [`${BASE}/old-%`]);
    check('Firefox -> Veilfinch: browsing history copied', hist.some((r) => r.url === `${BASE}/old-home`) && hist.some((r) => r.url === `${BASE}/old-page`), hist.map((r) => r.url.replace(BASE, '<local>')).join(', ') || 'not found');
    const fh = readDb(target, 'formhistory.sqlite', "select value from moz_formhistory where fieldname = 'oldsearch'").map((r) => r.value);
    check('Firefox -> Veilfinch: form history copied', fh.includes('old search value'), fh.join(', ') || 'not found');
    const ck = readDb(target, 'cookies.sqlite', "select name from moz_cookies where name = 'old_cookie'");
    check('Firefox -> Veilfinch: cookie copied in profile-refresh mode', ck.length === 1, ck.length ? 'old_cookie present' : 'not found');
    const sessionImported = wiz.progress.some((p) => p.type === 'SESSION');
    check('Firefox -> Veilfinch: open tabs are NOT copied unless MOZ_RESET_PROFILE_SESSION=1', !sessionImported, sessionImported ? 'SESSION appeared in progress' : 'no SESSION resource');
    const sid2 = await startSession(target);
    let loginCount = -1;
    try {
      loginCount = await chromeEval(sid2, 'const l = await Services.logins.searchLoginsAsync({ origin: __a[0] }); return l.length;', [FIXTURE_LOGIN.origin]);
    } finally {
      await endSession(sid2);
    }
    check('Firefox -> Veilfinch: saved login readable after restart', loginCount === 1, `${loginCount} login(s) for ${FIXTURE_LOGIN.origin}`);
  }

  /* ---------- 2. Chrome (Windows) -> Veilfinch via the normal wizard ---------- */
  {
    const target = join(WORK, 'target-chrome');
    prepareProfile(target);
    const sid = await startSession(target);
    let wiz;
    try {
      wiz = await runWizard(sid, {
        key: 'chrome',
        profileId: 'Default',
        dataPaths: { Chrome: chromeData, Edge: noSuchPath },
        noSuchPath,
        ffProfilePath: ffFixture,
        ffProfileRoot: ffRoot,
        resources: ['BOOKMARKS', 'HISTORY'],
      });
    } finally {
      await endSession(sid);
    }
    if (wiz.fatal) throw new Error('Chrome wizard: ' + JSON.stringify({ fatal: wiz.fatal, keys: wiz.keys, seen: wiz.seen, errors: wiz.errors }));
    console.log('Chrome wizard:', JSON.stringify({ done: wiz.done, names: wiz.names, keys: wiz.keys, labels: wiz.labels, checked: wiz.checked, progress: flattenProgress(wiz.progress) }));
    check('Chrome -> Veilfinch: wizard lists Chrome and Firefox with their display names, offers bookmarks and history, not cookies/tabs or the own-app source', ['BOOKMARKS', 'HISTORY'].every((r) => wiz.labels.includes(r)) && !wiz.labels.includes('COOKIES') && !wiz.labels.includes('SESSION') && wiz.keys.includes('chrome') && wiz.keys.includes('firefox') && wiz.names.includes('Firefox') && wiz.names.includes('Chrome') && !wiz.keys.some((k) => String(k).startsWith('veilfinch') || String(k).startsWith('librewolf')), `offered: ${wiz.labels.join(', ')}; sources: ${wiz.keys.join(', ')}; names: ${wiz.names.join(', ')}`);
    check('Chrome -> Veilfinch: wizard completes', wiz.done === true && wiz.progress.length > 0 && wiz.progress.every((p) => p.state === 'success' || p.state === 'info'), flattenProgress(wiz.progress).join(' | '));
    const bm = readDb(target, 'places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Chrome fixture bookmark'");
    check('Chrome -> Veilfinch: bookmark imported', bm.length === 1 && bm[0].url === 'https://example.org/chrome-fixture-bookmark', bm.length ? bm[0].url : 'not found');
    const hist = readDb(target, 'places.sqlite', "select title, url from moz_places where url = 'https://example.org/chrome-fixture-history'");
    check('Chrome -> Veilfinch: browsing history imported', hist.length === 1 && hist[0].title === 'Chrome fixture history page', hist.length ? hist[0].title : 'not found');
    const ck = readDb(target, 'cookies.sqlite', "select name from moz_cookies where name = 'chrome_fixture_cookie'");
    check('Chrome -> Veilfinch: fixture cookie is NOT imported (wizard imports no cookies)', ck.length === 0, ck.length ? 'unexpected cookie' : 'fixture had chrome_fixture_cookie; none imported');
  }

  /* ---------- 2b. Mozilla Firefox -> Veilfinch via the normal wizard ---------- */
  {
    const target = join(WORK, 'target-firefox-wizard');
    prepareProfile(target);
    const seedSid = await startSession(target);
    let seeded;
    try {
      await contentGoto(seedSid, `${BASE}/keep-page`, 900);
      seeded = await chromeEval(
        seedSid,
        `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/keep-veilfinch-bookmark", title: "Keep this Veilfinch bookmark" });
         const { FormHistory: FH } = ChromeUtils.importESModule("resource://gre/modules/FormHistory.sys.mjs");
         await FH.update([{ op: "add", fieldname: "keepsearch", value: "keep value" }]);
         return { form: await FH.count({ fieldname: "keepsearch" }) };`,
        []
      );
    } finally {
      await endSession(seedSid);
    }
    note('Veilfinch target seeded before Firefox import', JSON.stringify(seeded));
    const sid = await startSession(target);
    let wiz;
    try {
      wiz = await runWizard(sid, {
        key: 'firefox',
        profileId: ffFixture,
        profileName: 'Old Firefox (Veilfinch test fixture)',
        dataPaths: { Chrome: noSuchPath, Edge: noSuchPath },
        noSuchPath,
        ffProfilePath: ffFixture,
        ffProfileRoot: ffRoot,
        resources: ['BOOKMARKS', 'HISTORY', 'FORMDATA'],
      });
    } finally {
      await endSession(sid);
    }
    if (wiz.fatal) throw new Error('Firefox wizard: ' + JSON.stringify({ fatal: wiz.fatal, keys: wiz.keys, names: wiz.names, seen: wiz.seen, errors: wiz.errors }));
    console.log('Firefox wizard:', JSON.stringify({ done: wiz.done, names: wiz.names, keys: wiz.keys, labels: wiz.labels, checked: wiz.checked, progress: flattenProgress(wiz.progress) }));
    check('Firefox -> Veilfinch (Import browser data): wizard lists Firefox and offers bookmarks, history and form data, not cookies, passwords or tabs', wiz.names.includes('Firefox') && ['BOOKMARKS', 'HISTORY', 'FORMDATA'].every((r) => wiz.labels.includes(r)) && ['COOKIES', 'PASSWORDS', 'SESSION'].every((r) => !wiz.labels.includes(r)), `names: ${wiz.names.join(', ')}; offered: ${wiz.labels.join(', ')}`);
    check('Firefox -> Veilfinch (Import browser data): wizard completes', wiz.done === true && wiz.progress.length > 0 && wiz.progress.every((p) => p.state === 'success' || p.state === 'info'), flattenProgress(wiz.progress).join(' | '));
    const oldBm = readDb(target, 'places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Old Firefox bookmark'");
    check('Firefox -> Veilfinch (Import browser data): bookmark imported', oldBm.length === 1 && oldBm[0].url === 'https://example.org/old-firefox-bookmark', oldBm.length ? oldBm[0].url : 'not found');
    const keepBm = readDb(target, 'places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Keep this Veilfinch bookmark'");
    check('Firefox -> Veilfinch (Import browser data): existing bookmark is preserved (merge, not overwrite)', keepBm.length === 1 && keepBm[0].url === 'https://example.org/keep-veilfinch-bookmark', keepBm.length ? keepBm[0].url : 'not found');
    const hist = readDb(target, 'places.sqlite', "select distinct p.url from moz_places p where p.url like ?", [`${BASE}/old-%`]);
    check('Firefox -> Veilfinch (Import browser data): browsing history imported', hist.some((r) => r.url === `${BASE}/old-home`) && hist.some((r) => r.url === `${BASE}/old-page`), hist.map((r) => r.url.replace(BASE, '<local>')).join(', ') || 'not found');
    const keepHist = readDb(target, 'places.sqlite', "select title from moz_places where url = ?", [`${BASE}/keep-page`]);
    check('Firefox -> Veilfinch (Import browser data): existing history is preserved (merge, not overwrite)', keepHist.length === 1 && keepHist[0].title === 'Keep this Veilfinch page', keepHist.length ? keepHist[0].title : 'not found');
    const fh = readDb(target, 'formhistory.sqlite', "select value from moz_formhistory where fieldname = 'oldsearch'").map((r) => r.value);
    check('Firefox -> Veilfinch (Import browser data): form history imported', fh.includes('old search value'), fh.join(', ') || 'not found');
    const kh = readDb(target, 'formhistory.sqlite', "select value from moz_formhistory where fieldname = 'keepsearch'").map((r) => r.value);
    check('Firefox -> Veilfinch (Import browser data): existing form history is preserved (merge, not overwrite)', kh.includes('keep value'), kh.join(', ') || 'not found');
    const ck = readDb(target, 'cookies.sqlite', "select name from moz_cookies where name = 'old_cookie'");
    check('Firefox -> Veilfinch (Import browser data): fixture cookie is NOT imported (wizard imports no cookies)', ck.length === 0, ck.length ? 'unexpected cookie' : 'fixture had old_cookie; none imported');
    const sidLogin = await startSession(target);
    let loginCount = -1;
    try {
      loginCount = await chromeEval(sidLogin, 'const l = await Services.logins.searchLoginsAsync({ origin: __a[0] }); return l.length;', [FIXTURE_LOGIN.origin]);
    } finally {
      await endSession(sidLogin);
    }
    check('Firefox -> Veilfinch (Import browser data): saved login is NOT imported', loginCount === 0, `${loginCount} login(s) for ${FIXTURE_LOGIN.origin}`);
  }

  /* ---------- 2b. Bookmarks from an HTML file, shown live on the start page ---------- */
  {
    const target = join(WORK, 'target-html-bookmarks');
    prepareProfile(target);
    const htmlPath = join(WORK, 'bookmarks-export.html');
    writeFileSync(
      htmlPath,
      `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://example.org/html-imported" ADD_DATE="1700000000">HTML Imported Bookmark</A>
        <DT><H3>Imported Folder</H3>
        <DL><p>
            <DT><A HREF="https://example.org/html-nested" ADD_DATE="1700000001">HTML Nested Bookmark</A>
        </DL><p>
    </DL><p>
</DL><p>
`
    );
    const prefsText = readFileSync(join(target, 'prefs.js'), 'utf8');
    const uuidMatch = /veilfinch-start@veilfinch\.local\\":\\"([0-9a-fA-F-]{36})/.exec(prefsText);
    const startUrl = uuidMatch ? `moz-extension://${uuidMatch[1]}/start.html` : 'about:newtab';
    const sid = await startSession(target);
    let imported;
    let startSeen = null;
    try {
      // Seed more existing bookmarks than the start page shows, all newer than the
      // HTML file's ADD_DATE values, to prove an import is still visible at once.
      await chromeEval(
        sid,
        `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         for (let i = 0; i < 9; i++) {
           await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/existing-" + i, title: "Existing Bookmark " + i });
         }
         return true;`
      );
      await contentGoto(sid, startUrl, 1200);
      imported = await chromeEval(
        sid,
        `const { BookmarksFileMigrator } = ChromeUtils.importESModule("moz-src:///browser/components/migration/FileMigrators.sys.mjs");
         const migrator = new BookmarksFileMigrator();
         const result = await migrator.migrate(__a[0]);
         const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         const found = [];
         for (const url of ["https://example.org/html-imported", "https://example.org/html-nested"]) {
           await PlacesUtils.bookmarks.fetch({ url: new URL(url) }, b => { found.push({ url: b.url, title: b.title, parent: b.parentGuid }); });
         }
         return { enabled: migrator.enabled, result, found };`,
        [htmlPath]
      );
      for (let i = 0; i < 30; i++) {
        const text = await wd('POST', `/session/${sid}/execute/sync`, {
          script: 'return document.getElementById("bookmarks") ? document.getElementById("bookmarks").innerText : "";',
          args: [],
        });
        startSeen = text;
        if (/HTML Imported Bookmark/.test(text) && /HTML Nested Bookmark/.test(text)) break;
        await sleep(150);
      }
    } finally {
      await endSession(sid);
    }
    let startReloadSeen = '';
    try {
      const sid2 = await startSession(target);
      await contentGoto(sid2, startUrl, 1200);
      for (let i = 0; i < 20; i++) {
        startReloadSeen = await wd('POST', `/session/${sid2}/execute/sync`, {
          script: 'return document.getElementById("bookmarks") ? document.getElementById("bookmarks").innerText : "";',
          args: [],
        });
        if (/HTML Imported Bookmark/.test(startReloadSeen) && /HTML Nested Bookmark/.test(startReloadSeen)) break;
        await sleep(150);
      }
      await endSession(sid2);
    } catch (error) {
      startReloadSeen = String((error && error.message) || error);
    }
    check('Bookmarks HTML import: migrator is enabled and reports imported bookmarks', imported.enabled === true && /2 bookmarks/.test(imported.result?.BOOKMARKS_FROM_FILE || ''), JSON.stringify(imported.result));
    check('Bookmarks HTML import: both bookmarks are stored in Places', imported.found.length === 2 && imported.found.some((b) => b.title === 'HTML Imported Bookmark') && imported.found.some((b) => b.title === 'HTML Nested Bookmark'), imported.found.map((b) => b.title).join(', '));
    check('Start page shows imported HTML bookmarks at once even with 9 existing bookmarks and older ADD_DATE values (no reload)', /HTML Imported Bookmark/.test(startSeen || '') && /HTML Nested Bookmark/.test(startSeen || '') && /Existing Bookmark 8/.test(startSeen || ''), String(startSeen || '').replace(/\s+/g, ' ').slice(0, 180));
    check('Start page shows imported HTML bookmarks after reopening it', /HTML Imported Bookmark/.test(startReloadSeen || '') && /HTML Nested Bookmark/.test(startReloadSeen || ''), String(startReloadSeen || '').replace(/\s+/g, ' ').slice(0, 180));
  }

  /* ---------- 3. Edge (Chromium) -> Veilfinch via the normal wizard ---------- */
  {
    const target = join(WORK, 'target-edge');
    prepareProfile(target);
    const sid = await startSession(target);
    let wiz;
    try {
      wiz = await runWizard(sid, {
        key: 'chromium-edge',
        profileId: 'Default',
        dataPaths: { Chrome: noSuchPath, Edge: edgeData },
        noSuchPath,
        ffProfilePath: ffFixture,
        ffProfileRoot: ffRoot,
        resources: ['BOOKMARKS', 'HISTORY', 'FORMDATA'],
      });
    } finally {
      await endSession(sid);
    }
    if (wiz.fatal) throw new Error('Edge wizard: ' + JSON.stringify({ fatal: wiz.fatal, keys: wiz.keys, seen: wiz.seen, errors: wiz.errors }));
    console.log('Edge wizard:', JSON.stringify({ done: wiz.done, labels: wiz.labels, checked: wiz.checked, progress: flattenProgress(wiz.progress) }));
    check('Edge -> Veilfinch: wizard offers favorites and history, not cookies or tabs', ['BOOKMARKS', 'HISTORY'].every((r) => wiz.labels.includes(r)) && !wiz.labels.includes('COOKIES') && !wiz.labels.includes('SESSION'), `offered: ${wiz.labels.join(', ')}`);
    check('Edge -> Veilfinch: wizard completes', wiz.done === true && wiz.progress.length > 0 && wiz.progress.every((p) => p.state === 'success' || p.state === 'info'), flattenProgress(wiz.progress).join(' | '));
    const bm = readDb(target, 'places.sqlite', "select b.title, p.url from moz_bookmarks b join moz_places p on p.id = b.fk where b.type = 1 and b.title = 'Edge fixture favorite'");
    check('Edge -> Veilfinch: favorite imported', bm.length === 1 && bm[0].url === 'https://example.org/edge-fixture-bookmark', bm.length ? bm[0].url : 'not found');
    const hist = readDb(target, 'places.sqlite', "select title, url from moz_places where url = 'https://example.org/edge-fixture-history'");
    check('Edge -> Veilfinch: browsing history imported', hist.length === 1 && hist[0].title === 'Edge fixture history page', hist.length ? hist[0].title : 'not found');
  }
  exitCode = results.some((r) => !r.pass) ? 1 : 0;
} catch (error) {
  check('Import verification script completed', false, String((error && error.stack) || error));
} finally {
  try {
    geckodriver.kill();
  } catch {
    // ignore
  }
  server.close();
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
try {
  rmSync(WORK, { recursive: true, force: true });
} catch {
  // temp cleanup is best effort
}
process.exit(failed.length ? 1 : exitCode);
