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
import { DOWNLOAD_URL, PROTOTYPE_FEATURES, TRUST_POINTS } from '@/data/site';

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
/* Features                                                            */
/* ------------------------------------------------------------------ */

const SHIELD_ROWS = [
  { name: 'AdNexus', kind: 'Advertising', tone: 'dawn' },
  { name: 'PixelPulse', kind: 'Social pixel', tone: 'rose' },
  { name: 'MetricMoth', kind: 'Analytics', tone: 'sky' },
  { name: 'HeatMapHQ', kind: 'Session replay', tone: 'lime' },
];

const BUNDLED_ADDONS = ['uBlock Origin', 'ClearURLs', 'Veilfinch Start'];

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
                uBlock Origin runs from the first launch, backed by Firefox’s strict Enhanced
                Tracking Protection and real filter lists. Ads, analytics and trackers are
                blocked on every tab — you do not have to set anything up.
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

          {/* 2 — Clean links */}
          <Reveal className="bento-item bento-item--links" delay={80}>
            <article className="feature-card feature-card--links">
              <div className="fc-top">
                <span className="fc-icon fc-icon--paper">
                  <Scissors size={19} strokeWidth={2.1} aria-hidden="true" />
                </span>
                <span className="fc-tag fc-tag--ink">Clean links</span>
              </div>
              <h3>Links, without the luggage.</h3>
              <p>
                Newsletters, ads and social apps add tags to the links you click. ClearURLs and
                Firefox’s query stripping remove them before the page opens, so your visit does
                not carry a receipt.
              </p>

              <div className="link-demo" aria-hidden="true">
                <div className="link-box link-box--dirty">
                  <span className="link-box-label">Link from a newsletter</span>
                  <code>
                    fieldnotes.press/story
                    <span className="link-param">?utm_source=news</span>
                    <span className="link-param">&amp;utm_campaign=dawn</span>
                  </code>
                </div>
                <div className="link-between">
                  <span className="link-arrow">
                    <ArrowDown size={14} strokeWidth={2.4} aria-hidden="true" />
                  </span>
                  <span>2 tracking tags removed before the page opens</span>
                </div>
                <div className="link-box link-box--clean">
                  <span className="link-box-label">What actually opens</span>
                  <code>fieldnotes.press/story</code>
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
                Veilfinch runs the Firefox 162 engine, so add-ons from addons.mozilla.org install
                the same way as in Firefox. uBlock Origin and ClearURLs are bundled and run in
                normal and Private windows; add, remove or manage others. Chrome extensions do
                not run.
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
                Firefox 162 with multi-process rendering and hardware acceleration. Veilfinch
                switches the disk cache back on (500 MB) and saves the session once a minute
                instead of every 15 seconds. That is tuning, not a new engine: no benchmark yet
                shows it beating Firefox. MP4 and WebM play (YouTube works); DRM streaming does
                not work yet.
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
          <b>Roadmap:</b> encrypted bookmark sync, browser-only Private Relay, code signing,
          working DRM streaming and an independent security audit before version 1.0.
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
    veilfinch: { kind: 'yes', text: 'uBlock Origin + strict ETP' },
    chrome: { kind: 'no', text: 'No, needs add-ons' },
    firefox: { kind: 'partial', text: 'Some known trackers' },
    brave: { kind: 'yes', text: 'Shields built in' },
  },
  {
    label: 'Runs Firefox add-ons from addons.mozilla.org',
    veilfinch: { kind: 'yes', text: 'Yes, Firefox 162 engine' },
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
    veilfinch: { kind: 'text', text: 'Paid plans' },
    chrome: { kind: 'text', text: 'Advertising' },
    firefox: { kind: 'text', text: 'Search partnerships' },
    brave: { kind: 'text', text: 'Search ads and paid extras' },
  },
  {
    label: 'Price for extra privacy services',
    veilfinch: { kind: 'text', text: 'Plus: $2.99/mo, planned' },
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
  'uBlock Origin and strict tracking protection are on from the first launch — in normal and Private windows.',
  'Two separate modes: normal windows keep history, cookies, logins, passwords and bookmarks; Private windows keep no history and no search history.',
  'One .exe installer with Restart to update, plus an import tool for Chrome, Firefox and Edge.',
  'Firefox 162 engine, so Firefox add-ons, bookmarks, saved passwords and video work as they do in Firefox.',
  'Encrypted DNS, HTTPS-Only, fingerprinting protection and Veilfinch branding everywhere — no ad business, no account.',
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
            The Veilfinch column describes the 0.3 Firefox-engine prototype. Desktop defaults as
            of December 2026. Private windows or add-ons change results for other browsers.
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
              Version 1.0 has to earn the wider claim with real speed tests, fast engine updates,
              DRM streaming and a public security audit.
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
    body: 'Veilfinch adds no analytics, no account and no usage tracking. Mozilla telemetry, studies, Firefox Accounts and Sync are off. Your searches and the pages you open are not sent to us.',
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
    body: 'Private windows keep no history, no search or form history, no cookies and no site data. Search suggestions are off there, and uBlock Origin, ClearURLs and strict tracking protection still block ads and trackers.',
  },
];

