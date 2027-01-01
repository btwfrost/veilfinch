'use strict';

(function () {
  var THEME_KEY = 'veilfinch.start.theme';
  var WELCOME_KEY = 'veilfinch.start.welcome';
  var THEME_ICONS = {
    auto: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4Z" fill="currentColor"/>',
    light: '<circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    dark: '<path d="M20 14.6A8.4 8.4 0 0 1 9.4 4a8.4 8.4 0 1 0 10.6 10.6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  };
  var THEME_ORDER = ['auto', 'light', 'dark'];

  var bookmarksEl = document.getElementById('bookmarks');
  var noteEl = document.getElementById('bookmarks-note');
  var manageBtn = document.getElementById('open-bookmarks');
  var searchInput = document.getElementById('q');
  var themeBtn = document.getElementById('theme-toggle');
  var privateBadge = document.getElementById('private-badge');
  var privateBtn = document.getElementById('private-open');
  var welcomeEl = document.getElementById('welcome');
  var welcomeMsg = document.getElementById('welcome-msg');
  var quickEl = document.getElementById('quick-links');
  var perksEl = document.getElementById('perks');
  var privacyEl = document.getElementById('privacy-line');
  var customizeBtn = document.getElementById('customize-open');
  var customizePanel = document.getElementById('customize');
  var customizeDone = document.getElementById('customize-done');
  var customizeLinks = document.getElementById('customize-links');
  var customizeAdd = document.getElementById('customize-add');
  var linkNameInput = document.getElementById('link-name');
  var linkUrlInput = document.getElementById('link-url');
  var customizeMsg = document.getElementById('customize-msg');
  var customizeReset = document.getElementById('customize-reset');
  var optPerks = document.getElementById('opt-perks');
  var optQuick = document.getElementById('opt-quick');
  var optBookmarks = document.getElementById('opt-bookmarks');
  var optPrivacy = document.getElementById('opt-privacy');
  var optVpn = document.getElementById('opt-vpn');
  var vpnEl = document.getElementById('vpn');
  var vpnSetupBtn = document.getElementById('vpn-setup-btn');
  var vpnSetup = document.getElementById('vpn-setup');
  var vpnAddons = document.getElementById('vpn-addons');
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function ext() {
    return typeof browser !== 'undefined' ? browser : null;
  }

  /* ---------- Small storage helpers (extension storage, localStorage fallback) ---------- */
  var localReadFailed = false;
  var storageReadFailed = false;

  function localGet(key) {
    localReadFailed = false;
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      localReadFailed = true;
      return null;
    }
  }

  function localSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {}
  }

  function loadFlag(key) {
    // 0.4.13: read localStorage first. On profiles carried over from Firefox
    // 162, extension storage.local.get() can reject; the old code then read an
    // empty localStorage value, so the welcome card came back on every tab.
    storageReadFailed = false;
    var local = localGet(key);
    if (local !== null && local !== undefined) return Promise.resolve(local);
    return new Promise(function (resolve) {
      var api = ext();
      try {
        if (api && api.storage && api.storage.local) {
          api.storage.local.get(key).then(
            function (result) {
              var value = result && result[key] !== undefined ? result[key] : null;
              if (value !== null && value !== undefined) localSet(key, value);
              resolve(value);
            },
            function () {
              storageReadFailed = true;
              resolve(null);
            }
          );
          return;
        }
      } catch (error) {}
      storageReadFailed = true;
      resolve(null);
    });
  }

  function saveFlag(key, value) {
    // Save synchronously in localStorage so a tab opened right after the click
    // already sees the new value. Extension storage stays in sync when it works.
    localSet(key, value);
    var api = ext();
    try {
      if (api && api.storage && api.storage.local) {
        var item = {};
        item[key] = value;
        api.storage.local.set(item).catch(function () {});
      }
    } catch (error) {}
  }

  /* ---------- Theme: Auto / Light / Dark ---------- */
  function storedTheme() {
    var value = localGet(THEME_KEY);
    if (THEME_ORDER.indexOf(value) >= 0) return value;
    return 'auto';
  }

  function resolvedTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    return media && media.matches ? 'dark' : 'light';
  }

  function applyTheme(mode) {
    root.setAttribute('data-theme', resolvedTheme(mode));
    if (!themeBtn) return;
    var label = 'Theme: ' + mode.charAt(0).toUpperCase() + mode.slice(1) + ' (click to change)';
    themeBtn.setAttribute('aria-label', label);
    themeBtn.title = label;
    themeBtn.setAttribute('data-mode', mode);
    var icon = themeBtn.querySelector('svg');
    if (icon) icon.innerHTML = THEME_ICONS[mode];
  }

  var currentMode = storedTheme();
  applyTheme(currentMode);

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      currentMode = THEME_ORDER[(THEME_ORDER.indexOf(currentMode) + 1) % THEME_ORDER.length];
      localSet(THEME_KEY, currentMode);
      applyTheme(currentMode);
    });
  }

  if (media) {
    var onSchemeChange = function () {
      if (currentMode === 'auto') applyTheme('auto');
    };
    if (media.addEventListener) media.addEventListener('change', onSchemeChange);
    else if (media.addListener) media.addListener(onSchemeChange);
  }

  /* ---------- Private window marker ---------- */
  var isPrivate = false;
  try {
    isPrivate = !!(typeof browser !== 'undefined' && browser.extension && browser.extension.inIncognitoContext);
  } catch (error) {}
  if (isPrivate) {
    document.body.classList.add('private');
    if (privateBadge) privateBadge.hidden = false;
    // 0.4.9: a Private window shows no personal data. No welcome card, no
    // bookmark cards and no recently used bookmarks; the bookmarks are not even
    // read. veilfinch-private.js also switches the address-bar suggestions off
    // while a Private window is active.
    if (welcomeEl) welcomeEl.hidden = true;
    var bookmarksSection = document.querySelector('.bookmarks-section');
    if (bookmarksSection) bookmarksSection.hidden = true;
    var taglineEl = document.getElementById('tagline');
    if (taglineEl) {
      taglineEl.textContent = 'Search the web. This Private window keeps no history, bookmarks or cookies.';
    }
  }

  /* ---------- Welcome card (three quick steps, shown until dismissed) ---------- */
  function showWelcomeMessage(text) {
    if (!welcomeMsg) return;
    welcomeMsg.textContent = text;
    welcomeMsg.hidden = false;
  }

  function reportFallback(fallbackText) {
    if (welcomeMsg && welcomeEl && !welcomeEl.hidden) showWelcomeMessage(fallbackText);
    else window.alert(fallbackText);
  }

  function openStartHelper(openValue, fallbackText) {
    var api = ext();
    try {
      if (api && api.tabs && api.tabs.create && api.runtime && api.runtime.getURL) {
        // Firefox does not let an extension open about: pages. The small helper page
        // go.html asks the Veilfinch browser window (veilfinch-open.js in the engine)
        // to open Settings on this pane or the bookmarks library, then closes the
        // helper tab again.
        api.tabs
          .create({ url: api.runtime.getURL('go.html') + '#open=' + openValue, active: false })
          .catch(function () {
            reportFallback(fallbackText);
          });
        return;
      }
    } catch (error) {}
    reportFallback(fallbackText);
  }

  function openSettings(pane, fallbackText) {
    openStartHelper('settings-' + pane, fallbackText);
  }

  function openPrivateWindow() {
    var api = ext();
    var fallbackText = 'Press Ctrl+Shift+P to open a Private window.';
    function openPrivatePage() {
      try {
        if (api && api.tabs && api.tabs.create) {
          api.tabs.create({ url: 'about:privatebrowsing' }).catch(function () {
            if (welcomeMsg && !welcomeEl.hidden) showWelcomeMessage(fallbackText);
            else window.alert(fallbackText);
          });
          return;
        }
      } catch (error) {}
      if (welcomeMsg && welcomeEl && !welcomeEl.hidden) showWelcomeMessage(fallbackText);
      else window.alert(fallbackText);
    }
    try {
      if (api && api.windows && api.windows.create) {
        api.windows.create({ incognito: true }).catch(openPrivatePage);
        return;
      }
    } catch (error) {}
    openPrivatePage();
  }

  if (welcomeEl) {
    if (!isPrivate) {
      loadFlag(WELCOME_KEY).then(function (done) {
        // If both localStorage and extension storage fail (for example a profile
        // with storage.sqlite from a newer Firefox 162), the choice cannot be
        // saved. Keep the card hidden instead of showing it on every new tab.
        if (done !== 'done' && !(localReadFailed && storageReadFailed)) welcomeEl.hidden = false;
      });
    }
    var doneBtn = document.getElementById('welcome-done');
    if (doneBtn) {
      doneBtn.addEventListener('click', function () {
        welcomeEl.hidden = true;
        saveFlag(WELCOME_KEY, 'done');
      });
    }
    var importBtn = document.getElementById('welcome-import');
    if (importBtn) {
      importBtn.addEventListener('click', function () {
        openSettings('general', 'Open the menu (≡) > Settings > General > Import browser data.');
      });
    }
    var defaultBtn = document.getElementById('welcome-default');
    if (defaultBtn) {
      defaultBtn.addEventListener('click', function () {
        openSettings('home', 'Open the menu (≡) > Settings > Home and startup to set Veilfinch as your default browser.');
      });
    }
    var welcomePrivate = document.getElementById('welcome-private');
    if (welcomePrivate) welcomePrivate.addEventListener('click', openPrivateWindow);
  }
  if (privateBtn) privateBtn.addEventListener('click', openPrivateWindow);

  /* ---------- Bookmarks ---------- */
  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (error) {
      return url;
    }
  }

  function letterOf(title, url) {
    var text = (title || hostOf(url) || '?').trim();
    return text.charAt(0).toUpperCase() || '?';
  }

  /* ---------- Customize start page (0.4.17): sections and quick links ---------- */
  var CUSTOMIZE_KEY = 'veilfinch.start.customize';
  var MAX_QUICK_LINKS = 24;
  var DEFAULT_QUICK_LINKS = [
    { title: 'Wikipedia', url: 'https://en.wikipedia.org/' },
    { title: 'Hacker News', url: 'https://news.ycombinator.com/' },
    { title: 'GitHub', url: 'https://github.com/' },
    { title: 'Reddit', url: 'https://www.reddit.com/' },
    { title: 'DuckDuckGo', url: 'https://duckduckgo.com/' },
    { title: 'Internet Archive', url: 'https://archive.org/' },
  ];

  function defaultConfig() {
    return {
      sections: { perks: true, quick: true, vpn: true, bookmarks: true, privacy: true },
      quickLinks: DEFAULT_QUICK_LINKS.map(function (link) {
        return { title: link.title, url: link.url };
      }),
    };
  }

  function normalizeLink(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var url = String(raw.url || '').trim();
    if (!url) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      url = parsed.href;
    } catch (error) {
      return null;
    }
    var title = String(raw.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!title) title = hostOf(url);
    return { title: title, url: url };
  }

  function normalizeConfig(raw) {
    var base = defaultConfig();
    if (!raw || typeof raw !== 'object') return base;
    var sections = raw.sections && typeof raw.sections === 'object' ? raw.sections : {};
    base.sections.perks = sections.perks !== false;
    base.sections.quick = sections.quick !== false;
    base.sections.vpn = sections.vpn !== false;
    base.sections.bookmarks = sections.bookmarks !== false;
    base.sections.privacy = sections.privacy !== false;
    if (Array.isArray(raw.quickLinks)) {
      var links = [];
      for (var i = 0; i < raw.quickLinks.length && links.length < MAX_QUICK_LINKS; i++) {
        var item = normalizeLink(raw.quickLinks[i]);
        if (item) links.push(item);
      }
      base.quickLinks = links;
    }
    return base;
  }

  function readStoredConfig() {
    try {
      var raw = localGet(CUSTOMIZE_KEY);
      if (!raw) return null;
      return normalizeConfig(JSON.parse(raw));
    } catch (error) {
      return null;
    }
  }

  var config = readStoredConfig() || defaultConfig();

  function saveConfig() {
    var text = JSON.stringify(config);
    localSet(CUSTOMIZE_KEY, text);
    var api = ext();
    try {
      if (api && api.storage && api.storage.local) {
        var item = {};
        item[CUSTOMIZE_KEY] = text;
        api.storage.local.set(item).catch(function () {});
      }
    } catch (error) {}
  }

  function renderQuickLinks() {
    if (!quickEl) return;
    quickEl.textContent = '';
    if (!config.sections.quick || !config.quickLinks.length) {
      quickEl.hidden = true;
      return;
    }
    quickEl.hidden = false;
    for (var i = 0; i < config.quickLinks.length; i++) {
      var item = config.quickLinks[i];
      var link = document.createElement('a');
      link.className = 'quick-link';
      link.href = item.url;
      link.title = item.title + ' — ' + item.url;
      var tile = document.createElement('span');
      tile.className = 'letter tone-' + (i % 3);
      tile.setAttribute('aria-hidden', 'true');
      tile.textContent = letterOf(item.title, item.url);
      var label = document.createElement('span');
      label.textContent = item.title;
      link.appendChild(tile);
      link.appendChild(label);
      quickEl.appendChild(link);
    }
  }

  function applyConfig() {
    if (perksEl) perksEl.hidden = !config.sections.perks;
    if (privacyEl) privacyEl.hidden = !config.sections.privacy;
    if (vpnEl) vpnEl.hidden = !config.sections.vpn;
    if (optPerks) optPerks.checked = config.sections.perks;
    if (optQuick) optQuick.checked = config.sections.quick;
    if (optVpn) optVpn.checked = config.sections.vpn;
    if (optBookmarks) optBookmarks.checked = config.sections.bookmarks;
    if (optPrivacy) optPrivacy.checked = config.sections.privacy;
    var section = document.querySelector('.bookmarks-section');
    if (section) section.hidden = isPrivate || !config.sections.bookmarks;
    renderQuickLinks();
  }

  var customizeTimer = null;
  function showCustomizeMessage(text, isError) {
    if (!customizeMsg) return;
    if (customizeTimer) window.clearTimeout(customizeTimer);
    customizeMsg.textContent = text || '';
    customizeMsg.hidden = !text;
    customizeMsg.className = 'customize-msg' + (isError ? ' error' : '');
    if (text) {
      customizeTimer = window.setTimeout(function () {
        customizeMsg.hidden = true;
      }, 4000);
    }
  }

  function renderQuickEditor() {
    if (!customizeLinks) return;
    customizeLinks.textContent = '';
    if (!config.quickLinks.length) {
      var empty = document.createElement('li');
      empty.className = 'customize-empty';
      empty.textContent = 'No quick links. Add one below.';
      customizeLinks.appendChild(empty);
      return;
    }
    function addRow(index) {
      var item = config.quickLinks[index];
      var row = document.createElement('li');
      row.className = 'link-row';
      var text = document.createElement('span');
      text.className = 'link-text';
      var strong = document.createElement('strong');
      strong.textContent = item.title;
      var small = document.createElement('small');
      small.textContent = item.url;
      text.appendChild(strong);
      text.appendChild(small);
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'link-remove';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + item.title);
      remove.addEventListener('click', function () {
        config.quickLinks.splice(index, 1);
        saveConfig();
        applyConfig();
        renderQuickEditor();
        showCustomizeMessage('Removed “' + item.title + '”.', false);
      });
      row.appendChild(text);
      row.appendChild(remove);
      customizeLinks.appendChild(row);
    }
    for (var i = 0; i < config.quickLinks.length; i++) addRow(i);
  }

  function setCustomizeOpen(open) {
    if (!customizePanel) return;
    customizePanel.hidden = !open;
    if (customizeBtn) customizeBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      renderQuickEditor();
      if (customizeMsg) customizeMsg.hidden = true;
    }
  }

  if (customizeBtn) {
    customizeBtn.addEventListener('click', function () {
      setCustomizeOpen(customizePanel ? customizePanel.hidden : false);
    });
  }
  if (customizeDone) customizeDone.addEventListener('click', function () { setCustomizeOpen(false); });

  function onSectionToggle() {
    config.sections.perks = !!(optPerks && optPerks.checked);
    config.sections.quick = !!(optQuick && optQuick.checked);
    config.sections.vpn = !!(optVpn && optVpn.checked);
    config.sections.bookmarks = !!(optBookmarks && optBookmarks.checked);
    config.sections.privacy = !!(optPrivacy && optPrivacy.checked);
    saveConfig();
    applyConfig();
  }
  [optPerks, optQuick, optVpn, optBookmarks, optPrivacy].forEach(function (box) {
    if (box) box.addEventListener('change', onSectionToggle);
  });

  /* ---------- Optional free VPN card (0.4.19) ---------- */
  if (vpnSetupBtn && vpnSetup) {
    vpnSetupBtn.addEventListener('click', function () {
      var open = vpnSetup.hidden;
      vpnSetup.hidden = !open;
      vpnSetupBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  if (vpnAddons) {
    vpnAddons.addEventListener('click', function () {
      openStartHelper('addons', 'Open the menu (≡) > Add-ons and themes (Ctrl+Shift+A).');
    });
  }

  if (customizeAdd) {
    customizeAdd.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = linkNameInput ? linkNameInput.value : '';
      var address = linkUrlInput ? linkUrlInput.value : '';
      var link = normalizeLink({ title: name, url: address });
      if (!link) {
        showCustomizeMessage('Enter a web address that starts with http:// or https://, for example example.com.', true);
        return;
      }
      if (config.quickLinks.length >= MAX_QUICK_LINKS) {
        showCustomizeMessage('You can add up to ' + MAX_QUICK_LINKS + ' quick links.', true);
        return;
      }
      for (var i = 0; i < config.quickLinks.length; i++) {
        if (config.quickLinks[i].url === link.url) {
          showCustomizeMessage('That link is already in your quick links.', true);
          return;
        }
      }
      config.sections.quick = true;
      config.quickLinks.push(link);
      saveConfig();
      applyConfig();
      renderQuickEditor();
      if (linkNameInput) linkNameInput.value = '';
      if (linkUrlInput) linkUrlInput.value = '';
      if (linkNameInput) linkNameInput.focus();
      showCustomizeMessage('Added “' + link.title + '”.', false);
    });
  }

  if (customizeReset) {
    customizeReset.addEventListener('click', function () {
      config = defaultConfig();
      saveConfig();
      applyConfig();
      renderQuickEditor();
      showCustomizeMessage('Start page reset to defaults.', false);
    });
  }

  // Read a customization saved only in extension storage (for example in a Private
  // window, where localStorage can be empty). localStorage stays the first choice.
  loadFlag(CUSTOMIZE_KEY).then(function (raw) {
    if (!raw) return;
    var parsed = null;
    try {
      parsed = normalizeConfig(JSON.parse(raw));
    } catch (error) {
      parsed = null;
    }
    if (!parsed) return;
    if (localGet(CUSTOMIZE_KEY) === null) localSet(CUSTOMIZE_KEY, raw);
    if (JSON.stringify(parsed) !== JSON.stringify(config)) {
      config = parsed;
      applyConfig();
      if (customizePanel && !customizePanel.hidden) renderQuickEditor();
    }
  });
  applyConfig();

  function makeCard(item, index) {
    var card = document.createElement('a');
    card.className = 'bm';
    card.href = item.url;
    card.title = item.title + ' — ' + item.url;

    var tile = document.createElement('span');
    tile.className = 'letter tone-' + (index % 3);
    tile.setAttribute('aria-hidden', 'true');
    tile.textContent = letterOf(item.title, item.url);

    var text = document.createElement('span');
    text.className = 'bm-text';
    var strong = document.createElement('strong');
    strong.textContent = item.title || hostOf(item.url);
    var small = document.createElement('small');
    small.textContent = hostOf(item.url);
    text.appendChild(strong);
    text.appendChild(small);

    card.appendChild(tile);
    card.appendChild(text);
    return card;
  }

  var BOOKMARK_LIMIT = 12;
  var RECENT_KEY = 'veilfinch.start.recentBookmarks';
  var recentBookmarks = [];

  function loadRecentBookmarks() {
    try {
      var parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(parsed)) recentBookmarks = parsed.slice(0, BOOKMARK_LIMIT);
    } catch (error) {
      recentBookmarks = [];
    }
  }

  function saveRecentBookmarks() {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recentBookmarks.slice(0, BOOKMARK_LIMIT)));
    } catch (error) {}
  }

  function rememberBookmark(id, node) {
    if (!node || !node.url || !/^https?:/i.test(node.url)) return;
    var item = { id: node.id || id || '', url: node.url, title: node.title || '' };
    recentBookmarks = recentBookmarks.filter(function (b) {
      return b.id !== item.id && b.url !== item.url;
    });
    recentBookmarks.unshift(item);
    if (recentBookmarks.length > BOOKMARK_LIMIT) recentBookmarks.length = BOOKMARK_LIMIT;
    saveRecentBookmarks();
  }

  function forgetBookmark(id) {
    var before = recentBookmarks.length;
    recentBookmarks = recentBookmarks.filter(function (b) {
      return b.id !== id;
    });
    if (recentBookmarks.length !== before) saveRecentBookmarks();
  }

  function collectBookmarks(nodes, out) {
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.url && /^https?:/i.test(node.url)) {
        out.push(node);
      } else if (node.children) {
        collectBookmarks(node.children, out);
      }
      if (out.length >= 500) return;
    }
  }

  function orderedRoots(tree) {
    var roots = [];
    if (!tree || !tree[0] || !tree[0].children) return roots;
    var all = tree[0].children;
    // Prefer the bookmarks toolbar, then the bookmarks menu and other bookmarks.
    var preferred = ['toolbar_____', 'menu________', 'unfiled_____', 'mobile______'];
    for (var p = 0; p < preferred.length; p++) {
      for (var i = 0; i < all.length; i++) {
        if (all[i].id === preferred[p]) roots.push(all[i]);
      }
    }
    return roots;
  }

  function showEmpty() {
    bookmarksEl.textContent = '';
    var empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent =
      'No bookmarks yet. Press Ctrl+D on any page to add one — your bookmarks stay on this PC.';
    bookmarksEl.appendChild(empty);
    noteEl.hidden = true;
  }

  function loadBookmarks() {
    if (typeof browser === 'undefined' || !browser.bookmarks) {
      showEmpty();
      return;
    }
    browser.bookmarks.getTree().then(
      function (tree) {
        var roots = orderedRoots(tree);
        var found = [];
        for (var i = 0; i < roots.length; i++) {
          collectBookmarks(roots[i].children || [], found);
        }
        if (!found.length) {
          showEmpty();
          return;
        }
        found.sort(function (a, b) {
          return (Number(b.dateAdded) || 0) - (Number(a.dateAdded) || 0);
        });
        // Show newly created or imported bookmarks first, even when the HTML
        // export carries old ADD_DATE values or the profile already has many
        // bookmarks. Recent entries whose bookmark was deleted are skipped.
        var ordered = [];
        var seen = {};
        function addBookmark(item) {
          if (!item || !item.url) return;
          var keys = ['url:' + item.url];
          if (item.id) keys.push('id:' + item.id);
          for (var k = 0; k < keys.length; k++) {
            if (seen[keys[k]]) return;
          }
          for (var k2 = 0; k2 < keys.length; k2++) seen[keys[k2]] = true;
          ordered.push(item);
        }
        for (var r = 0; r < recentBookmarks.length; r++) {
          var recent = recentBookmarks[r];
          var match = null;
          for (var f = 0; f < found.length; f++) {
            if ((recent.id && found[f].id === recent.id) || found[f].url === recent.url) {
              match = found[f];
              break;
            }
          }
          if (match) addBookmark(match);
        }
        for (var n = 0; n < found.length; n++) addBookmark(found[n]);
        if (!ordered.length) {
          showEmpty();
          return;
        }
        bookmarksEl.textContent = '';
        for (var j = 0; j < ordered.length && j < BOOKMARK_LIMIT; j++) {
          bookmarksEl.appendChild(makeCard(ordered[j], j));
        }
        noteEl.hidden = false;
      },
      function () {
        showEmpty();
      }
    );
  }

  /* ---------- Live bookmark updates (HTML import, add, change, move, remove) ---------- */
  function watchBookmarkChanges() {
    if (typeof browser === 'undefined' || !browser.bookmarks || !browser.bookmarks.onCreated) return;
    var timer = null;
    function schedule() {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        timer = null;
        loadBookmarks();
      }, 180);
    }
    function listen(name, handler) {
      try {
        var ev = browser.bookmarks[name];
        if (ev && ev.addListener) ev.addListener(handler || schedule);
      } catch (error) {}
    }
    listen('onCreated', function (id, node) {
      rememberBookmark(id, node);
      schedule();
    });
    listen('onRemoved', function (id) {
      forgetBookmark(id);
      schedule();
    });
    listen('onChanged');
    listen('onMoved');
    listen('onImportBegan');
    listen('onImportEnded');
    window.addEventListener('pageshow', schedule);
  }
  if (!isPrivate) {
    loadRecentBookmarks();
    watchBookmarkChanges();
  }

  if (manageBtn) {
    manageBtn.addEventListener('click', function () {
      openStartHelper('bookmarks', 'Open the menu (≡) > Bookmarks > Manage bookmarks.');
    });
  }

  /* ---------- Keyboard shortcuts ---------- */
  document.addEventListener('keydown', function (event) {
    var active = document.activeElement;
    if (event.key === 'Escape' && vpnSetup && !vpnSetup.hidden) {
      vpnSetup.hidden = true;
      if (vpnSetupBtn) vpnSetupBtn.setAttribute('aria-expanded', 'false');
    } else if (event.key === 'Escape' && customizePanel && !customizePanel.hidden) {
      setCustomizeOpen(false);
    } else if (event.key === '/' && active !== searchInput) {
      event.preventDefault();
      searchInput.focus();
    } else if (event.key === 'Escape' && active === searchInput) {
      searchInput.value = '';
      searchInput.blur();
    }
  });

  if (!isPrivate) {
    // Keep the bookmark cards current while this tab stays open: bookmark changes made
    // in other tabs (Ctrl+D, Manage bookmarks) refresh the card list right away.
    if (typeof browser !== 'undefined' && browser.bookmarks && browser.bookmarks.onCreated) {
      var refresh = function () {
        loadBookmarks();
      };
      browser.bookmarks.onCreated.addListener(refresh);
      browser.bookmarks.onRemoved.addListener(refresh);
      browser.bookmarks.onChanged.addListener(refresh);
      browser.bookmarks.onMoved.addListener(refresh);
    }

    // A restored back/forward page can show stale cards; reload them on pageshow.
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) loadBookmarks();
    });

    loadBookmarks();
  }
})();
