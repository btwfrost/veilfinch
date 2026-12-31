'use strict';

/* Veilfinch one-time Netflix data reset.
 *
 * Netflix error Q7111 ("Your Netflix session has expired. Please sign out and
 * sign in again. This error happens when an issue with data stored on your
 * device stops Netflix from playing.") and the /browse -> /login loop come from
 * broken netflix.com data saved in the profile by older builds: cookies,
 * localStorage, IndexedDB, service worker and cached pages. Netflix's own help
 * for this error says to clear the browser data for netflix.com.
 *
 * This runs ONCE per profile and never again. The flag is a fixed mark, not the
 * app version, so later Veilfinch updates keep the Netflix session and nobody
 * is signed out after an update. The HTTP cache step clears all sites because
 * Firefox cannot clear it for one host. */
(function () {
  var KEY = 'veilfinch.start.netflixDataReset';
  var MARK = 'Q7111';
  var HOSTS = ['netflix.com', 'www.netflix.com'];
  var running = false;

  function resetNetflixData() {
    if (running) return;
    if (typeof browser === 'undefined' || !browser.browsingData || !browser.storage) return;
    running = true;
    browser.storage.local
      .get(KEY)
      .then(function (result) {
        if (result && result[KEY] === MARK) return null;
        return browser.browsingData
          .remove(
            { hostnames: HOSTS, since: 0 },
            { cookies: true, localStorage: true, indexedDB: true, cache: true, serviceWorkers: true, pluginData: true }
          )
          .then(function () {
            var done = {};
            done[KEY] = MARK;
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
    if (browser.runtime.onInstalled) browser.runtime.onInstalled.addListener(resetNetflixData);
    if (browser.runtime.onStartup) browser.runtime.onStartup.addListener(resetNetflixData);
  }
  resetNetflixData();
})();
