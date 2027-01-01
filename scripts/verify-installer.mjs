#!/usr/bin/env node
/**
 * Setup (Veilfinch-Setup-*.exe) checks, including an upgrade over a synthetic
 * 0.4.3 install layout. Temp files stay in %TEMP%\vf-installer-* and are removed.
 *
 * Usage: node scripts/verify-installer.mjs [--setup path\to\Veilfinch-Setup.exe]
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
let setupArg = process.env.VEILFINCH_SETUP || '';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--setup' && args[i + 1]) setupArg = args[i + 1];
}
let SETUP = setupArg ? resolve(setupArg) : '';
if (!SETUP) {
  const dir = join(ROOT, 'public', 'downloads');
  const files = existsSync(dir)
    ? readdirSync(dir).filter((f) => /^Veilfinch-Setup-\d+(\.\d+)*\.exe$/.test(f)).map((f) => join(dir, f))
    : [];
  const versionOf = (file) => {
    const match = /Veilfinch-Setup-(\d+(?:\.\d+)*)\.exe$/.exec(file);
    return match ? match[1].split('.').map(Number) : [0];
  };
  const compareVersions = (a, b) => {
    const va = versionOf(a);
    const vb = versionOf(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      const diff = (vb[i] || 0) - (va[i] || 0);
      if (diff) return diff;
    }
    return statSync(b).mtimeMs - statSync(a).mtimeMs;
  };
  files.sort(compareVersions);
  if (files.length) SETUP = files[0];
}
const results = [];
function check(name, ok, detail = '') {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}
function run(exe, exeArgs, timeout = 180000) {
  return spawnSync(exe, exeArgs, { timeout, windowsHide: true, encoding: 'utf8' });
}
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

if (!SETUP || !existsSync(SETUP)) {
  console.error('Setup exe not found. Build it or pass --setup <path>.');
  process.exit(2);
}
const WORK = mkdtempSync(join(tmpdir(), 'vf-installer-'));
console.log(`setup: ${SETUP}\nwork:  ${WORK}`);
const beforeTemps = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith('vf-setup-')));
try {
  const self = run(SETUP, ['--self-check']);
  check('Setup self-check on a valid file exits 0', self.status === 0, `exit ${self.status}`);

  const corrupt = join(WORK, 'corrupt-setup.exe');
  copyFileSync(SETUP, corrupt);
  const corruptFd = openSync(corrupt, 'r+');
  try {
    const byte = Buffer.alloc(1);
    readSync(corruptFd, byte, 0, 1, 100000);
    byte[0] ^= 0xff;
    writeSync(corruptFd, byte, 0, 1, 100000);
  } finally {
    closeSync(corruptFd);
  }
  const corruptSelf = run(corrupt, ['--self-check']);
  const badTarget = join(WORK, 'bad-target');
  const corruptInstall = run(corrupt, ['--silent', '--dir', badTarget, '--no-launch']);
  check('Setup corrupt copy: self-check exits 3 and silent install exits 3 without writing files', corruptSelf.status === 3 && corruptInstall.status === 3 && !existsSync(badTarget), `self-check=${corruptSelf.status}, install=${corruptInstall.status}, target exists=${existsSync(badTarget)}`);

  const runTarget = join(WORK, 'running-target');
  mkdirSync(join(runTarget, 'engine'), { recursive: true });
  writeFileSync(join(runTarget, 'marker.txt'), 'old');
  const ping = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe');
  const runningEngine = join(runTarget, 'engine', 'veilfinch-engine.exe');
  copyFileSync(ping, runningEngine);
  const pingProc = spawn(runningEngine, ['-n', '30', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' });
  await sleep(800);
  let runResult;
  try {
    runResult = run(SETUP, ['--silent', '--dir', runTarget, '--no-launch']);
    check('Setup refuses a running engine in the target folder (exit 1) and copies nothing', runResult.status === 1 && pingProc.exitCode === null && readFileSync(join(runTarget, 'marker.txt'), 'utf8') === 'old' && !existsSync(join(runTarget, 'Veilfinch.exe')), `exit ${runResult.status}, running=${pingProc.exitCode === null}`);
  } finally {
    try { pingProc.kill(); } catch {}
    await sleep(500);
  }

  const lockTarget = join(WORK, 'locked-target');
  mkdirSync(join(lockTarget, 'engine'), { recursive: true });
  writeFileSync(join(lockTarget, 'marker.txt'), 'old');
  const lockDll = join(lockTarget, 'engine', 'xul.dll');
  writeFileSync(lockDll, 'locked');
  const lockScript = join(WORK, 'lock.ps1');
  writeFileSync(lockScript, `$fs = [IO.File]::Open('${lockDll.replace(/'/g, "''")}', 'Open', 'ReadWrite', 'None'); Start-Sleep -Seconds 30; $fs.Close()\n`);
  const locker = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', lockScript], { windowsHide: true, stdio: 'ignore' });
  await sleep(1500);
  let lockResult;
  try {
    lockResult = run(SETUP, ['--silent', '--dir', lockTarget, '--no-launch']);
    check('Setup refuses a locked engine/xul.dll in the target folder (exit 1) and copies nothing', lockResult.status === 1 && readFileSync(join(lockTarget, 'marker.txt'), 'utf8') === 'old' && !existsSync(join(lockTarget, 'Veilfinch.exe')), `exit ${lockResult.status}`);
  } finally {
    try { locker.kill(); } catch {}
    await sleep(800);
  }

  const clean = join(WORK, 'clean-target');
  const cleanRun = run(SETUP, ['--silent', '--dir', clean, '--no-launch']);
  const cleanPolicy = readJson(join(clean, 'engine', 'distribution', 'policies.json'));
  const cleanPolicyOk =
    cleanPolicy &&
    Array.isArray(cleanPolicy.policies?.['3rdparty']?.Extensions?.['uBlock0@raymondhill.net']?.toAdd?.trustedSiteDirectives) &&
    cleanPolicy.policies['3rdparty'].Extensions['uBlock0@raymondhill.net'].toAdd.trustedSiteDirectives.includes('netflix.com') &&
    cleanPolicy.policies?.ExtensionSettings?.['uBlock0@raymondhill.net']?.private_browsing === true;
  check('Setup clean install exits 0, extracts browser files (branded engine + signed engine files), and writes the nested Netflix uBlock policy', cleanRun.status === 0 && existsSync(join(clean, 'Veilfinch.exe')) && existsSync(join(clean, 'engine', 'veilfinch-engine.exe')) && existsSync(join(clean, 'engine', 'firefox.exe')) && existsSync(join(clean, 'engine', 'firefox.exe.sig')) && cleanPolicyOk, `exit ${cleanRun.status}, policy=${Boolean(cleanPolicyOk)}`);

  // Synthetic old 0.4.3 layout: old exe/engine/policy plus user Profiles and updates.
  const upgrade = join(WORK, 'upgrade-target');
  mkdirSync(join(upgrade, 'engine', 'distribution'), { recursive: true });
  mkdirSync(join(upgrade, 'Profiles', 'Default'), { recursive: true });
  mkdirSync(join(upgrade, 'updates'), { recursive: true });
  writeFileSync(join(upgrade, 'Veilfinch.exe'), 'old-launcher-0.4.3');
  writeFileSync(join(upgrade, 'engine', 'firefox.exe'), 'old-engine-0.4.3');
  writeFileSync(join(upgrade, 'engine', 'veilfinch-engine.exe'), 'old-branded-engine-0.4.3');
  writeFileSync(join(upgrade, 'engine', 'xul.dll'), 'old-xul-0.4.3');
  writeFileSync(join(upgrade, 'engine', 'distribution', 'policies.json'), JSON.stringify({ policies: { DisableAppUpdate: true } }));
  writeFileSync(join(upgrade, 'Profiles', 'Default', 'prefs.js'), 'user_pref("browser.startup.homepage", "old");\n');
  writeFileSync(join(upgrade, 'Profiles', 'Default', 'keep.txt'), 'keep-profile');
  writeFileSync(join(upgrade, 'updates', 'status.txt'), 'uptodate:0.4.3');
  writeFileSync(join(upgrade, 'updates', 'keep.txt'), 'keep-updates');
  const upgradeRun = run(SETUP, ['--silent', '--dir', upgrade, '--no-launch']);
  const upgradePolicy = readJson(join(upgrade, 'engine', 'distribution', 'policies.json'));
  const upgradePolicyOk = Boolean(upgradePolicy?.policies?.['3rdparty']?.Extensions?.['uBlock0@raymondhill.net']?.toAdd?.trustedSiteDirectives?.includes('netflix.com'));
  const exeMatches = existsSync(join(upgrade, 'Veilfinch.exe')) && readFileSync(join(upgrade, 'Veilfinch.exe')).equals(readFileSync(join(clean, 'Veilfinch.exe')));
  const engineMatches = existsSync(join(upgrade, 'engine', 'firefox.exe')) && readFileSync(join(upgrade, 'engine', 'firefox.exe')).equals(readFileSync(join(clean, 'engine', 'firefox.exe')));
  const brandedMatches = existsSync(join(upgrade, 'engine', 'veilfinch-engine.exe')) && readFileSync(join(upgrade, 'engine', 'veilfinch-engine.exe')).equals(readFileSync(join(clean, 'engine', 'veilfinch-engine.exe')));
  const sigKept = existsSync(join(upgrade, 'engine', 'firefox.exe.sig')) && existsSync(join(clean, 'engine', 'firefox.exe.sig')) && readFileSync(join(upgrade, 'engine', 'firefox.exe.sig')).equals(readFileSync(join(clean, 'engine', 'firefox.exe.sig')));
  const xulMatches = existsSync(join(upgrade, 'engine', 'xul.dll')) && readFileSync(join(upgrade, 'engine', 'xul.dll')).equals(readFileSync(join(clean, 'engine', 'xul.dll')));
  const profileKept = readFileSync(join(upgrade, 'Profiles', 'Default', 'prefs.js'), 'utf8').includes('browser.startup.homepage') && readFileSync(join(upgrade, 'Profiles', 'Default', 'keep.txt'), 'utf8') === 'keep-profile';
  const updatesKept = readFileSync(join(upgrade, 'updates', 'status.txt'), 'utf8') === 'uptodate:0.4.3' && readFileSync(join(upgrade, 'updates', 'keep.txt'), 'utf8') === 'keep-updates';
  check('Setup upgrade over a synthetic 0.4.3 folder exits 0, replaces engine/launcher, adds the branded engine copy, keeps the signed files and updates the policy', upgradeRun.status === 0 && exeMatches && engineMatches && brandedMatches && sigKept && xulMatches && upgradePolicyOk, `exit ${upgradeRun.status}, exe=${exeMatches}, engine=${engineMatches}, branded=${brandedMatches}, sig=${sigKept}, xul=${xulMatches}, policy=${upgradePolicyOk}`);
  check('Setup upgrade keeps existing Profiles and updates untouched', profileKept && updatesKept, `profiles=${profileKept}, updates=${updatesKept}`);

  mkdirSync(join(clean, 'Profiles', 'Default'), { recursive: true });
  writeFileSync(join(clean, 'Profiles', 'Default', 'keep.txt'), 'keep-profile');
  mkdirSync(join(clean, 'updates'), { recursive: true });
  writeFileSync(join(clean, 'updates', 'keep.txt'), 'keep-updates');
  const reinstall = run(SETUP, ['--silent', '--dir', clean, '--no-launch']);
  check('Setup reinstall over an existing install exits 0 and keeps Profiles and updates', reinstall.status === 0 && readFileSync(join(clean, 'Profiles', 'Default', 'keep.txt'), 'utf8') === 'keep-profile' && readFileSync(join(clean, 'updates', 'keep.txt'), 'utf8') === 'keep-updates', `exit ${reinstall.status}`);

  await sleep(500);
  const leftovers = readdirSync(tmpdir()).filter((n) => n.startsWith('vf-setup-') && !beforeTemps.has(n));
  check('Setup removes its temporary extraction folders', leftovers.length === 0, leftovers.slice(0, 5).join(', '));
} catch (error) {
  check('Installer verification completed', false, String((error && error.stack) || error).slice(0, 300));
} finally {
  await sleep(400);
  try {
    rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {}
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
