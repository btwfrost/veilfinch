import { chromium } from 'playwright-core';
import * as fontkit from 'fontkit';
import pngToIco from 'png-to-ico';
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const ROOT = resolve('.');
const BRAND = join(ROOT, 'public/brand');
mkdirSync(BRAND, { recursive: true });

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chromium browser found for brand rendering.');

const INK = '#0c1712';
const CREAM = '#f5f1e6';
const LIME = '#d7f36a';

/* ------------------------------------------------------------------ */
/* Vector wordmark, outlined from Bricolage Grotesque (SIL OFL 1.1).   */
/* ------------------------------------------------------------------ */

const font = fontkit.openSync(
  join(ROOT, 'node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2'),
);
const run = font.layout('veilfinch');

function buildWordmark(fill, { tracking = -18 } = {}) {
  let pen = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const parts = [];
  for (let i = 0; i < run.glyphs.length; i++) {
    const glyph = run.glyphs[i];
    const pos = run.positions[i];
    const gx = pen + pos.xOffset;
    const gy = pos.yOffset;
    const b = glyph.bbox;
    if (b.maxX > b.minX && b.maxY > b.minY) {
      minX = Math.min(minX, gx + b.minX);
      maxX = Math.max(maxX, gx + b.maxX);
      minY = Math.min(minY, gy + b.minY);
      maxY = Math.max(maxY, gy + b.maxY);
      parts.push(`<path transform="translate(${gx.toFixed(1)} ${gy.toFixed(1)})" d="${glyph.path.toSVG()}"/>`);
    }
    pen += pos.xAdvance + tracking;
  }
  const width = Math.ceil(maxX - minX);
  const height = Math.ceil(maxY - minY);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="veilfinch"><title>veilfinch</title><g fill="${fill}" transform="translate(${(-minX).toFixed(1)} ${maxY.toFixed(1)}) scale(1 -1)">${parts.join('')}</g></svg>`;
  return { svg, width, height };
}

const wordInk = buildWordmark(INK);
const wordCream = buildWordmark(CREAM);
writeFileSync(join(BRAND, 'veilfinch-wordmark.svg'), wordInk.svg);
writeFileSync(join(BRAND, 'veilfinch-wordmark-cream.svg'), wordCream.svg);

const markSvg = readFileSync(join(BRAND, 'veilfinch-mark.svg'), 'utf8');

// Paths and bounds recomputed so lockups align to the wordmark's ink box.
const wordMeta = (() => {
  let pen = 0;
  let minX = Infinity;
  let maxY = -Infinity;
  const paths = [];
  for (let i = 0; i < run.glyphs.length; i++) {
    const glyph = run.glyphs[i];
    const pos = run.positions[i];
    const gx = pen + pos.xOffset;
    const gy = pos.yOffset;
    const b = glyph.bbox;
    if (b.maxX > b.minX) {
      minX = Math.min(minX, gx + b.minX);
      maxY = Math.max(maxY, gy + b.maxY);
      paths.push(`<path transform="translate(${gx.toFixed(1)} ${gy.toFixed(1)})" d="${glyph.path.toSVG()}"/>`);
    }
    pen += pos.xAdvance - 18;
  }
  return { minX, maxY, paths: paths.join('') };
})();
const { minX: wordInkMinX, maxY: wordInkMaxY, paths: wordInkPaths } = wordMeta;

function lockup(fill, outName) {
  const scale = 0.88;
  const markSize = 128;
  const gap = 30;
  const wmW = wordInk.width * scale;
  const wmH = wordInk.height * scale;
  const width = markSize + gap + wmW;
  const x = markSize + gap;
  const y = (128 - wmH) / 2 + 1;
  const inner = markSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(width)} 128" role="img" aria-label="Veilfinch"><title>Veilfinch</title><svg x="0" y="0" width="128" height="128" viewBox="0 0 256 256">${inner.replace(/<title[\s\S]*?<\/desc>/, '')}</svg><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale})"><g fill="${fill}" transform="translate(${(-wordInkMinX).toFixed(1)} ${wordInkMaxY.toFixed(1)}) scale(1 -1)">${wordInkPaths}</g></g></svg>`;
  writeFileSync(join(BRAND, outName), svg);
  return svg;
}
lockup(INK, 'veilfinch-logo-primary.svg');
lockup(CREAM, 'veilfinch-logo-light.svg');

