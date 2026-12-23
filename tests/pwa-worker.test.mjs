import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { renderServiceWorker } from '../scripts/pwa-offline.mjs';

const SCOPE = 'https://neon.test/';

/** Run the generated service worker source against small in-memory browser mocks. */
function loadWorker(source, options = {}) {
  const listeners = new Map();
  const cachesMap = new Map(); // cache name -> Map(url -> Response)
  const calls = {
    addAll: [],
    put: 0,
    fetched: [],
    skipped: false,
    skipCount: 0,
    claimed: false,
    posted: [],
  };

  const cacheFor = (name) => ({
    async addAll(requests) {
      if (options.addAllFail) throw new TypeError('precache failed');
      const urls = requests.map((request) => (typeof request === 'string' ? request : request.url));
      calls.addAll.push(urls);
      const map = cachesMap.get(name) ?? new Map();
      for (const url of urls) map.set(url, new Response(`cached:${url}`));
      cachesMap.set(name, map);
    },
    async match(request) {
      const url = typeof request === 'string' ? request : request.url;
      const map = cachesMap.get(name);
      if (map?.has(url)) return map.get(url).clone();
      return undefined;
    },
    async put() {
      calls.put++;
    },
  });

  const caches = {
    async open(name) {
      if (!cachesMap.has(name)) cachesMap.set(name, new Map());
      return cacheFor(name);
    },
    async keys() {
      return [...cachesMap.keys()];
    },
    async delete(name) {
      return cachesMap.delete(name);
    },
  };

  class FakeRequest {
    constructor(url, init = {}) {
      this.url = new URL(url, SCOPE).href;
      this.method = 'GET';
      this.mode = 'cors';
      this.cache = init.cache;
    }
  }

  const self = {
    registration: { scope: SCOPE, active: options.active ?? null },
    location: { origin: 'https://neon.test' },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    async skipWaiting() {
      calls.skipped = true;
      calls.skipCount++;
    },
    clients: {
      async claim() {
        calls.claimed = true;
      },
      async matchAll() {
        return [
          {
            postMessage(message) {
              calls.posted.push(message);
            },
          },
        ];
      },
    },
    async fetch(request) {
      calls.fetched.push(request.url ?? String(request));
      if (options.fetch) return options.fetch(request);
      return new Response('network');
    },
  };

  const context = {
    self,
    caches,
    URL,
    Request: FakeRequest,
    Response,
    Promise,
    console,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: (request, init) => self.fetch(request, init),
  };
  vm.runInNewContext(source, context, { filename: 'sw.js' });

  const runLifecycle = async (type) => {
    const listener = listeners.get(type);
    assert.ok(listener, `${type} listener is registered`);
    let result;
    listener({ waitUntil: (promise) => (result = promise) });
    await result;
  };

  const fetchEvent = async ({ url, method = 'GET', mode = 'cors' }) => {
    const event = { request: { url, method, mode } };
    let responsePromise;
    event.respondWith = (promise) => (responsePromise = promise);
    listeners.get('fetch')(event);
    return responsePromise;
  };

  return { listeners, cachesMap, calls, runLifecycle, fetchEvent };
}

const PRECACHE = [
  'assets/app-abc123.js',
  'icons/icon-1024.png',
  'index.html',
  'manifest.webmanifest',
  'privacy.html',
  'support.html',
  'terms.html',
];

function makeWorker(options) {
  const source = renderServiceWorker({ version: 'abc123', precache: PRECACHE });
  return { source, ...loadWorker(source, options) };
}

test('service worker install precaches the whole shell in one nd-shell cache and never calls skipWaiting', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');

  assert.deepEqual([...worker.cachesMap.keys()], ['nd-shell-abc123']);
  assert.equal(worker.calls.addAll.length, 1);
  assert.deepEqual(
    [...worker.calls.addAll[0]],
    PRECACHE.map((file) => `${SCOPE}${file}`),
  );
  assert.equal(worker.calls.skipCount, 0);
  assert.equal(worker.calls.skipped, false);
  assert.deepEqual(worker.calls.posted, [], 'the first install has no old worker to notify');
});

