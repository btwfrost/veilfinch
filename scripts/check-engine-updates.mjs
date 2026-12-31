#!/usr/bin/env node
/**
 * Engine security update check for Veilfinch.
 *
 * Compares the engine pinned in scripts/build-gecko.ps1 ($EngineVersion and $lwSha)
 * with:
 *   - the latest LibreWolf release (tag and Windows portable ZIP SHA-256)
 *   - the latest Firefox release (product-details.mozilla.org)
 *   - the newest Mozilla security advisories (mozilla.org/en-US/security/advisories/)
 *
 * Exit codes:
 *   0  engine is current (or only a non-security Firefox release is newer)
 *   1  a LibreWolf/Firefox security update is due (or the pinned SHA is wrong)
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
  libreWolfLatest: 'https://librewolf.dev/api/v1/repos/librewolf/bsys6/releases/latest',
  // librewolf.dev sits behind a CDN that sometimes answers 403 to Node's HTTP client.
  // Codeberg hosts the same bsys6 repository and returns the same Gitea release JSON.
  libreWolfLatestFallbacks: ['https://codeberg.org/api/v1/repos/librewolf/bsys6/releases/latest'],
  libreWolfSha: (tag) => `https://dl.librewolf.net/librewolf/${tag}/librewolf-${tag}-windows-x86_64-portable.zip.sha256sum`,
  firefoxVersions: 'https://product-details.mozilla.org/1.0/firefox_versions.json',
  firefoxReleases: 'https://product-details.mozilla.org/1.0/firefox.json',
  advisories: 'https://www.mozilla.org/en-US/security/advisories/',
};

const jsonMode = process.argv.includes('--json');

/** Numeric version compare: "162.0.1" vs "162.0.2" -> -1. Build suffix ignored. */
function cmpVersion(a, b) {
  const pa = String(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

/** Compares "162.0.1-1" with "162.0.2-1": base first, then the -N build number. */
function cmpEngineVersion(a, b) {
  const base = cmpVersion(a, b);
  if (base !== 0) return base;
  const sa = parseInt((String(a).split('-')[1] || '0'), 10) || 0;
  const sb = parseInt((String(b).split('-')[1] || '0'), 10) || 0;
  return sa === sb ? 0 : sa < sb ? -1 : 1;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url, what, options = {}) {
  const attempts = options.attempts || 2;
  const timeoutMs = options.timeoutMs || 12000;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: {
          'User-Agent': 'Veilfinch-EngineCheck/1.0 (+https://veilfinch.com)',
          'Accept': 'application/json, text/html, */*',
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
    // A CDN 403/429 or a short server error is often transient: retry once.
    const retryable = res.status === 403 || res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500;
    if (retryable && attempt < attempts) {
      await sleep(500 * attempt);
      continue;
    }
    throw lastError;
  }
  throw lastError || new Error(`${what}: ${url} failed`);
}

async function fetchLibreWolfLatest() {
  const sources = [URLS.libreWolfLatest, ...URLS.libreWolfLatestFallbacks];
  let lastError = null;
  for (let i = 0; i < sources.length; i++) {
    const url = sources[i];
    try {
      const text = await fetchText(url, `LibreWolf latest release${i ? ' (Codeberg fallback)' : ''}`);
      const latest = JSON.parse(text);
      const tag = latest.tag_name || latest.name || latest.tag;
      if (!tag) throw new Error('LibreWolf latest release: no tag_name in API response');
      return { latest, source: url, usedFallback: i > 0 };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('LibreWolf latest release: all sources failed');
}

function readPinnedEngine() {
  const ps1 = readFileSync(BUILD_SCRIPT, 'utf8');
  const engine = /^\s*(?:\[[^\]]+\])?\$EngineVersion\s*=\s*"([^"]+)"/m.exec(ps1);
  const sha = /^\s*(?:\[[^\]]+\])?\$lwSha\s*=\s*"([0-9a-fA-F]{64})"/m.exec(ps1);
  if (!engine || !sha) throw new Error(`could not find $EngineVersion / $lwSha in ${BUILD_SCRIPT}`);
  return { engineVersion: engine[1], lwSha: sha[1].toLowerCase(), baseFirefox: engine[1].split('-')[0] };
}

