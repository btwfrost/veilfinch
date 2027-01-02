import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { DOWNLOAD_URL } from '@/data/site';

// Small fixed bar on phones: appears after the hero and hides again near the
// final call to action, so the installer is always one tap away.
export function DownloadBar() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const nearBottom = window.innerHeight + window.scrollY > doc.scrollHeight - 900;
      setShow(window.scrollY > 620 && !nearBottom);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div className={`dlbar ${show ? 'is-visible' : ''}`} aria-hidden={!show}>
      <div className="dlbar-copy">
        <b>Veilfinch 0.4.20</b>
        <span>Free · 141 MB · Windows 10/11</span>
      </div>
      <a
        href={DOWNLOAD_URL}
        className="btn btn--lime dlbar-btn"
        download
        tabIndex={show ? 0 : -1}
      >
        <Download size={15} strokeWidth={2.4} aria-hidden="true" />
        Download .exe
      </a>
    </div>
  );
}
