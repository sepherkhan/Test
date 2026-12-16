/*
 * NEON DODGE service worker.
 * Generated into dist/sw.js by scripts/pwa-offline.mjs at build time.
 * Do not edit dist/sw.js by hand.
 *
 * One versioned cache holds the whole build, including the legal pages.
 * A new build changes VERSION, so the new worker installs a complete new cache
 * before it activates. If any file fails to cache, install fails and the old
 * worker stays in control. The first install activates at once; an update waits
 * and posts its build id to open pages until a page asks it to switch with
 * SKIP_WAITING. On activate, every old NEON DODGE cache is deleted.
 *
 * /api/* is never intercepted or cached: the game's existing offline state
 * (local leaderboard + Quick Match offline panel) handles network errors.
 */

const VERSION = '__NEON_DODGE_SW_VERSION__';
const CACHE_NAME = `neon-dodge-precache-${VERSION}`;
const CACHE_PREFIX = 'neon-dodge-';
const PRECACHE = __NEON_DODGE_SW_PRECACHE__;
const UPDATE_MESSAGE = 'NEON_DODGE_UPDATE_WAITING';
const GET_BUILD_ID_MESSAGE = 'NEON_DODGE_GET_BUILD_ID';

const SCOPE_URL = new URL(self.registration.scope);
const PRECACHE_URLS = PRECACHE.map((file) => new URL(file, SCOPE_URL).href);

// Legal pages are cached under their .html files and also served for clean URLs.
const LEGAL_PAGES = {
  privacy: 'privacy.html',
  'privacy.html': 'privacy.html',
  terms: 'terms.html',
  'terms.html': 'terms.html',
};

function legalFileFor(pathname) {
  const scopePath = SCOPE_URL.pathname.endsWith('/') ? SCOPE_URL.pathname : `${SCOPE_URL.pathname}/`;
  const rel = pathname.startsWith(scopePath) ? pathname.slice(scopePath.length) : pathname.replace(/^\/+/, '');
  const key = rel.replace(/\/+$/, '');
  return Object.prototype.hasOwnProperty.call(LEGAL_PAGES, key) ? LEGAL_PAGES[key] : null;
}

/**
 * Hosts with pretty URLs redirect /index.html -> / and /privacy.html -> /privacy.
 * Precache follows those redirects, so cached copies carry `redirected = true`.
 * A navigation cannot be answered with a redirected Response (the browser fails
 * it with a network error), so hand back a fresh non-redirected copy.
 */
function unredirect(response) {
  if (!response || !response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * Some hosts add `Vary: Origin` to static assets. A precached entry fetched
 * without an Origin header then misses when the page's <script crossorigin>
 * or stylesheet request carries one. Fall back to matching by bare URL so the
 * same-origin precache still answers offline.
 */
async function matchCached(cache, request, url) {
  const direct = await cache.match(request, { ignoreSearch: true });
  if (direct) return direct;
  return cache.match(url.href, { ignoreSearch: true });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // All-or-nothing: a failed precache rejects install, so the old worker
      // and its complete old cache stay active. No half-cached mix.
      await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
      // First install: no old worker, so activate now for offline use. Updates keep
      // the old worker active and tell open pages that this build is waiting.
      if (!self.registration.active) {
        await self.skipWaiting();
        return;
      }
      if (self.clients && typeof self.clients.matchAll === 'function') {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          if (client && typeof client.postMessage === 'function') {
            try {
              client.postMessage({ type: UPDATE_MESSAGE, buildId: VERSION });
            } catch {
              /* A closing page cannot receive the update notice. */
            }
          }
        }
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  const type = typeof data === 'string' ? data : data && typeof data === 'object' ? data.type : '';
  if (type === GET_BUILD_ID_MESSAGE) {
    const source = event.source;
    if (source && typeof source.postMessage === 'function') {
      source.postMessage({ type: UPDATE_MESSAGE, buildId: VERSION });
    }
    return;
  }
  if (type !== 'SKIP_WAITING') return;
  const switched = self.skipWaiting();
  if (switched && typeof switched.then === 'function' && typeof event.waitUntil === 'function') {
    event.waitUntil(switched);
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldKeys = keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
      await Promise.all(oldKeys.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never serve or cache API responses. The app shows its offline state.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const page = unredirect(await matchCached(cache, request, url));
        if (page) return page;
        // Serve cached legal pages for /privacy, /terms and their .html URLs offline.
        const legalFile = legalFileFor(url.pathname);
        if (legalFile) {
          const legal = unredirect(await cache.match(new URL(legalFile, SCOPE_URL).href));
          if (legal) return legal;
          return fetch(request);
        }
        // Any SPA route falls back to the cached game shell.
        const shell = unredirect(await cache.match(new URL('index.html', SCOPE_URL).href));
        return shell || fetch(request);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = unredirect(await matchCached(cache, request, url));
      if (cached) return cached;
      // Not part of this version: use the network, never add it to the cache.
      return fetch(request);
    })(),
  );
});
