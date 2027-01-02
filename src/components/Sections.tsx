import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Download,
  Eraser,
  EyeOff,
  FileText,
  Globe,
  HardDrive,
  History,
  Keyboard,
  LockKeyhole,
  Minus,
  Monitor,
  Puzzle,
  Scissors,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { Reveal } from './Reveal';
import { LogoMark } from './Logo';
import { CHANGELOG_URL, DOWNLOAD_URL, GITHUB_URL, GUIDE_URL, PROOF, PROTOTYPE_FEATURES, TRUST_POINTS } from '@/data/site';

/* ------------------------------------------------------------------ */
/* Trust marquee                                                       */
/* ------------------------------------------------------------------ */

export function TrustStrip() {
  const group = (duplicate: boolean) => (
    <div className="trust-group" aria-hidden={duplicate ? 'true' : undefined}>
      {TRUST_POINTS.map((point) => (
        <span className="trust-item" key={point}>
          <Check size={13} strokeWidth={2.8} aria-hidden="true" />
          {point}
          <i className="trust-sep" aria-hidden="true" />
        </span>
      ))}
    </div>
  );

  return (
    <div className="trust" aria-label="Veilfinch promises">
      <div className="trust-track">
        {group(false)}
        {group(true)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Download proof                                                      */
/* ------------------------------------------------------------------ */

export function DownloadProof() {
  const stats = [
    {
      value: PROOF.downloads,
      label: 'Downloads on GitHub Releases',
      detail: `All ${PROOF.builds} builds, as of ${PROOF.checked}`,
    },
    {
      value: PROOF.checksTotal,
      label: 'Automated checks before publish',
      detail: `${PROOF.checksBrowser} browser · ${PROOF.checksInstaller} installer · ${PROOF.checksUpdater} updater`,
    },
    {
      value: PROOF.builds,
      label: 'Builds shipped since 29 Dec 2026',
      detail: 'Open source code · full changelog',
    },
    {
      value: 'SHA-256',
      label: 'Hash in every update feed',
      detail: 'Mozilla-signed engine files stay untouched',
    },
  ];

  return (
    <section className="proof-band" id="proof" aria-labelledby="proof-title">
      <div className="container">
        <Reveal className="section-head proof-head">
          <div>
            <span className="eyebrow">Download proof · {PROOF.checked}</span>
            <h2 id="proof-title">Proof you can check.</h2>
          </div>
          <p className="section-lead">
            Real numbers from GitHub Releases and from the tests that run before each publish.
            No bought reviews, no fake counters.
          </p>
        </Reveal>
        <Reveal className="proof-grid" delay={60}>
          {stats.map((stat) => (
            <article className="proof-card" key={stat.label}>
              <strong className="proof-value">{stat.value}</strong>
              <span className="proof-label">{stat.label}</span>
              <span className="proof-detail">{stat.detail}</span>
            </article>
          ))}
        </Reveal>
        <Reveal className="proof-foot" delay={120}>
          <a href={`${GITHUB_URL}/releases`} target="_blank" rel="noreferrer">
            See releases and counts on GitHub
          </a>
          <span aria-hidden="true">·</span>
          <a href={CHANGELOG_URL}>Read the changelog</a>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Features                                                            */
/* ------------------------------------------------------------------ */

const SHIELD_ROWS = [
  { name: 'AdNexus', kind: 'Advertising', tone: 'dawn' },
  { name: 'PixelPulse', kind: 'Social pixel', tone: 'rose' },
  { name: 'MetricMoth', kind: 'Analytics', tone: 'sky' },
  { name: 'HeatMapHQ', kind: 'Session replay', tone: 'lime' },
];

const BUNDLED_ADDONS = ['uBlock Origin', 'Veilfinch Start'];

const SHORTCUTS = [
  { keys: ['Ctrl', 'T'], label: 'New tab' },
  { keys: ['Ctrl', 'L'], label: 'Address bar' },
  { keys: ['Ctrl', 'W'], label: 'Close tab' },
];

export function Features() {
  return (
    <section className="section section--paper" id="features" aria-labelledby="features-title">
      <div className="container">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">01 · What makes it different</span>
            <h2 id="features-title">
              Private is the starting point.
              <br />
              <em>Not a setting.</em>
            </h2>
          </div>
          <p className="section-lead">
            Most browsers ask you to find the privacy menu. Veilfinch starts with the quiet
            settings already on, then gets out of your way.
          </p>
        </Reveal>

        <div className="bento">
          {/* 1 — Tracker shield */}
          <Reveal className="bento-item bento-item--shield" delay={0}>
            <article className="feature-card feature-card--shield">
              <div className="fc-top">
                <span className="fc-icon">
                  <ShieldCheck size={20} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag">Tracker shield</span>
              </div>
              <h3>Shields up before the page loads.</h3>
              <p>
                uBlock Origin runs from the first launch with real filter lists, backed by
                Firefox-like privacy settings in Standard mode. Ads, analytics and trackers
                are blocked on every tab, in normal and Private windows — you do not have
                to set anything up.
              </p>

              <div className="shield-demo" aria-hidden="true">
                <div className="shield-demo-head">
                  <span className="shield-demo-live">
                    <i />
                    Block log
                  </span>
                  <span className="shield-demo-count">4 blocked on this page</span>
                </div>
                <div className="shield-demo-rows">
                  {SHIELD_ROWS.map((row) => (
                    <div className="shield-row" key={row.name}>
                      <span className={`tracker-mark tone-${row.tone}`}>{row.name[0]}</span>
                      <span className="shield-row-name">
                        <b>{row.name}</b>
                        <small>{row.kind}</small>
                      </span>
                      <span className="shield-row-tag">
                        <Check size={11} strokeWidth={3} aria-hidden="true" />
                        Blocked
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          </Reveal>

          {/* 2 — ClearURLs is gone */}
          <Reveal className="bento-item bento-item--links" delay={80}>
            <article className="feature-card feature-card--links">
              <div className="fc-top">
                <span className="fc-icon fc-icon--paper">
                  <Scissors size={19} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag fc-tag--ink">ClearURLs is gone</span>
              </div>
              <h3>Links, without the surgery.</h3>
              <p>
                ClearURLs used to cut parameters that sites rely on out of every link,
                such as Netflix&rsquo;s episode selector (jbv). Veilfinch no longer bundles
                it: no add-on here edits your links, so episode and season links keep
                their parameters.
              </p>

              <div className="link-demo" aria-hidden="true">
                <div className="link-box link-box--dirty">
                  <span className="link-box-label">Netflix episode link</span>
                  <code>
                    netflix.com/title/70143836
                    <span className="link-param">?jbv=80057281</span>
                  </code>
                </div>
                <div className="link-between">
                  <span className="link-arrow">
                    <ArrowDown size={14} strokeWidth={2.4} aria-hidden="true" />
                  </span>
                  <span>No add-on removes it: the link opens as written</span>
                </div>
                <div className="link-box link-box--dirty">
                  <span className="link-box-label">What actually opens</span>
                  <code>
                    netflix.com/title/70143836
                    <span className="link-param">?jbv=80057281</span>
                  </code>
                </div>
              </div>
            </article>
          </Reveal>

          {/* 3 — Two modes: normal + private */}
          <Reveal className="bento-item bento-item--history" delay={0}>
            <article className="feature-card feature-card--light">
              <div className="fc-top">
                <span className="fc-icon fc-icon--paper fc-icon--warm">
                  <History size={19} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag fc-tag--ink">Normal + Private</span>
              </div>
              <h3>Two modes. One clean line.</h3>
              <p>
                Normal windows remember what you expect: history, cookies, site logins, saved
                passwords, bookmarks and search suggestions stay on your PC. A Private window
                (Ctrl+Shift+P) keeps no history, no search history and no cookies — and uBlock
                Origin still blocks ads and trackers there.
              </p>

              <div className="hist-demo" aria-hidden="true">
                <div className="hist-demo-head">
                  <span>Private window</span>
                  <span className="hist-zero">0 saved</span>
                </div>
                <div className="hist-ghost">
                  <i style={{ width: '72%' }} />
                  <i style={{ width: '52%' }} />
                  <i style={{ width: '62%' }} />
                </div>
                <div className="hist-stamp">
                  <LockKeyhole size={13} strokeWidth={2.3} aria-hidden="true" />
                  Private leaves nothing
                </div>
              </div>
            </article>
          </Reveal>

          {/* 4 — Firefox add-ons */}
          <Reveal className="bento-item bento-item--perm" delay={80}>
            <article className="feature-card feature-card--mist">
              <div className="fc-top">
                <span className="fc-icon fc-icon--ink">
                  <Puzzle size={19} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag fc-tag--ink">Firefox add-ons</span>
              </div>
              <h3>Bring your Firefox add-ons.</h3>
              <p>
                Veilfinch runs the Firefox ESR 153 engine (the official Mozilla build with VMP signatures for Netflix), so add-ons from addons.mozilla.org install
                the same way as in Firefox. uBlock Origin is bundled and runs in normal and
                Private windows; add, remove or manage others. Private windows run only the add-ons you allow there: tick
                "Allow this extension to run in private windows" at install, or set Run in Private Windows &gt; Allow in Add-ons and themes.
                Chrome extensions do not run.
              </p>

              <div className="perm-demo" aria-hidden="true">
                {BUNDLED_ADDONS.map((addon) => (
                  <span className="perm-chip" key={addon}>
                    <Check size={12} strokeWidth={2.6} />
                    {addon}
                    <b>On</b>
                  </span>
                ))}
                <span className="perm-chip">
                  <Puzzle size={12} strokeWidth={2.3} />
                  Any Firefox add-on
                  <b>Install</b>
                </span>
              </div>
            </article>
          </Reveal>

          {/* 5 — Built for Windows */}
          <Reveal className="bento-item bento-item--windows" delay={160}>
            <article className="feature-card feature-card--dawn">
              <div className="fc-top">
                <span className="fc-icon fc-icon--ink">
                  <Monitor size={19} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag fc-tag--ink">Firefox engine, tuned</span>
              </div>
              <h3>At home on your PC.</h3>
              <p>
                Firefox ESR 153 with multi-process rendering and hardware acceleration. Veilfinch
                switches the disk cache back on (500 MB) and saves the session once a minute
                instead of every 15 seconds. That is tuning, not a new engine: in our small
                benchmark startup was about equal to Firefox and page loads were slower. MP4,
                WebM and YouTube play; Widevine DRM works, and Netflix plays with a real account
                (maintainer report, 1 January 2027).
              </p>

              <div className="keys-demo" aria-hidden="true">
                {SHORTCUTS.map((shortcut) => (
                  <div className="key-row" key={shortcut.label}>
                    <span className="key-caps">
                      {shortcut.keys.map((key, index) => (
                        <span key={key}>
                          <kbd>{key}</kbd>
                          {index < shortcut.keys.length - 1 && <i>+</i>}
                        </span>
                      ))}
                    </span>
                    <span>{shortcut.label}</span>
                  </div>
                ))}
                <div className="key-foot">
                  <Keyboard size={13} strokeWidth={2.2} />
                  Windows 10 &amp; 11 · 64-bit
                </div>
              </div>
            </article>
          </Reveal>
        </div>

        <Reveal className="feature-strip" delay={80}>
          <div className="feature-strip-label">
            <span className="feature-strip-dot" aria-hidden="true" />
            In the prototype today
          </div>
          <ul className="feature-strip-chips">
            {PROTOTYPE_FEATURES.map((feature) => (
              <li key={feature}>
                <Check size={13} strokeWidth={2.7} aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
        </Reveal>
        <p className="roadmap-line">
          <b>Roadmap:</b> code signing and an independent security audit
          before version 1.0. Next: wider speed tests and DRM tests for more services.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Honest comparison                                                   */
/* ------------------------------------------------------------------ */

type CellKind = 'yes' | 'no' | 'partial' | 'text';

interface CompareCell {
  kind: CellKind;
  text: string;
}

interface CompareRow {
  label: string;
  veilfinch: CompareCell;
  chrome: CompareCell;
  firefox: CompareCell;
  brave: CompareCell;
}

const COMPARE_ROWS: CompareRow[] = [
  {
    label: 'Blocks ads and trackers by default',
    veilfinch: { kind: 'yes', text: 'uBlock Origin + ETP Standard' },
    chrome: { kind: 'no', text: 'No, needs add-ons' },
    firefox: { kind: 'partial', text: 'Some known trackers' },
    brave: { kind: 'yes', text: 'Shields built in' },
  },
  {
    label: 'Runs Firefox add-ons from addons.mozilla.org',
    veilfinch: { kind: 'yes', text: 'Yes, Firefox ESR 153 engine' },
    chrome: { kind: 'no', text: 'Chrome extensions only' },
    firefox: { kind: 'yes', text: 'Yes' },
    brave: { kind: 'no', text: 'Chrome extensions only' },
  },
  {
    label: 'uBlock Origin blocks ads in Private windows too',
    veilfinch: { kind: 'yes', text: 'Yes, bundled and on' },
    chrome: { kind: 'partial', text: 'Add-on off in Incognito by default' },
    firefox: { kind: 'partial', text: 'Add-on off in Private by default' },
    brave: { kind: 'partial', text: 'Shields, not uBlock Origin' },
  },
  {
    label: 'How it makes money',
    veilfinch: { kind: 'text', text: 'Free prototype; no ads; partner links may earn a fee' },
    chrome: { kind: 'text', text: 'Advertising' },
    firefox: { kind: 'text', text: 'Search partnerships' },
    brave: { kind: 'text', text: 'Search ads and paid extras' },
  },
  {
    label: 'Price for extra privacy services',
    veilfinch: { kind: 'text', text: 'No paid plan; optional hide.me add-on' },
    chrome: { kind: 'text', text: 'Add-ons cost extra' },
    firefox: { kind: 'text', text: 'VPN add-on costs extra' },
    brave: { kind: 'text', text: 'VPN: $8.34–$9.99/mo' },
  },
];

function CompareCellView({ cell }: { cell: CompareCell }) {
  if (cell.kind === 'text') {
    return <span className="cell-text">{cell.text}</span>;
  }
  return (
    <span className={`cell-result cell-result--${cell.kind}`}>
      <i className="cell-mark" aria-hidden="true">
        {cell.kind === 'yes' && <Check size={12} strokeWidth={3} />}
        {cell.kind === 'no' && <X size={12} strokeWidth={3} />}
        {cell.kind === 'partial' && <Minus size={12} strokeWidth={3} />}
      </i>
      <span>{cell.text}</span>
    </span>
  );
}

const VF_WINS = [
  'uBlock Origin is on from the first launch — in normal and Private windows — and no bundled add-on rewrites links, so Netflix episode and season links keep their jbv parameter.',
  'Two separate modes: normal windows keep history, cookies, logins, passwords and bookmarks; Private windows keep no history and no search history.',
  'One .exe installer with Check for Updates, Restart to update and What\'s new, plus an import tool for Chrome, Edge and Firefox.',
  'Firefox ESR 153 engine, so Firefox add-ons, bookmarks, saved passwords and video work as they do in Firefox.',
  'Encrypted DNS, HTTPS-Only, fingerprinting protection and Veilfinch branding everywhere — no ad business, no Veilfinch account.',
];

const BIG_WINS = [
  'Chrome Web Store add-ons and huge extension libraries.',
  'Years of independent security testing and public track records.',
  'Cross-device accounts, sync and password recovery.',
  'Certified DRM streaming on the widest range of services.',
  'Large teams that ship security fixes around the clock.',
];

export function Compare() {
  return (
    <section className="section section--sand" id="compare" aria-labelledby="compare-title">
      <div className="container">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">02 · The honest comparison</span>
            <h2 id="compare-title">
              Better where it matters.
              <br />
              <em>Honest about the rest.</em>
            </h2>
          </div>
          <p className="section-lead">
            We want Veilfinch to beat Chrome and Firefox on privacy, clarity and price. We will
            not pretend to beat them at everything on day one.
          </p>
        </Reveal>

        <Reveal className="table-card" delay={60}>
          <div
            className="compare-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Browser comparison table. Scroll sideways to see every browser."
          >
            <table className="compare-table">
              <caption className="sr-only">
                Comparison of Veilfinch, Chrome, Firefox and Brave on privacy defaults, add-on
                support, funding and price, December 2026.
              </caption>
              <thead>
                <tr>
                  <th scope="col">What matters</th>
                  <th scope="col" className="col-vf">
                    <span className="th-vf">
                      <LogoMark size={22} />
                      Veilfinch
                    </span>
                    <span className="th-flag">Prototype</span>
                  </th>
                  <th scope="col">Chrome</th>
                  <th scope="col">Firefox</th>
                  <th scope="col">Brave</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="col-vf">
                      <CompareCellView cell={row.veilfinch} />
                    </td>
                    <td>
                      <CompareCellView cell={row.chrome} />
                    </td>
                    <td>
                      <CompareCellView cell={row.firefox} />
                    </td>
                    <td>
                      <CompareCellView cell={row.brave} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-note">
            The Veilfinch column describes the 0.4 Firefox-engine prototype. Desktop defaults as
            of January 2027. Private windows or add-ons change results for other browsers.
            Brave VPN prices from{' '}
            <a href="https://brave.com/premium/" target="_blank" rel="noreferrer">
              brave.com
            </a>
            . Check current terms before you switch.
          </p>
        </Reveal>

        <div className="compare-cols">
          <Reveal className="compare-card compare-card--win" delay={40}>
            <span className="eyebrow eyebrow--on-win">Where Veilfinch is built to win</span>
            <h3>The quiet defaults.</h3>
            <ul className="compare-list">
              {VF_WINS.map((item) => (
                <li key={item}>
                  <span className="compare-bullet compare-bullet--win" aria-hidden="true">
                    <Check size={13} strokeWidth={2.9} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal className="compare-card" delay={120}>
            <span className="eyebrow">Where Chrome and Firefox still lead</span>
            <h3>The long head start.</h3>
            <ul className="compare-list">
              {BIG_WINS.map((item) => (
                <li key={item}>
                  <span className="compare-bullet" aria-hidden="true">
                    <ArrowRight size={13} strokeWidth={2.5} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="compare-foot">
              Version 1.0 has to earn the wider claim with wider speed and DRM service tests,
              faster engine updates and a public security audit.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Privacy promise and honest limits                                   */
/* ------------------------------------------------------------------ */

const PRIVACY_CARDS = [
  {
    number: '01',
    icon: EyeOff,
    title: 'Never collected',
    body: 'Veilfinch adds no analytics, no account and no usage tracking. Mozilla telemetry and studies are off. Firefox Account and Sync are available in Settings but stay off until you sign in with a Mozilla account. Your searches and the pages you open are not sent to us.',
  },
  {
    number: '02',
    icon: HardDrive,
    title: 'Kept on your PC',
    body: 'Normal windows keep history, cookies, site logins, saved passwords, bookmarks and add-ons in the profile folder on this PC. Nothing is synced to us; it stays until you delete it.',
  },
  {
    number: '03',
    icon: Eraser,
    title: 'Private leaves nothing',
    body: 'Private windows keep no history, no search or form history, no cookies and no site data. Search suggestions are off there, and uBlock Origin and the Veilfinch start page still protect you. Other add-ons run in Private windows only when you allow them: tick "Allow this extension to run in private windows" at install, or open Add-ons and themes > the add-on > Run in Private Windows > Allow. The optional hide.me VPN add-on works there too once you allow it.',
  },
  {
    number: '04',
    icon: LockKeyhole,
    title: 'Encryption and security',
    body: 'HTTPS-Only mode and TLS in the official Firefox ESR 153 engine protect pages in transit, and DNS queries go to Quad9 over encrypted DNS (DNS-over-HTTPS) by default. Updates arrive over HTTPS and are checked with SHA-256. Your local profile is not encrypted by Veilfinch: anyone who can use your Windows account can read it, so use a strong Windows password and turn on BitLocker or Windows device encryption. The build is unsigned and has no independent audit yet.',
  },
];

const LIMITS = [
  {
    icon: Globe,
    title: 'Your IP address',
    body: 'Every site can see it unless you hide it with a relay or VPN. Veilfinch itself includes no VPN. The optional free hide.me Firefox add-on, linked from the start page, Help menu and application menu, can hide your IP address for browser traffic only.',
  },
  {
    icon: Wifi,
    title: 'Your network',
    body: 'Your internet provider, employer or school can still see which sites you reach.',
  },
  {
    icon: FileText,
    title: 'What you type',
    body: 'A site still sees the details you enter into its forms and search boxes.',
  },
  {
    icon: Sparkles,
    title: 'Your search provider',
    body: 'DuckDuckGo receives your searches when you use the start page or the address bar. Its policy, not ours, applies.',
  },
  {
    icon: LockKeyhole,
    title: 'DRM streaming (Netflix and similar)',
    body: 'Paid streaming needs Widevine DRM. Veilfinch uses the official Firefox ESR 153 engine with Mozilla\'s VMP signatures, and Netflix playback is confirmed working with a real account (maintainer report, 1 January 2027). Our automated checks cover the VMP signature files and the Widevine component, not a paid account. Other paid services such as Spotify or Disney+ were not tested with an account. Check your service before you rely on it. YouTube plays.',
  },
  {
    icon: Monitor,
    title: 'Speed',
    body: 'A small headless benchmark against Firefox on one PC: startup, JavaScript and DOM work were about equal; Firefox loaded our test pages faster (100 vs 68 ms local page, 1050 vs 710 ms YouTube home); Veilfinch used less memory (455 vs 668 MB). We do not claim it is faster.',
  },
  {
    icon: ShieldOff,
    title: 'Phishing reputation checks',
    body: 'Safe Browsing lookups are off in this build, so page addresses are not sent to Google for a warning check. That removes one warning layer for scam sites — check links before you open them.',
  },
  {
    icon: Puzzle,
    title: 'Add-ons you install',
    body: 'Firefox add-ons run with deep access to pages, and this build also allows unsigned add-ons. Install only what you trust, and prefer addons.mozilla.org.',
  },
];

export function PrivacyPromise() {
  return (
    <section className="section section--ink" id="privacy" aria-labelledby="privacy-title">
      <div className="privacy-bg" aria-hidden="true">
        <div className="privacy-glow" />
        <div className="privacy-grid-lines" />
      </div>
      <div className="container privacy-container">
        <Reveal className="section-head section-head--dark">
          <div>
            <span className="eyebrow eyebrow--lime">03 · Private by design</span>
            <h2 id="privacy-title">
              Nothing to sell.
              <br />
              <em>So nothing to snoop.</em>
            </h2>
          </div>
          <p className="section-lead">
            Most free browsers have to make money some other way. Veilfinch has no ads, no
            analytics and no data business. There is no paid plan for now; the prototype is free.
            Optional partner links to the hide.me VPN add-on may earn a commission, and the
            guides say so; current links are ordinary links.
          </p>
        </Reveal>

        <div className="privacy-grid">
          {PRIVACY_CARDS.map((card, index) => {
            const Icon = card.icon;
            return (
              <Reveal className="privacy-card" key={card.title} delay={index * 70}>
                <div className="privacy-card-top">
                  <span className="privacy-icon">
                    <Icon size={20} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="privacy-number">{card.number}</span>
                </div>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </Reveal>
            );
          })}
        </div>

        <Reveal className="limits-card" delay={80}>
          <div className="limits-copy">
            <span className="eyebrow eyebrow--dawn">The honest limits</span>
            <h3>A browser is not a cloak of invisibility.</h3>
            <p>
              Veilfinch will never call you “anonymous”. It gives you strong defaults and tells
              you plainly where they stop.
            </p>
          </div>
          <ul className="limits-list">
            {LIMITS.map((limit) => {
              const Icon = limit.icon;
              return (
                <li key={limit.title}>
                  <span className="limits-icon">
                    <Icon size={17} strokeWidth={2.1} aria-hidden="true" />
                  </span>
                  <span>
                    <b>{limit.title}</b>
                    <small>{limit.body}</small>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="limits-foot">
            <b>Before version 1.0:</b> code signing, deeper engine work of our own, wider speed
            and DRM service tests and an independent security audit. The 0.4.20 prototype runs on the
            Firefox ESR 153 engine (official Mozilla build), carries Veilfinch branding throughout and has had
            no audit yet.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

const FAQS = [
  {
    q: 'Can I use Veilfinch today?',
    a: 'Yes. Download the 0.4.20 Windows prototype — one .exe installer — and it installs to your user folder with Desktop and Start menu shortcuts. It runs on the Firefox ESR 153 engine (the official Mozilla VMP-signed build, so Netflix and other Widevine video can play), so Firefox add-ons, bookmarks, saved passwords, autofill and video work. Netflix playback is confirmed working with a real account (maintainer report, 1 January 2027). It is not a finished product: it is unsigned, other paid streaming services were not tested with an account, and it has not had an independent security audit.',
  },
  {
    q: 'What is the difference between normal and Private windows?',
    a: 'Normal windows work like an everyday browser: history, cookies, site logins, search and form history, saved passwords, bookmarks and the disk cache are kept on your PC between restarts. Private windows (Ctrl+Shift+P) keep no history, no search or form history and no cookies, and search suggestions are off there so nothing you type is sent as you type. uBlock Origin and the Veilfinch start page still run in Private windows; other add-ons run there only when you allow them (tick "Allow this extension to run in private windows" at install, or set Run in Private Windows > Allow in Add-ons and themes). This also applies to the optional hide.me VPN add-on if you use it. Saved passwords and bookmarks stored on this PC are still available when you ask for them. In Private windows the bookmarks toolbar, start-page bookmark cards and bookmark suggestions are hidden, so personal bookmarks do not show automatically there.',
  },
  {
    q: 'Can I import my bookmarks and history from Chrome, Edge or Firefox?',
    a: 'Settings > Account and sync > Import browser data (General in the old layout) opens the migration wizard, which lists Chrome, Edge and Firefox. In our end-to-end tests, Chrome brought bookmarks and history, Edge brought favorites (bookmarks) and history, and Firefox brought bookmarks, history and form history. From Chrome on Windows the wizard also offers passwords through a CSV export; we did not test that flow. Firefox saved passwords, cookies and open tabs are not imported. Other Chromium browsers use the same engine code but were not tested; LibreWolf is not listed separately.',
  },
  {
    q: 'Is it really better than Chrome or Firefox?',
    a: 'In some ways, yes: uBlock Origin is on by default and runs in Private windows too, tracking protection uses the Standard category with uBlock Origin on, normal and Private modes are clearly separated, importing from Chrome, Edge and Firefox is built in, there is no ad business, and Firefox add-ons still work. In other ways, not yet: in our small benchmark it started about as fast as Firefox but loaded test pages slower (it is the same engine with tuned settings), some other streaming services were not tested with an account, Chrome has a much larger extension library, and Chrome, Firefox and Brave have more years of security testing, cross-device sync and certified streaming. Version 1.0 has to earn the wider claim.',
  },
  {
    q: 'How do updates work?',
    a: 'Veilfinch checks veilfinch.com/updates/stable.json at start and again every 6 hours while it stays open. Choose Check for Updates… in the Help menu, the application menu or Settings > About Veilfinch to check at once: a small window shows whether Veilfinch is up to date and what is new, and Settings > About Veilfinch shows the version and the What\'s new list. When a newer version exists it downloads in the background, checks its SHA-256, and the Help menu, the application menu and its update banner change to Restart to Update to <version>; the notification-area icon also offers Restart to update. Choose Restart and Veilfinch closes, installs the update and starts again; choose Later and it installs on the next start. If you close the browser while an update is ready, it is installed at once. Applying waits while the browser is still running or a browser file is in use, so a failed attempt keeps the pending update for a retry, and a start that finds a browser already open applies the update on the next start. Updates replace files in place, so your taskbar pin keeps working and your profile is never touched. The first launch after setup opens Veilfinch by itself. There is no silent update while the browser stays open, and the build is not code-signed, so the HTTPS manifest and SHA-256 are the integrity check.',
  },
  {
    q: 'Can I pick a light or dark theme?',
    a: 'Yes. Menu > Add-ons and themes (Ctrl+Shift+A) > Themes offers Default (follows Windows), Light and Dark; Settings > Appearance links to the same page. Veilfinch follows the choice with its own Night Ink (dark) and Warm Paper (light) toolbar colours, and the start page has its own Auto, Light and Dark button. The user agent is the standard Firefox ESR 153 one (sites treat Veilfinch like Firefox; the window title, taskbar pin and About window say Veilfinch), and uBlock Origin is installed, enabled and pinned on the toolbar by default.',
  },
  {
    q: 'Does private browsing hide my IP address?',
    a: 'No. Sites still see your IP address unless you use a VPN or relay. Veilfinch itself includes no VPN or relay, so Private windows hide your local history but not your IP address. The optional free hide.me add-on can hide your IP for browser traffic only, in normal and Private windows, once you install it and allow it in Private windows. Full steps are at veilfinch.com/vpn.html.',
  },
  {
    q: 'Does Veilfinch include a VPN?',
    a: 'Not built in. Veilfinch itself includes no VPN or relay. You can add the free hide.me Firefox add-on from the Optional free VPN card on the start page, or from the Free VPN (hide.me) item in the Help menu and the application menu. hide.me says its free plan has no data cap and a few locations (its Firefox add-on page names Canada, Germany and the Netherlands), with slower speeds, one connection at a time, and no streaming. It covers browser traffic only. In Private windows set Run in Private Windows > Allow, and turn on WebRTC protection in the add-on settings because it is off by default. The add-on is a separate service under hide.me terms and privacy policy; Veilfinch does not run its servers and does not install the add-on for you. Veilfinch may earn a commission if you buy a paid hide.me plan through a marked partner link; current links are ordinary links. Full steps are at veilfinch.com/vpn.html.',
  },
  {
    q: 'What data does Veilfinch keep?',
    a: 'It depends on the window. Normal windows keep history, cookies, site logins, saved passwords, bookmarks and settings on your PC in the profile folder, and keep them until you delete them or use Clear browsing data. Private windows keep no history, search history or cookies after they close. Telemetry and studies are off. Firefox Account and Sync stay off unless you sign in under Settings > Account and sync; then bookmarks, passwords and other data sync through Mozilla servers. Veilfinch adds no analytics of its own. The update check sends only a request to veilfinch.com; DNS queries go to Quad9 through DNS-over-HTTPS by default.',
  },
  {
    q: 'Will YouTube, Netflix, my bank and extensions work?',
    a: 'YouTube plays: in our check a live YouTube video played in the built browser. Standard websites and sign-in, including banks, should work; test your must-use sites first. Netflix playback is confirmed working with a real account (maintainer report, 1 January 2027) on the VMP-signed Firefox ESR 153 engine. Our automated checks cover the VMP signature files, the Widevine component and an encrypted demo stream (Shaka), not a paid account; Spotify and Disney+ were not tested with an account. Veilfinch uses the Standard tracking protection category with uBlock Origin on, adds no link cleaner (ClearURLs, which stripped Netflix\'s jbv episode and season link parameter, was removed in 0.3.8), keeps Referer as in Firefox, keeps cookies and site logins in normal windows when the browser closes, and uses the standard Firefox 153 user agent. The engine\'s own list still removes common tracking tags such as utm_* from top-level links; it keeps jbv. Older builds cleared old netflix.com data once after an update (0.4.2 to 0.4.9); current builds keep your Netflix session. Firefox add-ons from addons.mozilla.org install as in Firefox (uBlock Origin is bundled). Chrome extensions do not run.'
  },
  {
    q: 'When will version 1.0 launch?',
    a: 'Not before deep engine work of our own, fast security updates, code signing, an independent security audit and a clear privacy policy are in place. Veilfinch now carries its own name and art throughout the browser, and a daily automated check tells the maintainer when a Firefox or LibreWolf security update is due. We will not invent a date.'
  },
];

const FAQ_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': 'https://veilfinch.com/#faq',
  mainEntity: FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  })),
};

export function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="section section--faq" id="faq" aria-labelledby="faq-title">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_LD) }}
      />
      <div className="container faq-grid">
        <Reveal className="faq-intro">
          <span className="eyebrow">04 · Straight answers</span>
          <h2 id="faq-title">
            You asked.
            <br />
            <em>We will not spin it.</em>
          </h2>
          <p className="section-lead">
            If something here sounds too good to be true, say so. We would rather fix the claim
            than keep it.
          </p>
        </Reveal>

        <Reveal className="faq-list" delay={80}>
          {FAQS.map((item, index) => {
            const open = openIndex === index;
            return (
              <div className={`faq-item ${open ? 'is-open' : ''}`} key={item.q}>
                <h3>
                  <button
                    type="button"
                    id={`faq-button-${index}`}
                    aria-expanded={open}
                    aria-controls={`faq-panel-${index}`}
                    onClick={() => setOpenIndex(open ? null : index)}
                  >
                    <span>{item.q}</span>
                    <span className="faq-toggle" aria-hidden="true">
                      {open ? <X size={16} strokeWidth={2.4} /> : <span className="faq-plus" />}
                    </span>
                  </button>
                </h3>
                {open && (
                  <div
                    className="faq-answer"
                    id={`faq-panel-${index}`}
                    role="region"
                    aria-labelledby={`faq-button-${index}`}
                  >
                    <p>{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Final call to action                                                */
/* ------------------------------------------------------------------ */

export function FinalCta() {
  return (
    <section className="section section--cta" aria-labelledby="cta-title">
      <div className="container">
        <Reveal className="cta-panel">
          <div className="cta-pattern" aria-hidden="true">
            <svg viewBox="0 0 900 520" fill="none" preserveAspectRatio="none">
              <path d="M-40 430C190 200 440 90 940 100" stroke="currentColor" strokeOpacity=".16" strokeWidth="1.5" />
              <path d="M-60 500C200 270 470 160 960 170" stroke="currentColor" strokeOpacity=".1" strokeWidth="1.5" />
            </svg>
          </div>
          <div className="cta-copy">
            <span className="cta-kicker">The first flight</span>
            <h2 id="cta-title">
              Leave no trail.
              <br />
              <em>Start clean.</em>
            </h2>
            <p>
              Try the preview, then open the early Windows build. Bring your everyday browsing.
              Leave the watchers behind.
            </p>
            <ul className="cta-points">
              <li>
                <Check size={15} strokeWidth={2.8} aria-hidden="true" />
                One 141 MB .exe — free, no account
              </li>
              <li>
                <Check size={15} strokeWidth={2.8} aria-hidden="true" />
                No ads, no analytics, no telemetry
              </li>
              <li>
                <Check size={15} strokeWidth={2.8} aria-hidden="true" />
                Bookmark import from Chrome, Edge and Firefox
              </li>
            </ul>
            <div className="cta-actions">
              <a href={DOWNLOAD_URL} className="btn btn--ink btn--lg" download>
                <Download size={17} strokeWidth={2.2} aria-hidden="true" />
                Download for Windows
              </a>
              <a href="#preview" className="btn btn--outline-ink btn--lg">
                Try the preview
              </a>
            </div>
            <p className="cta-proof">
              <ShieldCheck size={14} strokeWidth={2.4} aria-hidden="true" />
              {PROOF.downloads} GitHub downloads · {PROOF.checksTotal} checks passed
            </p>
            <p className="cta-note">
              Free 141 MB installer · Windows 10/11 · Firefox ESR 153 engine · Unsigned early build ·{' '}
              <a href={GUIDE_URL}>Private browsing guide</a>
            </p>
          </div>

          <div className="cta-visual" aria-hidden="true">
            <div className="cta-markback">
              <LogoMark size={330} />
            </div>
            <div className="cta-float cta-float--one">
              <span className="cta-float-icon">
                <ShieldCheck size={17} strokeWidth={2.2} />
              </span>
              <span>
                <b>18 trackers blocked</b>
                <small>before they loaded</small>
              </span>
            </div>
            <div className="cta-float cta-float--two">
              <span className="cta-float-zero">0</span>
              <span>
                <b>history saved</b>
                <small>in Private windows</small>
              </span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

