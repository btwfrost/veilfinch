import { ArrowDown, Download, ShieldCheck } from 'lucide-react';
import { BrowserDemo } from './BrowserDemo';
import { DOWNLOAD_URL } from '@/data/site';

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-backdrop" aria-hidden="true">
        <div className="hero-grid" />
        <div className="hero-glow hero-glow--one" />
        <div className="hero-glow hero-glow--two" />
        <svg className="hero-arcs" viewBox="0 0 1440 880" fill="none" preserveAspectRatio="xMidYMid slice">
          <path d="M-120 690C268 262 666 108 1560 76" stroke="currentColor" strokeOpacity=".11" strokeWidth="1.2" />
          <path d="M-90 790C330 342 742 188 1600 170" stroke="currentColor" strokeOpacity=".07" strokeWidth="1.2" />
          <path d="M760 -40C960 210 1110 480 1180 930" stroke="currentColor" strokeOpacity=".07" strokeWidth="1.2" />
          <path d="M1010 -70C1180 190 1290 460 1330 930" stroke="currentColor" strokeOpacity=".05" strokeWidth="1.2" />
        </svg>
      </div>

      <div className="container hero-inner">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <span className="hero-pill">
              <span className="pulse-dot" aria-hidden="true" />
              Normal + Private browsing for Windows
            </span>
            <span className="hero-version">Prototype 0.4.20</span>
          </div>

          <h1 id="hero-title" className="hero-title">
            <span>The web,</span>
            <span>without the</span>
            <span>
              <em>watchers.</em>
            </span>
          </h1>

          <p className="hero-lead">
            Veilfinch is a free private browser for Windows built on the Firefox engine. Normal
            windows keep your history, cookies, saved logins, passwords and bookmarks. Private
            windows keep no history and no search history — and uBlock Origin still blocks ads and
            trackers there. One .exe installer, updates on restart, and an import tool for Chrome,
            Edge and Firefox.
          </p>

          <div className="hero-actions">
            <a href={DOWNLOAD_URL} className="btn btn--lime btn--lg btn--download" download data-testid="hero-download">
              <Download size={18} strokeWidth={2.4} aria-hidden="true" />
              Download for Windows
            </a>
            <a href="#preview" className="btn btn--ghost-cream btn--lg">
              Try the live preview
              <ArrowDown size={17} strokeWidth={2.3} aria-hidden="true" />
            </a>
          </div>

          <div className="hero-proof">
            <span>
              <ShieldCheck size={14} strokeWidth={2.3} aria-hidden="true" />
              Normal + Private windows
            </span>
            <i aria-hidden="true" />
            <span>uBlock Origin in Private too</span>
            <i aria-hidden="true" />
            <span>No account</span>
          </div>

          <p className="hero-note">
            Free prototype 0.4.20 · One 141 MB .exe · Firefox ESR 153 engine · Windows 10 &amp; 11 ·
            Unsigned early build
          </p>
        </div>

        <BrowserDemo />
      </div>
    </section>
  );
}