test('service worker update waits, posts its build id, and skips only when the page asks', async () => {
  const worker = makeWorker({ active: {} });
  await worker.runLifecycle('install');
  assert.equal(worker.calls.skipCount, 0, 'an update must not activate on its own');
  assert.deepEqual(JSON.parse(JSON.stringify(worker.calls.posted)), [
    { type: 'NEON_DODGE_UPDATE_WAITING', buildId: 'abc123' },
  ]);

  const replies = [];
  const message = worker.listeners.get('message');
  assert.ok(message, 'message listener is registered');
  message({
    data: { type: 'NEON_DODGE_GET_BUILD_ID' },
    source: { postMessage: (reply) => replies.push(reply) },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(replies)), [
    { type: 'NEON_DODGE_UPDATE_WAITING', buildId: 'abc123' },
  ]);

  let waitPromise;
  message({ data: { type: 'SKIP_WAITING' }, waitUntil: (promise) => (waitPromise = promise) });
  await waitPromise;
  assert.equal(worker.calls.skipCount, 1);
});

test('legal and support pages are served offline for .html and clean URLs from the cache', async () => {
  const worker = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await worker.runLifecycle('install');
  for (const [urlPath, cachedFile] of [
    ['privacy.html', 'privacy.html'],
    ['privacy', 'privacy.html'],
    ['terms.html', 'terms.html'],
    ['terms', 'terms.html'],
    ['support.html', 'support.html'],
    ['support', 'support.html'],
  ]) {
    const response = await worker.fetchEvent({ url: `${SCOPE}${urlPath}`, mode: 'navigate' });
    assert.equal(await response.text(), `cached:${SCOPE}${cachedFile}`, urlPath);
  }
});

test('renderServiceWorker always adds legal pages to the precache list', () => {
  const source = renderServiceWorker({ version: 'legal', precache: ['index.html'] });
  const match = source.match(/const PRECACHE = (\[[\s\S]*?\]);/);
  assert.ok(match);
  const precache = JSON.parse(match[1]);
  assert.ok(precache.includes('privacy.html'));
  assert.ok(precache.includes('terms.html'));
});

test('activation deletes every cache that is not the current one and claims clients', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');
  worker.cachesMap.set('neon-dodge-precache-oldversion', new Map());
  worker.cachesMap.set('some-other-cache', new Map());
  await worker.runLifecycle('activate');

  assert.deepEqual([...worker.cachesMap.keys()], ['nd-shell-abc123']);
  assert.equal(worker.calls.claimed, true);
});

test('navigation is network-first, then falls back to cache offline', async () => {
  const online = makeWorker();
  await online.runLifecycle('install');
  const fresh = await online.fetchEvent({ url: `${SCOPE}?debug`, mode: 'navigate' });
  assert.equal(await fresh.text(), 'network');
  assert.equal(online.calls.fetched.length, 1, 'navigation tries the network first');

  const offline = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await offline.runLifecycle('install');
  const cached = await offline.fetchEvent({ url: `${SCOPE}?debug`, mode: 'navigate' });
  assert.equal(await cached.text(), `cached:${SCOPE}index.html`);
});

test('hashed assets are cache-first; other GET requests are network-first then cache', async () => {
  const assetWorker = makeWorker({ fetch: async () => { throw new Error('must not fetch hashed asset'); } });
  await assetWorker.runLifecycle('install');
  const asset = await assetWorker.fetchEvent({ url: `${SCOPE}assets/app-abc123.js` });
  assert.equal(await asset.text(), `cached:${SCOPE}assets/app-abc123.js`);
  assert.equal(assetWorker.calls.fetched.length, 0, 'cached hashed assets skip the network');

  const online = makeWorker();
  await online.runLifecycle('install');
  const otherOnline = await online.fetchEvent({ url: `${SCOPE}manifest.webmanifest` });
  assert.equal(await otherOnline.text(), 'network');
  assert.equal(online.calls.fetched.length, 1, 'other GET tries the network first');

  const offline = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await offline.runLifecycle('install');
  const otherOffline = await offline.fetchEvent({ url: `${SCOPE}manifest.webmanifest` });
  assert.equal(await otherOffline.text(), `cached:${SCOPE}manifest.webmanifest`);

  const unknown = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await unknown.runLifecycle('install');
  const miss = await unknown.fetchEvent({ url: `${SCOPE}extra.txt` });
  assert.equal(miss.status, 503);
  assert.equal(unknown.calls.put, 0);
});

test('/api/*, POST and cross-origin requests are never handled or cached', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');
  for (const url of [
    `${SCOPE}api`,
    `${SCOPE}api/scores`,
    `${SCOPE}api/quick/join`,
    `${SCOPE}assets/api/sneaky.json`,
  ]) {
    const response = await worker.fetchEvent({ url, mode: 'cors' });
    assert.equal(response, undefined, `${url} is not intercepted`);
  }
  assert.deepEqual(worker.calls.fetched, [], 'API requests go straight to the browser network');

  assert.equal(await worker.fetchEvent({ url: `${SCOPE}api/scores`, method: 'POST' }), undefined);
  assert.equal(await worker.fetchEvent({ url: `${SCOPE}assets/app-abc123.js`, method: 'POST' }), undefined);
  assert.equal(await worker.fetchEvent({ url: 'https://other.test/x.js' }), undefined);

  const fresh = await worker.fetchEvent({ url: `${SCOPE}extra.txt` });
  assert.equal(await fresh.text(), 'network');
  assert.equal(worker.calls.put, 0, 'nothing is cached at runtime');
});

