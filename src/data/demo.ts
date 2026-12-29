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
  /** Tracking tags that are stripped when this page opens from the default demo links. */
  params: string[];
}

export const PAGES: Record<PageId, PageDef> = {
  start: {
    title: 'New private tab',
    url: '',
    domain: '',
    trackers: [],
    params: [],
  },
  article: {
    title: 'The city after the last train',
    url: 'https://fieldnotes.press/the-city-after-the-last-train',
    domain: 'fieldnotes.press',
    trackers: ['adnexus', 'pixelpulse', 'metricmoth', 'heatmaphq', 'socialsync'],
    params: ['utm_source', 'utm_campaign'],
  },
  shop: {
    title: 'The Field Pack — Kestrel Supply',
    url: 'https://kestrelsupply.com/packs/field-pack',
    domain: 'kestrelsupply.com',
    trackers: ['adnexus', 'retargetly', 'clickrail', 'affiliatebeacon'],
    params: ['utm_source', 'fbclid', 'gclid'],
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
    params: ['utm_medium', 'mc_cid'],
  },
  search: {
    title: 'Private search',
    url: '',
    domain: 'search.veilfinch.test',
    trackers: ['adnexus', 'metricmoth'],
    params: [],
  },
  external: {
    title: 'Not in the preview',
    url: '',
    domain: '',
    trackers: [],
    params: [],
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
  cleanedParams: string[];
}

const EXACT_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'twclid',
  'yclid',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'vero_id',
  'oly_enc_id',
  'oly_anon_id',
  'srsltid',
]);

const TRACKING_PREFIXES = ['utm_', 'pk_', 'mtm_', 'hsa_'];

export function stripTracking(rawUrl: string): { cleanUrl: string; removed: string[] } {
  try {
    const url = new URL(rawUrl);
    const removed: string[] = [];
    const keys = Array.from(url.searchParams.keys());
    for (const key of keys) {
      const lower = key.toLowerCase();
      if (EXACT_TRACKING_PARAMS.has(lower) || TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
        url.searchParams.delete(key);
        if (!removed.includes(key)) removed.push(key);
      }
    }
    let cleanUrl = url.toString();
    if (cleanUrl.endsWith('?')) cleanUrl = cleanUrl.slice(0, -1);
    return { cleanUrl, removed };
  } catch {
    return { cleanUrl: rawUrl, removed: [] };
  }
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

export interface ResolvedAddress {
  entry: HistoryEntry;
  cleanedParams: string[];
}

const DEMO_HOSTS: Array<{ pattern: RegExp; page: PageId }> = [
  { pattern: /(^|\.)fieldnotes\.press$/i, page: 'article' },
  { pattern: /(^|\.)kestrelsupply\.com$/i, page: 'shop' },
  { pattern: /(^|\.)morningpost\.news$/i, page: 'news' },
];

/**
 * Resolve text typed in the concept browser's address bar.
 * Known demo domains open their sample page. Real unknown domains show an
 * honest "not in this preview" page. Everything else becomes a private search.
 */
export function resolveAddress(rawInput: string): ResolvedAddress {
  const raw = rawInput.trim();
  if (!raw) return { entry: entryForPage('start'), cleanedParams: [] };

  if (/^veilfinch:\/\//i.test(raw)) {
    const searchMatch = raw.match(/^veilfinch:\/\/search\?q=(.+)$/i);
    if (searchMatch) {
      const query = safeDecode(searchMatch[1]);
      if (query) return { entry: makeSearchEntry(query), cleanedParams: [] };
    }
    return { entry: entryForPage('start'), cleanedParams: [] };
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  const looksLikeHost =
    !/\s/.test(raw) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(raw);

  if (!hasScheme && !looksLikeHost) {
    return { entry: makeSearchEntry(raw), cleanedParams: [] };
  }

  try {
    const candidate = hasScheme ? raw : `https://${raw}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { entry: makeSearchEntry(raw), cleanedParams: [] };
    }
    const { cleanUrl, removed } = stripTracking(candidate);
    const host = parsed.hostname.replace(/^www\./i, '');

    for (const item of DEMO_HOSTS) {
      if (item.pattern.test(host)) {
        return { entry: entryForPage(item.page), cleanedParams: removed };
      }
    }

    if (/(^|\.)veilfinch\.(com|test)$/i.test(host)) {
      return { entry: entryForPage('start'), cleanedParams: removed };
    }

    return {
      entry: {
        page: 'external',
        title: truncate(host || 'Not in the preview', 28),
        url: cleanUrl,
      },
      cleanedParams: removed,
    };
  } catch {
    return { entry: makeSearchEntry(raw), cleanedParams: [] };
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function makeTab(
  id: string,
  page: PageId,
  visitId: number,
  cleanedParams: string[] = [],
): DemoTab {
  const entry = entryForPage(page);
  return {
    id,
    page,
    title: entry.title,
    url: entry.url,
    visitId,
    history: [entry],
    historyIndex: 0,
    cleanedParams,
  };
}

export const INITIAL_ACTIVE_TAB = 'tab-start';

export function createInitialTabs(): DemoTab[] {
  return [
    makeTab('tab-start', 'start', 1),
    makeTab('tab-article', 'article', 2, PAGES.article.params),
    makeTab('tab-shop', 'shop', 3, PAGES.shop.params),
  ];
}

export function createStartTab(id: string, visitId: number): DemoTab {
  return makeTab(id, 'start', visitId);
}

export const QUICK_SEARCH = 'quiet browser for windows';
