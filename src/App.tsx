import { Nav } from './components/Nav';
import { Hero } from './components/Hero';
import {
  Compare,
  DownloadProof,
  Faq,
  Features,
  FinalCta,
  PrivacyPromise,
  TrustStrip,
} from './components/Sections';
import { Switch } from './components/Switch';
import { Footer } from './components/Footer';
import { DownloadBar } from './components/DownloadBar';

export default function App() {
  return (
    <div className="site" id="top">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <TrustStrip />
        <DownloadProof />
        <Features />
        <Switch />
        <Compare />
        <PrivacyPromise />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <DownloadBar />
    </div>
  );
}
