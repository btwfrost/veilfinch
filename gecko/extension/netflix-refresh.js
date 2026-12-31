'use strict';

/* Veilfinch 0.4.5: refresh Netflix once after the update.
 *
 * Netflix's help for "Something's not quite right. Please try that last step
 * again." says to clear Netflix cookies and site data. In December 2026 Netflix
 * also moved its web profile-switch path; a cached old page can call the dead
 * path. Clear netflix.com cookies, site storage, service workers and the HTTP
 * cache once (HTTP cache is cleared for all sites because Firefox cannot clear
 * it for one host), then set a flag so this never runs again. Signing in again
 * is needed once. */
(function () {
  var KEY = 'veilfinch.start.netflixRefresh';
  var VERSION = '0.4.5';
  var HOSTS = ['netflix.com', 'www.netflix.com'];
  var running = false;

  function refreshNetflix() {
    if (running) return;
    if (typeof browser === 'undefined' || !browser.browsingData || !browser.storage) return;
    running = true;
    browser.storage.local
      .get(KEY)
      .then(function (result) {
        if (result && result[KEY] === VERSION) return null;
        return browser.browsingData
          .remove(
            { hostnames: HOSTS, since: 0 },
            { cookies: true, localStorage: true, indexedDB: true, cache: true, serviceWorkers: true, pluginData: true }
          )
          .then(function () {
            var done = {};
            done[KEY] = VERSION;
            return browser.storage.local.set(done);
          });
      })
      .catch(function () {
        // Try again on the next start; nothing else depends on this.
      })
      .then(function () {
        running = false;
      });
  }

  if (typeof browser !== 'undefined' && browser.runtime) {
    if (browser.runtime.onInstalled) browser.runtime.onInstalled.addListener(refreshNetflix);
    if (browser.runtime.onStartup) browser.runtime.onStartup.addListener(refreshNetflix);
  }
  refreshNetflix();
})();
