import { useEffect, useState } from 'react';
import { Download, Menu, X } from 'lucide-react';
import { Logo } from './Logo';
import { DOWNLOAD_URL, NAV_LINKS } from '@/data/site';

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header className={`nav ${scrolled || open ? 'is-solid' : ''}`}>
      <div className="container nav-inner">
        <a href="#top" className="nav-brand" aria-label="Veilfinch home" onClick={() => setOpen(false)}>
          <Logo tone="cream" size={31} />
        </a>

        <nav className="nav-links" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <a href={DOWNLOAD_URL} className="btn btn--lime btn--sm nav-cta" download>
            <Download size={14} strokeWidth={2.3} aria-hidden="true" />
            Get prototype
          </a>
          <button
            type="button"
            className="nav-burger"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? (
              <X size={21} strokeWidth={2.1} aria-hidden="true" />
            ) : (
              <Menu size={21} strokeWidth={2.1} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="nav-mobile" id="mobile-menu">
          <nav className="container nav-mobile-inner" aria-label="Mobile">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
                {link.label}
              </a>
            ))}
            <a
              href={DOWNLOAD_URL}
              className="btn btn--lime btn--md nav-mobile-cta"
              download
              onClick={() => setOpen(false)}
            >
              <Download size={16} strokeWidth={2.3} aria-hidden="true" />
              Download for Windows
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
