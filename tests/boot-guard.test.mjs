import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BOOT_SCRIPT = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1])
  .find((source) => source.includes('function showBootError'));
assert.ok(BOOT_SCRIPT, 'index.html contains the inline boot guard script');

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/**
 * Run the real inline boot guard against small fake DOM/storage objects.
 * fetchImpl/status emulate the forced fetch (boot) or the HEAD check (mid-run).
 */
function bootPage({ session = new Map(), storage = new Map(), fetchStatus = 200, fetchImpl = null } = {}) {
  const listeners = new Map();
  const stats = { reloads: 0, replaced: [], focused: 0, fetches: [], prevented: 0 };
  let now = 0;

  const makeStorage = (map) => ({
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  });

  const makeElement = (tagName, id, hidden = false, props = {}) => {
    const attrs = new Map();
    const classes = new Set();
    const handlers = new Map();
    const element = {
      ...props,
      id,
      tagName,
      hidden,
      dataset: {},
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
      },
      setAttribute: (name, value) => {
        attrs.set(name, String(value));
      },
      getAttribute: (name) => {
        if (Object.prototype.hasOwnProperty.call(props, name)) return String(props[name]);
        return attrs.get(name) ?? null;
      },
      addEventListener: (type, handler) => {
        if (!handlers.has(type)) handlers.set(type, []);
        handlers.get(type).push(handler);
      },
      click: () => {
        for (const handler of handlers.get('click') ?? []) {
          handler({ preventDefault() {}, stopPropagation() {} });
        }
      },
      focus: () => {
        stats.focused += 1;
      },
    };
    return element;
  };

  const elements = {
    splash: makeElement('DIV', 'splash'),
    'boot-error': makeElement('DIV', 'boot-error', true),
    'btn-boot-reload': makeElement('BUTTON', 'btn-boot-reload'),
    'sw-update': makeElement('BUTTON', 'sw-update', true),
    app: makeElement('DIV', 'app'),
  };
  elements.app.querySelectorAll = () => [{ opacity: 1 }];

  const document = {
    documentElement: { lang: 'en' },
    getElementById: (id) => elements[id] ?? null,
    querySelectorAll: () => [],
  };
  const win = {
    location: {
      search: '',
      href: 'https://neon.test/',
      origin: 'https://neon.test',
      reload: () => {
        stats.reloads += 1;
      },
      replace: (url) => {
        stats.reloads += 1;
        stats.replaced.push(String(url));
      },
    },
    localStorage: makeStorage(storage),
    sessionStorage: makeStorage(session),
    matchMedia: () => ({ matches: false }),
    setTimeout: (handler, ms = 0) => {
      now += Math.max(0, ms);
      handler();
      return 1;
    },
    requestAnimationFrame: (handler) => {
      now += 16;
      handler(now);
      return 1;
    },
    addEventListener: (type, handler) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    fetch: (url, options = {}) => {
      stats.fetches.push({ url, options });
      if (fetchImpl) return fetchImpl(url, options);
      return Promise.resolve({ status: fetchStatus, ok: fetchStatus >= 200 && fetchStatus < 300 });
    },
  };
  win.window = win;

  const context = {
    window: win,
    document,
    performance: { now: () => now },
    getComputedStyle: () => ({ opacity: '1' }),
    URL,
    URLSearchParams,
    console,
  };
  vm.runInNewContext(BOOT_SCRIPT, context, { filename: 'index.html#boot-guard' });

  return {
    elements,
    win,
    stats,
    session,
    dispatch(type, event = {}) {
      for (const handler of listeners.get(type) ?? []) handler(event);
    },
    scriptError(src) {
      this.dispatch('error', { target: makeElement('SCRIPT', '', false, { src }) });
    },
    linkError(rel, href) {
      this.dispatch('error', { target: makeElement('LINK', '', false, { rel, href }) });
    },
    rejection(message) {
      let prevented = false;
      this.dispatch('unhandledrejection', {
        reason: new TypeError(message),
        preventDefault: () => {
          prevented = true;
          stats.prevented += 1;
        },
      });
      return prevented;
    },
  };
}

