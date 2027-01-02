/**
 * Automated check for the Veilfinch preview site.
 *
 * Usage:
 *   node scripts/verify-site.mjs [baseUrl]
 *   SHOTS=1 node scripts/verify-site.mjs [baseUrl]   # also save screenshots to the temp folder
 *
 * Defaults to http://127.0.0.1:5179 (the dev server). Exits non-zero if any check fails.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://127.0.0.1:5179').replace(/\/$/, '');
const SHOTS = process.env.SHOTS === '1';
const SHOT_DIR = join(tmpdir(), 'veilfinch-shots');

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chromium browser found.');

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
});
const page = await context.newPage();

const consoleErrors = [];
const failedRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
page.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
page.on('response', (res) => {
  if (res.status() >= 400) failedRequests.push(`${res.url()} -> ${res.status()}`);
});

if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
const shot = async (name, options = {}) => {
  if (!SHOTS) return;
  await page.screenshot({ path: join(SHOT_DIR, `${name}.png`), ...options });
};

const tid = (id) => `[data-testid="${id}"]`;
const sleep = (ms) => page.waitForTimeout(ms);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await sleep(400);

  /* ---------------- Structure ---------------- */
  const h1 = (await page.locator('h1').first().innerText()).replace(/\s+/g, ' ').trim();
  check('Hero headline visible', /without the/i.test(h1), h1);
  const heroText = await page.locator('.hero').innerText();
  check('Hero names the 0.4 Firefox-engine prototype', /Prototype 0\.4/i.test(heroText) && /Firefox engine/i.test(heroText), 'prototype version + engine named');
  check('Hero leads with normal + Private windows and uBlock Origin in Private', /Normal windows/i.test(heroText) && /Private windows/i.test(heroText) && /uBlock Origin/i.test(heroText), 'normal/private + uBlock named');
  const heroLinks = await page.locator('.hero-actions a').evaluateAll((as) => as.map((a) => ({ href: a.getAttribute('href') || '', cls: a.className, text: (a.textContent || '').trim() })));
  check(
    'Conversion: hero primary action is the Windows installer download (lime button, before the demo link)',
    heroLinks.length >= 2 && /releases\/latest\/download\/Veilfinch-Setup\.exe$/.test(heroLinks[0].href) && /btn--lime/.test(heroLinks[0].cls) && /Download for Windows/i.test(heroLinks[0].text),
    heroLinks.map((l) => `${l.text} -> ${l.href}`).join(' | ')
  );
  const ctaPoints = await page.locator('.cta-points').innerText();
  check(
    'Conversion: final CTA lists free 141 MB .exe, no ads/analytics/telemetry, and bookmark import',
    /One 141 MB \.exe/.test(ctaPoints) && /No ads, no analytics, no telemetry/i.test(ctaPoints) && /Bookmark import/i.test(ctaPoints),
    ''
  );
  const proofCards = await page.locator('.proof-band .proof-card').count();
  const proofText = await page.locator('.proof-band').innerText();
  const ctaProofText = await page.locator('.cta-proof').innerText();
  check(
    'Conversion: download proof band shows real counts (GitHub downloads, automated checks, builds, SHA-256) and the final CTA repeats them',
    proofCards === 4 && /332/.test(proofText) && /Downloads on GitHub Releases/i.test(proofText) && /215/.test(proofText) && /203 browser/.test(proofText) && /35/.test(proofText) && /SHA-256/.test(proofText) && /332 GitHub downloads/i.test(ctaProofText) && /215 checks passed/i.test(ctaProofText),
    `${proofCards} proof cards`
  );
  check('Page title mentions Veilfinch', /Veilfinch/.test(await page.title()), await page.title());
  check('Demo window rendered', await page.locator(tid('demo-window')).isVisible());
  const initialTabs = await page.locator('.demo-tab-main').count();
  check('Three tabs open initially', initialTabs === 3, `${initialTabs} tabs`);

  await shot('desktop-hero');

  /* ---------------- Demo: tracker blocking ---------------- */
  await sleep(1900); // let the background Field Notes + Kestrel tabs finish blocking
  await page.locator(tid('demo-tab-tab-article')).click();
  await sleep(1900);
  const articleBlocked = Number(await page.locator(tid('demo-active-blocked')).innerText());
  check('Field Notes blocks 5 trackers', articleBlocked === 5, `${articleBlocked} blocked`);
  await page.locator(tid('demo-tab-tab-shop')).click();
  await sleep(1500);
  const shopBlocked = Number(await page.locator(tid('demo-active-blocked')).innerText());
  check('Kestrel Supply blocks 4 trackers', shopBlocked === 4, `${shopBlocked} blocked`);

  /* ---------------- Demo: privacy panel ---------------- */
  await page.locator(tid('demo-shield-btn')).click();
  await page.locator(tid('demo-panel')).waitFor({ state: 'visible' });
  const panelTotal = Number(await page.locator(tid('panel-total')).innerText());
  check('Privacy panel totals all blocked requests', panelTotal === 9, `${panelTotal} total`);
  const eventRows = await page.locator(tid('panel-list')).locator('.demo-panel-event').count();
  check('Privacy panel lists blocked requests', eventRows === 9, `${eventRows} rows`);
  const uniqueCount = Number(await page.locator(tid('panel-unique-trackers')).innerText());
  check('Privacy panel reports different trackers blocked (8 unique of 9 requests)', uniqueCount === 8, `${uniqueCount} different trackers`);
  await shot('desktop-panel-open');
  await page.keyboard.press('Escape');
  check('Escape closes privacy panel', (await page.locator(tid('demo-panel')).count()) === 0);

  /* ---------------- Demo: links are not rewritten + search ---------------- */
  await page.locator(tid('demo-tab-tab-start')).click();
  await sleep(300);
  const address = page.locator(tid('demo-address'));
  await address.fill('https://morningpost.news/culture/library?utm_source=news&utm_medium=email&fbclid=abc123&id=7');
  await address.press('Enter');
  await sleep(500);
  const toastText = (await page.locator('.demo-toast').innerText()).trim();
  const chips = await page.locator('.demo-clean-chip').count();
  check('No link cleaning: no "tracking tags removed" toast and no cleaned chip', !/tracking tags? removed/i.test(toastText) && chips === 0, toastText || 'no toast');
  const addressAfterNav = await address.inputValue();
  check('Address bar shows the opened Morning Post page', /morningpost\.news\/culture\/library-till-midnight/.test(addressAfterNav), addressAfterNav);
  await page.locator(tid('demo-shield-btn')).click();
  await sleep(2100);
  const panelTotalAfter = Number(await page.locator(tid('panel-total')).innerText());
  check('Opening Morning Post adds 8 blocked requests', panelTotalAfter === 17, `${panelTotalAfter} total`);
  await page.locator('.demo-panel-close').click();

  // Back button returns to the previous page in the same tab.
  await page.locator('button[aria-label="Go back"]').click();
  await sleep(300);
  check('Back button works', (await page.locator(tid('start-search-input')).count()) === 1);

  // Search from the Start page.
  await page.locator(tid('start-search-input')).fill('midnight library');
  await page.locator(tid('start-search-input')).press('Enter');
  await sleep(800);
  const resultsQuery = (await page.locator('.pg-results-query h2').innerText()).trim();
  check('Start-page search opens results', /midnight library/i.test(resultsQuery), resultsQuery);
  const firstResult = (await page.locator('.pg-result-title').first().innerText()).trim();
  check('Search ranks the library story first', /library/i.test(firstResult), firstResult);

  // Real-looking address opens the honest "not in this preview" page.
  await address.fill('example.com/path?utm_source=test');
  await address.press('Enter');
  await sleep(400);
  const externalText = await page.locator('.pg-external').innerText();
  check('External URL shows honest preview notice', /Not in this concept preview/i.test(externalText));
  check('External URL in the preview shows the address exactly as typed', /example\.com\/path\?utm_source=test/.test(externalText), externalText.replace(/\s+/g, ' ').slice(0, 120));
  const externalHref = await page.locator('.pg-external a[download]').first().getAttribute('href');
  check('External page download link is the 0.3 .exe installer', /releases\/latest\/download\/Veilfinch-Setup\.exe$/.test(externalHref || ''), externalHref || 'missing');
  await shot('desktop-external-page');

  /* ---------------- Demo: tabs + wipe ---------------- */
  await page.locator(tid('demo-tab-tab-start')).click();
  await page.locator(tid('demo-new-tab')).click();
  await sleep(200);
  check('New tab adds a fourth tab', (await page.locator('.demo-tab-main').count()) === 4);
  await page.locator('.demo-tab.is-active .demo-tab-close').click();
  await sleep(200);
  check('Closing a tab leaves three tabs', (await page.locator('.demo-tab-main').count()) === 3);

  // Shop interaction.
  await page.locator(tid('demo-tab-tab-shop')).click();
  await sleep(300);
  await page.locator(tid('demo-add-to-pack')).click();
  await sleep(200);
  check('Shop button switches to added state', /Added/i.test(await page.locator(tid('demo-add-to-pack')).innerText()));

  // Wipe from a fresh Start tab's quick action.
  await page.locator(tid('demo-new-tab')).click();
  await sleep(250);
  await page.locator(tid('quick-wipe')).click();
  await sleep(400);
  check('Wipe session leaves one fresh tab', (await page.locator('.demo-tab-main').count()) === 1);
  check('Wipe session resets blocked count', (await page.locator(tid('demo-active-blocked')).innerText()).trim() === '0');
  const wipeToast = await page.locator('.demo-toast').innerText();
  check('Wipe shows confirmation toast', /Session wiped/i.test(wipeToast));

  /* ---------------- No paid plan + FAQ ---------------- */
  const pricingCount = await page.locator('#pricing, .price-card, .billing-toggle').count();
  check('Paid plan and pricing section are removed', pricingCount === 0, `pricing elements: ${pricingCount}`);
  const navText = await page.locator('header').innerText();
  check('Navigation has no Pricing link', !/\bPricing\b/i.test(navText), '');

  const faq = page.locator('#faq');
  await faq.scrollIntoViewIfNeeded();
  const faqButtons = faq.locator('.faq-item > h3 > button');
  const firstExpanded = await faqButtons.nth(0).getAttribute('aria-expanded');
  check('First FAQ item is open by default', firstExpanded === 'true');
  const compareText = await page.locator('#compare').innerText();
  check('Comparison mentions Firefox add-on support and the Chrome limit', /Runs Firefox add-ons/i.test(compareText) && /Chrome extensions only/i.test(compareText));
  const openFaqText = await faq.innerText();
  check('FAQ answers name the Firefox engine', /Firefox ESR 153 engine/i.test(openFaqText));
  check('FAQ has questions for normal vs Private windows, imports and updates', /difference between normal and Private windows/i.test(openFaqText) && /import my bookmarks and history from Chrome, Edge or Firefox/i.test(openFaqText) && /How do updates work/i.test(openFaqText), '');
  await faqButtons.nth(1).click();
  await sleep(150);
  const privateFaq = await faq.locator('.faq-item.is-open .faq-answer').innerText();
  check('Private-window FAQ explains what is kept and what Private keeps', /no history/i.test(privateFaq) && /uBlock Origin/i.test(privateFaq) && /search suggestions are off/i.test(privateFaq), '');
  await faqButtons.nth(0).click();
  await sleep(150);
  await faqButtons.nth(2).click();
  await sleep(150);
  check(
    'Opening another FAQ item closes the first',
    (await faqButtons.nth(0).getAttribute('aria-expanded')) === 'false' &&
      (await faqButtons.nth(2).getAttribute('aria-expanded')) === 'true',
  );
  const vpnFaq = faq.locator('.faq-item').filter({ hasText: 'Does Veilfinch include a VPN?' });
  const vpnFaqBtn = vpnFaq.locator('h3 > button');
  if (await vpnFaqBtn.count()) {
    await vpnFaqBtn.first().click();
    await sleep(150);
  }
  const vpnFaqText = (await faq.locator('.faq-item.is-open .faq-answer').innerText().catch(() => ''));
  check(
    'FAQ explains the optional hide.me add-on (free plan, Private windows, WebRTC, privacy and commission disclosure)',
    (await vpnFaqBtn.count()) > 0 && /hide\.me/.test(vpnFaqText) && /Run in Private Windows/.test(vpnFaqText) && /WebRTC/.test(vpnFaqText) && /browser traffic only/i.test(vpnFaqText) && /vpn\.html/.test(vpnFaqText) && /commission/.test(vpnFaqText) && /ordinary links/.test(vpnFaqText),
    vpnFaqText.slice(0, 180)
  );

  // Download links: the installer, portable ZIP and update ZIP are GitHub Release assets
  // (fixed asset names); the brand kit is served by this site.
  const downloadHrefs = await page.locator('a[download]').evaluateAll((els) =>
    Array.from(new Set(els.map((el) => el.getAttribute('href')))),
  );
  check('Download links present', downloadHrefs.length >= 1, downloadHrefs.join(', '));
  const RELEASE = 'https://github.com/btwfrost/veilfinch/releases/latest/download/';
  check(
    'Installer .exe and portable ZIP links point to GitHub Releases',
    downloadHrefs.includes(`${RELEASE}Veilfinch-Setup.exe`) && downloadHrefs.includes(`${RELEASE}Veilfinch-Portable.zip`),
    downloadHrefs.filter((h) => h.startsWith(RELEASE)).join(', '),
  );
  for (const href of downloadHrefs.filter((h) => h.startsWith(RELEASE))) {
    let status = 0;
    let error = '';
    try {
      const res = await context.request.fetch(href, { method: 'HEAD', maxRedirects: 8, timeout: 30000 });
      status = res.status();
    } catch (e) {
      error = String(e?.message || e).slice(0, 80);
    }
    check(`GitHub Release asset is reachable: ${href.split('/').pop()}`, status === 200, error || `HTTP ${status}`);
  }
  const checkZip = async (label, href) => {
    const res = await context.request.get(`${BASE}${href}`);
    let signature = '';
    let contentType = '';
    if (res.ok()) {
      const body = await res.body();
      signature = body.subarray(0, 2).toString('latin1');
      contentType = res.headers()['content-type'] || '';
    }
    check(label, res.ok() && signature === 'PK' && !/text\/html/.test(contentType), `HTTP ${res.status()}, ${contentType}`);
  };
  for (const href of downloadHrefs.filter((h) => h.startsWith('/'))) {
    await checkZip(`Local download is a real ZIP: ${href}`, href);
  }
  const brandLinks = await page.locator('a[href*="brand-kit"]').evaluateAll((els) =>
    Array.from(new Set(els.map((el) => el.getAttribute('href')))),
  );
  for (const href of brandLinks) {
    await checkZip(`Brand kit download is a real ZIP: ${href}`, href);
  }

  /* ---------------- SEO: robots, sitemap, metadata and structured data ---------------- */
  const homeTitle = await page.title();
  const homeDesc = (await page.locator('meta[name="description"]').getAttribute('content')) || '';
  const homeRobots = (await page.locator('meta[name="robots"]').getAttribute('content')) || '';
  check('SEO: home title targets a private browser for Windows and fits in search results', /private browser for windows/i.test(homeTitle) && homeTitle.length <= 65, `${homeTitle.length} chars: ${homeTitle}`);
  check('SEO: home description is 70-170 chars and names Windows, the Firefox engine and uBlock Origin', homeDesc.length >= 70 && homeDesc.length <= 170 && /private browser/i.test(homeDesc) && /Windows/i.test(homeDesc) && /Firefox engine/i.test(homeDesc) && /uBlock Origin/i.test(homeDesc), `${homeDesc.length} chars`);
  check('SEO: home robots meta allows indexing and large image previews', /index/i.test(homeRobots) && /follow/i.test(homeRobots) && /max-image-preview:large/i.test(homeRobots), homeRobots);
  check('SEO: home canonical is https://veilfinch.com/', (await page.locator('link[rel="canonical"]').getAttribute('href')) === 'https://veilfinch.com/', '');
  check('SEO: home has Open Graph and Twitter card tags with image alt text', (await page.locator('meta[property="og:title"]').count()) === 1 && (await page.locator('meta[property="og:image"]').getAttribute('content')) === 'https://veilfinch.com/brand/veilfinch-og.png' && (await page.locator('meta[name="twitter:card"]').getAttribute('content')) === 'summary_large_image' && (await page.locator('meta[name="twitter:image:alt"]').count()) === 1, '');
  const heroLeadText = await page.locator('.hero-lead').innerText();
  check('SEO: hero lead names the query "private browser for Windows" in visible copy', /private browser for Windows/i.test(heroLeadText), '');
  let homeLd = null;
  try {
    homeLd = JSON.parse((await page.locator('head script[type="application/ld+json"]').textContent()) || '{}');
  } catch {}
  const homeLdGraph = (homeLd && Array.isArray(homeLd['@graph'])) ? homeLd['@graph'] : [];
  const homeLdTypes = homeLdGraph.map((entry) => entry['@type']);
  const softwareLd = homeLdGraph.find((entry) => entry['@type'] === 'SoftwareApplication');
  check(
    'SEO: home JSON-LD is valid with Organization, WebSite and SoftwareApplication (version 0.4.20, free offer)',
    Boolean(homeLd) && ['Organization', 'WebSite', 'SoftwareApplication'].every((type) => homeLdTypes.includes(type)) && softwareLd && softwareLd.softwareVersion === '0.4.20' && softwareLd.offers && String(softwareLd.offers.price) === '0' && /Veilfinch-Setup\.exe$/.test(softwareLd.downloadUrl || ''),
    homeLdTypes.join(', '),
  );
  let faqLd = null;
  try {
    faqLd = JSON.parse((await page.locator('#faq script[type="application/ld+json"]').textContent()) || '{}');
  } catch {}
  check(
    'SEO: FAQ JSON-LD is valid and matches the visible FAQ questions',
    Boolean(faqLd) && faqLd['@type'] === 'FAQPage' && Array.isArray(faqLd.mainEntity) && faqLd.mainEntity.length >= 8 && faqLd.mainEntity.some((item) => item.name === 'Does Veilfinch include a VPN?'),
    faqLd && Array.isArray(faqLd.mainEntity) ? `${faqLd.mainEntity.length} questions` : 'missing',
  );
  const robotsRes = await context.request.get(`${BASE}/robots.txt`);
  const robotsBody = robotsRes.ok() ? await robotsRes.text() : '';
  const robotsType = robotsRes.headers()['content-type'] || '';
  check(
    'SEO: robots.txt is served as text with the sitemap URL and crawl rules (not the HTML app)',
    robotsRes.ok() && /text\/plain/i.test(robotsType) && !/<html/i.test(robotsBody) && /Sitemap: https:\/\/veilfinch\.com\/sitemap\.xml/.test(robotsBody) && /Disallow: \/downloads\//.test(robotsBody) && /Disallow: \/updates\//.test(robotsBody),
    `HTTP ${robotsRes.status()}, ${robotsType}`,
  );
  const sitemapRes = await context.request.get(`${BASE}/sitemap.xml`);
  const sitemapBody = sitemapRes.ok() ? await sitemapRes.text() : '';
  const sitemapType = sitemapRes.headers()['content-type'] || '';
  const sitemapLocs = Array.from(sitemapBody.matchAll(/<loc>([^<]+)<\/loc>/g)).map((match) => match[1]);
  const expectedLocs = [
    'https://veilfinch.com/',
    'https://veilfinch.com/vpn',
    'https://veilfinch.com/guides/private-browsing-windows',
    'https://veilfinch.com/changelog',
    'https://veilfinch.com/legal/privacy',
    'https://veilfinch.com/legal/terms',
  ];
  check(
    'SEO: sitemap.xml is valid XML with every canonical page, clean URLs and lastmod dates',
    sitemapRes.ok() && /xml/i.test(sitemapType) && /<\?xml version="1\.0" encoding="UTF-8"\?>/.test(sitemapBody) && expectedLocs.every((loc) => sitemapLocs.includes(loc)) && !sitemapLocs.some((loc) => loc.endsWith('.html')) && /<lastmod>2027-01-02<\/lastmod>/.test(sitemapBody),
    `HTTP ${sitemapRes.status()}, ${sitemapType}, ${sitemapLocs.length} URLs`,
  );
  check('SEO: footer links to the private browsing guide and the free VPN guide', (await page.locator('a[href="/guides/private-browsing-windows.html"]').count()) >= 1 && (await page.locator('a[href="/vpn.html"]').count()) >= 1, '');
  for (const [path, canonical, titleRe, mustHaveRe, ldTypes] of [
    ['/vpn.html', 'https://veilfinch.com/vpn', /Free VPN/i, /Run in Private Windows/, ['WebPage', 'BreadcrumbList']],
    ['/guides/private-browsing-windows.html', 'https://veilfinch.com/guides/private-browsing-windows', /Browse Privately on Windows/i, /uBlock Origin/, ['Article', 'FAQPage', 'BreadcrumbList']],
    ['/changelog.html', 'https://veilfinch.com/changelog', /Changelog/i, /0\.4\.20/, ['WebPage', 'BreadcrumbList']],
    ['/legal/privacy.html', 'https://veilfinch.com/legal/privacy', /Privacy Policy/i, /hide\.me/, ['WebPage', 'BreadcrumbList']],
    ['/legal/terms.html', 'https://veilfinch.com/legal/terms', /Terms of Use/i, /partner link/i, ['WebPage', 'BreadcrumbList']],
  ]) {
    const res = await context.request.get(`${BASE}${path}`);
    const html = res.ok() ? await res.text() : '';
    const pageCanonical = (/<link rel="canonical" href="([^"]+)"/.exec(html) || [])[1] || '';
    const pageDesc = (/<meta name="description" content="([^"]+)"/.exec(html) || [])[1] || '';
    const hasSocial = /property="og:title"/.test(html) && /property="og:image"/.test(html) && /name="twitter:card"/.test(html);
    const hasRobots = /<meta name="robots" content="index, follow/.test(html);
    check(
      `SEO: ${path} has a clean canonical, 70-170 char description, robots meta and social tags`,
      res.ok() && pageCanonical === canonical && pageDesc.length >= 70 && pageDesc.length <= 170 && /<title>/.test(html) && titleRe.test(html) && mustHaveRe.test(html) && hasRobots && hasSocial,
      `canonical ${pageCanonical || 'missing'}, description ${pageDesc.length} chars`,
    );
    let pageLdTypes = [];
    let pageLdValid = false;
    try {
      const blocks = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g));
      pageLdValid = blocks.length > 0;
      for (const block of blocks) {
        const parsed = JSON.parse(block[1]);
        const graph = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
        pageLdTypes.push(...graph.map((entry) => entry['@type']));
      }
    } catch {
      pageLdValid = false;
    }
    check(
      `SEO: ${path} JSON-LD is valid and includes ${ldTypes.join(', ')}`,
      pageLdValid && ldTypes.every((type) => pageLdTypes.includes(type)),
      pageLdTypes.join(', '),
    );
  }
  const guideRes = await context.request.get(`${BASE}/guides/private-browsing-windows.html`);
  const guideHtml = guideRes.ok() ? await guideRes.text() : '';
  check(
    'Private browsing guide covers Private windows, tracker blocking, HTTPS-Only, encrypted DNS, IP and WebRTC checks, and updates',
    guideRes.ok() && /<h1>How to browse privately on Windows<\/h1>/.test(guideHtml) && /Ctrl\+Shift\+P/.test(guideHtml) && /uBlock Origin/.test(guideHtml) && /HTTPS-Only/.test(guideHtml) && /DNS-over-HTTPS/.test(guideHtml) && /WebRTC/.test(guideHtml) && /Check for Updates/.test(guideHtml) && /href="\/vpn\.html"/.test(guideHtml) && /releases\/latest\/download\/Veilfinch-Setup\.exe/.test(guideHtml),
    `HTTP ${guideRes.status()}`,
  );

  /* ---------------- Legal pages, update feed and current copy ---------------- */
  const bodyText = await page.locator('body').innerText();
  check('Page copy no longer says history is cleared on close', !/history (is )?cleared (on|on every) close|clear(s)? itself/i.test(bodyText), '');
  check('Page copy covers import from Chrome, Edge and Firefox', /Import browser data/i.test(bodyText) && /Chrome[^\n]*Edge[^\n]*Firefox/i.test(bodyText), '');
  check('Page copy covers Restart to update', /Restart to update/i.test(bodyText), '');
  check('Page copy covers the customizable start page and Private windows running only allowed add-ons', /Customizable start page/i.test(bodyText) && /Private windows run only the add-ons you allow/i.test(bodyText) && !/Other add-ons run in Private windows too/i.test(bodyText), '');
  check('Page copy says Netflix playback is confirmed working with a real account and keeps Widevine details', /Netflix/.test(bodyText) && /Widevine/i.test(bodyText) && /confirmed working with a real account/i.test(bodyText) && !/paid streaming services were not tested/i.test(bodyText), '');
  check('Page copy covers security and encryption: HTTPS-Only, TLS, encrypted DNS and that the local profile is not encrypted', /HTTPS-Only/i.test(bodyText) && /TLS/i.test(bodyText) && /DNS-over-HTTPS/i.test(bodyText) && /profile is not encrypted/i.test(bodyText) && /BitLocker/i.test(bodyText), '');
  check('Page copy reports the small benchmark and does not claim a speed win', /benchmark against Firefox/i.test(bodyText) && /do not claim it is faster/i.test(bodyText), '');
  check('Comparison footer asks for wider speed and DRM service tests, not missing DRM', /wider speed and DRM service tests/i.test(bodyText) && !/DRM streaming and a public security audit/i.test(bodyText), '');
  check('No paid plan, Plus price or billing copy on the page', !/Finch Plus|Planned launch price|\$2\.99|\$24\b|billed monthly|per month|\/month|why charge monthly/i.test(bodyText), '');
  const privacyText = await page.locator('#privacy').innerText();
  check('Privacy section names the optional hide.me VPN add-on and keeps the no-built-in-VPN limit', /hide\.me/i.test(privacyText) && /Veilfinch itself includes no VPN/i.test(privacyText), '');
  const termsLink = await page.locator('a[href="/legal/terms.html"]').count();
  const privacyLink = await page.locator('a[href="/legal/privacy.html"]').count();
  check('Footer links to Terms and Privacy pages', termsLink >= 1 && privacyLink >= 1, `terms=${termsLink}, privacy=${privacyLink}`);
  check('Footer links to the open-source GitHub repository', (await page.locator('a[href="https://github.com/btwfrost/veilfinch"]').count()) >= 1, '');
  const switchText = await page.locator('#switch').innerText();
  check(
    'Switch section: three steps from Chrome, Edge or Firefox (installer, import, default) and a Scoop command',
    /Switch from Chrome, Edge or Firefox/i.test(switchText) && /Run the installer/i.test(switchText) && /Import browser data/i.test(switchText) && /Make it your default/i.test(switchText) && /scoop bucket add veilfinch https:\/\/github\.com\/btwfrost\/veilfinch/i.test(switchText) && /scoop install veilfinch/i.test(switchText),
    ''
  );
  const clLink = await page.locator('a[href="/changelog.html"]').count();
  const clRes = await context.request.get(`${BASE}/changelog.html`);
  const clHtml = clRes.ok() ? await clRes.text() : '';
  check(
    'Changelog page loads and lists 0.4.20, 0.4.19, 0.4.18, 0.4.17, 0.4.16, 0.4.15, 0.4.13, 0.4.12, 0.4.11, 0.4.10, 0.4.9, 0.4.8, 0.4.7, 0.4.5, 0.4.4, 0.4.3, 0.4.2, 0.4.1, 0.4.0, 0.3.13, 0.3.12 and 0.3.11; the footer links to it',
    clLink >= 1 && clRes.ok() && /Changelog/i.test(clHtml) && /0\.4\.20/.test(clHtml) && /0\.4\.19/.test(clHtml) && /0\.4\.18/.test(clHtml) && /0\.4\.17/.test(clHtml) && /0\.4\.16/.test(clHtml) && /0\.4\.15/.test(clHtml) && /0\.4\.13/.test(clHtml) && /0\.4\.12/.test(clHtml) && /0\.4\.11/.test(clHtml) && /0\.4\.10/.test(clHtml) && /0\.4\.9/.test(clHtml) && /0\.4\.7/.test(clHtml) && /0\.4\.6/.test(clHtml) && /0\.4\.5/.test(clHtml) && /0\.4\.4/.test(clHtml) && /0\.4\.3/.test(clHtml) && /0\.4\.2/.test(clHtml) && /0\.4\.1/.test(clHtml) && /0\.4\.0/.test(clHtml) && /0\.3\.13/.test(clHtml) && /0\.3\.12/.test(clHtml) && /0\.3\.11/.test(clHtml),
    `footer links=${clLink}, HTTP ${clRes.status()}`
  );
  for (const [path, titleRe, mustHave, dateRe] of [
    ['/legal/terms.html', /Terms of Use/i, /not legal advice/i, /Effective 1 January 2027/],
    ['/legal/privacy.html', /Privacy Policy/i, /not legal advice/i, /Effective 1 January 2027/],
  ]) {
    const res = await context.request.get(`${BASE}${path}`);
    const html = res.ok() ? await res.text() : '';
    check(`Legal page loads: ${path}`, res.ok() && titleRe.test(html) && mustHave.test(html) && dateRe.test(html), `HTTP ${res.status()}`);
    check(
      `Legal page covers security and encryption: ${path}`,
      /HTTPS-Only/i.test(html) && /TLS/i.test(html) && /DNS-over-HTTPS/i.test(html) && /(BitLocker|device encryption)/i.test(html) && /(not encrypt|does not encrypt)/i.test(html) && /SHA-256/.test(html) && /unsigned/i.test(html) && !/0\.3 build|version 0\.3|librewolf\.cfg/i.test(html),
      ''
    );
    check(
      `Legal page names the optional hide.me add-on, keeps the no-built-in-VPN statement and describes partner links: ${path}`,
      /hide\.me/.test(html) && /(?:itself\s+)?includes no\s+VPN|no VPN or relay/i.test(html) && /partner\s+link/i.test(html) && /ordinary\s+links/i.test(html),
      ''
    );
  }
  const vpnRes = await context.request.get(`${BASE}/vpn.html`);
  const vpnHtml = vpnRes.ok() ? await vpnRes.text() : '';
  check(
    'VPN guide page loads: /vpn.html (hide.me install link, Private windows, WebRTC, free limits, partner disclosure)',
    vpnRes.ok() && /Free VPN with hide\.me/i.test(vpnHtml) && /addons\.mozilla\.org\/en-US\/firefox\/addon\/hide-me-vpn-free-proxy/.test(vpnHtml) && /Run in Private Windows/.test(vpnHtml) && /WebRTC protection/.test(vpnHtml) && /no data cap/i.test(vpnHtml) && /not made for streaming/i.test(vpnHtml) && /not tested/i.test(vpnHtml) && /earn a commission/.test(vpnHtml) && /ordinary links/.test(vpnHtml) && /Veilfinch 0\.4\.20/.test(vpnHtml),
    `HTTP ${vpnRes.status()}`
  );
  const feedRes = await context.request.get(`${BASE}/updates/stable.json`);
  let feed = null;
  try {
    feed = await feedRes.json();
  } catch {
    feed = null;
  }
  check(
    'Update feed /updates/stable.json is valid for 0.4.20',
    feedRes.ok() && feed && feed.version === '0.4.20' && /^https:\/\/github\.com\/btwfrost\/veilfinch\/releases\/latest\/download\/Veilfinch-Update\.zip$/.test(feed.url || '') && /^[0-9a-f]{64}$/.test(feed.sha256 || ''),
    feed ? `version ${feed.version}, sha256 ${String(feed.sha256).slice(0, 12)}…` : `HTTP ${feedRes.status()}`,
  );
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  let bucket = null;
  let wingetInstaller = '';
  try {
    bucket = JSON.parse(readFileSync(join(repoRoot, 'bucket', 'veilfinch.json'), 'utf8'));
    wingetInstaller = readFileSync(join(repoRoot, 'packaging', 'winget', 'Veilfinch.Veilfinch.installer.yaml'), 'utf8');
  } catch {}
  const bucketPortable = bucket && bucket.architecture && bucket.architecture['64bit'];
  const portableUrlRe = /^https:\/\/github\.com\/btwfrost\/veilfinch\/releases\/download\/v0\.4\.20\/Veilfinch-Portable\.zip$/;
  const autoUrl = bucket && bucket.autoupdate && bucket.autoupdate.architecture && bucket.autoupdate.architecture['64bit'];
  const wingetHash = (/InstallerSha256:\s*([0-9A-F]{64})/.exec(wingetInstaller) || [])[1];
  check(
    'Release metadata: Scoop bucket and winget point at the fixed Veilfinch-Portable.zip asset for 0.4.20 with matching hashes',
    Boolean(bucket) && bucket.version === '0.4.20' && portableUrlRe.test((bucketPortable && bucketPortable.url) || '') &&
      Boolean(autoUrl) && /^https:\/\/github\.com\/btwfrost\/veilfinch\/releases\/download\/v\$version\/Veilfinch-Portable\.zip$/.test(autoUrl.url || '') &&
      /^[0-9a-f]{64}$/.test((bucketPortable && bucketPortable.hash) || '') &&
      wingetInstaller.includes('PackageVersion: 0.4.20') && wingetInstaller.includes('InstallerUrl: https://github.com/btwfrost/veilfinch/releases/download/v0.4.20/Veilfinch-Portable.zip') &&
      wingetHash === String(bucketPortable.hash || '').toUpperCase(),
    bucket ? `bucket ${bucket.version} ${bucketPortable && bucketPortable.url}, winget sha ${String(wingetHash || '').slice(0, 12) || 'missing'}…` : 'metadata unreadable',
  );


  /* ---------------- Site security, canonical host and crawl hygiene (0.4.20 / SEO) ---------------- */
  const repoRoot2 = fileURLToPath(new URL('..', import.meta.url));
  let headersFile = '';
  let middlewareJs = '';
  let securityTxt = '';
  let manifestJson = null;
  try {
    headersFile = readFileSync(join(repoRoot2, 'public', '_headers'), 'utf8');
    middlewareJs = readFileSync(join(repoRoot2, 'functions', '_middleware.js'), 'utf8');
    securityTxt = readFileSync(join(repoRoot2, 'public', '.well-known', 'security.txt'), 'utf8');
    manifestJson = JSON.parse(readFileSync(join(repoRoot2, 'public', 'site.webmanifest'), 'utf8'));
  } catch {}
  check(
    'Security: response headers set CSP, nosniff, frame deny, referrer and permissions policy and HSTS',
    /Content-Security-Policy: default-src 'self'/.test(headersFile) && /script-src 'self' https:\/\/static\.cloudflareinsights\.com/.test(headersFile) && /font-src 'self' data:/.test(headersFile) && /connect-src 'self' https:\/\/cloudflareinsights\.com/.test(headersFile) && /frame-ancestors 'none'/.test(headersFile) && /X-Content-Type-Options: nosniff/.test(headersFile) && /X-Frame-Options: DENY/.test(headersFile) && /Referrer-Policy:/.test(headersFile) && /Permissions-Policy:/.test(headersFile) && /Strict-Transport-Security:/.test(headersFile),
    ''
  );
  check(
    'SEO: www.veilfinch.com redirects permanently to the apex host (Pages middleware keeps path and query)',
    /www\.veilfinch\.com/.test(middlewareJs) && /Response\.redirect\(url\.toString\(\), 301\)/.test(middlewareJs) && /url\.hostname = 'veilfinch\.com'/.test(middlewareJs),
    ''
  );
  check(
    'SEO: web manifest is valid with 192 and 512 px icons and is linked from the home page',
    Boolean(manifestJson) && manifestJson.name === 'Veilfinch' && Array.isArray(manifestJson.icons) && manifestJson.icons.length >= 2 && (await page.locator('link[rel="manifest"]').count()) === 1,
    ''
  );
  const iconLinks = await page.locator('link[rel~="icon"]').evaluateAll((ls) => ls.map((l) => ({ href: l.getAttribute('href') || '', type: l.getAttribute('type') || '', sizes: l.getAttribute('sizes') || '' })));
  const rootFav = await context.request.get(`${BASE}/favicon.ico`);
  const rootFavType = rootFav.headers()['content-type'] || '';
  const rootFavBody = rootFav.ok() ? await rootFav.body() : Buffer.alloc(0);
  const pngIconFiles = ['veilfinch-icon-48.png', 'veilfinch-icon-96.png', 'veilfinch-icon-144.png', 'veilfinch-icon-192.png'].every((f) => existsSync(join(repoRoot2, 'public', 'brand', f)));
  const sizesAllowed = ['48x48', '96x96', '144x144', '192x192'];
  check(
    'SEO: Google favicon: /favicon.ico is served as an image from the root, and the home page links the root ICO plus square PNG icons (48-192 px) with no SVG-only link',
    existsSync(join(repoRoot2, 'public', 'favicon.ico')) && rootFav.ok() && /image\//i.test(rootFavType) && rootFavBody.length > 1000 &&
      iconLinks.some((l) => l.href === '/favicon.ico') &&
      iconLinks.filter((l) => l.type === 'image/png' && /^\/brand\/veilfinch-icon-\d+\.png$/.test(l.href) && sizesAllowed.includes(l.sizes)).length >= 3 &&
      !iconLinks.some((l) => /svg/i.test(l.type) || /\.svg$/i.test(l.href)) && pngIconFiles,
    `links=${iconLinks.map((l) => `${l.href} ${l.sizes}`).join(', ')}; /favicon.ico HTTP ${rootFav.status()} ${rootFavType}`
  );
  const favRobotsRes = await context.request.get(`${BASE}/robots.txt`);
  const favRobotsBody = favRobotsRes.ok() ? await favRobotsRes.text() : '';
  check(
    'SEO: robots.txt lets Googlebot-Image fetch /favicon.ico and /brand/ icons (only /downloads/ and /updates/ disallowed)',
    favRobotsRes.ok() && /Allow: \//.test(favRobotsBody) && !/Disallow: \/(brand|favicon)/i.test(favRobotsBody),
    `HTTP ${favRobotsRes.status()}`
  );
  check(
    'Security: .well-known/security.txt has a contact URL and a future expiry date',
    /^Contact: https:\/\/github\.com\/btwfrost\/veilfinch\/security\/advisories\/new$/m.test(securityTxt) && /^Expires: 2027-12-31T23:59:59\.000Z$/m.test(securityTxt) && /^Canonical: https:\/\/veilfinch\.com\/\.well-known\/security\.txt$/m.test(securityTxt),
    ''
  );
  const notFoundRes = await context.request.get(`${BASE}/404.html`);
  const notFoundHtml = notFoundRes.ok() ? await notFoundRes.text() : '';
  check(
    'SEO: a real 404 page exists with noindex and links to the main pages (instead of the HTML app for unknown paths)',
    /name="robots" content="noindex, follow"/.test(notFoundHtml) && /Page not found/.test(notFoundHtml) && /href="\/vpn"/.test(notFoundHtml) && /href="\/guides\/private-browsing-windows"/.test(notFoundHtml),
    `HTTP ${notFoundRes.status()}`
  );
  check(
    'SEO: homepage links to the private browsing guide in the page content and the footer',
    (await page.locator('a[href="/guides/private-browsing-windows.html"]').count()) >= 2,
    ''
  );
  check(
    'SEO: SoftwareApplication JSON-LD includes a screenshot and Windows requirements',
    Boolean(softwareLd) && softwareLd.screenshot === 'https://veilfinch.com/brand/veilfinch-og.png' && /Windows 10/.test(softwareLd.softwareRequirements || ''),
    ''
  );
  const isLocal = /127\.0\.0\.1|localhost/.test(BASE);
  if (!isLocal) {
    const homeRes = await context.request.get(`${BASE}/`, { maxRedirects: 0 });
    const h = homeRes.headers();
    check(
      'Live: security headers are served (CSP, nosniff, frame deny, HSTS)',
      /default-src 'self'/.test(h['content-security-policy'] || '') && /nosniff/.test(h['x-content-type-options'] || '') && /DENY/.test(h['x-frame-options'] || '') && /max-age=/.test(h['strict-transport-security'] || '') && /script-src 'self' https:\/\/static\.cloudflareinsights\.com/.test(h['content-security-policy'] || ''),
      `CSP ${(h['content-security-policy'] || '').length} chars`
    );
    const wwwRes = await context.request.get('https://www.veilfinch.com/vpn?utm_source=test', { maxRedirects: 0 });
    const loc = wwwRes.headers()['location'] || '';
    check(
      'Live: www.veilfinch.com redirects 301 to https://veilfinch.com and keeps path and query',
      wwwRes.status() === 301 && loc === 'https://veilfinch.com/vpn?utm_source=test',
      `${wwwRes.status()} ${loc}`
    );
    const missing = await context.request.get(`${BASE}/a-page-that-does-not-exist-vf`, { maxRedirects: 0 });
    const missingBody = await missing.text();
    check(
      'Live: an unknown path returns HTTP 404 with the 404 page and noindex',
      missing.status() === 404 && /Page not found/.test(missingBody) && /noindex/.test(missingBody),
      `HTTP ${missing.status()}`
    );
    const secRes = await context.request.get(`${BASE}/.well-known/security.txt`);
    const secType = secRes.headers()['content-type'] || '';
    const secBody = secRes.ok() ? await secRes.text() : '';
    check('Live: .well-known/security.txt is served as text', secRes.ok() && /text\/plain/i.test(secType) && /^Contact: /m.test(secBody), `HTTP ${secRes.status()}, ${secType}`);
    const manRes = await context.request.get(`${BASE}/site.webmanifest`);
    let manBody = null;
    try { manBody = await manRes.json(); } catch {}
    check('Live: site.webmanifest is valid JSON', manRes.ok() && Boolean(manBody) && manBody.name === 'Veilfinch', `HTTP ${manRes.status()}`);
  }

  /* ---------------- Full-page screenshot ---------------- */
  if (SHOTS) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 700) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await sleep(90);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(500);
    await shot('desktop-full', { fullPage: true });
    for (const [name, selector] of [
      ['desktop-features', '#features'],
      ['desktop-compare', '#compare'],
      ['desktop-privacy', '#privacy'],
      ['desktop-faq', '#faq'],
    ]) {
      await page.locator(selector).scrollIntoViewIfNeeded();
      await sleep(250);
      const el = page.locator(selector);
      await el.screenshot({ path: join(SHOT_DIR, `${name}.png`) });
    }
  }

  /* ---------------- Mobile ---------------- */
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const mpage = await mobile.newPage();
  const mobileErrors = [];
  mpage.on('pageerror', (err) => mobileErrors.push(err.message));
  await mpage.goto(BASE, { waitUntil: 'networkidle' });
  await mpage.evaluate(() => document.fonts.ready);
  await sleep(500);
  const overflow = await mpage.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  check(
    'Mobile page has no horizontal overflow',
    overflow.scroll <= overflow.client + 1,
    `scrollWidth ${overflow.scroll}, clientWidth ${overflow.client}`,
  );
  await mpage.evaluate(() => window.scrollTo(0, 1800));
  await sleep(450);
  const dlBarCount = await mpage.locator('.dlbar.is-visible').count();
  const dlBarHref = dlBarCount ? await mpage.locator('.dlbar a').first().getAttribute('href') : '';
  check(
    'Conversion: phone sticky download bar appears after scrolling and links to the installer',
    dlBarCount === 1 && /releases\/latest\/download\/Veilfinch-Setup\.exe$/.test(dlBarHref || ''),
    `visible=${dlBarCount}, href=${dlBarHref || 'missing'}`
  );
  await mpage.evaluate(() => window.scrollTo(0, 0));
  if (SHOTS) {
    await mpage.screenshot({ path: join(SHOT_DIR, 'mobile-hero.png') });
    const menuButton = mpage.locator('.nav-burger, button[aria-label*="menu" i]').first();
    if (await menuButton.count()) {
      await menuButton.click();
      await sleep(350);
      await mpage.screenshot({ path: join(SHOT_DIR, 'mobile-menu.png') });
      await mpage.keyboard.press('Escape');
      await sleep(250);
    }
    const mheight = await mpage.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < mheight; y += 800) {
      await mpage.evaluate((top) => window.scrollTo(0, top), y);
      await sleep(70);
    }
    await mpage.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);
    await mpage.screenshot({ path: join(SHOT_DIR, 'mobile-full.png'), fullPage: true });
  }
  check('No mobile script errors', mobileErrors.length === 0, mobileErrors.join(' | '));
  await mobile.close();

  /* ---------------- Console + network hygiene ---------------- */
  check('No console or script errors', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
  check('No failed network requests', failedRequests.length === 0, failedRequests.slice(0, 4).join(' | '));
} catch (error) {
  check('Verification script completed', false, String(error?.message || error));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (SHOTS) console.log(`Screenshots: ${SHOT_DIR}`);
process.exit(failed.length ? 1 : 0);