const cleanMark = (svg) =>
  svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title[\s\S]*?<\/desc>/, '');

const browser = await chromium.launch({ executablePath, headless: true });

/* ------------------------------------------------------------------ */
/* PNG icons + favicon.ico                                             */
/* ------------------------------------------------------------------ */

async function renderMarkPng(size, outPath) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;padding:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markSvg}`,
  );
  const buffer = await page.screenshot({ omitBackground: true, type: 'png' });
  writeFileSync(outPath, buffer);
  await page.close();
  return buffer;
}

const icoBuffers = [];
for (const size of [16, 24, 32, 48, 64, 128, 192, 256, 512]) {
  const out = join(BRAND, `veilfinch-icon-${size}.png`);
  const buf = await renderMarkPng(size, out);
  if ([16, 24, 32, 48, 64, 128, 256].includes(size)) icoBuffers.push(buf);
}
const ico = await pngToIco(icoBuffers);
writeFileSync(join(BRAND, 'favicon.ico'), ico);
// Apple touch icon on a solid background looks best on iOS.
await sharp(join(BRAND, 'veilfinch-icon-192.png')).flatten({ background: '#0c1712' }).png().toFile(join(BRAND, 'veilfinch-touch-icon.png'));

/* ------------------------------------------------------------------ */
/* Font data URLs for rendered brand art                               */
/* ------------------------------------------------------------------ */

const toDataUrl = (path) => `data:font/woff2;base64,${readFileSync(join(ROOT, path)).toString('base64')}`;
const fontsCss = `
  @font-face { font-family:'Bricolage'; src:url(${toDataUrl('node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2')}) format('woff2'); font-weight:200 800; font-style:normal; }
  @font-face { font-family:'Manrope'; src:url(${toDataUrl('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')}) format('woff2'); font-weight:200 800; font-style:normal; }
  @font-face { font-family:'Instrument Serif'; src:url(${toDataUrl('node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2')}) format('woff2'); font-weight:400; font-style:italic; }
  @font-face { font-family:'JetBrains Mono'; src:url(${toDataUrl('node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2')}) format('woff2'); font-weight:100 800; font-style:normal; }
