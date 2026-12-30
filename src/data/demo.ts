export type PageId = 'start' | 'article' | 'shop' | 'news' | 'search' | 'external';

export type TrackerTone = 'lime' | 'dawn' | 'mist' | 'rose' | 'sky' | 'sand';

export interface TrackerDef {
  id: string;
  name: string;
  category: string;
  domain: string;
  tone: TrackerTone;
}

export const TRACKERS: Record<string, TrackerDef> = {
  adnexus: {
    id: 'adnexus',
    name: 'AdNexus',
    category: 'Advertising',
    domain: 'ads.adnexus.test',
    tone: 'dawn',
  },
  pixelpulse: {
    id: 'pixelpulse',
    name: 'PixelPulse',
    category: 'Social pixel',
    domain: 'pixel.pixelpulse.test',
    tone: 'rose',
  },
  metricmoth: {
    id: 'metricmoth',
    name: 'MetricMoth',
    category: 'Analytics',
    domain: 'collect.metricmoth.test',
    tone: 'sky',
  },
  heatmaphq: {
    id: 'heatmaphq',
    name: 'HeatMapHQ',
    category: 'Session replay',
    domain: 'cdn.heatmaphq.test',
    tone: 'lime',
  },
  socialsync: {
    id: 'socialsync',
    name: 'SocialSync',
    category: 'Social widget',
    domain: 'widgets.socialsync.test',
    tone: 'sand',
  },
  retargetly: {
    id: 'retargetly',
    name: 'Retargetly',
    category: 'Retargeting',
    domain: 'tags.retargetly.test',
    tone: 'mist',
  },
  clickrail: {
    id: 'clickrail',
    name: 'ClickRail',
    category: 'Ad attribution',
    domain: 'track.clickrail.test',
    tone: 'dawn',
  },
  affiliatebeacon: {
    id: 'affiliatebeacon',
    name: 'AffiliateBeacon',
    category: 'Affiliate tracking',
    domain: 'beacon.affiliatebeacon.test',
    tone: 'sky',
  },
};

export interface PageDef {
  title: string;
  url: string;
  domain: string;
  trackers: string[];
}

export const PAGES: Record<PageId, PageDef> = {
  start: {
    title: 'New private tab',
    url: '',
    domain: '',
    trackers: [],
  },
  article: {
    title: 'The city after the last train',
    url: 'https://fieldnotes.press/the-city-after-the-last-train',
    domain: 'fieldnotes.press',
    trackers: ['adnexus', 'pixelpulse', 'metricmoth', 'heatmaphq', 'socialsync'],
  },
  shop: {
    title: 'The Field Pack — Kestrel Supply',
    url: 'https://kestrelsupply.com/packs/field-pack',
    domain: 'kestrelsupply.com',
    trackers: ['adnexus', 'retargetly', 'clickrail', 'affiliatebeacon'],
  },
  news: {
    title: 'The library open till midnight',
    url: 'https://morningpost.news/culture/library-till-midnight',
    domain: 'morningpost.news',
    trackers: [
      'adnexus',
      'metricmoth',
      'socialsync',
      'heatmaphq',
      'pixelpulse',
      'clickrail',
      'retargetly',
      'affiliatebeacon',
    ],
  },
  search: {
    title: 'Private search',
    url: '',
    domain: 'search.veilfinch.test',
    trackers: ['adnexus', 'metricmoth'],
  },
  external: {
    title: 'Not in the preview',
    url: '',
    domain: '',
    trackers: [],
  },
};

export interface HistoryEntry {
  page: PageId;
  title: string;
  url: string;
  query?: string;
}

export interface DemoTab {
  id: string;
  page: PageId;
  title: string;
  url: string;
  query?: string;
  visitId: number;
  history: HistoryEntry[];
  historyIndex: number;
}

export function entryForPage(page: PageId, query?: string): HistoryEntry {
  const def = PAGES[page];
  return { page, title: def.title, url: def.url, query };
}

function truncate(value: string, max = 34): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function makeSearchEntry(query: string): HistoryEntry {
  const clean = query.trim();
  return {
    page: 'search',
    title: `Search: ${truncate(clean)}`,
    url: `https://search.veilfinch.test/?q=${encodeURIComponent(clean)}`,
    query: clean,
  };
}

const DEMO_HOSTS: Array<{ pattern: RegExp; page: PageId }> = [
  { pattern: /(^|\.)fieldnotes\.press$/i, page: 'article' },
  { pattern: /(^|\.)kestrelsupply\.com$/i, page: 'shop' },
  { pattern: /(^|\.)morningpost\.news$/i, page: 'news' },
];

/**
 * Resolve text typed in the concept browser's address bar.
 * Known demo domains open their sample page. Real unknown domains show an
 * honest "not in this preview" page with the address exactly as typed. This
 * preview does not strip query parameters; the real browser adds no link
 * cleaner, and the engine's own list only drops well-known tracking tags.
 * Everything else becomes a private search.
 */
export function resolveAddress(rawInput: string): HistoryEntry {
  const raw = rawInput.trim();
  if (!raw) return entryForPage('start');

  if (/^veilfinch:\/\//i.test(raw)) {
    const searchMatch = raw.match(/^veilfinch:\/\/search\?q=(.+)$/i);
    if (searchMatch) {
      const query = safeDecode(searchMatch[1]);
      if (query) return makeSearchEntry(query);
    }
    return entryForPage('start');
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  const looksLikeHost =
    !/\s/.test(raw) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(raw);

  if (!hasScheme && !looksLikeHost) {
    return makeSearchEntry(raw);
  }

  try {
    const candidate = hasScheme ? raw : `https://${raw}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return makeSearchEntry(raw);
    }
    const host = parsed.hostname.replace(/^www\./i, '');

    for (const item of DEMO_HOSTS) {
      if (item.pattern.test(host)) {
        return entryForPage(item.page);
      }
    }

    if (/(^|\.)veilfinch\.(com|test)$/i.test(host)) {
      return entryForPage('start');
    }

    return {
      page: 'external',
      title: truncate(host || 'Not in the preview', 28),
      url: candidate,
    };
  } catch {
    return makeSearchEntry(raw);
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function makeTab(id: string, page: PageId, visitId: number): DemoTab {
  const entry = entryForPage(page);
  return {
    id,
    page,
    title: entry.title,
    url: entry.url,
    visitId,
    history: [entry],
    historyIndex: 0,
  };
}

export const INITIAL_ACTIVE_TAB = 'tab-start';

export function createInitialTabs(): DemoTab[] {
  return [
    makeTab('tab-start', 'start', 1),
    makeTab('tab-article', 'article', 2),
    makeTab('tab-shop', 'shop', 3),
  ];
}

export function createStartTab(id: string, visitId: number): DemoTab {
  return makeTab(id, 'start', visitId);
}

export const QUICK_SEARCH = 'quiet browser for windows';
