import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eraser,
  Globe,
  Home,
  Lock,
  LockKeyhole,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { LogoMark } from './Logo';
import { DemoPageView } from './DemoPages';
import {
  INITIAL_ACTIVE_TAB,
  PAGES,
  QUICK_SEARCH,
  TRACKERS,
  createInitialTabs,
  createStartTab,
  entryForPage,
  makeSearchEntry,
  resolveAddress,
  type DemoTab,
  type HistoryEntry,
  type PageId,
} from '@/data/demo';

interface BlockEvent {
  id: string;
  tabId: string;
  visitId: number;
  trackerId: string;
  page: PageId;
}

interface CleanEvent {
  id: string;
  tabId: string;
  visitId: number;
  params: string[];
}

function PageFavicon({ page }: { page: PageId }) {
  switch (page) {
    case 'start':
      return <LogoMark size={14} className="fav-logo" />;
    case 'article':
      return <span className="fav fav--article">F</span>;
    case 'shop':
      return <span className="fav fav--shop">K</span>;
    case 'news':
      return <span className="fav fav--news">M</span>;
    case 'search':
      return (
        <span className="fav fav--search">
          <Search size={9} strokeWidth={3.4} aria-hidden="true" />
        </span>
      );
    case 'external':
    default:
      return (
        <span className="fav fav--external">
          <Globe size={9} strokeWidth={2.8} aria-hidden="true" />
        </span>
      );
  }
}

function tabLabel(tab: DemoTab): string {
  return PAGES[tab.page].title || tab.title || 'New private tab';
}

