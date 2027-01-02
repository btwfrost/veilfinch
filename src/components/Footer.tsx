import { ArrowUpRight, Download, ShieldCheck } from 'lucide-react';
import { Logo, LogoMark } from './Logo';
import {
  BRAND_KIT_URL,
  CHANGELOG_URL,
  DOWNLOAD_URL,
  GITHUB_URL,
  GUIDE_URL,
  NAV_LINKS,
  PORTABLE_URL,
  PRIVACY_URL,
  TERMS_URL,
  UPDATE_MANIFEST_URL,
  VPN_GUIDE_URL,
} from '@/data/site';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <Logo tone="cream" size={34} />
            <p>
              A private browser for Windows built on the Firefox engine. Normal windows keep your
              history, cookies, logins, passwords and bookmarks. Private windows keep nothing and
              still block ads and trackers with uBlock Origin.
            </p>
            <span className="footer-domain">
              <i aria-hidden="true" />
              veilfinch.com
            </span>
          </div>

          <div className="footer-cols">
            <div className="footer-col">
              <span className="footer-heading">Product</span>
              {NAV_LINKS.map((link) => (
                <a key={link.href} href={link.href}>
                  {link.label}
                </a>
              ))}
            </div>

            <div className="footer-col">
              <span className="footer-heading">Trust &amp; legal</span>
              <a href="#privacy">Private by design</a>
              <a href="#privacy">Honest limits</a>
              <a href={GUIDE_URL}>Private browsing guide</a>
              <a href={VPN_GUIDE_URL}>Free VPN guide</a>
              <a href={TERMS_URL}>Terms of use</a>
              <a href={PRIVACY_URL}>Privacy policy</a>
              <a href={CHANGELOG_URL}>Changelog</a>
              <a href={UPDATE_MANIFEST_URL} target="_blank" rel="noreferrer">
                Update feed <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </div>

            <div className="footer-col">
              <span className="footer-heading">Download &amp; source</span>
              <a href={DOWNLOAD_URL} download>
                Windows installer 0.4 (.exe) <Download size={12} aria-hidden="true" />
              </a>
              <a href={PORTABLE_URL} download>
                Portable ZIP 0.4 <Download size={12} aria-hidden="true" />
              </a>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                Source on GitHub <ArrowUpRight size={12} aria-hidden="true" />
              </a>
              <a href={BRAND_KIT_URL} download>
                Brand kit <Download size={12} aria-hidden="true" />
              </a>
              <a href="/brand/veilfinch-brand-sheet.png" target="_blank" rel="noreferrer">
                Brand sheet <ArrowUpRight size={12} aria-hidden="true" />
              </a>
              <a href="/brand/veilfinch-og.png" target="_blank" rel="noreferrer">
                Social card <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        <div className="footer-card">
          <div className="footer-card-left">
            <span className="footer-card-icon">
              <ShieldCheck size={18} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <div>
              <b>veilfinch.com is registered and serves this project.</b>
              <span>
                Veilfinch 0.4 is a free, unsigned early build, not a finished product. The site is
                static, hosted on Cloudflare Pages and published from the GitHub repository without
                GitHub Actions. The legal pages are plain-language templates, not legal advice.
              </span>
            </div>
          </div>
          <div className="footer-card-badge">
            <LogoMark size={22} />
            Prototype 0.4
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 Veilfinch. Free prototype, not a public release.</span>
          <span>
            Windows 10 &amp; 11 · Engine: Firefox ESR 153 (Mozilla, MPL-2.0) · Code: MIT · One
            finch, two veils, zero watchers.
          </span>
        </div>
      </div>
    </footer>
  );
}
