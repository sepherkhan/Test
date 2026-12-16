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
    fetch: (request) => self.fetch(request),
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
  'assets/app.js',
  'icons/icon-1024.png',
  'index.html',
  'manifest.webmanifest',
  'privacy.html',
  'terms.html',
];

function makeWorker(options) {
  const source = renderServiceWorker({ version: 'abc123', precache: PRECACHE });
  return { source, ...loadWorker(source, options) };
}

test('service worker install precaches the whole build in one versioned cache', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');

  assert.deepEqual([...worker.cachesMap.keys()], ['neon-dodge-precache-abc123']);
  assert.equal(worker.calls.addAll.length, 1);
  assert.deepEqual(
    [...worker.calls.addAll[0]],
    PRECACHE.map((file) => `${SCOPE}${file}`),
  );
  assert.equal(worker.calls.skipped, true);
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

test('legal pages are served offline for .html and clean URLs from the precache', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');
  for (const [urlPath, cachedFile] of [
    ['privacy.html', 'privacy.html'],
    ['privacy', 'privacy.html'],
    ['terms.html', 'terms.html'],
    ['terms', 'terms.html'],
  ]) {
    const response = await worker.fetchEvent({ url: `${SCOPE}${urlPath}`, mode: 'navigate' });
    assert.equal(await response.text(), `cached:${SCOPE}${cachedFile}`, urlPath);
  }
  assert.deepEqual(worker.calls.fetched, [], 'cached legal pages need no network');
});

test('renderServiceWorker always adds legal pages to the precache list', () => {
  const source = renderServiceWorker({ version: 'legal', precache: ['index.html'] });
  const match = source.match(/const PRECACHE = (\[[\s\S]*?\]);/);
  assert.ok(match);
  const precache = JSON.parse(match[1]);
  assert.ok(precache.includes('privacy.html'));
  assert.ok(precache.includes('terms.html'));
});

test('activation removes old NEON DODGE caches and keeps only the current version', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');
  await worker.cachesMap.set('neon-dodge-precache-oldversion', new Map());
  worker.cachesMap.set('some-other-app-cache', new Map());
  await worker.runLifecycle('activate');

  assert.deepEqual([...worker.cachesMap.keys()].sort(), [
    'neon-dodge-precache-abc123',
    'some-other-app-cache',
  ]);
  assert.equal(worker.calls.claimed, true);
});

test('fetch serves cached pages and assets, never intercepts /api or cross-origin, and never caches extras', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');

  // Navigation to / or an unknown SPA route falls back to the cached game shell.
  for (const url of [`${SCOPE}`, `${SCOPE}some/spa/route`]) {
    const response = await worker.fetchEvent({ url, mode: 'navigate' });
    assert.equal(await response.text(), `cached:${SCOPE}index.html`);
  }

  // A directly cached HTML page (e.g. privacy.html after merge) is served as itself.
  const cachedPage = await worker.fetchEvent({ url: `${SCOPE}manifest.webmanifest`, mode: 'navigate' });
  assert.equal(await cachedPage.text(), `cached:${SCOPE}manifest.webmanifest`);

  // Built assets come from this version's cache.
  const asset = await worker.fetchEvent({ url: `${SCOPE}assets/app.js` });
  assert.equal(await asset.text(), `cached:${SCOPE}assets/app.js`);

  // /api requests are not intercepted at all, so the game handles offline/failure itself.
  for (const url of [`${SCOPE}api/scores`, `${SCOPE}api/quick/join`]) {
    const response = await worker.fetchEvent({ url, mode: 'cors' });
    assert.equal(response, undefined, `${url} is not intercepted`);
  }
  assert.deepEqual(worker.calls.fetched, [], 'API requests go straight to the browser network');

  // Non-GET and cross-origin requests are left alone.
  assert.equal(await worker.fetchEvent({ url: `${SCOPE}api/scores`, method: 'POST' }), undefined);
  assert.equal(await worker.fetchEvent({ url: 'https://other.test/x.js' }), undefined);

  // An unknown same-origin file goes to the network and is never added to the cache.
  const unknown = await worker.fetchEvent({ url: `${SCOPE}extra.txt` });
  assert.equal(await unknown.text(), 'network');
  assert.equal(worker.calls.put, 0);
});

test('cached redirected HTML is served as a non-redirected response for navigations', async () => {
  const worker = makeWorker();
  await worker.runLifecycle('install');
  const redirected = new Response('cached-redirect', { status: 200, headers: { 'content-type': 'text/html' } });
  Object.defineProperty(redirected, 'redirected', { value: true });
  worker.cachesMap.get('neon-dodge-precache-abc123').set(`${SCOPE}index.html`, redirected);

  const response = await worker.fetchEvent({ url: `${SCOPE}?debug`, mode: 'navigate' });
  assert.equal(response.redirected, false);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'cached-redirect');
});
