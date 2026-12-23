/*
 * NEON DODGE service worker.
 * Generated into dist/sw.js by scripts/pwa-offline.mjs at build time.
 * Do not edit dist/sw.js by hand.
 *
 * One versioned shell cache (`nd-shell-<buildHash>`) holds the app shell and
 * local assets. Install precaches the build list with cache.addAll and never
 * calls skipWaiting: a new worker waits until the page posts SKIP_WAITING at an
 * idle moment. On activate, every cache that is not the current one is deleted,
 * then clients.claim() takes over.
 *
 * /api/* and non-GET requests are never intercepted or cached. Navigation is
 * network-first with a 4 s abort, then cache; hashed assets are cache-first;
 * other GET requests are network-first, then cache.
 */

const VERSION = '__NEON_DODGE_SW_VERSION__';
const CACHE_NAME = `nd-shell-${VERSION}`;
const PRECACHE = __NEON_DODGE_SW_PRECACHE__;
const NAVIGATION_TIMEOUT_MS = 4000;
const UPDATE_MESSAGE = 'NEON_DODGE_UPDATE_WAITING';
const GET_BUILD_ID_MESSAGE = 'NEON_DODGE_GET_BUILD_ID';

const SCOPE_URL = new URL(self.registration.scope);
const PRECACHE_URLS = PRECACHE.map((file) => new URL(file, SCOPE_URL).href);

// Legal and support pages are cached under their .html files and also served for clean URLs.
const LEGAL_PAGES = {
  privacy: 'privacy.html',
  'privacy.html': 'privacy.html',
  terms: 'terms.html',
  'terms.html': 'terms.html',
  support: 'support.html',
  'support.html': 'support.html',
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

function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/') || /(^|\/)api(\/|$)/.test(pathname.replace(/^\/+/, ''));
}

function isHashedAsset(url) {
  const pathname = url.pathname;
  if (/(^|\/)assets\//.test(pathname)) return true;
  return /-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|ttf|otf|eot)$/i.test(pathname);
}

async function openCache() {
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function matchCached(cache, request, url) {
  if (!cache) return undefined;
  try {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (url) return await cache.match(url.href, { ignoreSearch: true });
  } catch {
    /* A cache read failure must not block play; the network path still runs. */
  }
  return undefined;
}

function offlineResponse() {
  try {
    return new Response('', { status: 503, statusText: 'Offline' });
  } catch {
    return undefined;
  }
}

/**
 * Fetch with an abort deadline. Missing fetch/AbortController in a test host
 * still rejects cleanly instead of hanging the page.
 */
async function fetchWithTimeout(request, timeoutMs) {
  let controller = null;
  try {
    if (typeof AbortController === 'function') controller = new AbortController();
  } catch {
    controller = null;
  }
  let timer = null;
  let abortPromise = null;
  if (controller && typeof setTimeout === 'function') {
    abortPromise = new Promise((resolve) => {
      timer = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
        resolve(null);
      }, timeoutMs);
    });
  }
  try {
    const network = Promise.resolve().then(() =>
      controller ? fetch(request, { signal: controller.signal }) : fetch(request),
    );
    const response = abortPromise ? await Promise.race([network, abortPromise]) : await network;
    return response || null;
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof clearTimeout === 'function') clearTimeout(timer);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await openCache();
      if (!cache) throw new Error('shell cache unavailable');
      // All-or-nothing: a failed precache rejects install, so the old worker
      // and its complete old cache stay active. The app stays online meanwhile.
      await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
      // A waiting update announces its build id so the page can show the calm
      // update banner at idle. No skipWaiting here: the user tap decides.
      if (self.registration.active) {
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
      const oldKeys = keys.filter((key) => key !== CACHE_NAME);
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

  // Never serve or cache API responses. The app shows its offline note.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/') || isApiPath(url.pathname)) return;

  // Hashed build assets: cache-first. The build list is immutable per hash.
  if (isHashedAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await openCache();
        const cached = unredirect(await matchCached(cache, request, url));
        if (cached) return cached;
        // A chunk missing from this build's cache (for example an old worker
        // serving a new page) must come from the network. Do not cut it off at
        // the short navigation deadline; a slow chunk would break the page.
        try {
          const network = await fetch(request);
          if (network) return network;
        } catch {
          /* Offline or blocked: return the calm 503 below. */
        }
        return offlineResponse() || fetch(request);
      })(),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        // Navigation: network-first with a 4 s abort, then cache.
        const network = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
        if (network) return network;
        const cache = await openCache();
        const page = unredirect(await matchCached(cache, request, url));
        if (page) return page;
        // Serve cached legal pages for /privacy, /terms and their .html URLs offline.
        const legalFile = legalFileFor(url.pathname);
        if (legalFile) {
          let legal = null;
          if (cache) {
            try {
              legal = unredirect(await cache.match(new URL(legalFile, SCOPE_URL).href));
            } catch {
              legal = null;
            }
          }
          if (legal) return legal;
        }
        // Any SPA route falls back to the cached game shell.
        let shell = null;
        if (cache) {
          try {
            shell = unredirect(await cache.match(new URL('index.html', SCOPE_URL).href));
          } catch {
            shell = null;
          }
        }
        return shell || offlineResponse() || fetch(request);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      // Other GET requests: network-first, then cache. Never runtime-cached.
      const network = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
      if (network) return network;
      const cache = await openCache();
      const cached = unredirect(await matchCached(cache, request, url));
      if (cached) return cached;
      return offlineResponse() || fetch(request);
    })(),
  );
});
