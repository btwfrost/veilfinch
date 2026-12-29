import { Nav } from './components/Nav';
import { Hero } from './components/Hero';
import {
  Compare,
  Faq,
  Features,
  FinalCta,
  Pricing,
  PrivacyPromise,
  TrustStrip,
} from './components/Sections';
import { Footer } from './components/Footer';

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
        <Features />
        <Compare />
        <PrivacyPromise />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
