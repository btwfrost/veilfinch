#!/usr/bin/env node
/**
 * Widevine DRM playback probe for Veilfinch 0.3.
 *
 * Direct launch (no WebDriver: geckodriver switches off GMP updates, so the CDM
 * never downloads under automation). The script:
 *   1. makes a fresh profile with the real launcher (Veilfinch.exe --prepare-only)
 *   2. starts the built engine headless on a local test page that loads Shaka
 *      Player 4.7.11 and plays the public encrypted demo stream
 *      "sintel-widevine" (DASH, license via the public Shaka proxy)
 *   3. reports whether a license was acquired, playback advanced and video
 *      frames were decoded, and whether gmp-widevinecdm was downloaded.
 *
 * Needs internet (demo stream, license proxy, CDN on first run) and a built
 * stage (scripts/build-gecko.ps1). The Shaka library is cached in
 * %TEMP%\vf-shaka\shaka-player.compiled.js and downloaded from jsDelivr if missing.
 *
 * Environment overrides:
 *   VEILFINCH_STAGE  folder with Veilfinch.exe + engine/
 *   VEILFINCH_SHAKA  path to shaka-player.compiled.js
 *
 * Usage: node scripts/verify-drm-play.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGE = process.env.VEILFINCH_STAGE || join(tmpdir(), 'vf-gecko-build', 'Veilfinch');
const LAUNCHER = join(STAGE, 'Veilfinch.exe');
const ENGINE = join(STAGE, 'engine', 'veilfinch-engine.exe');
const SHAKA = process.env.VEILFINCH_SHAKA || join(tmpdir(), 'vf-shaka', 'shaka-player.compiled.js');
const SHAKA_URL = 'https://cdn.jsdelivr.net/npm/shaka-player@4.7.11/dist/shaka-player.compiled.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [label, path] of [['launcher', LAUNCHER], ['engine', ENGINE]]) {
  if (!existsSync(path)) {
    console.error(`Missing ${label}: ${path} (run scripts/build-gecko.ps1 first)`);
    process.exit(2);
  }
}

if (!existsSync(SHAKA)) {
  console.log(`Fetching Shaka Player 4.7.11 -> ${SHAKA}`);
  const res = await fetch(SHAKA_URL);
  if (!res.ok) {
    console.error(`Could not download Shaka Player (${res.status})`);
    process.exit(2);
  }
  mkdirSync(dirname(SHAKA), { recursive: true });
  writeFileSync(SHAKA, Buffer.from(await res.arrayBuffer()));
}

const reports = [];
const page = `<!doctype html><meta charset="utf-8"><title>DRM playback probe</title>
<body><h1>DRM playback probe</h1><video id="v" muted playsinline style="width:320px"></video><pre id="out">starting</pre>
<script src="/shaka.js"></script>
<script>
(async () => {
  const out = document.getElementById('out');
  const post = (d) => fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {});
  const log = (m) => { out.textContent = m; };
  let licenseOk = false, licenseErr = null;
  try {
    shaka.polyfill.installAll();
    const supported = shaka.Player.isBrowserSupported();
    await post({ event: 'progress', step: 'polyfill', supported });
    const video = document.getElementById('v');
    const player = new shaka.Player();
    await player.attach(video);
    player.configure({ drm: { servers: { 'com.widevine.alpha': 'https://cwip-shaka-proxy.appspot.com/no_auth' } }, streaming: { retryParameters: { maxAttempts: 2, baseDelay: 500 } } });
    const ne = player.getNetworkingEngine();
    ne.registerResponseFilter((type, response) => {
      if (type === shaka.net.NetworkingEngine.RequestType.LICENSE) licenseOk = Boolean(response && response.data && response.data.byteLength > 0);
    });
    player.addEventListener('error', (e) => { licenseErr = String(e.detail || e); });
    const t0 = performance.now();
    await post({ event: 'progress', step: 'loading-manifest' });
    await player.load('https://storage.googleapis.com/shaka-demo-assets/sintel-widevine/dash.mpd');
    const loadMs = Math.round(performance.now() - t0);
    let keySystem = null; try { keySystem = player.keySystem(); } catch {}
    await post({ event: 'progress', step: 'manifest-loaded', loadMs, keySystem, licenseOk });
    video.muted = true;
    try { await video.play(); } catch (e) { await post({ event: 'progress', step: 'play-rejected', err: String(e) }); }
    const start = video.currentTime;
    await new Promise((r) => setTimeout(r, 7000));
    const frames = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality().totalVideoFrames : -1;
    const res = { event: 'done', ok: video.currentTime > start + 0.5 && licenseOk, played: +(video.currentTime - start).toFixed(2), currentTime: +video.currentTime.toFixed(2), readyState: video.readyState, width: video.videoWidth, height: video.videoHeight, frames, licenseOk, licenseErr, loadMs, keySystem };
    log(JSON.stringify(res));
    await post(res);
  } catch (e) {
    const res = { event: 'done', ok: false, step: 'exception', err: String((e && e.message) || e), licenseOk, licenseErr };
    log(JSON.stringify(res));
    await post(res);
  }
})();
</script></body>`;

const server = createServer((req, res) => {
  if (req.url === '/drm') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(page);
  }
  if (req.url === '/shaka.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Length': statSync(SHAKA).size });
    return res.end(readFileSync(SHAKA));
  }
  if (req.url === '/report' && req.method === 'POST') {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      try {
        const j = JSON.parse(b);
        reports.push(j);
        console.log('  report:', JSON.stringify(j));
      } catch {
        // ignore bad report
      }
      res.writeHead(204);
      res.end();
    });
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

let exitCode = 1;
let child = null;
let profile = null;
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  profile = mkdtempSync(join(tmpdir(), 'vf-drmplay-'));
  const prep = spawnSync(LAUNCHER, ['--prepare-only'], { timeout: 60000, windowsHide: true, env: { ...process.env, VEILFINCH_PROFILE_DIR: profile } });
  if (prep.status !== 0) throw new Error(`launcher --prepare-only failed: ${prep.status}`);
  appendFileSync(join(profile, 'user.js'), ['', 'user_pref("media.autoplay.default", 0);', 'user_pref("media.autoplay.blocking_policy", 0);', ''].join('\n'));
  const started = Date.now();
  child = spawn(ENGINE, ['-headless', '-no-remote', '-profile', profile, `${base}/drm`], {
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, MOZ_HEADLESS: '1' },
  });
  let done = null;
  while (Date.now() - started < 150000) {
    done = reports.find((r) => r.event === 'done');
    if (done || child.exitCode !== null) break;
    await sleep(500);
  }
  const cdmDir = join(profile, 'gmp-widevinecdm');
  const cdmVersions = existsSync(cdmDir) ? readdirSync(cdmDir) : [];
  const passed = Boolean(done && done.ok && done.licenseOk && done.played > 0.5);
  console.log('');
  console.log(`${cdmVersions.length ? 'PASS' : 'FAIL'}  Widevine CDM downloaded on demand${cdmVersions.length ? ` — ${cdmVersions.join(', ')}` : ''}`);
  console.log(`${done && done.licenseOk ? 'PASS' : 'FAIL'}  License acquired — ${done && done.licenseOk ? 'license response with data' : (done && done.licenseErr) || 'no license'}`);
  console.log(`${passed ? 'PASS' : 'FAIL'}  Encrypted demo stream played${done ? ` — ${done.played}s, ${done.frames} frames, ${done.width}x${done.height}, readyState ${done.readyState}${done.step ? ` (${done.step}: ${done.err})` : ''}` : ' — timeout'}`);
  console.log(`\n${passed ? 'Widevine playback probe passed.' : 'Widevine playback probe FAILED.'}`);
  exitCode = passed && cdmVersions.length > 0 ? 0 : 1;
} catch (err) {
  console.error('DRM playback probe error:', (err && err.stack) || err);
} finally {
  if (child && child.exitCode === null) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  await sleep(800);
  server.close();
  if (profile) {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // profile may still be locked briefly; harmless in temp
    }
  }
}
process.exit(exitCode);
