#!/usr/bin/env node
/**
 * Unit checks for gecko/overlay/veilfinch-update-lib.js (no browser needed):
 *  - stale terminal status from an earlier check must not be reported after a click
 *  - active status from another helper that owns the update lock is still followed
 *  - checking -> downloading percent -> pending progress is reported in order
 */
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = readFileSync(join(ROOT, 'gecko', 'overlay', 'veilfinch-update-lib.js'), 'utf8');
const APP_DIR = process.platform === 'win32' ? 'C:\\app' : '/app';
const STATUS_PATH = process.platform === 'win32' ? 'C:\\app\\updates\\status.txt' : '/app/updates/status.txt';
const results = [];
function check(name, ok, detail = '') {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeContext(getStatus, setStatusObj) {
  const makeFile = (p = '') => ({
    path: p,
    initWithPath(v) { this.path = v; },
    get parent() { return makeFile(this.path.replace(/[\\/][^\\/]+$/, '') || this.path); },
    exists() { return this.path === join(APP_DIR, 'Veilfinch.exe'); },
  });
  const Cc = {
    '@mozilla.org/file/local;1': { createInstance: () => makeFile() },
    '@mozilla.org/process/util;1': { createInstance: () => setStatusObj.proc },
  };
  const Ci = { nsIFile: {}, nsIProcess: {} };
  const IOUtils = {
    async exists(p) { return p === STATUS_PATH ? getStatus().status !== null : false; },
    async readUTF8(p) { const s = getStatus(); if (p !== STATUS_PATH || s.status === null) throw new Error('missing'); return s.status; },
    async stat(p) { const s = getStatus(); if (p !== STATUS_PATH || s.status === null) throw new Error('missing'); return { lastModified: s.mtime }; },
  };
  const Services = { dirsvc: { get: () => ({ path: join(APP_DIR, 'engine') }) } };
  const context = { Cc, Ci, IOUtils, Services, setTimeout, clearTimeout, console, Date, Promise, Number, String, Math, parseInt };
  vm.createContext(context);
  vm.runInContext(SRC + '\nthis.__lib = VeilfinchUpdateLib;', context);
  return context.__lib;
}

// 1. A terminal status written just before the click must not be reported as the new result.
{
  let state = { status: 'uptodate:0.4.4', mtime: Date.now() - 500 };
  let exited = false;
  const set = (s) => { state = { status: s, mtime: Date.now() }; };
  const lib = makeContext(() => state, {
    proc: {
      init() {},
      run() {
        setTimeout(() => set('checking'), 500);
        setTimeout(() => set('downloading:9.5.0:20'), 900);
        setTimeout(() => { set('pending:9.5.0'); exited = true; }, 1400);
      },
      get exitValue() { if (!exited) throw new Error('not exited'); return 0; },
    },
  });
  const out = [];
  const result = await lib.checkForUpdates((p) => out.push(p));
  check(
    'Stale terminal status from 0.5 s before the click is ignored and the new result is shown',
    result.state === 'pending' && result.version === '9.5.0' && !out.some((p) => p.state === 'uptodate'),
    `result=${result.state}:${result.version || ''}, seen=${out.map((p) => p.state).join(',')}`
  );
}

// 2. Our helper is a second helper: it exits after 1.5 s (exit 0) while the owner is
// still downloading. The owner's active line is already older than 30 s. Keep following.
{
  let state = { status: 'downloading:9.5.0:10', mtime: Date.now() - 45000 };
  let exited = false;
  const set = (s) => { state = { status: s, mtime: Date.now() }; };
  const lib = makeContext(() => state, {
    proc: {
      init() {},
      run() { setTimeout(() => { exited = true; }, 200); },
      get exitValue() { if (!exited) throw new Error('not exited'); return 0; },
    },
  });
  const out = [];
  const pending = lib.checkForUpdates((p) => out.push(p));
  await sleep(4200);
  set('downloading:9.5.0:70');
  await sleep(900);
  set('pending:9.5.0');
  const result = await pending;
  check(
    'Stale active line (>30 s) is followed while another helper owns the update lock',
    result.state === 'pending' && result.version === '9.5.0' && out.some((p) => p.state === 'downloading' && p.percent === 70) && !out.some((p) => /taking too long/i.test(p.text || '')),
    `result=${result.state}:${result.version || ''}, seen=${out.map((p) => `${p.state}:${p.percent ?? ''}`).join(',')}`
  );
}

// 3. Normal progress order.
{
  let state = { status: null, mtime: 0 };
  let exited = false;
  const set = (s) => { state = { status: s, mtime: Date.now() }; };
  const lib = makeContext(() => state, {
    proc: {
      init() {},
      run() {
        set('checking');
        setTimeout(() => set('downloading:9.5.0:10'), 400);
        setTimeout(() => { exited = true; }, 850);
        setTimeout(() => set('downloading:9.5.0:55'), 1100);
        setTimeout(() => set('pending:9.5.0'), 1700);
      },
      get exitValue() { if (!exited) throw new Error('not exited'); return 0; },
    },
  });
  const out = [];
  const result = await lib.checkForUpdates((p) => out.push(p));
  check(
    'checkForUpdates reports checking, download percent, and final pending',
    result.state === 'pending' && result.version === '9.5.0' && out.some((p) => p.state === 'checking') && out.some((p) => p.state === 'downloading' && p.percent === 10) && out.some((p) => p.state === 'downloading' && p.percent === 55) && out.some((p) => p.state === 'pending'),
    out.map((p) => `${p.state}:${p.percent ?? ''}`).join(', ')
  );
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
