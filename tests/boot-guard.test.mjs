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
  .find((source) => source.includes("AUTO_KEY = 'nd.bootRetry'"));
assert.ok(BOOT_SCRIPT, 'index.html contains the inline boot guard script');

/** Run the real inline boot guard against small fake DOM/storage objects. */
function bootPage({ session = new Map(), storage = new Map() } = {}) {
  const listeners = new Map();
  const stats = { reloads: 0, focused: 0 };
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

  const makeElement = (tagName, id, hidden = false) => {
    const attrs = new Map();
    const classes = new Set();
    const handlers = new Map();
    const element = {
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
      getAttribute: (name) => attrs.get(name) ?? null,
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
      reload: () => {
        stats.reloads += 1;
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
  };
  win.window = win;

  const context = {
    window: win,
    document,
    performance: { now: () => now },
    getComputedStyle: () => ({ opacity: '1' }),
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
    chunkError() {
      let prevented = false;
      this.dispatch('unhandledrejection', {
        reason: new TypeError('Failed to fetch dynamically imported module: https://neon.test/assets/chunk-05-old111.js'),
        preventDefault: () => {
          prevented = true;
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

  const bootScriptAt = HTML.indexOf("AUTO_KEY = 'nd.bootRetry'");
  const moduleAt = HTML.indexOf('<script type="module" src="/src/main.ts">');
  assert.ok(bootScriptAt > 0, 'inline boot guard exists');
  assert.ok(bootScriptAt < moduleAt, 'boot guard runs before the module entry');
  assert.match(BOOT_SCRIPT, /window\.addEventListener\('nd-app-ready'/);
  assert.match(BOOT_SCRIPT, /window\.location\.reload\(\)/);
  assert.match(BOOT_SCRIPT, /Loading chunk\|ChunkLoadError/);
});

test('a failed old chunk auto-retries once, then shows the error state and Try again reloads', () => {
  const session = new Map();

  // First failed boot: one automatic reload, no error card yet, retry flag stored.
  const first = bootPage({ session });
  first.chunkError();
  assert.equal(first.stats.reloads, 1, 'first chunk failure retries once');
  assert.equal(first.session.get('nd.bootRetry'), '1');
  assert.equal(first.elements['boot-error'].hidden, true, 'error card waits for the retry');

  // The reloaded page still gets the same failed chunk: now the error state shows.
  const second = bootPage({ session });
  second.chunkError();
  assert.equal(second.stats.reloads, 0, 'no second automatic reload');
  assert.equal(second.elements['boot-error'].hidden, false);
  assert.equal(second.elements.app.getAttribute('aria-hidden'), 'true');
  assert.equal(second.elements.splash.classList.contains('is-done'), true);
  assert.equal(second.stats.focused, 1, 'Try again gets focus');

  // Try again reloads the whole page; reloading is not a dynamic import retry.
  second.elements['btn-boot-reload'].click();
  assert.equal(second.stats.reloads, 1);

  // The next page boots normally: nd-app-ready hides the error and clears the retry flag.
  const third = bootPage({ session });
  third.dispatch('nd-app-ready');
  assert.equal(third.session.get('nd.bootRetry'), undefined);
  assert.equal(third.elements['boot-error'].hidden, true);
  assert.equal(third.elements.splash.classList.contains('is-done'), true);
  assert.equal(third.stats.reloads, 0);
});

test('a failed script or modulepreload link uses the same calm error state; unrelated rejections do not', () => {
  const unrelated = bootPage();
  let prevented = false;
  unrelated.dispatch('unhandledrejection', {
    reason: new Error('network request failed'),
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, false, 'an unrelated rejection is not swallowed');
  assert.equal(unrelated.elements['boot-error'].hidden, true);
  assert.equal(unrelated.stats.reloads, 0);

  const session = new Map();
  const first = bootPage({ session });
  first.dispatch('error', {
    target: { tagName: 'LINK', getAttribute: (name) => (name === 'rel' ? 'modulepreload' : null) },
  });
  assert.equal(first.stats.reloads, 1, 'a failed modulepreload retries once');

  const second = bootPage({ session });
  second.dispatch('error', { target: { tagName: 'SCRIPT' } });
  assert.equal(second.stats.reloads, 0);
  assert.equal(second.elements['boot-error'].hidden, false);
  second.elements['btn-boot-reload'].click();
  assert.equal(second.stats.reloads, 1);
});

test('a chunk failure after nd-app-ready shows the error card without an automatic reload', () => {
  const page = bootPage();
  page.dispatch('nd-app-ready');
  assert.equal(page.elements['boot-error'].hidden, true);

  let prevented = false;
  page.dispatch('unhandledrejection', {
    reason: new TypeError('Failed to fetch dynamically imported module: https://neon.test/assets/chunk-06-old222.js'),
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(page.stats.reloads, 0, 'a running game is not auto-reloaded');
  assert.equal(page.elements['boot-error'].hidden, false);
  page.elements['btn-boot-reload'].click();
  assert.equal(page.stats.reloads, 1);
});
