#!/usr/bin/env node
/**
 * Rough side-by-side speed check: Veilfinch 0.3 engine vs stock Firefox on this PC.
 *
 * What it measures (headless, same machine, same time):
 *   1. Startup: time from spawning the browser through WebDriver to a ready session
 *      (median of 3 fresh launches, new profile each time).
 *   2. JavaScript + JSON + sort work on a local page (median of 5 timed runs).
 *   3. DOM build + layout of a 1,500-row table on a local page (median of 5 runs).
 *   4. Loading a 700 KB local HTML page (median of 5 loads, no-store).
 *   5. Loading three real websites (en.wikipedia.org, github.com, www.youtube.com),
 *      median of 5 loads each (network time dominates; for context only).
 *   6. Memory: total working set of all browser processes for that profile after
 *      the test pages are open.
 *
 * This is NOT a full benchmark suite. It does not test GPU, video, touch, battery,
 * or real profile state, and results on one PC do not prove a general speed claim.
 *
 * Requirements: scripts/build-gecko.ps1 has been run (engine in %TEMP%\vf-gecko-build\
 * Veilfinch), geckodriver in %TEMP%\vf-gecko-cache, stock Firefox installed.
 *
 * Environment overrides:
 *   FIREFOX_BIN            path to firefox.exe (default: C:\Program Files\Mozilla Firefox\firefox.exe)
 *   VEILFINCH_STAGE        folder with Veilfinch.exe + engine/
 *   VEILFINCH_GECKODRIVER  path to geckodriver.exe
 *
 * Usage: node scripts/benchmark.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const STAGE = process.env.VEILFINCH_STAGE || join(tmpdir(), 'vf-gecko-build', 'Veilfinch');
const GECKODRIVER = process.env.VEILFINCH_GECKODRIVER || join(tmpdir(), 'vf-gecko-cache', 'geckodriver.exe');
const FIREFOX_BIN = process.env.FIREFOX_BIN || 'C:/Program Files/Mozilla Firefox/firefox.exe';
const VEILFINCH_BIN = join(STAGE, 'engine', 'veilfinch-engine.exe');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

for (const [label, path] of [['launcher', join(STAGE, 'Veilfinch.exe')], ['Veilfinch engine', VEILFINCH_BIN], ['stock Firefox', FIREFOX_BIN], ['geckodriver', GECKODRIVER]]) {
  if (!existsSync(path)) {
    console.error(`Missing ${label}: ${path}`);
    process.exit(2);
  }
}

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/* ---------------- Local test pages ---------------- */
const HEAVY_ROWS = 7000;
const heavyHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Veilfinch benchmark page</title>
<style>body{font-family:sans-serif;margin:0}table{border-collapse:collapse;width:100%}td{border:1px solid #ccc;padding:4px 6px;font-size:12px}</style>
</head><body><h1>Local benchmark page</h1><div id="app"></div><script>
window.__bench = {
  js() {
    const t0 = performance.now();
    let x = 123456789;
    for (let i = 0; i < 4000000; i++) x = (x * 31 + i) % 1000003;
    const items = [];
    for (let i = 0; i < 40000; i++) items.push({ id: i, name: 'row-' + i, tags: ['alpha', 'beta', i % 17], ok: i % 2 === 0 });
    const json = JSON.stringify(items);
    const parsed = JSON.parse(json);
    parsed.sort((a, b) => b.id - a.id);
    const nums = Array.from({ length: 120000 }, (_, i) => (i * 7919) % 100003);
    nums.sort((a, b) => a - b);
    return { ms: performance.now() - t0, check: x + parsed[0].id + nums[0] + json.length };
  },
  dom() {
    const t0 = performance.now();
    const host = document.getElementById('app');
    host.textContent = '';
    const table = document.createElement('table');
    const body = document.createElement('tbody');
    for (let r = 0; r < 1500; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < 6; c++) {
        const td = document.createElement('td');
        td.textContent = 'cell ' + r + ':' + c + ' some text ' + (r * c);
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    table.appendChild(body);
    host.appendChild(table);
    const h = host.offsetHeight; // forces layout
    host.textContent = '';
    return { ms: performance.now() - t0, height: h };
  },
};
</script></body></html>`;

const localServer = createServer((req, res) => {
  if (req.url.startsWith('/heavy')) {
    const extra = Array.from({ length: 12000 }, (_, i) => `<p>Paragraph ${i} — local filler text for parsing and layout work.</p>`).join('');
    const html = heavyHtml.replace('<div id="app"></div>', `<div id="app"></div>${extra}`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }
  res.writeHead(404);
  res.end('not found');
});
await new Promise((resolve) => localServer.listen(0, '127.0.0.1', resolve));
const LOCAL = `http://127.0.0.1:${localServer.address().port}`;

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
let geckodriverPort = 0;
async function startGeckodriver() {
  geckodriverPort = await freePort();
  geckodriver = spawn(GECKODRIVER, ['--port', String(geckodriverPort), '--log', 'error'], {
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  for (let i = 0; i < 80; i++) {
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
    throw new Error(`Bad WebDriver response (${res.status}): ${text.slice(0, 200)}`);
  }
  if (json.value && json.value.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}

async function newSession(binary, profileDir) {
  const value = await wd('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        browserName: 'firefox',
        'moz:firefoxOptions': { binary, args: ['-headless', '-profile', profileDir] },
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
  await sleep(600);
}

async function syncEval(sessionId, body, args = []) {
  const script = `const __a = arguments; return (function(){ ${body} })();`;
  return wd('POST', `/session/${sessionId}/execute/sync`, { script, args });
}

async function asyncEval(sessionId, body, args = []) {
  const script =
    'const __cb = arguments[arguments.length - 1]; const __a = Array.prototype.slice.call(arguments, 0, arguments.length - 1); ' +
    `(async () => { ${body} })().then((v) => __cb({ ok: true, v: v === undefined ? null : v }), (e) => __cb({ ok: false, e: String((e && e.stack) || e) }));`;
  const res = await wd('POST', `/session/${sessionId}/execute/async`, { script, args });
  if (!res.ok) throw new Error(res.e);
  return res.v;
}

async function navigate(sessionId, url, settleMs = 300) {
  await wd('POST', `/session/${sessionId}/url`, { url });
  await sleep(settleMs);
}

async function navTiming(sessionId) {
  return syncEval(
    sessionId,
    `const e = performance.getEntriesByType("navigation")[0];
     if (!e) return null;
     return { dcl: e.domContentLoadedEventEnd, load: e.loadEventEnd, ttfb: e.responseStart, transfer: e.transferSize, duration: e.duration };`
  );
}

function processMemoryMb(profileDir) {
  if (process.platform !== 'win32') return null;
  const needle = profileDir.replace(/'/g, "''");
  const ps = `$p = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${needle}*' }; ($p | Measure-Object -Property WorkingSetSize -Sum).Sum`;
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 30000 });
  const total = Number(String(run.stdout || '').trim());
  return Number.isFinite(total) && total > 0 ? total / (1024 * 1024) : null;
}

/* ---------------- Measurement ---------------- */
const tempDirs = [];
function freshProfile(engine) {
  const dir = mkdtempSync(join(tmpdir(), `vf-bench-${engine}-`));
  tempDirs.push(dir);
  if (engine === 'veilfinch') {
    // Prepare the profile the same way the shipped launcher does (policies, add-ons, user.js).
    const run = spawnSync(join(STAGE, 'Veilfinch.exe'), ['--prepare-only'], {
      timeout: 60000,
      windowsHide: true,
      env: { ...process.env, VEILFINCH_PROFILE_DIR: dir },
    });
    if (run.status !== 0) throw new Error(`launcher --prepare-only failed: ${run.status}`);
  }
  return dir;
}

const REAL_SITES = [
  ['Wikipedia article', 'https://en.wikipedia.org/wiki/Web_browser'],
  ['GitHub home', 'https://github.com/'],
  ['YouTube home', 'https://www.youtube.com/'],
];

async function measureEngine(engine) {
  const binary = engine === 'veilfinch' ? VEILFINCH_BIN : FIREFOX_BIN;
  const out = { engine, startup: [], js: [], dom: [], local: [], sites: {}, memoryMb: null, ua: '' };

  // 1. Startup (fresh profile each launch)
  for (let i = 0; i < 3; i++) {
    const dir = freshProfile(engine);
    const t0 = performance.now();
    const sid = await newSession(binary, dir);
    out.startup.push(performance.now() - t0);
    await endSession(sid);
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // profile may still be locked briefly; harmless in temp
    }
  }

  // 2-5. Main session
  const dir = freshProfile(engine);
  const sid = await newSession(binary, dir);
  try {
    await wd('POST', `/session/${sid}/timeouts`, { script: 120000, pageLoad: 90000 });
    out.ua = await syncEval(sid, 'return navigator.userAgent;');
    await navigate(sid, `${LOCAL}/heavy?0`, 400);
    await wd('POST', `/session/${sid}/execute/async`, {
      script: 'const cb = arguments[arguments.length - 1]; setTimeout(() => cb(true), 200);',
      args: [],
    });
    // JS + DOM micro benchmarks (warm-up, then 5 timed runs)
    await syncEval(sid, 'window.__bench.js(); window.__bench.dom(); return true;');
    for (let i = 0; i < 5; i++) {
      const js = await syncEval(sid, 'return window.__bench.js();');
      const dom = await syncEval(sid, 'return window.__bench.dom();');
      out.js.push(js.ms);
      out.dom.push(dom.ms);
    }
    // Local heavy page load
    for (let i = 1; i <= 5; i++) {
      await navigate(sid, `${LOCAL}/heavy?r=${i}`, 150);
      const t = await navTiming(sid);
      if (t && t.load > 0) out.local.push(t.load);
    }
    // Memory after local page is open
    out.memoryMb = processMemoryMb(dir);
    // Real websites
    for (const [label, url] of REAL_SITES) {
      const loads = [];
      for (let i = 0; i < 5; i++) {
        try {
          await navigate(sid, url, 400);
          let t = null;
          for (let p = 0; p < 10; p++) {
            t = await navTiming(sid);
            if (t && t.load > 0) break;
            await sleep(400);
          }
          if (t && t.load > 0) loads.push(t.load);
        } catch {
          // count as failed load
        }
      }
      out.sites[label] = loads;
    }
  } finally {
    await endSession(sid);
  }
  return out;
}

/* ---------------- Run + report ---------------- */
const startedAt = new Date();
console.log('Veilfinch vs Firefox benchmark');
console.log(`started: ${startedAt.toISOString()}`);
await startGeckodriver();
let veilfinch;
let firefox;
try {
  veilfinch = await measureEngine('veilfinch');
  console.log('veilfinch done');
  firefox = await measureEngine('firefox');
  console.log('firefox done');
} finally {
  try {
    geckodriver.kill();
  } catch {
    // ignore
  }
  localServer.close();
  for (const dir of tempDirs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // profile may still be locked briefly; harmless in temp
    }
  }
}

const fmt = (values, digits = 0) => (values.length ? `${round(median(values), digits)} ms (n=${values.length}, min ${round(Math.min(...values))}, max ${round(Math.max(...values))})` : 'no data');
const rows = [];
rows.push(['Startup to ready session', fmt(veilfinch.startup), fmt(firefox.startup)]);
rows.push(['JavaScript + JSON + sort (5 runs)', fmt(veilfinch.js, 1), fmt(firefox.js, 1)]);
rows.push(['DOM build + layout 1,500-row table (5 runs)', fmt(veilfinch.dom, 1), fmt(firefox.dom, 1)]);
rows.push(['Local 700 KB page load (5 loads)', fmt(veilfinch.local), fmt(firefox.local)]);
for (const [label] of REAL_SITES) {
  rows.push([`Real site: ${label} (5 loads)`, fmt(veilfinch.sites[label] || []), fmt(firefox.sites[label] || [])]);
}
rows.push([
  'Memory, working set after local page (MB)',
  veilfinch.memoryMb === null ? 'no data' : `${round(veilfinch.memoryMb)} MB`,
  firefox.memoryMb === null ? 'no data' : `${round(firefox.memoryMb)} MB`,
]);

console.log('\n| Test | Veilfinch 0.3 engine | Stock Firefox |');
console.log('| --- | --- | --- |');
for (const [name, a, b] of rows) console.log(`| ${name} | ${a} | ${b} |`);
console.log(`\nUA Veilfinch: ${veilfinch.ua}`);
console.log(`UA Firefox:   ${firefox.ua}`);
const jsonPath = join(tmpdir(), 'veilfinch-benchmark.json');
try {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(jsonPath, JSON.stringify({ startedAt: startedAt.toISOString(), platform: process.platform, veilfinch, firefox }, null, 2));
  console.log(`Raw numbers: ${jsonPath}`);
} catch {
  // optional
}