test('boot guard markup, copy and script order protect an early chunk failure', () => {
  assert.match(HTML, /<div id="boot-error"[^>]*role="alert"[^>]*hidden>/);
  assert.match(HTML, /<p[^>]*class="boot-error__line"[^>]*>.*?The game did not load\..*?游戏未能加载。.*?<\/p>/s);
  assert.match(HTML, /<button id="btn-boot-reload"[^>]*>.*?Try again.*?再试一次.*?<\/button>/s);
  assert.match(HTML, /#boot-error\s*\{[^}]*position:\s*fixed;[^}]*z-index:\s*1000;/s);
  assert.match(HTML, /#boot-error\[hidden\]\s*\{[^}]*display:\s*none/s);

  const bootScriptAt = HTML.indexOf('function showBootError');
  const moduleAt = HTML.indexOf('<script type="module" src="/src/main.ts">');
  assert.ok(bootScriptAt > 0, 'inline boot guard exists');
  assert.ok(bootScriptAt < moduleAt, 'boot guard runs before the module entry');
  assert.match(BOOT_SCRIPT, /window\.addEventListener\('nd-app-ready'/);
  assert.match(BOOT_SCRIPT, /window\.location\.reload\(\)/);
  assert.equal(
    (BOOT_SCRIPT.match(/window\.location\.reload\(\)/g) ?? []).length,
    1,
    'only the Try again tap handler calls location.reload()',
  );
  assert.match(BOOT_SCRIPT, /cache: 'reload'/);
  assert.match(BOOT_SCRIPT, /searchParams\.set\('r'/);
  assert.match(BOOT_SCRIPT, /window\.location\.replace\(/);
  assert.match(BOOT_SCRIPT, /Loading chunk\|ChunkLoadError/);
  assert.doesNotMatch(BOOT_SCRIPT, /autoRetryOnce|nd\.bootRetry/, 'no automatic retry flag');
  const bootCode = BOOT_SCRIPT.replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(bootCode, /\bimport\s*\(/, 'the guard never re-imports the failed chunk');
});

test('the guard ignores non-chunk, other-origin and unrelated failures', async () => {
  const plain = bootPage({ fetchStatus: 200 });

  // Non-hashed script URL: no fetch, no card, no reload.
  plain.scriptError('https://neon.test/assets/missing.js');
  await flush();
  assert.equal(plain.stats.fetches.length, 0);
  assert.equal(plain.elements['boot-error'].hidden, true);
  assert.equal(plain.stats.reloads, 0);

  // Another origin: not a hashed chunk of this build.
  plain.scriptError('https://cdn.example/assets/chunk-05-old111.js');
  await flush();
  assert.equal(plain.stats.fetches.length, 0);
  assert.equal(plain.stats.reloads, 0);

  // Runtime window error before app ready: ignored.
  plain.dispatch('error', { target: plain.win });
  await flush();
  assert.equal(plain.elements['boot-error'].hidden, true);

  // Unrelated and non-chunk rejections are left alone and never prevented.
  assert.equal(plain.rejection('network request failed'), false);
  assert.equal(
    plain.rejection('Failed to fetch dynamically imported module: https://neon.test/assets/missing.js'),
    false,
  );
  await flush();
  assert.equal(plain.elements['boot-error'].hidden, true);
  assert.equal(plain.stats.prevented, 0);
  assert.equal(plain.stats.fetches.length, 0);
  assert.equal(plain.stats.reloads, 0);
});

test('a failed chunk at boot does one forced fetch with cache reload, then one reload with ?r=<ts>', async () => {
  const page = bootPage({ fetchStatus: 200 });
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();

  assert.equal(page.stats.fetches.length, 1, 'one forced fetch');
  assert.equal(page.stats.fetches[0].url, 'https://neon.test/assets/chunk-05-old111.js');
  const options = page.stats.fetches[0].options;
  assert.equal(options.cache, 'reload');
  assert.equal(options.credentials, 'same-origin');
  assert.equal(options.method, undefined, 'a plain GET, not HEAD');

  assert.equal(page.stats.reloads, 1, 'one reload');
  assert.equal(page.stats.replaced.length, 1);
  const reloaded = new URL(page.stats.replaced[0]);
  assert.equal(reloaded.origin, 'https://neon.test');
  assert.equal(reloaded.pathname, '/', 'reloads the page URL, not the chunk URL');
  assert.match(reloaded.searchParams.get('r') ?? '', /^\d+$/, 'cache-busting ?r=<ts>');
  assert.equal(page.session.get('nd.chunkReload'), '1', 'one reload per session is recorded');
  assert.equal(page.elements['boot-error'].hidden, true);
  assert.equal(page.stats.prevented, 0, 'the rejection is never cancelled');

  // A repeat error for the same URL in the same page reuses the check.
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();
  assert.equal(page.stats.fetches.length, 1);
  assert.equal(page.stats.reloads, 1);
});

test('a failed chunk whose forced fetch also fails shows the retry screen and does not reload', async () => {
  const page = bootPage({ fetchStatus: 404 });
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();

  assert.equal(page.stats.fetches.length, 1);
  assert.equal(page.stats.fetches[0].options.cache, 'reload');
  assert.equal(page.stats.reloads, 0, 'no reload when the fetch failed too');
  assert.equal(page.elements['boot-error'].hidden, false);
  assert.equal(page.elements.app.getAttribute('aria-hidden'), 'true');
  assert.equal(page.elements.splash.classList.contains('is-done'), true);
  assert.equal(page.stats.focused, 1, 'Try again gets focus');
  assert.equal(page.elements['sw-update'].hidden, true, 'update banner stays hidden');
  assert.equal(page.session.size, 0, 'no reload marker stored');

  // A repeat failure for the same URL reuses the check; the card stays.
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();
  assert.equal(page.stats.fetches.length, 1);
  assert.equal(page.stats.reloads, 0);

  // Try again reloads only on the player tap.
  page.elements['btn-boot-reload'].click();
  assert.equal(page.stats.reloads, 1);
  assert.equal(page.stats.replaced.length, 0);

  // A 503 or an offline (rejected) forced fetch also shows the retry screen.
  const unavailable = bootPage({ fetchStatus: 503 });
  unavailable.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();
  assert.equal(unavailable.elements['boot-error'].hidden, false);
  assert.equal(unavailable.stats.reloads, 0);

  const offline = bootPage({ fetchImpl: () => Promise.reject(new TypeError('Failed to fetch')) });
  offline.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();
  assert.equal(offline.elements['boot-error'].hidden, false, 'offline shows the retry screen');
  assert.equal(offline.stats.reloads, 0);

  // Rejection message with a chunk URL: checked, card shown, never preventDefault.
  const rejected = bootPage({ fetchStatus: 404 });
  const prevented = rejected.rejection(
    'Failed to fetch dynamically imported module: https://neon.test/assets/chunk-06-old222.js',
  );
  await flush();
  assert.equal(prevented, false, 'the guard does not cancel the rejection');
  assert.equal(rejected.stats.prevented, 0);
  assert.equal(rejected.stats.fetches.length, 1);
  assert.equal(rejected.elements['boot-error'].hidden, false);
  assert.equal(rejected.stats.reloads, 0);

  // Modulepreload link error and a 410 response take the same path.
  const gone = bootPage({ fetchStatus: 410 });
  gone.linkError('modulepreload', 'https://neon.test/assets/chunk-07-C7Urk37n.css');
  await flush();
  assert.equal(gone.elements['boot-error'].hidden, false);
  assert.equal(gone.stats.reloads, 0);

  // A normal boot hides the splash and leaves the error card hidden.
  const ok = bootPage({ fetchStatus: 200 });
  ok.dispatch('nd-app-ready');
  assert.equal(ok.elements['boot-error'].hidden, true);
  assert.equal(ok.elements.splash.classList.contains('is-done'), true);
  assert.equal(ok.stats.reloads, 0);
});

test('only the first failed chunk at boot is checked: collateral chunk errors never cause a reload', async () => {
  const page = bootPage({
    fetchImpl: (url) => {
      const ok = !String(url).includes('chunk-05-old111.js');
      return Promise.resolve({ status: ok ? 200 : 404, ok });
    },
  });
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  page.linkError('modulepreload', 'https://neon.test/assets/chunk-06-old222.js');
  page.linkError('modulepreload', 'https://neon.test/assets/chunk-07-old333.js');
  await flush();
  assert.equal(page.stats.fetches.length, 1, 'one forced fetch for the first failed chunk only');
  assert.equal(page.stats.fetches[0].url, 'https://neon.test/assets/chunk-05-old111.js');
  assert.equal(page.stats.reloads, 0, 'a later OK chunk cannot trigger a reload');
  assert.equal(page.elements['boot-error'].hidden, false, 'the retry screen shows');
});

test('one reload per session, then the screen: a boot failure after the reload reloads nothing', async () => {
  const session = new Map([['nd.chunkReload', '1']]);
  const page = bootPage({ session, fetchStatus: 200 });
  page.scriptError('https://neon.test/assets/chunk-05-old111.js');
  await flush();
  assert.equal(page.stats.fetches.length, 0, 'no second forced fetch after the reload');
  assert.equal(page.stats.reloads, 0, 'no reload loop');
  assert.equal(page.elements['boot-error'].hidden, false, 'the retry screen shows');

  const rejected = bootPage({ session, fetchStatus: 200 });
  rejected.rejection('Failed to fetch dynamically imported module: https://neon.test/assets/chunk-06-old222.js');
  await flush();
  assert.equal(rejected.stats.fetches.length, 0);
  assert.equal(rejected.stats.reloads, 0);
  assert.equal(rejected.elements['boot-error'].hidden, false);
});

test('a second import() of the same failed specifier is not the only recovery path', async () => {
  // The Safari bug makes a second import() of the same URL fail from cache.
  // Recovery comes from the guard: one forced fetch with cache reload, then a
  // cache-busted reload. The app bundle has no dynamic import at all, so the
  // boot guard is the only chunk ordering code.
  const page = bootPage({ fetchStatus: 200 });
  const prevented = page.rejection(
    'Failed to fetch dynamically imported module: https://neon.test/assets/chunk-06-old222.js',
  );
  await flush();
  assert.equal(prevented, false);
  assert.equal(page.stats.fetches.length, 1);
  assert.equal(page.stats.fetches[0].options.cache, 'reload');
  assert.equal(page.stats.reloads, 1);
  assert.match(page.stats.replaced[0], /^https:\/\/neon\.test\/\?r=\d+$/);
  assert.equal(page.session.get('nd.chunkReload'), '1');

  const stripComments = (source) => source.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const mainSource = stripComments(readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8'));
  assert.doesNotMatch(mainSource, /\bimport\s*\(/, 'main.ts does not retry by calling import()');
  assert.doesNotMatch(stripComments(BOOT_SCRIPT), /\bimport\s*\(/, 'the guard does not retry by calling import()');
});

test('after app-ready the Q23 mid-run guard is unchanged: HEAD check, card only, never reload', async () => {
  const page = bootPage({ fetchStatus: 404 });
  page.dispatch('nd-app-ready');
  page.scriptError('https://neon.test/assets/chunk-06-old222.js');
  await flush();
  assert.equal(page.stats.fetches.length, 1);
  const midOptions = page.stats.fetches[0].options;
  assert.equal(midOptions.method, 'HEAD');
  assert.equal(midOptions.cache, 'no-store');
  assert.equal(midOptions.credentials, 'same-origin');
  assert.equal(page.stats.reloads, 0, 'a running game is not reloaded');
  assert.equal(page.elements['boot-error'].hidden, false);
  assert.equal(page.elements['sw-update'].hidden, true, 'update banner never shows mid-run');
  assert.equal(page.session.size, 0, 'no reload marker stored mid-run');

  // Mid-run, a chunk that still exists (200) or a server error does nothing.
  const cached = bootPage({ fetchStatus: 200 });
  cached.dispatch('nd-app-ready');
  cached.scriptError('https://neon.test/assets/chunk-06-old222.js');
  await flush();
  assert.equal(cached.stats.fetches.length, 1);
  assert.equal(cached.elements['boot-error'].hidden, true);
  assert.equal(cached.stats.reloads, 0);

  const failed = bootPage({ fetchStatus: 503 });
  failed.dispatch('nd-app-ready');
  failed.scriptError('https://neon.test/assets/chunk-06-old222.js');
  await flush();
  assert.equal(failed.stats.fetches.length, 1);
  assert.equal(failed.elements['boot-error'].hidden, true);
  assert.equal(failed.stats.reloads, 0);

  const rejected = bootPage({ fetchStatus: 404 });
  rejected.dispatch('nd-app-ready');
  assert.equal(
    rejected.rejection('Failed to fetch dynamically imported module: https://neon.test/assets/chunk-06-old222.js'),
    false,
  );
  await flush();
  assert.equal(rejected.stats.prevented, 0);
  assert.equal(rejected.stats.reloads, 0);
  assert.equal(rejected.elements['boot-error'].hidden, false);
});
