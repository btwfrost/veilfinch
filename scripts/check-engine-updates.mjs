#!/usr/bin/env node
/**
 * Engine security update check for Veilfinch.
 *
 * The engine is the official Firefox ESR build pinned in scripts/build-gecko.ps1
 * ($EngineVersion and $firefoxSha). This script compares that pin with:
 *   - the current Firefox ESR version and Windows en-US installer SHA-256
 *     (archive.mozilla.org)
 *   - the newest Firefox ESR security advisory
 *     (mozilla.org/en-US/security/advisories/)
 *
 * Exit codes:
 *   0  engine is current (or only a non-security Firefox release is newer)
 *   1  a Firefox ESR security update is due (or the pinned SHA is wrong)
 *   2  the check could not finish and no update was confirmed (network or page format error)
 *
 * Usage: node scripts/check-engine-updates.mjs [--json]
 * Run daily by .github/workflows/engine-update-check.yml; see docs/engine-updates.md.
 * Only Node.js built-ins are used. Requires internet access.
 */
import { readFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const BUILD_SCRIPT = join(ROOT, 'scripts', 'build-gecko.ps1');

const URLS = {
  firefoxVersions: 'https://product-details.mozilla.org/1.0/firefox_versions.json',
  firefoxReleases: 'https://product-details.mozilla.org/1.0/firefox.json',
  advisories: 'https://www.mozilla.org/en-US/security/advisories/',
  esrShaSums: (esr) => `https://archive.mozilla.org/pub/firefox/releases/${esr}/SHA256SUMS`,
};

const jsonMode = process.argv.includes('--json');
const norm = (v) => String(v || '').replace(/esr$/i, '').trim();

/** Numeric version compare: "153.9.0" vs "153.10.0" -> -1. */
function cmpVersion(a, b) {
  const pa = norm(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = norm(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url, what, options = {}) {
  const attempts = options.attempts || 2;
  const timeoutMs = options.timeoutMs || 15000;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: {
          'User-Agent': 'Veilfinch-EngineCheck/1.0 (+https://veilfinch.com)',
          'Accept': 'application/json, text/html, text/plain, */*',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      lastError = new Error(`${what}: ${url} failed (${String((error && error.message) || error)})`);
      if (attempt < attempts) {
        await sleep(500 * attempt);
        continue;
      }
      throw lastError;
    }
    if (res.ok) return res.text();
    lastError = new Error(`${what}: ${url} returned HTTP ${res.status}`);
    const retryable = res.status === 403 || res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500;
    if (retryable && attempt < attempts) {
      await sleep(500 * attempt);
      continue;
    }
    throw lastError;
  }
  throw lastError || new Error(`${what}: ${url} failed`);
}

function readPinnedEngine() {
  const ps1 = readFileSync(BUILD_SCRIPT, 'utf8');
  const engine = /^\s*(?:\[[^\]]+\])?\$EngineVersion\s*=\s*"([^"]+)"/m.exec(ps1);
  const sha = /^\s*(?:\[[^\]]+\])?\$firefoxSha\s*=\s*"([0-9a-fA-F]{64})"/m.exec(ps1);
  if (!engine || !sha) throw new Error(`could not find $EngineVersion / $firefoxSha in ${BUILD_SCRIPT}`);
  return {
    engineVersion: engine[1],
    firefoxSha: sha[1].toLowerCase(),
    baseFirefox: norm(engine[1]),
  };
}

function parseAdvisories(html) {
  // Titles look like "Security Vulnerabilities fixed in Firefox ESR 153.9"
  // and "Security Vulnerabilities fixed in Firefox 162.0.1".
  const esr = new Set();
  const stable = new Set();
  let m;
  const reEsr = /Security Vulnerabilities fixed in Firefox ESR (\d+(?:\.\d+)*)/g;
  while ((m = reEsr.exec(html))) esr.add(m[1]);
  const reStable = /Security Vulnerabilities fixed in Firefox (\d+(?:\.\d+)*)/g;
  while ((m = reStable.exec(html))) stable.add(m[1]);
  const esrSorted = [...esr].sort(cmpVersion);
  const stableSorted = [...stable].sort(cmpVersion);
  return {
    latestEsrAdvisory: esrSorted[esrSorted.length - 1] || null,
    esrAdvisoriesSeen: esrSorted.slice(-5).reverse(),
    latestFirefoxAdvisory: stableSorted[stableSorted.length - 1] || null,
    advisoriesSeen: stableSorted.slice(-5).reverse(),
  };
}