`;

/* ------------------------------------------------------------------ */
/* Open Graph image (1200x630)                                         */
/* ------------------------------------------------------------------ */

const markInner = cleanMark(markSvg);

const ogHtml = `<!doctype html><html><head><style>
${fontsCss}
*{box-sizing:border-box} html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:${INK};color:${CREAM};font-family:'Manrope',sans-serif;position:relative}
.glow{position:absolute;border-radius:50%;filter:blur(10px)}
.g1{width:620px;height:620px;left:-180px;top:-300px;background:radial-gradient(circle,rgba(215,243,106,.14),transparent 68%)}
.g2{width:700px;height:700px;right:-220px;bottom:-380px;background:radial-gradient(circle,rgba(255,176,103,.2),transparent 68%)}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(245,241,230,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(245,241,230,.045) 1px,transparent 1px);background-size:64px 64px;mask-image:linear-gradient(90deg,#000,transparent 70%)}
.wrap{position:relative;height:100%;padding:64px 70px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:18px}.brand svg{width:64px;height:64px}.brand .nm{font-family:'Bricolage';font-weight:700;font-size:38px;letter-spacing:-.045em}
.chip{font-family:'JetBrains Mono';font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:rgba(245,241,230,.7);border:1px solid rgba(245,241,230,.22);padding:10px 16px;border-radius:99px;background:rgba(245,241,230,.04)}
.main{display:flex;align-items:flex-end;justify-content:space-between;gap:44px}
.copy{max-width:640px}
h1{font-family:'Bricolage';font-weight:650;font-size:86px;line-height:.94;letter-spacing:-.055em;margin:0 0 26px}
h1 em{font-family:'Instrument Serif';font-weight:400;color:${LIME};letter-spacing:-.02em}
p{font-size:23px;line-height:1.45;color:rgba(245,241,230,.72);margin:0;max-width:540px}
.url{display:inline-flex;align-items:center;gap:10px;margin-top:28px;font-family:'JetBrains Mono';font-size:17px;color:${LIME};letter-spacing:.02em}
.url i{width:8px;height:8px;border-radius:50%;background:${LIME};display:block}
.window{width:372px;flex:none;border-radius:22px;overflow:hidden;border:1px solid rgba(245,241,230,.16);background:#0a1410;box-shadow:0 36px 80px rgba(0,0,0,.5);transform:rotate(2.2deg);margin-bottom:6px}
.bar{height:44px;background:#101e18;display:flex;align-items:center;padding:0 16px;gap:8px;border-bottom:1px solid rgba(245,241,230,.08)}
.dot{width:9px;height:9px;border-radius:50%;background:rgba(245,241,230,.24)}.tab{margin-left:8px;flex:1;height:28px;border-radius:8px;background:rgba(245,241,230,.08);display:flex;align-items:center;padding:0 10px;gap:8px;font-size:12px;color:rgba(245,241,230,.8)}
.tab b{width:14px;height:14px;border-radius:4px;background:linear-gradient(135deg,${LIME},#9bdcb8);display:block}
.toolbar{height:52px;display:flex;align-items:center;gap:10px;padding:0 14px;border-bottom:1px solid rgba(245,241,230,.08)}
.arrows{display:flex;gap:8px}.arrows i{width:26px;height:26px;border-radius:8px;background:rgba(245,241,230,.07);display:block}
.addr{flex:1;height:32px;border-radius:10px;background:rgba(245,241,230,.07);display:flex;align-items:center;gap:8px;padding:0 10px;font-family:'JetBrains Mono';font-size:11px;color:rgba(245,241,230,.78)}
.addr svg{width:12px;height:12px;color:#9bdcb8}.shield{height:32px;border-radius:10px;background:${LIME};color:${INK};font-weight:800;font-size:13px;display:flex;align-items:center;gap:6px;padding:0 10px}
.shield svg{width:14px;height:14px}
.screen{padding:24px 22px 26px;background:linear-gradient(180deg,#f5f1e6,#eee9dc);color:${INK};min-height:238px}
.eyebrow{font-family:'JetBrains Mono';font-size:10px;text-transform:uppercase;letter-spacing:.14em;color:#4c6b5d;margin-bottom:12px}
.bignum{font-family:'Bricolage';font-weight:650;font-size:76px;line-height:.85;letter-spacing:-.06em;color:${INK}}
.screen p{font-size:15px;color:#42574d;line-height:1.4;margin-top:10px;max-width:240px}
.bars{display:flex;gap:6px;margin-top:20px}.bars i{height:6px;border-radius:99px;background:#d9d2c0;display:block}.bars i:first-child{background:#7fae5a}.bars i:nth-child(2){background:#a6c766}
</style></head><body>
<div class="glow g1"></div><div class="glow g2"></div><div class="grid"></div>
<div class="wrap">
  <div class="top">
    <div class="brand"><svg viewBox="0 0 256 256">${markInner}</svg><span class="nm">veilfinch</span></div>
    <div class="chip">Private browsing for Windows</div>
  </div>
  <div class="main">
    <div class="copy">
      <h1>The web,<br/>without the <em>watchers.</em></h1>
      <p>Tracker blocking, clean links and zero history. A private browser that starts fresh every time.</p>
      <div class="url"><i></i>veilfinch.com</div>
    </div>
    <div class="window">
      <div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><div class="tab"><b></b>Field Notes</div></div>
      <div class="toolbar"><div class="arrows"><i></i><i></i></div><div class="addr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>fieldnotes.press</div><div class="shield"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/></svg>18</div></div>
      <div class="screen">
        <div class="eyebrow">This session</div>
        <div class="bignum">18</div>
        <p>trackers stopped before they loaded. Nothing saved for later.</p>
        <div class="bars"><i style="width:92px"></i><i style="width:54px"></i><i style="width:32px"></i><i style="width:18px"></i></div>
      </div>
    </div>
  </div>
</div>
</body></html>`;

const ogPage = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await ogPage.setContent(ogHtml);
await ogPage.waitForTimeout(300);
await ogPage.screenshot({ path: join(BRAND, 'veilfinch-og.png'), type: 'png' });
await ogPage.close();

/* ------------------------------------------------------------------ */
/* Brand sheet (1600x1080)                                             */
/* ------------------------------------------------------------------ */

const brandSheetHtml = `<!doctype html><html><head><style>
${fontsCss}
*{box-sizing:border-box} html,body{margin:0;width:1600px;height:1080px;overflow:hidden}
body{background:#efeadd;color:${INK};font-family:'Manrope',sans-serif;padding:54px 64px;position:relative}
.sheet{height:100%;display:flex;flex-direction:column;gap:30px}
header{display:flex;justify-content:space-between;align-items:flex-start}
.kicker{font-family:'JetBrains Mono';font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#557064;margin-bottom:12px}
h1{font-family:'Instrument Serif';font-style:italic;font-weight:400;font-size:44px;margin:0;letter-spacing:-.01em}
.meta{font-family:'JetBrains Mono';font-size:12px;line-height:1.8;text-align:right;color:#557064;text-transform:uppercase;letter-spacing:.08em}
.hero{background:${INK};color:${CREAM};border-radius:32px;padding:42px 50px;display:flex;align-items:center;justify-content:space-between;position:relative;overflow:hidden;min-height:280px}
.hero::after{content:'';position:absolute;width:560px;height:560px;right:-160px;top:-300px;border-radius:50%;background:radial-gradient(circle,rgba(215,243,106,.18),transparent 68%)}
.lock{display:flex;align-items:center;gap:34px;position:relative;z-index:1}.lock svg.mark{width:206px;height:206px}
.lock .wm{font-family:'Bricolage';font-weight:700;font-size:124px;letter-spacing:-.065em;line-height:1}
.hero .right{max-width:470px;position:relative;z-index:1}
.hero .tag{font-family:'Instrument Serif';font-style:italic;font-size:37px;line-height:1.12;margin-bottom:16px}
.hero .tag span{color:${LIME}}
.hero .sub{font-size:16px;line-height:1.55;color:rgba(245,241,230,.66);max-width:390px}
.grid{display:grid;grid-template-columns:1.05fr 1.1fr 1fr;gap:22px;flex:1;min-height:0}
.card{background:#f8f4ea;border:1px solid #ddd6c4;border-radius:24px;padding:26px 28px;display:flex;flex-direction:column;min-height:0}
.card h2{font-family:'JetBrains Mono';font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#557064;margin:0 0 18px;font-weight:600}
.colors{display:flex;flex-direction:column;gap:12px;flex:1}
.sw{display:flex;align-items:center;gap:14px;flex:1}
.sw i{width:56px;height:56px;border-radius:16px;display:block;flex:none;border:1px solid rgba(12,23,18,.08)}
.sw b{display:block;font-family:'Bricolage';font-weight:650;font-size:19px;letter-spacing:-.02em}
.sw span{display:block;font-family:'JetBrains Mono';font-size:11px;color:#64796e;margin-top:3px;letter-spacing:.04em}
.type-row{display:flex;align-items:baseline;gap:16px;margin-bottom:16px}
.type-row .big{font-family:'Bricolage';font-weight:650;font-size:62px;letter-spacing:-.055em;line-height:.9}
.type-row .it{font-family:'Instrument Serif';font-style:italic;font-size:54px;line-height:.9}
.type-row .mn{font-family:'Manrope';font-weight:600;font-size:42px;letter-spacing:-.03em;line-height:.9}
.type-note{margin-top:auto;font-size:13px;line-height:1.55;color:#51665a;border-top:1px solid #e0d9c8;padding-top:14px}
.type-note b{font-weight:700;color:${INK}}
.row{display:flex;align-items:center;gap:14px;margin-bottom:14px}
.row .label{font-family:'JetBrains Mono';font-size:10px;color:#6c7e74;width:58px;letter-spacing:.05em;text-transform:uppercase}
.sizes{display:flex;align-items:flex-end;gap:16px;margin-top:4px;margin-bottom:18px}
.sizes svg{display:block;border-radius:24%}
.pill{display:inline-flex;align-items:center;gap:8px;border-radius:99px;padding:9px 14px;font-size:12px;font-weight:700}
.pill.lime{background:${LIME};color:${INK};font-family:'JetBrains Mono';letter-spacing:.02em}
.pill.ghost{border:1px solid #cfc7b4;color:${INK};font-family:'JetBrains Mono';letter-spacing:.02em}
.why{margin-top:auto;font-size:13px;line-height:1.55;color:#51665a;border-top:1px solid #e0d9c8;padding-top:14px}
.why b{color:${INK}}
footer{display:flex;justify-content:space-between;align-items:center;font-family:'JetBrains Mono';font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5e7468}
</style></head><body><div class="sheet">
<header><div><div class="kicker">Brand sheet · v1.0 · December 2026</div><h1>Quiet confidence, built into every pixel.</h1></div><div class="meta">Veilfinch · veilfinch.com<br/>Private browsing for Windows</div></header>
<section class="hero">
  <div class="lock"><svg class="mark" viewBox="0 0 256 256">${markInner}</svg><span class="wm">veilfinch</span></div>
  <div class="right"><div class="tag">Private by default.<br/><span>Quick by nature.</span></div><div class="sub">A finch folded from two veil ribbons: small, alert and hard to pin down. The mark feels warm enough for everyday browsing and precise enough to trust with your privacy.</div></div>
</section>
<div class="grid">
  <section class="card"><h2>01 / Colour</h2>
    <div class="colors">
      <div class="sw"><i style="background:#0c1712"></i><div><b>Night Ink</b><span>#0C1712 · surfaces, text</span></div></div>
      <div class="sw"><i style="background:#f5f1e6"></i><div><b>Warm Paper</b><span>#F5F1E6 · backgrounds, body</span></div></div>
      <div class="sw"><i style="background:#d7f36a"></i><div><b>Lark Lime</b><span>#D7F36A · action, highlights</span></div></div>
      <div class="sw"><i style="background:#ffb067"></i><div><b>Dawn</b><span>#FFB067 · warmth, small accents</span></div></div>
      <div class="sw"><i style="background:#9bdcb8"></i><div><b>Mist</b><span>#9BDCB8 · support, success</span></div></div>
    </div>
  </section>
  <section class="card"><h2>02 / Typography</h2>
    <div class="type-row"><span class="big">Bricolage</span></div>
    <div class="type-row"><span class="it">Instrument Serif</span></div>
    <div class="type-row"><span class="mn">Manrope 0123</span></div>
    <div class="type-note"><b>Bricolage Grotesque</b> for display and the wordmark. <b>Instrument Serif Italic</b> for the human aside. <b>Manrope</b> for clear, calm body copy. <b>JetBrains Mono</b> for small technical labels.</div>
  </section>
  <section class="card"><h2>03 / System</h2>
    <div class="sizes">
      <svg width="96" height="96" viewBox="0 0 256 256">${markInner}</svg>
      <svg width="56" height="56" viewBox="0 0 256 256">${markInner}</svg>
      <svg width="32" height="32" viewBox="0 0 256 256">${markInner}</svg>
      <svg width="20" height="20" viewBox="0 0 256 256">${markInner}</svg>
      <svg width="14" height="14" viewBox="0 0 256 256">${markInner}</svg>
    </div>
    <div class="row"><span class="label">Action</span><span class="pill lime">Try private browsing</span></div>
    <div class="row"><span class="label">Quiet</span><span class="pill ghost">No history saved</span></div>
    <div class="why"><b>Clear space:</b> keep one finch-height around the mark. <b>Minimum size:</b> 16 px. <b>Tone:</b> plain-spoken, never fear-led. We say what is private and what is not.</div>
  </section>
</div>
<footer><span>Veilfinch brand sheet · veilfinch.com</span><span>One finch. Two veils. Zero watchers.</span></footer>
</div></body></html>`;

const sheetPage = await browser.newPage({ viewport: { width: 1600, height: 1080 }, deviceScaleFactor: 1 });
await sheetPage.setContent(brandSheetHtml);
await sheetPage.waitForTimeout(300);
await sheetPage.screenshot({ path: join(BRAND, 'veilfinch-brand-sheet.png'), type: 'png' });
await sheetPage.close();

await browser.close();

// Keep the Windows prototype icon in sync with the brand.
copyFileSync(join(BRAND, 'favicon.ico'), join(ROOT, 'windows/Veilfinch.Browser/Assets/app.ico'));

console.log('Brand assets built in public/brand');
console.log('Wordmark size:', wordInk.width, 'x', wordInk.height);
