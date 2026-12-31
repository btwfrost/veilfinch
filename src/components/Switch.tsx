import { Download, ShieldCheck, Check } from 'lucide-react';
import { Reveal } from './Reveal';
import { DOWNLOAD_URL, GITHUB_URL } from '@/data/site';

const STEPS = [
  {
    icon: Download,
    title: 'Run the installer.',
    body: 'Download Veilfinch-Setup.exe and run it. It installs for your Windows account and adds a Veilfinch shortcut. Your other browser stays where it is, with all its data.',
  },
  {
    icon: ShieldCheck,
    title: 'Bring your bookmarks.',
    body: 'In Veilfinch open the menu (≡) > Settings > General > Import browser data, pick Chrome, Edge or Firefox and click Import. Checked in 0.4.4: Chrome brings bookmarks and history, Edge brings favorites and history, Firefox brings bookmarks, history and form history. Firefox passwords, cookies and open tabs are not imported; Chrome passwords come through Chrome’s own CSV export, not directly.',
  },
  {
    icon: Check,
    title: 'Make it your default.',
    body: 'In Settings > General click “Make default”, so links from other apps open in Veilfinch. Pin it to the taskbar if you like. Ctrl+Shift+P opens a Private window at any time.',
  },
];

export function Switch() {
  return (
    <section className="section section--paper" id="switch" aria-labelledby="switch-title">
      <div className="container">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">Switch from Chrome, Edge or Firefox</span>
            <h2 id="switch-title">
              Three steps.
              <br />
              <em>About two minutes.</em>
            </h2>
          </div>
          <p className="section-lead">
            Moving browsers looks hard. It is not. Veilfinch installs next to your current browser,
            leaves it alone, and brings your bookmarks and history with you.
          </p>
        </Reveal>

        <ol className="switch-steps">
          {STEPS.map((step, index) => (
            <Reveal as="li" className="switch-step" delay={40 + index * 60} key={step.title}>
              <span className="switch-num" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
              {index === 0 && (
                <a href={DOWNLOAD_URL} className="btn btn--lime btn--sm" download>
                  <Download size={14} strokeWidth={2.3} aria-hidden="true" />
                  Get Veilfinch-Setup.exe
                </a>
              )}
            </Reveal>
          ))}
        </ol>

        <Reveal className="switch-alt" delay={140}>
          <div>
            <b>Prefer the command line? Scoop works too.</b>
            <p>
              <code>scoop bucket add veilfinch https://github.com/btwfrost/veilfinch</code> then{' '}
              <code>scoop install veilfinch</code>. The portable ZIP is on{' '}
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                GitHub Releases
              </a>
              . The installer is unsigned for now, so Windows SmartScreen asks once before the first
              start.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