function esrInstallerSha(sumText, esrVersion) {
  const wanted = `win64/en-US/Firefox Setup ${esrVersion}.exe`;
  for (const line of sumText.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2].trim() === wanted) return m[1].toLowerCase();
  }
  return null;
}

async function main() {
  const pinned = readPinnedEngine();
  const result = {
    checkedAt: new Date().toISOString(),
    pinned,
    firefox: { latestRelease: null, latestSecurityDriven: null, esr: null, error: null },
    firefoxEsr: { latest: null, expectedSha: null, shaMatches: null, error: null },
    advisories: { latestEsrAdvisory: null, esrAdvisoriesSeen: [], latestFirefoxAdvisory: null, advisoriesSeen: [], error: null },
    updateDue: false,
    securityUpdateDue: false,
    esrUpdateDue: false,
    reasons: [],
    notes: [],
  };
  let fetchFailed = false;

  // --- Firefox versions + security-driven flag ---
  try {
    const versions = JSON.parse(await fetchText(URLS.firefoxVersions, 'Firefox versions'));
    result.firefox.latestRelease = versions.LATEST_FIREFOX_VERSION || null;
    result.firefox.esr = versions.FIREFOX_ESR || null;
    result.firefoxEsr.latest = result.firefox.esr ? norm(result.firefox.esr) : null;
    try {
      const releases = JSON.parse(await fetchText(URLS.firefoxReleases, 'Firefox release metadata'));
      const entry = releases.releases && releases.releases[`firefox-${result.firefox.latestRelease}`];
      result.firefox.latestSecurityDriven = entry ? Boolean(entry.is_security_driven) : null;
    } catch (error) {
      result.notes.push(`Firefox release metadata not read: ${String((error && error.message) || error)}`);
    }
  } catch (error) {
    fetchFailed = true;
    result.firefox.error = String((error && error.message) || error);
  }

  // --- Firefox ESR latest version + Windows installer SHA-256 ---
  try {
    if (!result.firefoxEsr.latest) throw new Error('Firefox versions: FIREFOX_ESR missing');
    const sumText = await fetchText(URLS.esrShaSums(result.firefoxEsr.latest + 'esr'), 'Firefox ESR SHA256SUMS');
    const sha = esrInstallerSha(sumText, result.firefoxEsr.latest + 'esr');
    if (!sha) throw new Error('Firefox ESR SHA256SUMS: Windows en-US installer entry not found');
    result.firefoxEsr.expectedSha = sha;
    result.firefoxEsr.shaMatches = sha === pinned.firefoxSha;
    if (cmpVersion(result.firefoxEsr.latest, pinned.baseFirefox) > 0) {
      result.esrUpdateDue = true;
      result.reasons.push(
        `Firefox ESR ${result.firefoxEsr.latest} is newer than the pinned engine ${pinned.engineVersion} (includes Firefox ${result.firefoxEsr.latest}).`
      );
    }
    if (!result.firefoxEsr.shaMatches) {
      result.esrUpdateDue = true;
      result.reasons.push(
        `Pinned $firefoxSha does not match the published SHA-256 for Firefox ESR ${result.firefoxEsr.latest}: expected ${result.firefoxEsr.expectedSha}, pinned ${pinned.firefoxSha}.`
      );
    }
  } catch (error) {
    fetchFailed = true;
    result.firefoxEsr.error = String((error && error.message) || error);
  }

  // --- Mozilla security advisories ---
  try {
    const html = await fetchText(URLS.advisories, 'Mozilla security advisories');
    const parsed = parseAdvisories(html);
    result.advisories.latestEsrAdvisory = parsed.latestEsrAdvisory;
    result.advisories.esrAdvisoriesSeen = parsed.esrAdvisoriesSeen;
    result.advisories.latestFirefoxAdvisory = parsed.latestFirefoxAdvisory;
    result.advisories.advisoriesSeen = parsed.advisoriesSeen;
    if (!parsed.latestFirefoxAdvisory && !parsed.latestEsrAdvisory) {
      throw new Error('Mozilla advisories page: no "Security Vulnerabilities fixed in Firefox..." titles found');
    }
    if (parsed.latestEsrAdvisory && cmpVersion(parsed.latestEsrAdvisory, pinned.baseFirefox) > 0) {
      result.securityUpdateDue = true;
      result.reasons.push(
        `Mozilla advisory for Firefox ESR ${parsed.latestEsrAdvisory} is newer than the bundled Firefox ESR ${pinned.baseFirefox}.`
      );
    }
  } catch (error) {
    fetchFailed = true;
    result.advisories.error = String((error && error.message) || error);
  }

  // Newer stable Firefox release without a newer ESR advisory: informational only.
  if (
    result.firefox.latestRelease &&
    cmpVersion(result.firefox.latestRelease, pinned.baseFirefox) > 0 &&
    !result.securityUpdateDue
  ) {
    result.notes.push(
      `Firefox ${result.firefox.latestRelease} is released${result.firefox.latestSecurityDriven === true ? ' (flagged security-driven)' : ''}, but Veilfinch uses the ESR line; the newest Firefox ESR security advisory is for ${result.advisories.latestEsrAdvisory || 'an older version'} (already in the bundled Firefox ESR ${pinned.baseFirefox}).`
    );
  }
  if (result.updateDue && fetchFailed) {
    result.notes.push('One or more sources could not be read, but an update is already confirmed from the sources that answered; fix the failed source separately.');
  }

  result.updateDue = result.esrUpdateDue || result.securityUpdateDue;
  result.exitCode = result.updateDue ? 1 : fetchFailed ? 2 : 0;

  const lines = [];
  lines.push(`Veilfinch engine security update check — ${result.checkedAt}`);
  lines.push(`Bundled engine: Firefox ESR ${pinned.engineVersion} (Gecko ${pinned.baseFirefox}), pinned SHA-256 ${pinned.firefoxSha}`);
  lines.push(`Firefox ESR latest: ${result.firefoxEsr.latest || 'unknown'}` + (result.firefoxEsr.expectedSha ? `, published SHA-256 ${result.firefoxEsr.expectedSha} (${result.firefoxEsr.shaMatches ? 'matches the pin' : 'DIFFERS from the pin'})` : ''));
  lines.push(`Firefox latest: ${result.firefox.latestRelease || 'unknown'}${result.firefox.latestSecurityDriven === true ? ' (security-driven)' : ''}; ESR ${result.firefox.esr || 'unknown'}`);
  lines.push(`Newest Firefox security advisory: ${result.advisories.latestFirefoxAdvisory || 'unknown'}` + (result.advisories.latestEsrAdvisory ? `; ESR ${result.advisories.latestEsrAdvisory}` : '') + (result.advisories.advisoriesSeen.length ? ` (latest advisories seen: Firefox ${result.advisories.advisoriesSeen.join(', ')})` : ''));
  if (result.firefox.error) lines.push(`ERROR Firefox versions: ${result.firefox.error}`);
  if (result.firefoxEsr.error) lines.push(`ERROR Firefox ESR: ${result.firefoxEsr.error}`);
  if (result.advisories.error) lines.push(`ERROR Mozilla advisories: ${result.advisories.error}`);
  if (result.updateDue) {
    lines.push('RESULT: ENGINE UPDATE DUE');
    for (const r of result.reasons) lines.push(`  - ${r}`);
    lines.push('  Follow docs/engine-updates.md: bump $EngineVersion and $firefoxSha in scripts/build-gecko.ps1, rebuild, run the checks, then publish.');
  } else if (fetchFailed) {
    lines.push('RESULT: CHECK INCOMPLETE (one or more sources could not be read; no update confirmed)');
  } else {
    lines.push('RESULT: ENGINE CURRENT — no newer Firefox ESR build, no newer Firefox ESR security advisory, pinned SHA-256 matches.');
  }
  for (const n of result.notes) lines.push(`NOTE: ${n}`);

  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(lines.join('\n'));
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Veilfinch engine security update check\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
    } catch {
      // summary is optional
    }
  }
  process.exit(result.exitCode);
}

main().catch((error) => {
  console.error(`Engine update check failed: ${String((error && error.message) || error)}`);
  process.exit(2);
});