function parseAdvisories(html) {
  // Titles look like: "Security Vulnerabilities fixed in Firefox 162.0.1"
  // (ESR and Thunderbird advisories are ignored; the stable Firefox line is tracked.)
  const versions = new Set();
  const re = /Security Vulnerabilities fixed in Firefox (\d+(?:\.\d+)*)/g;
  let m;
  while ((m = re.exec(html))) versions.add(m[1]);
  const sorted = [...versions].sort(cmpVersion);
  return { latestFirefoxAdvisory: sorted[sorted.length - 1] || null, advisoriesSeen: sorted.slice(-5).reverse() };
}

async function main() {
  const pinned = readPinnedEngine();
  const result = {
    checkedAt: new Date().toISOString(),
    pinned,
    libreWolf: { latestTag: null, expectedSha: null, shaMatches: null, error: null },
    firefox: { latestRelease: null, latestSecurityDriven: null, esr: null, error: null },
    advisories: { latestFirefoxAdvisory: null, advisoriesSeen: [], error: null },
    updateDue: false,
    securityUpdateDue: false,
    libreWolfUpdateDue: false,
    reasons: [],
    notes: [],
  };
  let fetchFailed = false;

  // --- LibreWolf latest release + portable ZIP checksum ---
  try {
    const release = await fetchLibreWolfLatest();
    const latest = release.latest;
    const tag = latest.tag_name || latest.name || latest.tag;
    result.libreWolf.latestSource = release.source;
    if (release.usedFallback) {
      result.notes.push('LibreWolf latest release was read from the Codeberg fallback (librewolf.dev did not answer).');
    }
    result.libreWolf.latestTag = String(tag);
    const sumText = await fetchText(URLS.libreWolfSha(result.libreWolf.latestTag), 'LibreWolf SHA-256 file');
    const shaMatch = /([0-9a-fA-F]{64})/.exec(sumText);
    if (!shaMatch) throw new Error('LibreWolf SHA-256 file: no 64-character hash found');
    result.libreWolf.expectedSha = shaMatch[1].toLowerCase();
    result.libreWolf.shaMatches = result.libreWolf.expectedSha === pinned.lwSha;
    if (cmpEngineVersion(result.libreWolf.latestTag, pinned.engineVersion) > 0) {
      result.libreWolfUpdateDue = true;
      result.reasons.push(
        `LibreWolf ${result.libreWolf.latestTag} is newer than the pinned engine ${pinned.engineVersion} (includes Firefox ${result.libreWolf.latestTag.split('-')[0]}).`
      );
      if (!result.libreWolf.shaMatches) {
        result.reasons.push(`Pinned $lwSha also differs from the published SHA-256 for ${result.libreWolf.latestTag}.`);
      }
    } else if (!result.libreWolf.shaMatches) {
      result.libreWolfUpdateDue = true;
      result.reasons.push(
        `Pinned $lwSha does not match the published SHA-256 for LibreWolf ${result.libreWolf.latestTag}: expected ${result.libreWolf.expectedSha}, pinned ${pinned.lwSha}.`
      );
    }
  } catch (error) {
    fetchFailed = true;
    result.libreWolf.error = String((error && error.message) || error);
  }

  // --- Firefox versions + security-driven flag ---
  try {
    const versions = JSON.parse(await fetchText(URLS.firefoxVersions, 'Firefox versions'));
    result.firefox.latestRelease = versions.LATEST_FIREFOX_VERSION || null;
    result.firefox.esr = versions.FIREFOX_ESR || null;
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

  // --- Mozilla security advisories ---
  try {
    const html = await fetchText(URLS.advisories, 'Mozilla security advisories');
    const parsed = parseAdvisories(html);
    result.advisories.latestFirefoxAdvisory = parsed.latestFirefoxAdvisory;
    result.advisories.advisoriesSeen = parsed.advisoriesSeen;
    if (!parsed.latestFirefoxAdvisory) throw new Error('Mozilla advisories page: no "Security Vulnerabilities fixed in Firefox X" titles found');
    if (cmpVersion(parsed.latestFirefoxAdvisory, pinned.baseFirefox) > 0) {
      result.securityUpdateDue = true;
      result.reasons.push(
        `Mozilla advisory for Firefox ${parsed.latestFirefoxAdvisory} is newer than the bundled Firefox ${pinned.baseFirefox}.`
      );
    }
  } catch (error) {
    fetchFailed = true;
    result.advisories.error = String((error && error.message) || error);
  }

  // Newer stable Firefox release without a newer security advisory yet.
  if (
    result.firefox.latestRelease &&
    cmpVersion(result.firefox.latestRelease, pinned.baseFirefox) > 0 &&
    !result.securityUpdateDue
  ) {
    result.notes.push(
      `Firefox ${result.firefox.latestRelease} is released${result.firefox.latestSecurityDriven === true ? ' (flagged security-driven)' : ''}, but the newest Firefox security advisory is for ${result.advisories.latestFirefoxAdvisory || 'an older version'} (already in the bundled Firefox ${pinned.baseFirefox}). No security update is due from Mozilla; update when LibreWolf ships ${result.firefox.latestRelease}.`
    );
  }
  // Newer LibreWolf is already counted above.
  if (result.libreWolfUpdateDue && result.libreWolf.latestTag && !result.securityUpdateDue) {
    result.notes.push(`LibreWolf ${result.libreWolf.latestTag} includes Firefox ${result.libreWolf.latestTag.split('-')[0]}; it is a regular engine update, not a newer security advisory.`);
  }
  if (result.updateDue && fetchFailed) {
    result.notes.push('One or more sources could not be read, but an update is already confirmed from the sources that answered; fix the failed source separately.');
  }

  result.updateDue = result.libreWolfUpdateDue || result.securityUpdateDue;
  // A confirmed update wins over a failed source: 1 = update due, 2 = nothing confirmed but the check is incomplete.
  result.exitCode = result.updateDue ? 1 : fetchFailed ? 2 : 0;

  const lines = [];
  lines.push(`Veilfinch engine security update check — ${result.checkedAt}`);
  lines.push(`Bundled engine: LibreWolf ${pinned.engineVersion} (Firefox ${pinned.baseFirefox}), pinned SHA-256 ${pinned.lwSha}`);
  lines.push(`LibreWolf latest: ${result.libreWolf.latestTag || 'unknown'}` + (result.libreWolf.expectedSha ? `, published SHA-256 ${result.libreWolf.expectedSha} (${result.libreWolf.shaMatches ? 'matches the pin' : 'DIFFERS from the pin'})` : ''));
  lines.push(`Firefox latest: ${result.firefox.latestRelease || 'unknown'}${result.firefox.latestSecurityDriven === true ? ' (security-driven)' : ''}; ESR ${result.firefox.esr || 'unknown'}`);
  lines.push(`Newest Firefox security advisory: ${result.advisories.latestFirefoxAdvisory || 'unknown'}${result.advisories.advisoriesSeen.length ? ` (latest advisories seen: Firefox ${result.advisories.advisoriesSeen.join(', ')})` : ''}`);
  if (result.libreWolf.error) lines.push(`ERROR LibreWolf: ${result.libreWolf.error}`);
  if (result.firefox.error) lines.push(`ERROR Firefox versions: ${result.firefox.error}`);
  if (result.advisories.error) lines.push(`ERROR Mozilla advisories: ${result.advisories.error}`);
  if (result.updateDue) {
    lines.push('RESULT: ENGINE UPDATE DUE');
    for (const r of result.reasons) lines.push(`  - ${r}`);
    lines.push('  Follow docs/engine-updates.md: bump $EngineVersion and $lwSha in scripts/build-gecko.ps1, rebuild, run the checks, then publish.');
  } else if (fetchFailed) {
    lines.push('RESULT: CHECK INCOMPLETE (one or more sources could not be read; no update confirmed)');
  } else {
    lines.push(`RESULT: ENGINE CURRENT — no newer LibreWolf build, no newer Firefox security advisory, pinned SHA-256 matches.`);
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
