'use strict';

/* Veilfinch "Forget this site": clears cookies, site storage and cache for the
 * site in the active tab. Other sites are not touched. */
(function () {
  var siteEl = document.getElementById('site');
  var forgetBtn = document.getElementById('forget');
  var statusEl = document.getElementById('status');

  function hasExt() {
    return typeof browser !== 'undefined' && browser.tabs && browser.browsingData;
  }

  if (!hasExt()) {
    siteEl.textContent = 'This page only works inside Veilfinch.';
    return;
  }

  var current = { tab: null, host: '' };

  function forget() {
    if (!current.host) return;
    forgetBtn.disabled = true;
    statusEl.textContent = 'Clearing…';
    var hostnames = [current.host];
    var incognito = !!(current.tab && current.tab.incognito);
    var clear = incognito
      ? browser.browsingData
          .remove(
            { hostnames: hostnames, since: 0, cookieStoreId: 'firefox-private' },
            { cookies: true, localStorage: true, indexedDB: true }
          )
          .then(function () {
            return browser.browsingData.remove(
              { hostnames: hostnames, since: 0 },
              { cache: true, serviceWorkers: true, pluginData: true }
            );
          })
      : browser.browsingData.remove(
          { hostnames: hostnames, since: 0 },
          { cookies: true, localStorage: true, indexedDB: true, cache: true, serviceWorkers: true, pluginData: true }
        );
    clear
      .then(function () {
        statusEl.textContent = incognito
          ? 'Cleared cookies for ' + current.host + '. Private window site storage clears when you close the window.'
          : 'Cleared cookies and site data for ' + current.host + '.';
        forgetBtn.hidden = true;
        if (current.tab && current.tab.id >= 0 && browser.tabs.reload) {
          try {
            browser.tabs.reload(current.tab.id);
          } catch (error) {}
        }
      })
      .catch(function (error) {
        forgetBtn.disabled = false;
        statusEl.textContent = 'Could not clear this site: ' + String((error && error.message) || error);
      });
  }

  browser.tabs.query({ active: true, currentWindow: true }).then(
    function (tabs) {
      var tab = tabs && tabs[0];
      var url = (tab && tab.url) || '';
      var host = '';
      if (/^https?:/i.test(url)) {
        try {
          host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
        } catch (error) {
          host = '';
        }
      }
      current = { tab: tab, host: host };
      if (!host) {
        siteEl.textContent = 'This page is not a website. Open a http or https page first.';
        return;
      }
      siteEl.textContent = host;
      forgetBtn.hidden = false;
      forgetBtn.addEventListener('click', forget);
    },
    function (error) {
      siteEl.textContent = 'Could not read the current tab: ' + String((error && error.message) || error);
    }
  );
})();