export function BrowserDemo() {
  const [tabs, setTabs] = useState<DemoTab[]>(createInitialTabs);
  const [activeId, setActiveId] = useState<string>(INITIAL_ACTIVE_TAB);
  const [events, setEvents] = useState<BlockEvent[]>([]);
  const [cleanEvents, setCleanEvents] = useState<CleanEvent[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const tabsRef = useRef(tabs);
  const visitSeq = useRef(100);
  const tabSeq = useRef(10);
  const timers = useRef<Map<string, number[]>>(new Map());
  const toastTimer = useRef<number | null>(null);

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  const commitTabs = useCallback((next: DemoTab[]) => {
    tabsRef.current = next;
    setTabs(next);
  }, []);

  const clearForTab = useCallback((tabId: string) => {
    const pending = timers.current.get(tabId);
    if (pending) {
      pending.forEach((id) => window.clearTimeout(id));
      timers.current.delete(tabId);
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    timers.current.forEach((pending) => pending.forEach((id) => window.clearTimeout(id)));
    timers.current.clear();
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  /**
   * Schedule the tracker-block events for one page visit. Requests arrive a
   * few hundred milliseconds apart, the way they would on a real page load.
   * Each event has a stable id, so React Strict Mode cannot double-count it.
   */
  const scheduleVisit = useCallback(
    (tabId: string, visitId: number, page: PageId, cleanedParams: string[] = []) => {
      clearForTab(tabId);
      const scheduled: number[] = [];
      const trackerIds = PAGES[page].trackers;

      trackerIds.forEach((trackerId, index) => {
        const timer = window.setTimeout(
          () => {
            const id = `${tabId}:${visitId}:${trackerId}`;
            setEvents((previous) => {
              if (previous.some((event) => event.id === id)) return previous;
              return [...previous, { id, tabId, visitId, trackerId, page }];
            });
          },
          520 + index * 240,
        );
        scheduled.push(timer);
      });

      if (cleanedParams.length > 0) {
        const timer = window.setTimeout(() => {
          const id = `clean:${tabId}:${visitId}`;
          setCleanEvents((previous) => {
            if (previous.some((event) => event.id === id)) return previous;
            return [...previous, { id, tabId, visitId, params: cleanedParams }];
          });
        }, 240);
        scheduled.push(timer);
      }

      timers.current.set(tabId, scheduled);
    },
    [clearForTab],
  );

  // Load the pre-opened Field Notes and Kestrel Supply tabs once.
  useEffect(() => {
    const initial = createInitialTabs();
    initial.forEach((tab) => {
      if (tab.page !== 'start') {
        scheduleVisit(tab.id, tab.visitId, tab.page, tab.cleanedParams);
      }
    });
    return () => clearAllTimers();
  }, [clearAllTimers, scheduleVisit]);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // Keep the address bar in sync with the active tab.
  useEffect(() => {
    setAddress(activeTab ? activeTab.url : '');
  }, [activeTab?.id, activeTab?.url]);

  // Escape closes the privacy report.
  useEffect(() => {
    if (!panelOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panelOpen]);

  const openEntry = useCallback(
    (
      tabId: string,
      entry: HistoryEntry,
      options: { push: boolean; cleanedParams?: string[] },
    ) => {
      const tab = tabsRef.current.find((item) => item.id === tabId);
      if (!tab) return;

      let history: HistoryEntry[];
      let historyIndex: number;
      if (options.push) {
        history = [...tab.history.slice(0, tab.historyIndex + 1), entry].slice(-30);
        historyIndex = history.length - 1;
      } else {
        history = [...tab.history];
        if (history.length === 0) {
          history = [entry];
          historyIndex = 0;
        } else {
          history[tab.historyIndex] = entry;
          historyIndex = tab.historyIndex;
        }
      }

      const visitId = ++visitSeq.current;
      const cleanedParams = options.cleanedParams ?? [];
      const nextTab: DemoTab = {
        ...tab,
        page: entry.page,
        title: entry.title,
        url: entry.url,
        query: entry.query,
        visitId,
        history,
        historyIndex,
        cleanedParams,
      };

      commitTabs(tabsRef.current.map((item) => (item.id === tabId ? nextTab : item)));
      scheduleVisit(tabId, visitId, entry.page, cleanedParams);
      setActiveId(tabId);
      setPanelOpen(false);
    },
    [commitTabs, scheduleVisit],
  );

  const openPage = useCallback(
    (page: 'start' | 'article' | 'shop' | 'news') => {
      const entry = entryForPage(page);
      const cleanedParams = page === 'start' ? [] : PAGES[page].params;
      openEntry(activeId, entry, { push: true, cleanedParams });
    },
    [activeId, openEntry],
  );

  const search = useCallback(
    (query: string) => {
      const clean = query.trim() || QUICK_SEARCH;
      openEntry(activeId, makeSearchEntry(clean), { push: true, cleanedParams: [] });
    },
    [activeId, openEntry],
  );

  const submitAddress = (event: React.FormEvent) => {
    event.preventDefault();
    const resolved = resolveAddress(address);
    openEntry(activeId, resolved.entry, {
      push: true,
      cleanedParams: resolved.cleanedParams,
    });
    if (resolved.cleanedParams.length > 0) {
      const count = resolved.cleanedParams.length;
      showToast(
        `${count} tracking ${count === 1 ? 'tag' : 'tags'} removed from this link before it opened.`,
      );
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const goHistory = (delta: -1 | 1) => {
    const tab = tabsRef.current.find((item) => item.id === activeId);
    if (!tab) return;
    const targetIndex = tab.historyIndex + delta;
    const target = tab.history[targetIndex];
    if (!target) return;

    const visitId = ++visitSeq.current;
    const nextTab: DemoTab = {
      ...tab,
      page: target.page,
      title: target.title,
      url: target.url,
      query: target.query,
      visitId,
      historyIndex: targetIndex,
      cleanedParams: [],
    };
    commitTabs(tabsRef.current.map((item) => (item.id === tab.id ? nextTab : item)));
    scheduleVisit(tab.id, visitId, target.page, []);
    setPanelOpen(false);
  };

  const reload = () => {
    const tab = tabsRef.current.find((item) => item.id === activeId);
    if (!tab) return;
    const visitId = ++visitSeq.current;
    const nextTab: DemoTab = { ...tab, visitId, cleanedParams: [] };
    commitTabs(tabsRef.current.map((item) => (item.id === tab.id ? nextTab : item)));
    scheduleVisit(tab.id, visitId, tab.page, []);
    showToast(
      tab.page === 'start'
        ? 'Fresh private tab. Nothing to reload.'
        : 'Page refreshed. Trackers blocked again on this load.',
    );
  };

  const newTab = () => {
    const id = `tab-${++tabSeq.current}`;
    const startTab = createStartTab(id, ++visitSeq.current);
    commitTabs([...tabsRef.current, startTab]);
    setActiveId(id);
    setPanelOpen(false);
  };

  const closeTab = (tabId: string) => {
    clearForTab(tabId);
    const current = tabsRef.current;
    const index = current.findIndex((item) => item.id === tabId);
    if (index === -1) return;
    let nextTabs = current.filter((item) => item.id !== tabId);

    if (nextTabs.length === 0) {
      const id = `tab-${++tabSeq.current}`;
      nextTabs = [createStartTab(id, ++visitSeq.current)];
      commitTabs(nextTabs);
      setActiveId(nextTabs[0].id);
      setPanelOpen(false);
      return;
    }

    commitTabs(nextTabs);
    if (activeId === tabId) {
      const neighbor = nextTabs[Math.min(index, nextTabs.length - 1)] ?? nextTabs[0];
      setActiveId(neighbor.id);
      setPanelOpen(false);
    }
  };

  const wipeSession = () => {
    clearAllTimers();
    const id = `tab-${++tabSeq.current}`;
    const startTab = createStartTab(id, ++visitSeq.current);
    commitTabs([startTab]);
    setActiveId(id);
    setEvents([]);
    setCleanEvents([]);
    setPanelOpen(false);
    setAddress('');
    setToast(null);
    showToast('Session wiped. Tabs closed and preview counts reset.');
  };

  const activeEvents = useMemo(
    () => (activeTab ? events.filter((event) => event.tabId === activeTab.id && event.visitId === activeTab.visitId) : []),
    [activeTab, events],
  );
  const activeBlocked = activeEvents.length;
  const sessionTotal = events.length;
  const cleanTotal = useMemo(
    () => cleanEvents.reduce((total, event) => total + event.params.length, 0),
    [cleanEvents],
  );
  const cleanedTagList = useMemo(
    () => Array.from(new Set(cleanEvents.flatMap((event) => event.params))),
    [cleanEvents],
  );
  const latestEvents = useMemo(() => [...events].reverse().slice(0, 30), [events]);

  const canGoBack = activeTab ? activeTab.historyIndex > 0 : false;
  const canGoForward = activeTab ? activeTab.historyIndex < activeTab.history.length - 1 : false;
  const addressIconIsSearch = activeTab?.page === 'start' || activeTab?.page === 'search';
  const visibleAddress = activeTab?.url ?? '';

  return (
    <section className="demo-wrap" id="preview" aria-label="Interactive Veilfinch concept preview">
      <div className="demo-caption">
        <span className="demo-caption-dot" aria-hidden="true" />
        <span>
          <b>Live concept preview.</b> Use the tabs, shield and address bar. It opens sample pages
          only.
        </span>
      </div>

      <div className="demo-window" data-testid="demo-window">
        {/* Tab strip */}
        <div className="demo-tabstrip">
          <span className="demo-strip-logo" aria-hidden="true">
            <LogoMark size={19} />
          </span>
          <div className="demo-tabs" role="tablist" aria-label="Preview tabs">
            {tabs.map((tab) => {
              const selected = tab.id === activeTab?.id;
              return (
                <div
                  key={tab.id}
                  className={`demo-tab ${selected ? 'is-active' : ''}`}
                  data-page={tab.page}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className="demo-tab-main"
                    onClick={() => setActiveId(tab.id)}
                    title={tab.title}
                    data-testid={`demo-tab-${tab.id}`}
                  >
                    <PageFavicon page={tab.page} />
                    <span className="demo-tab-title">{tabLabel(tab)}</span>
                  </button>
                  <button
                    type="button"
                    className="demo-tab-close"
                    aria-label={`Close tab: ${tab.title}`}
                    onClick={() => closeTab(tab.id)}
                  >
                    <X size={11} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="demo-newtab"
            aria-label="New private tab"
            title="New private tab"
            onClick={newTab}
            data-testid="demo-new-tab"
          >
            <Plus size={15} strokeWidth={2.3} aria-hidden="true" />
          </button>
          <div className="demo-wincontrols" aria-hidden="true">
            <span><Minus size={12} strokeWidth={1.8} /></span>
            <span><Square size={9} strokeWidth={1.8} /></span>
            <span><X size={13} strokeWidth={1.8} /></span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="demo-toolbar">
          <div className="demo-navbtns">
            <button
              type="button"
              className="demo-navbtn"
              onClick={() => goHistory(-1)}
              disabled={!canGoBack}
              aria-label="Go back"
              title="Back"
            >
              <ArrowLeft size={17} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="demo-navbtn"
              onClick={() => goHistory(1)}
              disabled={!canGoForward}
              aria-label="Go forward"
              title="Forward"
            >
              <ArrowRight size={17} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="demo-navbtn"
              onClick={reload}
              aria-label="Reload page"
              title="Reload"
            >
              <RefreshCw size={15} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="demo-navbtn demo-navbtn--home"
              onClick={() => openPage('start')}
              aria-label="Open Start page"
              title="Home"
            >
              <Home size={15} strokeWidth={2.1} aria-hidden="true" />
            </button>
          </div>

          <form className="demo-address" onSubmit={submitAddress} role="search">
            <span className="demo-address-icon" aria-hidden="true">
              {addressIconIsSearch ? (
                <Search size={14} strokeWidth={2.3} />
              ) : (
                <Lock size={13} strokeWidth={2.4} />
              )}
            </span>
            <input
              type="text"
              className="demo-address-input"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              placeholder="Search privately or enter an address"
              aria-label="Address bar. Search or enter a web address."
              spellCheck={false}
              autoComplete="off"
              data-testid="demo-address"
            />
            {visibleAddress && (activeTab?.cleanedParams.length ?? 0) > 0 && (
              <span
                className="demo-clean-chip"
                title={`Removed: ${activeTab?.cleanedParams.join(', ')}`}
              >
                <Eraser size={11} strokeWidth={2.4} aria-hidden="true" />
                {activeTab?.cleanedParams.length} cleaned
              </span>
            )}
          </form>

          <button
            type="button"
            className={`demo-shield-btn ${activeBlocked > 0 ? 'has-blocks' : ''}`}
            onClick={() => setPanelOpen((open) => !open)}
            aria-label={`Privacy report. ${activeBlocked} trackers blocked on this page, ${sessionTotal} this session.`}
            aria-expanded={panelOpen}
            aria-controls="demo-privacy-panel"
            title="Open privacy report"
            data-testid="demo-shield-btn"
          >
            <ShieldCheck size={16} strokeWidth={2.3} aria-hidden="true" />
            <span data-testid="demo-active-blocked">{activeBlocked}</span>
          </button>

          <span className="demo-private-chip" title="This preview is always in private mode">
            <LockKeyhole size={12} strokeWidth={2.3} aria-hidden="true" />
            Private
          </span>
        </div>

        {/* Page viewport */}
        <div className="demo-body">
          {activeTab && (
            <div className="demo-page" key={`${activeTab.id}-${activeTab.visitId}`}>
              <div className="demo-progress" aria-hidden="true" />
              <DemoPageView
                tab={activeTab}
                activeBlocked={activeBlocked}
                onOpenPage={openPage}
                onSearch={search}
                onOpenPanel={() => setPanelOpen(true)}
                onWipe={wipeSession}
                onToast={showToast}
              />
            </div>
          )}

          {panelOpen && (
            <>
              <button
                type="button"
                className="demo-scrim"
                aria-label="Close privacy report"
                tabIndex={-1}
                onClick={() => setPanelOpen(false)}
              />
              <aside
                className="demo-panel"
                id="demo-privacy-panel"
                aria-label="Privacy report"
                data-testid="demo-panel"
              >
                <div className="demo-panel-head">
                  <div>
                    <span className="demo-panel-kicker">Private session</span>
                    <h3>Privacy report</h3>
                  </div>
                  <button
                    type="button"
                    className="demo-panel-close"
                    aria-label="Close privacy report"
                    onClick={() => setPanelOpen(false)}
                    autoFocus
                  >
                    <X size={17} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>

                <div className="demo-panel-stats">
                  <div className="demo-panel-mainstat">
                    <span className="demo-panel-big" data-testid="panel-total">
                      {sessionTotal}
                    </span>
                    <div>
                      <b>trackers blocked</b>
                      <small>this session</small>
                    </div>
                  </div>
                  <div className="demo-panel-statrow">
                    <div>
                      <b data-testid="panel-clean-count">{cleanTotal}</b>
                      <small>tracking tags removed</small>
                    </div>
                    <div>
                      <b>0</b>
                      <small>history entries saved</small>
                    </div>
                  </div>
                </div>

                {cleanedTagList.length > 0 && (
                  <div className="demo-panel-clean">
                    <Eraser size={13} strokeWidth={2.2} aria-hidden="true" />
                    <span>
                      Cleaned from links: <b>{cleanedTagList.join(', ')}</b>
                    </span>
                  </div>
                )}

                <div className="demo-panel-listhead">
                  <span>Blocked requests</span>
                  <span>{sessionTotal > 0 ? 'Newest first' : ''}</span>
                </div>

                <div className="demo-panel-list" data-testid="panel-list">
                  {latestEvents.length === 0 ? (
                    <div className="demo-panel-empty">
                      <span className="demo-panel-empty-icon" aria-hidden="true">
                        <ShieldCheck size={23} strokeWidth={1.9} />
                      </span>
                      <b>The shield is quiet.</b>
                      <p>Open Field Notes or Kestrel Supply to watch it work.</p>
                      <button type="button" onClick={() => openPage('article')}>
                        Open Field Notes
                      </button>
                    </div>
                  ) : (
                    latestEvents.map((event) => {
                      const tracker = TRACKERS[event.trackerId];
                      if (!tracker) return null;
                      return (
                        <div className="demo-panel-event" key={event.id}>
                          <span className={`demo-tracker-dot tone-${tracker.tone}`} aria-hidden="true">
                            {tracker.name.charAt(0)}
                          </span>
                          <span className="demo-panel-event-copy">
                            <b>{tracker.name}</b>
                            <small>
                              {tracker.category} · {PAGES[event.page].domain || 'veilfinch'}
                            </small>
                          </span>
                          <span className="demo-blocked-tag">Blocked</span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="demo-panel-foot">
                  <p>
                    <LockKeyhole size={13} strokeWidth={2.3} aria-hidden="true" />
                    Nothing here is saved to a history file. Closing Veilfinch wipes the session.                  </p>
                  <button
                    type="button"
                    className="demo-wipe-btn"
                    onClick={wipeSession}
                    data-testid="panel-wipe"
                  >
                    <Eraser size={15} strokeWidth={2.3} aria-hidden="true" />
                    Wipe session now
                  </button>
                </div>
              </aside>
            </>
          )}

          <div className={`demo-toast ${toast ? 'is-visible' : ''}`} role="status" aria-live="polite">
            {toast && (
              <>
                <ShieldCheck size={15} strokeWidth={2.3} aria-hidden="true" />
                <span>{toast}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
