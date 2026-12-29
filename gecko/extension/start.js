'use strict';

(function () {
  var THEME_KEY = 'veilfinch.start.theme';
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
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  /* ---------- Theme: Auto / Light / Dark ---------- */
  function storedTheme() {
    try {
      var value = window.localStorage.getItem(THEME_KEY);
      if (THEME_ORDER.indexOf(value) >= 0) return value;
    } catch (error) {}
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
      try {
        window.localStorage.setItem(THEME_KEY, currentMode);
      } catch (error) {}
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
  }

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

  function collectBookmarks(nodes, out) {
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.url && /^https?:/i.test(node.url)) {
        out.push(node);
      } else if (node.children && out.length < 8) {
        collectBookmarks(node.children, out);
      }
      if (out.length >= 8) return;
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
        for (var i = 0; i < roots.length && found.length < 8; i++) {
          collectBookmarks(roots[i].children || [], found);
        }
        if (!found.length) {
          showEmpty();
          return;
        }
        bookmarksEl.textContent = '';
        for (var j = 0; j < found.length && j < 8; j++) {
          bookmarksEl.appendChild(makeCard(found[j], j));
        }
        noteEl.hidden = false;
      },
      function () {
        showEmpty();
      }
    );
  }

  if (manageBtn) {
    manageBtn.addEventListener('click', function () {
      if (typeof browser !== 'undefined' && browser.tabs) {
        browser.tabs.create({ url: 'about:bookmarks' });
      }
    });
  }

  /* ---------- Keyboard shortcuts ---------- */
  document.addEventListener('keydown', function (event) {
    var active = document.activeElement;
    if (event.key === '/' && active !== searchInput) {
      event.preventDefault();
      searchInput.focus();
    } else if (event.key === 'Escape' && active === searchInput) {
      searchInput.value = '';
      searchInput.blur();
    }
  });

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
})();