const LIMITS = [
  {
    icon: Globe,
    title: 'Your IP address',
    body: 'Every site can see it unless you hide it with a relay or VPN.',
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
    body: 'Paid streaming needs Widevine DRM. It is switched on, but in tests the engine could not download the Widevine component, so Netflix and similar services do not work in 0.3. YouTube plays.',
  },
  {
    icon: Monitor,
    title: 'Speed',
    body: 'Veilfinch is the Firefox 162 engine with tuned settings (disk cache on, 500 MB; fewer session saves). We have not benchmarked it against Firefox or Chrome, so we do not claim it is faster.',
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
            A free browser often has to make money some other way. Veilfinch is paid by its
            users. The browser has no ads, no analytics and no data business.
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
            <b>Before version 1.0:</b> working DRM, code signing, a fully rebranded engine, speed
            benchmarks and an independent security audit. The 0.3 prototype runs on the Firefox
            162 engine via LibreWolf and has had no audit yet.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

const FREE_FEATURES = [
  'Normal windows + Private windows',
  'uBlock Origin in both, Private included',
  'ClearURLs link cleaning',
  'Import from Firefox, Chrome & Edge (varies by browser)',
  'Saved passwords, bookmarks and autofill',
  'Firefox add-ons supported',
  'Single .exe installer with Restart to update',
  'DuckDuckGo start page',
  'Windows 10 and 11 (64-bit)',
];

const PLUS_FEATURES = [
  'Everything in Finch',
  'Encrypted bookmark sync — only your devices hold the key',
  'Private Relay: hides your IP from sites, 10 GB a month',
  'Early builds and a vote on the roadmap',
  'Priority email support',
];

export function Pricing() {
  const [yearly, setYearly] = useState(false);

  return (
    <section className="section section--paper" id="pricing" aria-labelledby="pricing-title">
      <div className="container">
        <Reveal className="section-head section-head--center">
          <div>
            <span className="eyebrow">04 · Pricing</span>
            <h2 id="pricing-title">
              Private should be cheap.
              <br />
              <em>Not “free” because you are the product.</em>
            </h2>
          </div>
          <p className="section-lead">
            The private browser is free. Plus adds the services that cost real money to run,
            for less than a coffee.
          </p>
        </Reveal>

        <Reveal className="billing-row" delay={40}>
          <div className="billing-toggle" role="group" aria-label="Plus billing period">
            <button
              type="button"
              className={!yearly ? 'is-active' : ''}
              aria-pressed={!yearly}
              onClick={() => setYearly(false)}
            >
              Monthly
            </button>
            <button
              type="button"
              className={yearly ? 'is-active' : ''}
              aria-pressed={yearly}
              onClick={() => setYearly(true)}
            >
              Yearly
              <span>Save 33%</span>
            </button>
          </div>
        </Reveal>

        <div className="pricing-grid">
          <Reveal className="price-card price-card--free" delay={40}>
            <div className="price-head">
              <div>
                <span className="price-plan">Finch</span>
                <p className="price-desc">Private browsing on your PC.</p>
              </div>
              <span className="price-badge">Free browser</span>
            </div>
            <div className="price-line">
              <span className="price-value">$0</span>
              <span className="price-period">forever</span>
            </div>
            <p className="price-sub">No account. No card. No trial countdown.</p>
            <a href={DOWNLOAD_URL} className="btn btn--outline-ink btn--lg price-cta" download>
              <Download size={17} strokeWidth={2.2} aria-hidden="true" />
              Download the prototype
            </a>
            <div className="price-divider" />
            <span className="price-list-title">What you get</span>
            <ul className="price-list">
              {FREE_FEATURES.map((feature) => (
                <li key={feature}>
                  <span className="price-check" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  {feature}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal className="price-card price-card--plus" delay={120}>
            <div className="price-plus-glow" aria-hidden="true" />
            <div className="price-head">
              <div>
                <span className="price-plan">Finch Plus</span>
                <p className="price-desc">Privacy that follows you to every device.</p>
              </div>
              <span className="price-badge price-badge--lime">Planned launch price</span>
            </div>
            <div className="price-line" aria-live="polite">
              <span className="price-value">{yearly ? '$24' : '$2.99'}</span>
              <span className="price-period">{yearly ? '/ year' : '/ month'}</span>
            </div>
            <p className="price-sub">
              {yearly
                ? 'That is $2.00 a month, billed once a year.'
                : 'Billed monthly. Cancel anytime.'}
            </p>
            <a href={DOWNLOAD_URL} className="btn btn--lime btn--lg price-cta" download>
              Try the free prototype
              <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
            </a>
            <div className="price-divider" />
            <span className="price-list-title">What Plus will add</span>
            <ul className="price-list">
              {PLUS_FEATURES.map((feature) => (
                <li key={feature}>
                  <span className="price-check price-check--lime" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  {feature}
                </li>
              ))}
            </ul>
            <p className="price-foot">
              Plus services are on the roadmap, not in today’s prototype. Billing opens at
              launch. Prices in USD before tax.
            </p>
          </Reveal>
        </div>

        <p className="pricing-note">
          <ShieldCheck size={15} strokeWidth={2.2} aria-hidden="true" />
          No ads, ever. No data sale, ever. Plus will use a 10 GB fair-use relay limit to keep
          the price honest; full terms will be published before billing starts.
        </p>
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
    a: 'Yes. Download the 0.3 Windows prototype — one .exe installer — and it installs to your user folder with Desktop and Start menu shortcuts. It runs on the Firefox 162 engine (through the open-source LibreWolf hardened build), so Firefox add-ons, bookmarks, saved passwords, autofill and video work. It is not a finished product: it is unsigned, paid DRM streaming does not work yet, and it has not had an independent security audit.',
  },
  {
    q: 'What is the difference between normal and Private windows?',
    a: 'Normal windows work like an everyday browser: history, cookies, site logins, search and form history, saved passwords, bookmarks and the disk cache are kept on your PC between restarts. Private windows (Ctrl+Shift+P) keep no history, no search or form history and no cookies, and search suggestions are off there so nothing you type is sent as you type. uBlock Origin, ClearURLs and the Veilfinch start page still run in Private windows. Saved passwords and bookmarks stored on this PC are still available when you ask for them.',
  },
  {
    q: 'Can I import everything from Chrome, Firefox or another browser?',
    a: 'Settings > General > Import browser data opens Firefox’s migration wizard. What you can pick depends on the browser it comes from. From Firefox: bookmarks, browsing history, cookies, saved passwords, form data and open windows/tabs. From Chrome: bookmarks, history, form data, payment methods and matched add-ons — passwords need Chrome’s CSV export (the wizard guides you, and Passwords has Import from CSV); Chrome cookies are not imported. From Edge: bookmarks, history and reading list (plus legacy Edge passwords); modern Edge passwords and cookies are not offered. Other browsers and the HTML bookmarks file vary. The import itself was not exercised end to end in our checks.',
  },
  {
    q: 'Is it really better than Chrome or Firefox?',
    a: 'In some ways, yes: uBlock Origin and strict tracking protection are on by default and also run in Private windows, normal and Private modes are clearly separated, importing from other browsers is built in, there is no ad business, and Firefox add-ons still work. In other ways, not yet: we have not shown it is faster than Firefox (it is the same engine with tuned settings), Netflix-style DRM streaming does not work, Chrome has a much larger extension library, and Chrome, Firefox and Brave have more years of security testing, cross-device sync and certified streaming. Version 1.0 has to earn the wider claim.',
  },
  {
    q: 'How do updates work?',
    a: 'While Veilfinch runs it checks veilfinch.com/updates/stable.json. If a newer version exists it downloads the update, checks its SHA-256, and shows a notification-area icon: Restart to update. Choose Restart and Veilfinch closes, installs the update and reopens; choose Later and it installs on the next start. Updates never touch your profile. There is no silent update while the browser stays open, and the build is not code-signed, so the HTTPS manifest and SHA-256 are the integrity check.',
  },
  {
    q: 'Does private browsing hide my IP address?',
    a: 'No. Sites still see your IP address unless you use a VPN or relay. Finch Plus is planned to include a browser-only Private Relay with a 10 GB monthly allowance. That hides your IP from sites, not from every app on your PC.',
  },
  {
    q: 'What data does Veilfinch keep?',
    a: 'It depends on the window. Normal windows keep history, cookies, site logins, saved passwords, bookmarks and settings on your PC in the profile folder, and keep them until you delete them or use Clear browsing data. Private windows keep no history, search history or cookies after they close. Firefox Accounts, Mozilla Sync, telemetry and studies are off, and Veilfinch adds no analytics of its own. The update check sends only a request to veilfinch.com; DNS queries go to Quad9 through DNS-over-HTTPS by default.',
  },
  {
    q: 'Why charge monthly when browsers are free?',
    a: 'Free browsers usually earn money from search deals or ads. We would rather be paid by users. The core browser stays free. Plus is planned at $2.99 a month or $24 a year, and it pays for sync and relay servers.',
  },
  {
    q: 'Will YouTube, Netflix, my bank and extensions work?',
    a: 'YouTube plays: in our check a live YouTube video played in the built browser. Paid DRM streaming (Netflix, Spotify, Disney+ and similar) does NOT work in 0.3 — Widevine is switched on, but the engine could not download the Widevine component in tests. Standard websites and sign-in, including banks, should work; test your must-use sites first. Firefox add-ons from addons.mozilla.org install as in Firefox (uBlock Origin and ClearURLs are bundled). Chrome extensions do not run.',
  },
  {
    q: 'When will version 1.0 launch?',
    a: 'Not before the engine is fully rebranded, fast security updates, code signing, an independent security audit and a clear privacy policy are in place. The date depends on funding and test results. We will not invent one.',
  },
];

export function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="section section--faq" id="faq" aria-labelledby="faq-title">
      <div className="container faq-grid">
        <Reveal className="faq-intro">
          <span className="eyebrow">05 · Straight answers</span>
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
            <div className="cta-actions">
              <a href={DOWNLOAD_URL} className="btn btn--ink btn--lg" download>
                <Download size={17} strokeWidth={2.2} aria-hidden="true" />
                Download for Windows
              </a>
              <a href="#preview" className="btn btn--outline-ink btn--lg">
                Try the preview
              </a>
            </div>
            <p className="cta-note">
              Free prototype · Firefox 162 engine · Windows 10/11 · 64-bit · Unsigned early build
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

