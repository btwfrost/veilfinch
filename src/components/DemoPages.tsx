import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Eraser,
  LockKeyhole,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LogoMark } from './Logo';
import { DOWNLOAD_URL } from '@/data/site';
import { QUICK_SEARCH, type DemoTab } from '@/data/demo';

interface DemoPageProps {
  tab: DemoTab;
  activeBlocked: number;
  onOpenPage: (page: 'start' | 'article' | 'shop' | 'news') => void;
  onSearch: (query: string) => void;
  onOpenPanel: () => void;
  onWipe: () => void;
  onToast: (message: string) => void;
}

export function DemoPageView(props: DemoPageProps) {
  switch (props.tab.page) {
    case 'start':
      return <StartPage {...props} />;
    case 'article':
      return <ArticlePage {...props} />;
    case 'shop':
      return <ShopPage {...props} />;
    case 'news':
      return <NewsPage {...props} />;
    case 'search':
      return <SearchPage {...props} />;
    case 'external':
    default:
      return <ExternalPage {...props} />;
  }
}

/* ------------------------------------------------------------------ */
/* Start page                                                          */
/* ------------------------------------------------------------------ */

function StartPage({ onOpenPage, onSearch, onOpenPanel, onWipe }: DemoPageProps) {
  const [query, setQuery] = useState('');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onSearch(query.trim() || QUICK_SEARCH);
  };

  const links: Array<{
    label: string;
    hint: string;
    icon: React.ReactNode;
    className: string;
    action: () => void;
    testId: string;
  }> = [
    {
      label: 'Field Notes',
      hint: 'fieldnotes.press',
      icon: <span className="ql-letter">F</span>,
      className: 'ql-article',
      action: () => onOpenPage('article'),
      testId: 'quick-article',
    },
    {
      label: 'Kestrel Supply',
      hint: 'kestrelsupply.com',
      icon: <span className="ql-letter ql-letter--serif">K</span>,
      className: 'ql-shop',
      action: () => onOpenPage('shop'),
      testId: 'quick-shop',
    },
    {
      label: 'Morning Post',
      hint: 'morningpost.news',
      icon: <span className="ql-letter ql-letter--serif">M</span>,
      className: 'ql-news',
      action: () => onOpenPage('news'),
      testId: 'quick-news',
    },
    {
      label: 'Try a search',
      hint: 'Private search, no history',
      icon: <Search size={18} strokeWidth={2.1} />,
      className: 'ql-search',
      action: () => onSearch(QUICK_SEARCH),
      testId: 'quick-search',
    },
    {
      label: 'Privacy report',
      hint: 'See what was blocked',
      icon: <ShieldCheck size={19} strokeWidth={2.1} />,
      className: 'ql-panel',
      action: onOpenPanel,
      testId: 'quick-panel',
    },
    {
      label: 'Wipe session',
      hint: 'Start from zero, now',
      icon: <Eraser size={18} strokeWidth={2.1} />,
      className: 'ql-wipe',
      action: onWipe,
      testId: 'quick-wipe',
    },
  ];

  return (
    <div className="pg pg-start">
      <div className="pg-start-top">
        <span className="pg-private-pill">
          <LockKeyhole size={12} strokeWidth={2.4} />
          Private session
        </span>
        <span className="pg-start-date">Private windows keep no history or search history.</span>
      </div>

      <div className="pg-start-main">
        <div className="pg-start-brand">
          <LogoMark size={54} />
          <div>
            <div className="pg-start-kicker">Good to see you</div>
            <h2 className="pg-start-title">
              A clean start. <em>Private from here.</em>
            </h2>
          </div>
        </div>

        <form className="pg-search" onSubmit={submit} role="search">
          <Search size={18} strokeWidth={2.2} aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search privately, or type a site address above"
            aria-label="Search privately in the preview"
            data-testid="start-search-input"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" aria-label="Search">
            <ArrowRight size={17} strokeWidth={2.4} />
          </button>
        </form>

        <div className="pg-quick-grid">
          {links.map((link) => (
            <button
              key={link.label}
              type="button"
              className={`pg-quick ${link.className}`}
              onClick={link.action}
              data-testid={link.testId}
            >
              <span className="pg-quick-icon">{link.icon}</span>
              <span className="pg-quick-copy">
                <b>{link.label}</b>
                <small>{link.hint}</small>
              </span>
              <ArrowUpRight size={15} className="pg-quick-arrow" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      <div className="pg-start-foot">
        <div>
          <ShieldCheck size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>Tracker shield on</span>
        </div>
        <div>
          <Eraser size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>Tracking tags removed from links</span>
        </div>
        <div>
          <LockKeyhole size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>Private windows keep nothing</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Field Notes article                                                 */
/* ------------------------------------------------------------------ */

function ArticlePage({ activeBlocked, onOpenPage, onOpenPanel }: DemoPageProps) {
  return (
    <article className="pg pg-article">
      <header className="pg-art-masthead">
        <span className="pg-art-logo">Field Notes</span>
        <nav aria-label="Field Notes sections">
          <span>Cities</span>
          <span>Nature</span>
          <span>Ideas</span>
        </nav>
        <span className="pg-art-pill">Independent journal</span>
      </header>

      <div className="pg-art-head">
        <div className="pg-art-cat">Cities · 6 min read</div>
        <h2>The city after the last train</h2>
        <p className="pg-art-standfirst">
          When the streets empty, a different city appears. We walked home at dawn to see who
          stays behind.
        </p>
        <div className="pg-art-byline">
          <span className="pg-avatar">MH</span>
          <span>
            By <b>Mira Halden</b> · Photographs by Tomas Vale
          </span>
        </div>
      </div>

      <figure className="pg-art-figure">
        <img
          src="/images/field-notes-city.jpg"
          alt="A quiet cobbled street at sunrise with two small birds on a wire"
          draggable={false}
        />
        <figcaption>05:42. The first tram is still an hour away.</figcaption>
      </figure>

      <div className="pg-art-body-grid">
        <div className="pg-art-body">
          <p>
            <span className="pg-dropcap">T</span>he bakery on the corner is the first thing to
            wake. Before the shutters go up, its light falls across the wet cobbles and makes a
            small, warm room of the whole street.
          </p>
          <p>
            A finch lands on the tram wire. It sings twice, checks the empty road, and sings
            again. For a few minutes the city belongs to the people who sweep it, the bakers,
            and the birds.
          </p>
          <blockquote>
            “Nobody is watching at five in the morning. It is the only hour when the city feels
            like it is yours.”
          </blockquote>
          <p>
            By six, the first trams hum in from the east. Shopkeepers stack chairs on tables.
            The street fills. Nothing about the morning leaves a mark — except, maybe, the habit
            of looking up.
          </p>
        </div>

        <aside className="pg-art-aside">
          <div className="pg-blocked-card">
            <div className="pg-blocked-top">
              <ShieldCheck size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>Veilfinch blocked {Math.max(activeBlocked, 1)} trackers here</span>
            </div>
            <p>Ad slot removed. No pixels, no session replay, no social widget.</p>
            <button type="button" onClick={onOpenPanel}>
              See the report
              <ArrowRight size={13} strokeWidth={2.4} />
            </button>
          </div>

          <div className="pg-side-story">
            <span className="pg-side-kicker">Also in Culture</span>
            <button type="button" onClick={() => onOpenPage('news')}>
              <img
                src="/images/morning-post-library.jpg"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span>
                <b>The library that stays open till midnight</b>
                <small>Morning Post · 4 min read</small>
              </span>
            </button>
          </div>

          <div className="pg-side-quiet">
            <Sparkles size={16} strokeWidth={2.1} aria-hidden="true" />
            <span>This page took 0 tracking cookies from your visit.</span>
          </div>
        </aside>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Kestrel Supply shop                                                 */
/* ------------------------------------------------------------------ */

function ShopPage({ activeBlocked, onOpenPanel, onToast }: DemoPageProps) {
  const [added, setAdded] = useState(false);

  const addToPack = () => {
    setAdded(true);
    onToast('Added in the preview. Checkout is not connected.');
  };

  return (
    <div className="pg pg-shop">
      <header className="pg-shop-masthead">
        <span className="pg-shop-logo">
          Kestrel <em>Supply</em>
        </span>
        <nav aria-label="Kestrel Supply sections">
          <span>Packs</span>
          <span>Carry</span>
          <span>Journal</span>
        </nav>
        <span className="pg-shop-cart">Pack · {added ? 1 : 0}</span>
      </header>

      <div className="pg-shop-grid">
        <div className="pg-shop-photo">
          <img
            src="/images/kestrel-pack.jpg"
            alt="Olive canvas field backpack with tan leather straps"
            draggable={false}
          />
          <span className="pg-shop-flag">Bestseller</span>
        </div>

        <div className="pg-shop-info">
          <div className="pg-shop-cat">Field collection · No. 04</div>
          <h2>The Field Pack</h2>
          <div className="pg-shop-price">
            $128 <span>Free shipping · 10-year repairs</span>
          </div>
          <p>
            Waxed olive canvas, brass buckles and enough room for a laptop, a flask and a day
            off. Built to be carried for years, not seasons.
          </p>
          <div className="pg-shop-colours" aria-label="Available colours">
            <span className="is-active">Olive</span>
            <span>Clay</span>
            <span>Ink</span>
          </div>
          <button
            type="button"
            className={`pg-shop-add ${added ? 'is-added' : ''}`}
            onClick={addToPack}
            data-testid="demo-add-to-pack"
          >
            {added ? (
              <>
                <Check size={17} strokeWidth={2.6} /> Added to your pack
              </>
            ) : (
              <>
                Add to pack — $128 <ArrowRight size={17} strokeWidth={2.4} />
              </>
            )}
          </button>

          <div className="pg-blocked-card pg-blocked-card--shop">
            <div className="pg-blocked-top">
              <ShieldCheck size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>Veilfinch blocked {Math.max(activeBlocked, 1)} retail trackers</span>
            </div>
            <p>No retargeting tag. No affiliate beacon. The price stays the same.</p>
            <button type="button" onClick={onOpenPanel}>
              See the report <ArrowRight size={13} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Morning Post article                                                */
/* ------------------------------------------------------------------ */

function NewsPage({ activeBlocked, onOpenPage, onOpenPanel }: DemoPageProps) {
  return (
    <article className="pg pg-news">
      <div className="pg-news-topline">
        <span>Tuesday brief</span>
        <span>Independent since 1904</span>
      </div>
      <header className="pg-news-masthead">
        <span className="pg-news-logo">The Morning Post</span>
        <button type="button" className="pg-news-open" onClick={() => onOpenPage('article')}>
          Read Field Notes <ArrowUpRight size={13} strokeWidth={2.4} />
        </button>
      </header>

      <div className="pg-news-hero">
        <div className="pg-news-copy">
          <div className="pg-art-cat">Culture · 4 min read</div>
          <h2>The library that stays open till midnight</h2>
          <p className="pg-art-standfirst">
            In a city that never quite switches off, one reading room has become an unlikely
            refuge for students, night-shift nurses and the simply restless.
          </p>
          <div className="pg-art-byline">
            <span className="pg-avatar pg-avatar--light">JL</span>
            <span>
              By <b>Jonas Lied</b> · Photographs by Ana Petrov
            </span>
          </div>
        </div>
        <figure>
          <img
            src="/images/morning-post-library.jpg"
            alt="A warm public library reading room at dusk with green walls and brass lamps"
            draggable={false}
          />
          <figcaption>The west reading room, a quarter to ten.</figcaption>
        </figure>
      </div>

      <div className="pg-news-body">
        <p>
          <span className="pg-dropcap">A</span>t ten minutes to midnight, the lamps are still on.
          A nursing student turns a page. Two teenagers share one pair of headphones. At the
          long oak table by the window, someone is writing a letter by hand.
        </p>
        <p>
          The library was not always open this late. The change began as a six-month trial for
          exam season. Three years on, the night shift has become the quietest and busiest part
          of its day.
        </p>
        <div className="pg-news-callout">
          <div className="pg-blocked-top">
            <ShieldCheck size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>{Math.max(activeBlocked, 8)} trackers stopped on this page</span>
          </div>
          <p>
            No pop-up asking you to “accept all”. No scroll-history script. Just the story.
          </p>
          <button type="button" onClick={onOpenPanel}>
            Open privacy report <ArrowRight size={13} strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Simulated private search                                            */
/* ------------------------------------------------------------------ */

const SEARCH_CATALOG: Array<{
  page: 'article' | 'news' | 'shop' | 'start';
  site: string;
  url: string;
  title: string;
  snippet: string;
  keywords: string;
}> = [
  {
    page: 'article',
    site: 'fieldnotes.press',
    url: 'fieldnotes.press › cities',
    title: 'The city after the last train — Field Notes',
    snippet:
      'A dawn walk through empty streets, warm bakery light and the small birds that own the hour before the first tram.',
    keywords: 'city cities quiet dawn field notes walk street finch bird morning',
  },
  {
    page: 'news',
    site: 'morningpost.news',
    url: 'morningpost.news › culture',
    title: 'The library that stays open till midnight — The Morning Post',
    snippet:
      'Inside the reading room that became a refuge for night-shift nurses, students and the simply restless.',
    keywords: 'library book books culture night midnight news morning post reading',
  },
  {
    page: 'shop',
    site: 'kestrelsupply.com',
    url: 'kestrelsupply.com › packs',
    title: 'The Field Pack — Kestrel Supply',
    snippet:
      'Waxed olive canvas, brass buckles and a ten-year repair promise. A quiet everyday carry for work and weekends.',
    keywords: 'shop pack bag backpack kestrel supply carry travel quiet browser windows',
  },
  {
    page: 'start',
    site: 'veilfinch.com',
    url: 'veilfinch.com › how-it-works',
    title: 'How Veilfinch keeps browsing private — Veilfinch',
    snippet:
      'Tracker blocking, tracking-tag removal and a session that clears on exit. See what the browser does and does not hide.',
    keywords: 'veilfinch private privacy browser windows quiet browser tracking shield',
  },
];

function SearchPage({ tab, onOpenPage, onOpenPanel }: DemoPageProps) {
  const query = tab.query ?? QUICK_SEARCH;
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  const scored = SEARCH_CATALOG.map((item, index) => {
    const haystack = `${item.title} ${item.snippet} ${item.keywords}`.toLowerCase();
    const score = words.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0);
    return { item, score, index };
  }).sort((a, b) => b.score - a.score || a.index - b.index);

  return (
    <div className="pg pg-results">
      <div className="pg-results-head">
        <div className="pg-results-brand">
          <LogoMark size={30} />
          <span>Private search</span>
        </div>
        <span className="pg-results-chip">Simulated preview results</span>
      </div>

      <div className="pg-results-query">
        <span>Results for</span>
        <h2>“{query}”</h2>
      </div>
      <p className="pg-results-note">
        This concept preview searches its own sample pages. The Windows prototype sends real
        searches to DuckDuckGo.
      </p>

      <div className="pg-results-list">
        {scored.map(({ item }) => (
          <button
            key={item.site + item.title}
            type="button"
            className="pg-result"
            onClick={() => (item.page === 'start' ? onOpenPanel() : onOpenPage(item.page))}
          >
            <span className="pg-result-site">
              <span className="pg-result-favicon">{item.site[0].toUpperCase()}</span>
              {item.url}
            </span>
            <span className="pg-result-title">{item.title}</span>
            <span className="pg-result-snippet">{item.snippet}</span>
          </button>
        ))}
      </div>

      <div className="pg-results-footer">
        <Bookmark size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>0 searches saved. 2 implied trackers blocked while these results loaded.</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Honest "not in this preview" page                                   */
/* ------------------------------------------------------------------ */

function ExternalPage({ tab, onOpenPage, onSearch }: DemoPageProps) {
  const url = tab.url;

  const trySearch = () => {
    let term = tab.title;
    try {
      term = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // Keep the tab title as the search term.
    }
    onSearch(term);
  };

  return (
    <div className="pg pg-external">
      <div className="pg-external-card">
        <LogoMark size={58} />
        <span className="pg-eyebrow">Not in this concept preview</span>
        <h2>
          This demo only opens <em>its own sample pages.</em>
        </h2>
        <p>
          You asked for <code>{url || 'an address'}</code>. The preview cannot load real
          websites. The Windows prototype can, with the same shield, link cleaner, normal and
          Private windows, and import from other browsers.
        </p>
        <div className="pg-external-actions">
          <a href={DOWNLOAD_URL} className="btn btn--ink btn--sm" download>
            Download the Windows prototype
            <ArrowUpRight size={15} strokeWidth={2.4} />
          </a>
          <button type="button" className="btn btn--ghost-ink btn--sm" onClick={() => onOpenPage('start')}>
            Back to Start
          </button>
        </div>
        <button type="button" className="pg-external-search" onClick={trySearch}>
          <Search size={14} strokeWidth={2.3} aria-hidden="true" />
          Search the sample pages for “{tab.title}”
        </button>
      </div>
    </div>
  );
}

