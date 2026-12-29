'use strict';

(function () {
  var TILE_COLORS = ['#d7f36a', '#ffb067', '#9bdcb8', '#f5f1e6'];
  var bookmarksEl = document.getElementById('bookmarks');
  var noteEl = document.getElementById('bookmarks-note');
  var manageBtn = document.getElementById('open-bookmarks');
  var searchInput = document.getElementById('q');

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
    tile.className = 'tile';
    tile.textContent = letterOf(item.title, item.url);
    tile.style.setProperty('--tile', TILE_COLORS[index % TILE_COLORS.length]);
    tile.style.setProperty('--ink', '#0c1712');

    var text = document.createElement('span');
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

  document.addEventListener('keydown', function (event) {
    if (event.key === '/' && document.activeElement !== searchInput) {
      event.preventDefault();
      searchInput.focus();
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