test('an old cache misses a new hashed chunk: the worker fetches it from the network, or returns 503 offline', async () => {
  const online = makeWorker({ fetch: async (request) => new Response(`fresh:${request.url}`) });
  await online.runLifecycle('install');
  const response = await online.fetchEvent({ url: `${SCOPE}assets/chunk-99-new.js` });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), `fresh:${SCOPE}assets/chunk-99-new.js`);
  assert.deepEqual(online.calls.fetched, [`${SCOPE}assets/chunk-99-new.js`], 'a missing chunk goes to the network');
  assert.equal(online.calls.put, 0, 'the missing chunk is not runtime-cached');

  const source = renderServiceWorker({ version: 'abc123', precache: PRECACHE });
  const hashedBlock = source.slice(
    source.indexOf('if (isHashedAsset(url))'),
    source.indexOf("if (request.mode === 'navigate')"),
  );
  assert.match(hashedBlock, /await fetch\(request\)/);
  assert.doesNotMatch(hashedBlock, /fetchWithTimeout|NAVIGATION_TIMEOUT_MS/, 'a slow chunk is not cut off by the 4 s shell deadline');

  const offline = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await offline.runLifecycle('install');
  const miss = await offline.fetchEvent({ url: `${SCOPE}assets/chunk-99-new.js` });
  assert.equal(miss.status, 503, 'the worker returns a clean response instead of hanging');
  assert.equal(miss.statusText, 'Offline');
  assert.equal(offline.calls.put, 0);
});

test('an update waits with both caches intact until SKIP_WAITING, then activation deletes the old cache', async () => {
  const worker = makeWorker({ active: {} });
  worker.cachesMap.set('nd-shell-old', new Map([[`${SCOPE}assets/app-old.js`, new Response('old')]]));
  await worker.runLifecycle('install');
  assert.ok(worker.cachesMap.has('nd-shell-old'), 'the old cache stays while the new worker waits');
  assert.ok(worker.cachesMap.has('nd-shell-abc123'), 'the new cache is complete before activation');
  assert.equal(worker.calls.skipCount, 0);
  assert.equal(worker.calls.claimed, false);

  let waitPromise;
  worker.listeners.get('message')({ data: { type: 'SKIP_WAITING' }, waitUntil: (promise) => (waitPromise = promise) });
  await waitPromise;
  await worker.runLifecycle('activate');
  assert.deepEqual([...worker.cachesMap.keys()], ['nd-shell-abc123']);
  assert.equal(worker.calls.claimed, true);
});

test('a failed update precache keeps the old cache and sends no update prompt', async () => {
  const worker = makeWorker({ active: {}, addAllFail: true });
  worker.cachesMap.set('nd-shell-old', new Map([[`${SCOPE}assets/app-old.js`, new Response('old')]]));
  await assert.rejects(worker.runLifecycle('install'), /precache failed/);
  assert.ok(worker.cachesMap.has('nd-shell-old'), 'the old cache is not deleted');
  assert.equal(worker.cachesMap.get('nd-shell-old').size, 1);
  assert.deepEqual(worker.calls.posted, [], 'no update prompt for an incomplete install');
  assert.equal(worker.calls.skipCount, 0);
});

test('cached redirected HTML is served as a non-redirected response for navigations', async () => {
  const worker = makeWorker({ fetch: async () => { throw new TypeError('offline'); } });
  await worker.runLifecycle('install');
  const redirected = new Response('cached-redirect', { status: 200, headers: { 'content-type': 'text/html' } });
  Object.defineProperty(redirected, 'redirected', { value: true });
  worker.cachesMap.get('nd-shell-abc123').set(`${SCOPE}index.html`, redirected);

  const response = await worker.fetchEvent({ url: `${SCOPE}?debug`, mode: 'navigate' });
  assert.equal(response.redirected, false);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'cached-redirect');
});

test('navigation waits at most 4 s before using the cached shell', async () => {
  const source = renderServiceWorker({ version: 'abc123', precache: PRECACHE });
  assert.match(source, /NAVIGATION_TIMEOUT_MS = 4000/);
  assert.match(source, /controller\.abort\(\)/);
});
