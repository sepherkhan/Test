#!/usr/bin/env node
/**
 * NEON DODGE 1.0.1 — offline gate proof: "open the app in airplane mode after
 * one online load".
 *
 * Builds two release-style bundles (V1 production, V2 staging -> different
 * build ids), serves V1 from a local static server, then proves:
 *
 * 1. Online first load: service worker registers, activates and fills
 *    nd-shell-<V1> with the full shell precache.
 * 2. Airplane mode: context.setOffline(true) + request-level abort + server
 *    socket destroy. Reload boots to Home, then Campaign Level 1 is started,
 *    played and finished. Screenshots at each step.
 * 3. What fails offline: Leaderboard and Quick Match calm notes (airplane mode),
 *    plus the same app when the browser flag still says online but every request
 *    is blocked at request level (train wifi / captive portal), plus a hanging
 *    /api/scores request (no endless spinner). Exact failed requests recorded.
 * 4. Update path: serve V2, come back online and reload. The new page loads,
 *    the update banner appears, the update is tapped and V2 takes over with
 *    nd-shell-<V2> only, no white screen and no mixed old/new scripts.
 *
 * Writes screenshots and results.json into docs/offline-proof-1.0.1/.
 *
 * Run from the repo root: node qa/offline-proof-1.0.1.mjs
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outIdx = process.argv.indexOf('--out');
const SHOTS_DIR =
  outIdx >= 0 && process.argv[outIdx + 1]
    ? path.resolve(process.cwd(), process.argv[outIdx + 1])
    : path.join(ROOT, 'docs', 'offline-proof-1.0.1');
const RESULTS_FILE = path.join(SHOTS_DIR, 'results.json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = {
  title: 'NEON DODGE 1.0.1 offline proof: airplane mode after one online load',
  startedAt: new Date().toISOString(),
  base: '',
  builds: {},
  phases: {},
  checks: { total: 0, passed: 0, failed: 0 },
  failures: [],
  requests: { failed: [], httpErrors: [], held: [], responses: [] },
  server: { hits: [] },
  consoleErrors: [],
  pageErrors: [],
  screenshots: [],
  fatal: null,
};

let checks = 0;
const failures = [];
function ok(cond, msg) {
  checks++;
  if (cond) {
    results.checks.passed++;
    console.log(`PASS ${msg}`);
  } else {
    results.checks.total = checks;
    results.checks.failed++;
    failures.push(msg);
    console.error(`FAIL ${msg}`);
  }
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}
function record(label, value) {
  console.log(`INFO ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts-offline-proof.conf';
    const cache = '/tmp/neon-fc-cache-offline-proof';
    try {
      fs.mkdirSync(cache, { recursive: true });
      const cjkDir = '/tmp/neon-fonts-cjk';
      const cjk = fs.existsSync(cjkDir) ? `<dir>${cjkDir}</dir>` : '';
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>${cjk}<dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
      );
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* Fonts stay as available. */
    }
  }
  return env;
}

async function loadPlaywright() {
  const candidates = ['playwright'];
  try {
    for (const d of fs.readdirSync(path.join(os.homedir(), '.npm', '_npx'))) {
      candidates.push(path.join(os.homedir(), '.npm', '_npx', d, 'node_modules', 'playwright', 'index.mjs'));
    }
  } catch {}
  for (const c of candidates) {
    try {
      const mod = await import(c === 'playwright' ? c : pathToFileURL(c).href);
      const chromium = mod.chromium || mod.default?.chromium;
      if (chromium) return chromium;
    } catch {}
  }
  throw new Error('Playwright Chromium is not available.');
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function normalizeRef(ref) {
  const clean = String(ref).replace(/^https?:\/\/[^/]+/, '').replace(/^\.\//, '/');
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function indexRefs(distDir) {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => normalizeRef(m[1]));
  const styles = [...html.matchAll(/<link[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)].map((m) =>
    normalizeRef(m[1]),
  );
  return { scripts: [...new Set(scripts)].sort(), styles: [...new Set(styles)].sort() };
}

function parseSw(distDir, mode) {
  const sw = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  const version = sw.match(/const VERSION = '([^']+)'/)?.[1];
  const pm = sw.match(/const PRECACHE = (\[[\s\S]*?\]);/);
  const precache = pm ? JSON.parse(pm[1]) : [];
  return {
    mode,
    version,
    cacheName: `nd-shell-${version}`,
    precacheCount: precache.length,
    precache,
    refs: indexRefs(distDir),
  };
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-offline-proof-'));
const distV1 = path.join(tmpRoot, 'v1');
const distV2 = path.join(tmpRoot, 'v2');
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

function buildTo(outDir, mode) {
  const res = spawnSync(process.execPath, [viteBin, 'build', '--mode', mode, '--outDir', outDir, '--emptyOutDir'], {
    cwd: ROOT,
    env: libEnv(),
    encoding: 'utf8',
    timeout: 120000,
  });
  if (res.status !== 0) throw new Error(`vite build ${mode} failed:\n${res.stdout}\n${res.stderr}`);
}

console.log('building two temporary bundles (production V1, staging V2)...');
buildTo(distV1, 'production');
buildTo(distV2, 'staging');

const V1 = parseSw(distV1, 'production');
const V2 = parseSw(distV2, 'staging');
results.builds = { v1: V1, v2: V2 };
ok(Boolean(V1.version && V2.version), `both builds have a SW VERSION (V1 ${V1.version}, V2 ${V2.version})`);
ok(V1.version !== V2.version, 'V1 and V2 have different build ids / cache names');
ok(V1.refs.scripts.length > 0 && V2.refs.scripts.length > 0, 'both index.html files reference hashed module scripts');
ok(
  JSON.stringify(V1.refs.scripts) !== JSON.stringify(V2.refs.scripts),
  'V1 and V2 index.html reference different hashed script sets',
);
record('V1', { version: V1.version, precache: V1.precacheCount, scripts: V1.refs.scripts });
record('V2', { version: V2.version, precache: V2.precacheCount, scripts: V2.refs.scripts });

const currentDist = () => (currentDistName === 'v2' ? distV2 : distV1);
let currentDistName = 'v1';
let serverBlocked = false;
let requestPhase = 'online-first-load';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const serverLog = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const entry = {
    phase: requestPhase,
    atMs: Date.now(),
    method: req.method,
    path: url.pathname + url.search,
    dist: currentDistName,
    action: 'served',
    status: null,
  };
  if (serverBlocked) {
    entry.action = 'blocked-socket-destroyed';
    serverLog.push(entry);
    results.server.hits.push(entry);
    try {
      req.socket.destroy();
    } catch {}
    return;
  }
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    entry.action = 'api-200';
    entry.status = 200;
    serverLog.push(entry);
    results.server.hits.push(entry);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end('{"ok":true,"rows":[],"total":0}');
    return;
  }
  const dist = currentDist();
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  let filePath = path.join(dist, rel);
  if (!filePath.startsWith(dist) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(dist, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
  if (rel === 'sw.js' || rel === 'index.html' || rel === '.vite/manifest.json') {
    headers['cache-control'] = 'no-store';
  }
  entry.status = 200;
  serverLog.push(entry);
  results.server.hits.push(entry);
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
});
const PORT = await freePort();
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${PORT}`;
results.base = BASE;
serverLog.length = 0;
results.server.hits.length = 0;

const NOW = Date.now();
const SAVE = {
  v: 1,
  best: 0,
  sparks: 300,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
  },
  sound: false,
  soundAt: NOW,
  music: false,
  musicAt: NOW,
  volume: 70,
  volumeAt: NOW,
  ballSpeed: 100,
  ballSpeedAt: NOW,
  controls: 'drag',
  controlsAt: NOW,
  leftHanded: false,
  leftHandedAt: NOW,
  shake: 'full',
  shakeAt: NOW,
  reduceMotion: false,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  badgeMigration: 1,
  updatedAt: NOW,
};
const INIT_SCRIPT = `(() => { try {
  localStorage.setItem('neonDodge.save', JSON.stringify(${JSON.stringify(SAVE)}));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(${JSON.stringify(SAVE)}));
  localStorage.setItem('nd.seenIntro', 'true');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

let phase = 'online-first-load';
const responsesLog = [];

function attachPage(page) {
  page.on('pageerror', (err) => {
    results.pageErrors.push({ phase, message: String(err && err.message ? err.message : err) });
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    results.consoleErrors.push({ phase, text: msg.text() });
  });
  page.on('requestfailed', (req) => {
    results.requests.failed.push({
      phase,
      atMs: Date.now(),
      method: req.method(),
      url: req.url(),
      resourceType: req.resourceType(),
      failure: req.failure()?.errorText || '',
      source: 'page',
    });
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      results.requests.httpErrors.push({ phase, status: res.status(), url: res.url() });
    }
    let fromSW = null;
    try {
      fromSW = res.fromServiceWorker();
    } catch {}
    const entry = {
      phase,
      atMs: Date.now(),
      status: res.status(),
      url: res.url(),
      fromServiceWorker: fromSW,
    };
    responsesLog.push(entry);
    if (entry.url.startsWith(BASE) && !entry.url.includes('/api/')) {
      results.requests.responses.push(entry);
    }
  });
}

function inPhase(list) {
  return list.filter((item) => item.phase === phase);
}

fs.mkdirSync(SHOTS_DIR, { recursive: true });
for (const name of fs.readdirSync(SHOTS_DIR)) {
  if (/\.(png|json)$/i.test(name)) fs.rmSync(path.join(SHOTS_DIR, name), { force: true });
}

async function shot(page, name) {
  const file = path.join(SHOTS_DIR, name);
  await page.screenshot({ path: file, type: 'png' });
  results.screenshots.push({ name, file: path.relative(ROOT, file), bytes: fs.statSync(file).size });
  console.log(`SHOT ${name} (${fs.statSync(file).size} bytes)`);
}

async function waitForHome(page, timeout = 30000) {
  await page.waitForFunction(
    () => {
      const menu = document.getElementById('screen-menu');
      const launch = document.getElementById('btn-launch-start');
      const menuShown = Boolean(menu && menu.classList.contains('show'));
      const launchVisible = Boolean(launch && launch.offsetWidth > 0 && launch.offsetHeight > 0);
      return menuShown || launchVisible;
    },
    null,
    { timeout },
  );
  if (await page.locator('#btn-launch-start').isVisible().catch(() => false)) {
    await page.locator('#btn-launch-start').click();
  }
  await page.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
    timeout: 12000,
  });
  if (await page.locator('#news-ok').isVisible().catch(() => false)) {
    await page.locator('#news-ok').click().catch(() => {});
    await sleep(250);
  }
  await page.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
    timeout: 5000,
  });
}

async function waitForSwActive(page, timeout = 20000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const info = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return {
        controller: Boolean(navigator.serviceWorker.controller),
        controllerUrl: navigator.serviceWorker.controller?.scriptURL || '',
        scope: reg?.scope || '',
        active: reg?.active?.state || null,
        activeUrl: reg?.active?.scriptURL || '',
        installing: reg?.installing?.state || null,
        waiting: reg?.waiting?.state || null,
        online: navigator.onLine,
      };
    });
    if (info.controller && info.active === 'activated') return info;
    if (Date.now() > deadline) throw new Error(`service worker not active: ${JSON.stringify(info)}`);
    await sleep(100);
  }
}

async function swInfo(page) {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return {
      controller: Boolean(navigator.serviceWorker.controller),
      controllerUrl: navigator.serviceWorker.controller?.scriptURL || '',
      scope: reg?.scope || '',
      active: reg?.active?.state || null,
      installing: reg?.installing?.state || null,
      waiting: reg?.waiting?.state || null,
      online: navigator.onLine,
    };
  });
}

async function swInstallSnapshot(page) {
  const sw = await swInfo(page);
  const cache = await cacheInfo(page);
  return {
    controller: sw.controller,
    active: sw.active,
    waiting: sw.waiting,
    installing: sw.installing,
    online: sw.online,
    cacheKeys: cache.keys,
    cacheCounts: Object.fromEntries(Object.entries(cache.caches).map(([k, v]) => [k, v.count])),
    cacheUrls: Object.fromEntries(Object.entries(cache.caches).map(([k, v]) => [k, v.urls])),
  };
}

async function cacheInfo(page) {
  return page.evaluate(async () => {
    const keys = (await caches.keys()).sort();
    const cachesOut = {};
    for (const key of keys) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      const urls = [];
      let bytes = 0;
      for (const req of reqs) {
        const u = new URL(req.url);
        urls.push(u.pathname + u.search);
        const res = await cache.match(req);
        if (res) bytes += (await res.clone().arrayBuffer()).byteLength;
      }
      cachesOut[key] = { count: urls.length, bytes, urls: urls.sort() };
    }
    return { keys, caches: cachesOut };
  });
}

async function readPageState(page) {
  return page.evaluate(() => {
    const chip = document.getElementById('offline-chip');
    const chipVisible = Boolean(
      chip && !chip.hidden && getComputedStyle(chip).display !== 'none' && chip.getBoundingClientRect().width > 0,
    );
    const bootError = document.getElementById('boot-error');
    const bootErrorVisible = Boolean(
      bootError && !bootError.hidden && getComputedStyle(bootError).display !== 'none',
    );
    return {
      online: navigator.onLine,
      appState: document.getElementById('app')?.dataset.state || '',
      appOffline: document.getElementById('app')?.dataset.offline || '',
      chipVisible,
      chipText: chipVisible ? (chip.innerText || chip.textContent || '').trim() : '',
      bootErrorVisible,
      menuShown: Boolean(document.getElementById('screen-menu')?.classList.contains('show')),
      buildLine: (document.getElementById('settings-build')?.textContent || '').trim(),
      scripts: Array.from(document.querySelectorAll('script[src]'))
        .map((s) => new URL(s.src).pathname)
        .sort(),
      styles: Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map((l) => new URL(l.href).pathname)
        .sort(),
    };
  });
}

function visibleById(id) {
  return `(() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el || el.hidden) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; })()`;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});

const abortHandler = async (route) => {
  try {
    await route.abort('internetdisconnected');
  } catch {
    /* Route may already be gone when the browser aborts first. */
  }
};

let context = null;
let page = null;

try {
  // ======================================================================
  // 1. Online first load
  // ======================================================================
  phase = 'online-first-load';
  requestPhase = phase;
  currentDistName = 'v1';
  serverBlocked = false;

  context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(INIT_SCRIPT);
  page = await context.newPage();
  attachPage(page);
  page.setDefaultTimeout(15000);

  const tOnline = Date.now();
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const onlineBootMs = Date.now() - tOnline;
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, {
    timeout: 20000,
  });
  const onlineSw = await waitForSwActive(page);
  const onlineCache = await cacheInfo(page);
  const onlineState = await readPageState(page);
  await sleep(300);
  await shot(page, '01-online-first-load-home.png');

  const v1ExpectedUrls = V1.precache.map((f) => `/${f}`).sort();
  const onlineCacheUrls = onlineCache.caches[V1.cacheName]?.urls || [];
  const onlineFirstLoadResponses = responsesLog.filter((r) => r.phase === 'online-first-load');

  ok(onlineState.menuShown, 'online first load reaches Home');
  eq(onlineSw.controller, true, 'service worker controller is present after first load');
  eq(onlineSw.active, 'activated', 'service worker is activated after first load');
  ok(onlineSw.controllerUrl.endsWith('/sw.js'), `controller script URL is ${onlineSw.controllerUrl}`);
  ok(onlineCache.keys.includes(V1.cacheName), `cache ${V1.cacheName} exists`);
  eq(onlineCache.keys.length, 1, 'only one nd-shell cache exists after first load');
  eq(onlineCacheUrls.length, v1ExpectedUrls.length, 'nd-shell cache URL count matches sw.js PRECACHE');
  ok(
    JSON.stringify(onlineCacheUrls) === JSON.stringify(v1ExpectedUrls),
    'nd-shell cache holds exactly the sw.js PRECACHE list',
  );
  ok(onlineCacheUrls.includes('/index.html'), 'index.html is in the cache');
  ok(onlineCacheUrls.some((u) => /^\/assets\/.+\.js$/.test(u)), 'hashed JS is in the cache');
  ok(onlineCacheUrls.some((u) => /^\/assets\/.+\.css$/.test(u)), 'hashed CSS is in the cache');
  ok(onlineCacheUrls.includes('/manifest.webmanifest'), 'manifest is in the cache');
  ok(onlineCacheUrls.includes('/privacy.html') && onlineCacheUrls.includes('/terms.html'), 'legal pages are in the cache');
  ok(!onlineCacheUrls.includes('/sw.js'), 'sw.js itself is not precached');
  ok(onlineCacheUrls.every((u) => !/^\/api(\/|$)/.test(u)), 'no /api path is in the cache');
  eq(onlineState.buildLine, `Build ${V1.version}`, 'online first load shows the V1 build line');
  eq(onlineState.online, true, 'navigator.onLine is true online');
  eq(onlineState.chipVisible, false, 'Offline chip is hidden online');
  eq(onlineState.bootErrorVisible, false, 'no boot error online');
  ok(onlineFirstLoadResponses.length > 0, 'online first load fetched shell files from the server');

  results.phases.onlineFirstLoad = {
    bootMs: onlineBootMs,
    sw: onlineSw,
    cache: onlineCache,
    state: onlineState,
    responseCount: onlineFirstLoadResponses.length,
    responses: onlineFirstLoadResponses,
    failedRequests: inPhase(results.requests.failed),
    pageErrors: inPhase(results.pageErrors),
    consoleErrors: inPhase(results.consoleErrors),
  };

  // ======================================================================
  // 2. Airplane mode: flag + request-level abort + server socket destroy
  // ======================================================================
  await sleep(250);
  phase = 'airplane-offline';
  requestPhase = phase;
  await context.setOffline(true);
  await context.route('**/*', abortHandler);
  serverBlocked = true;
  await sleep(200);
  const onlineFlagAfterSetOffline = await page.evaluate(() => navigator.onLine);

  const tOfflineReload = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const offlineReloadMs = Date.now() - tOfflineReload;
  const offlineSw = await swInfo(page);
  const offlineState = await readPageState(page);
  const offlineCache = await cacheInfo(page);
  await sleep(250);
  await shot(page, '02-airplane-offline-home.png');

  ok(onlineFlagAfterSetOffline === false, 'setOffline(true) makes navigator.onLine false');
  eq(offlineState.menuShown, true, 'offline reload boots to the Home screen');
  eq(offlineState.appState, 'menu', 'offline reload reaches app state menu');
  eq(offlineState.chipVisible, true, 'Offline chip is visible after offline reload');
  eq(offlineState.chipText, 'Offline', 'Offline chip text is Offline');
  eq(offlineState.online, false, 'navigator.onLine is false after offline reload');
  eq(offlineState.buildLine, `Build ${V1.version}`, 'offline reload serves the V1 build');
  eq(offlineState.bootErrorVisible, false, 'no boot error after offline reload');
  eq(offlineSw.controller, true, 'service worker still controls the offline page');
  eq(offlineSw.active, 'activated', 'V1 service worker stays active offline');
  ok(offlineCache.keys.includes(V1.cacheName), 'nd-shell cache persists offline');
  const offlineResponses = responsesLog.filter((r) => r.phase === 'airplane-offline');
  const offlineDocResponses = offlineResponses.filter((r) => r.url === `${BASE}/` || r.url === `${BASE}/index.html`);
  ok(
    offlineDocResponses.length > 0 && offlineDocResponses.every((r) => r.fromServiceWorker === true && r.status === 200),
    `offline document response comes from the service worker (${JSON.stringify(offlineDocResponses.map((r) => ({ status: r.status, sw: r.fromServiceWorker })))})`,
  );

  // ---- Campaign Level 1 offline: start, play, finish ----
  const beforeRun = await page.evaluate(() => ({
    save: localStorage.getItem('neonDodge.save') || '',
    campaign: localStorage.getItem('neonDodge.campaign') || '',
  }));
  await page.locator('#btn-campaign').click();
  await page.waitForSelector('#screen-levels.show', { state: 'visible', timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('#level-grid .level-tile').length > 0, null, {
    timeout: 8000,
  });
  const levelTileCount = await page.locator('#level-grid .level-tile').count();
  const levelOneOpen = await page.evaluate(() => {
    const el = document.querySelector('#level-grid .level-tile[data-level="1"]');
    return { exists: Boolean(el), visible: Boolean(el && el.getBoundingClientRect().width > 0) };
  });
  await sleep(200);
  await shot(page, '03-airplane-offline-levels.png');

  await page.locator('#level-grid .level-tile[data-level="1"]').click();
  await page.waitForSelector('#screen-intro.show', { state: 'visible', timeout: 8000 });
  const introInfo = await page.evaluate(() => ({
    title: (document.getElementById('intro-title')?.textContent || '').trim(),
    level: (document.getElementById('intro-level')?.textContent || '').trim(),
    playVisible: Boolean(document.getElementById('btn-intro-play')?.getBoundingClientRect().width > 0),
    online: navigator.onLine,
  }));
  await sleep(200);
  await shot(page, '04-airplane-offline-level-intro.png');

  await page.locator('#btn-intro-play').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', null, {
    timeout: 10000,
  });
  await sleep(700);
  const playStart = await page.evaluate(() => ({
    state: document.getElementById('app')?.dataset.state || '',
    score: (document.getElementById('hud-score')?.textContent || '').trim(),
    time: (document.getElementById('hud-time')?.textContent || '').trim(),
    online: navigator.onLine,
  }));
  // Real play input: drag the orb on the canvas a little, then release.
  await page.mouse.move(195, 520);
  await page.mouse.down();
  await page.mouse.move(245, 520, { steps: 6 });
  await sleep(600);
  await page.mouse.up();
  await sleep(400);
  const playMid = await page.evaluate(() => ({
    state: document.getElementById('app')?.dataset.state || '',
    score: (document.getElementById('hud-score')?.textContent || '').trim(),
    time: (document.getElementById('hud-time')?.textContent || '').trim(),
    online: navigator.onLine,
  }));
  await shot(page, '05-airplane-offline-playing.png');

  const runDeadline = Date.now() + 95000;
  let runState = '';
  for (;;) {
    runState = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
    if (runState === 'clear' || runState === 'fail') break;
    if (runState === 'paused') await page.keyboard.press('Escape');
    if (Date.now() > runDeadline) {
      throw new Error(`offline campaign level did not finish within 95 s (state ${runState})`);
    }
    await sleep(250);
  }
  await sleep(600);
  const runInfo = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.textContent || '').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      state: document.getElementById('app')?.dataset.state || '',
      clearVisible: vis('screen-clear'),
      failVisible: vis('screen-fail'),
      clearLevel: txt('clear-level'),
      clearScore: txt('clear-score'),
      failLevel: txt('fail-level'),
      failScore: txt('fail-score'),
      online: navigator.onLine,
      appOffline: document.getElementById('app')?.dataset.offline || '',
      bootErrorVisible: vis('boot-error'),
      save: localStorage.getItem('neonDodge.save') || '',
      campaign: localStorage.getItem('neonDodge.campaign') || '',
    };
  });
  await shot(page, '06-airplane-offline-level-result.png');

  ok(levelTileCount > 0 && levelOneOpen.exists, 'Campaign levels open offline and level 1 is listed');
  eq(introInfo.online, false, 'browser stayed offline on the level intro');
  eq(playStart.state, 'playing', 'Campaign Level 1 starts playing offline');
  eq(playStart.online, false, 'browser stayed offline at run start');
  ok(playMid.state === 'playing', `still playing after drag input offline (state ${playMid.state})`);
  ok(
    playStart.score !== '' || playStart.time !== '',
    `gameplay HUD shows score/time offline (${playStart.score} / ${playStart.time})`,
  );
  ok(['clear', 'fail'].includes(runInfo.state), `Campaign Level 1 finishes offline (state ${runInfo.state})`);
  ok(runInfo.clearVisible || runInfo.failVisible, 'a result card (clear or fail) is visible offline');
  eq(runInfo.online, false, 'browser stayed offline through the run and result');
  eq(runInfo.bootErrorVisible, false, 'no boot error on the result card offline');
  ok(
    runInfo.save !== beforeRun.save || runInfo.campaign !== beforeRun.campaign,
    'offline Campaign result changed localStorage (save/campaign)',
  );

  // Back to Home.
  if (runInfo.state === 'fail') {
    await page.locator('#btn-fail-levels').click();
  } else {
    const closeClear = page.locator('#btn-clear-close');
    if (await closeClear.isVisible().catch(() => false)) await closeClear.click();
    else await page.keyboard.press('Escape');
  }
  await page.waitForSelector('#screen-levels.show', { state: 'visible', timeout: 10000 });
  await page.locator('#btn-levels-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });
  await sleep(200);

  // ---- Leaderboard offline (airplane mode) ----
  const boardAirplaneT0 = Date.now();
  await page.locator('#btn-board').click();
  await page.waitForSelector('#screen-board.show', { state: 'visible', timeout: 8000 });
  await page.waitForSelector('#board-offline-note', { state: 'visible', timeout: 5000 });
  const boardAirplaneMs = Date.now() - boardAirplaneT0;
  const boardAirplane = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const note = document.getElementById('board-offline-note');
    const ns = note ? getComputedStyle(note) : null;
    const rows = Array.from(document.querySelectorAll('#board-list .board-row')).map((r) =>
      (r.innerText || r.textContent || '').replace(/\s+/g, ' ').trim(),
    );
    return {
      online: navigator.onLine,
      appOffline: document.getElementById('app')?.dataset.offline || '',
      noteVisible: vis('board-offline-note'),
      noteEn: (document.querySelector('#board-offline-note .i18n-en')?.textContent || '').trim(),
      loadingVisible: vis('board-loading'),
      errorVisible: vis('board-error'),
      offlineTagVisible: vis('board-offline'),
      rowCount: rows.length,
      firstRows: rows.slice(0, 3),
      noteAnimation: ns ? ns.animationName : '',
      noteTransition: ns ? ns.transitionDuration : '',
      noteRole: note?.getAttribute('role') || '',
    };
  });
  await sleep(150);
  await shot(page, '07-airplane-offline-leaderboard.png');
  await page.locator('#btn-board-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });

  ok(boardAirplane.noteVisible, 'Leaderboard shows the calm offline note in airplane mode');
  eq(
    boardAirplane.noteEn,
    'Leaderboard needs a connection. Your scores are saved on this device.',
    'Leaderboard offline note text',
  );
  eq(boardAirplane.loadingVisible, false, 'Leaderboard spinner is not visible offline');
  eq(boardAirplane.errorVisible, false, 'Leaderboard shows no error card in airplane mode');
  eq(boardAirplane.noteAnimation, 'none', 'Leaderboard offline note has no animation');
  ok(boardAirplaneMs < 4000, `Leaderboard offline note appears in <4 s (${boardAirplaneMs} ms)`);
  eq(boardAirplane.online, false, 'navigator.onLine is false when Leaderboard opens offline');

  // ---- Quick Match offline (airplane mode) ----
  const quickAirplaneT0 = Date.now();
  await page.locator('#btn-quick').click();
  await page.waitForSelector('#screen-quick.show', { state: 'visible', timeout: 8000 });
  await page.waitForSelector('#quick-offline-note', { state: 'visible', timeout: 5000 });
  const quickAirplaneMs = Date.now() - quickAirplaneT0;
  const quickAirplane = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      online: navigator.onLine,
      panelOfflineVisible: vis('quick-panel-offline'),
      noteVisible: vis('quick-offline-note'),
      noteEn: (document.querySelector('#quick-offline-note .i18n-en')?.textContent || '').trim(),
      headingHidden: document.getElementById('quick-offline-heading')?.hidden === true,
      bodyHidden: document.getElementById('quick-offline-body')?.hidden === true,
      searchPanelVisible: vis('quick-panel-search'),
      searchSpinnerVisible: vis('quick-search-wait'),
      backVisible: vis('btn-quick-back'),
      botVisible: vis('btn-quick-bot'),
      retryVisible: vis('btn-quick-retry'),
    };
  });
  await sleep(150);
  await shot(page, '08-airplane-offline-quick-match.png');
  await page.locator('#btn-quick-back').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });

  ok(quickAirplane.panelOfflineVisible && quickAirplane.noteVisible, 'Quick Match shows its calm offline panel');
  eq(
    quickAirplane.noteEn,
    'Duels need a connection. You can play levels and Infinite offline.',
    'Quick Match offline note text',
  );
  eq(quickAirplane.searchSpinnerVisible, false, 'Quick Match search spinner is not visible offline');
  eq(quickAirplane.headingHidden, true, 'Quick Match hides the NO ONE IS ONLINE heading offline');
  ok(quickAirplaneMs < 4000, `Quick Match offline note appears in <4 s (${quickAirplaneMs} ms)`);

  await sleep(250);
  const airplaneRequests = {
    failed: inPhase(results.requests.failed),
    httpErrors: inPhase(results.requests.httpErrors),
    serverBlocked: results.server.hits.filter((h) => h.phase === 'airplane-offline' && h.action !== 'served'),
    serverServed: results.server.hits.filter((h) => h.phase === 'airplane-offline' && h.action === 'served'),
    pageErrors: inPhase(results.pageErrors),
    consoleErrors: inPhase(results.consoleErrors),
  };
  ok(airplaneRequests.serverServed.length === 0, 'server served 0 requests in airplane mode');
  eq(airplaneRequests.pageErrors.length, 0, 'no page errors in airplane mode');
  const unexpectedAirplaneConsole = airplaneRequests.consoleErrors.filter(
    (c) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(c.text),
  );
  eq(unexpectedAirplaneConsole.length, 0, 'no unexpected console errors in airplane mode');

  // ---- Cold open in a new page while still offline ----
  const previousPage = page;
  await previousPage.close().catch(() => {});
  const tCold = Date.now();
  page = await context.newPage();
  attachPage(page);
  page.setDefaultTimeout(15000);
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const coldOpenMs = Date.now() - tCold;
  const coldState = await readPageState(page);
  const coldSw = await swInfo(page);
  await sleep(200);
  ok(coldState.menuShown, 'a new page opened while offline boots to Home');
  eq(coldState.chipVisible, true, 'Offline chip is visible on the offline cold open');
  eq(coldState.buildLine, `Build ${V1.version}`, 'offline cold open shows the V1 build');
  eq(coldSw.controller, true, 'service worker controls the offline cold open');

  results.phases.airplaneOffline = {
    cacheBeforeReload: onlineCache,
    offlineReloadMs,
    state: offlineState,
    sw: offlineSw,
    cacheAfterReload: offlineCache,
    campaign: {
      levelTileCount,
      levelOneOpen,
      intro: introInfo,
      beforeRun: { saveLen: beforeRun.save.length, campaignLen: beforeRun.campaign.length },
      playStart,
      playMid,
      run: {
        state: runState,
        clearVisible: runInfo.clearVisible,
        failVisible: runInfo.failVisible,
        clearLevel: runInfo.clearLevel,
        clearScore: runInfo.clearScore,
        failLevel: runInfo.failLevel,
        failScore: runInfo.failScore,
        online: runInfo.online,
        appOffline: runInfo.appOffline,
        bootErrorVisible: runInfo.bootErrorVisible,
        saveChanged: runInfo.save !== beforeRun.save,
        campaignChanged: runInfo.campaign !== beforeRun.campaign,
      },
    },
    leaderboard: { elapsedMs: boardAirplaneMs, ...boardAirplane },
    quickMatch: { elapsedMs: quickAirplaneMs, ...quickAirplane },
    coldOpen: { elapsedMs: coldOpenMs, state: coldState, sw: coldSw },
    network: airplaneRequests,
  };

  // ======================================================================
  // 3a. Browser flag says online, every request blocked at request level
  //     (train wifi / captive portal). Airplane flag is off; server and route
  //     block stay on.
  // ======================================================================
  await sleep(250);
  phase = 'request-blocked-flag-online';
  requestPhase = phase;
  await context.setOffline(false);
  await sleep(300);
  let flagOnline = false;
  for (let i = 0; i < 40; i++) {
    flagOnline = await page.evaluate(() => navigator.onLine);
    if (flagOnline) break;
    await sleep(100);
  }
  ok(flagOnline === true, 'navigator.onLine reports online while requests are blocked');

  const tBlockedReload = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const blockedReloadMs = Date.now() - tBlockedReload;
  const blockedState = await readPageState(page);
  const blockedSw = await swInfo(page);
  await sleep(200);
  await shot(page, '09-request-blocked-flag-online-home.png');

  eq(blockedState.menuShown, true, 'app boots from cache when navigator.onLine is true but network is blocked');
  eq(blockedState.online, true, 'navigator.onLine stays true in the request-blocked phase');
  eq(blockedState.chipVisible, false, 'no offline chip when the browser flag still says online');
  eq(blockedState.buildLine, `Build ${V1.version}`, 'request-blocked boot serves the cached V1 build');
  eq(blockedState.bootErrorVisible, false, 'no boot error when the network is blocked at request level');
  eq(blockedSw.controller, true, 'service worker controls the cached page in the request-blocked phase');

  // Leaderboard with flag online + blocked network.
  const boardBlockedT0 = Date.now();
  await page.locator('#btn-board').click();
  await page.waitForSelector('#screen-board.show', { state: 'visible', timeout: 8000 });
  await page.waitForFunction(
    `(() => { const vis = (id) => { const el = document.getElementById(id); if (!el || el.hidden) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; }; return vis('board-error') || vis('board-offline-note'); })()`,
    null,
    { timeout: 12000 },
  );
  const boardBlockedMs = Date.now() - boardBlockedT0;
  const boardBlocked = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.innerText || document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      online: navigator.onLine,
      errorVisible: vis('board-error'),
      errorText: txt('board-error'),
      retryVisible: vis('btn-board-retry'),
      noteVisible: vis('board-offline-note'),
      loadingVisible: vis('board-loading'),
      slowLineVisible: vis('board-slow-line'),
      rowsVisible: vis('board-list') && document.querySelectorAll('#board-list .board-row').length > 0,
      rowCount: document.querySelectorAll('#board-list .board-row').length,
    };
  });
  await sleep(150);
  await shot(page, '10-request-blocked-leaderboard.png');
  await page.locator('#btn-board-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });

  ok(
    boardBlocked.errorVisible || boardBlocked.noteVisible,
    'Leaderboard reaches a calm terminal state when requests fail (no spinner hang)',
  );
  eq(boardBlocked.loadingVisible, false, 'Leaderboard spinner is gone after the failed request');
  ok(boardBlockedMs < 12000, `Leaderboard terminal state appears in <12 s (${boardBlockedMs} ms)`);

  // Quick Match with flag online + blocked network.
  const quickBlockedT0 = Date.now();
  await page.locator('#btn-quick').click();
  await page.waitForSelector('#screen-quick.show', { state: 'visible', timeout: 8000 });
  await page.waitForFunction(visibleById('quick-panel-offline'), null, { timeout: 12000 });
  const quickBlockedMs = Date.now() - quickBlockedT0;
  const quickBlocked = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.innerText || document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      online: navigator.onLine,
      panelOfflineVisible: vis('quick-panel-offline'),
      headingVisible: vis('quick-offline-heading'),
      headingText: txt('quick-offline-heading'),
      bodyVisible: vis('quick-offline-body'),
      bodyText: txt('quick-offline-body'),
      noteVisible: vis('quick-offline-note'),
      searchPanelVisible: vis('quick-panel-search'),
      searchSpinnerVisible: vis('quick-search-wait'),
      backVisible: vis('btn-quick-back'),
    };
  });
  await sleep(150);
  await shot(page, '11-request-blocked-quick-match.png');
  await page.locator('#btn-quick-back').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });

  ok(quickBlocked.panelOfflineVisible, 'Quick Match shows its calm panel when the network request fails');
  eq(quickBlocked.searchSpinnerVisible, false, 'Quick Match spinner is not visible after the failed request');
  ok(quickBlockedMs < 12000, `Quick Match panel appears in <12 s (${quickBlockedMs} ms)`);

  await sleep(250);
  const blockedRequests = {
    failed: inPhase(results.requests.failed),
    held: inPhase(results.requests.held),
    httpErrors: inPhase(results.requests.httpErrors),
    serverBlocked: results.server.hits.filter((h) => h.phase === 'request-blocked-flag-online' && h.action !== 'served'),
    serverServed: results.server.hits.filter((h) => h.phase === 'request-blocked-flag-online' && h.action === 'served'),
    pageErrors: inPhase(results.pageErrors),
    consoleErrors: inPhase(results.consoleErrors),
  };
  eq(blockedRequests.serverServed.length, 0, 'server served 0 requests in the request-blocked phase');
  eq(blockedRequests.pageErrors.length, 0, 'no page errors when requests are blocked');
  ok(
    blockedRequests.failed.some((f) => /\/api\/scores(\?|$)/.test(f.url)),
    'a /api/scores request is recorded as failed when the flag says online but the network is blocked',
  );

  results.phases.requestBlockedFlagOnline = {
    reloadMs: blockedReloadMs,
    state: blockedState,
    sw: blockedSw,
    leaderboard: { elapsedMs: boardBlockedMs, ...boardBlocked },
    quickMatch: { elapsedMs: quickBlockedMs, ...quickBlocked },
    network: blockedRequests,
  };

  // ======================================================================
  // 3b. Hanging /api/scores (request-level stall): no endless spinner
  // ======================================================================
  await sleep(250);
  await context.unroute('**/*', abortHandler);
  phase = 'hanging-api';
  requestPhase = phase;
  serverBlocked = false;
  const hangHandler = async (route) => {
    const req = route.request();
    results.requests.held.push({
      phase: 'hanging-api',
      atMs: Date.now(),
      method: req.method(),
      url: req.url(),
      resourceType: req.resourceType(),
    });
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        try {
          await route.abort('timedout');
        } catch {}
        resolve();
      }, 12000);
      if (typeof timer.unref === 'function') timer.unref();
    });
  };
  await context.route(/\/api\/scores/, hangHandler);

  const hangT0 = Date.now();
  await page.locator('#btn-board').click();
  await page.waitForSelector('#screen-board.show', { state: 'visible', timeout: 8000 });
  await sleep(1000);
  const hangAt1s = await page.evaluate(() => {
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      loadingVisible: vis('board-loading'),
      slowLineVisible: vis('board-slow-line'),
      retryVisible: vis('btn-board-slow-retry'),
      errorVisible: vis('board-error'),
    };
  });
  await page.waitForFunction(visibleById('board-slow-line'), null, { timeout: 9000 });
  const hangSlowMs = Date.now() - hangT0;
  const hangSlow = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.innerText || document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      loadingVisible: vis('board-loading'),
      slowLineVisible: vis('board-slow-line'),
      slowLineText: txt('board-slow-line'),
      retryVisible: vis('btn-board-slow-retry'),
      errorVisible: vis('board-error'),
    };
  });
  await shot(page, '12-hanging-network-leaderboard-slow.png');

  await page.waitForFunction(visibleById('board-error'), null, { timeout: 6000 });
  const hangErrorMs = Date.now() - hangT0;
  const hangError = await page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.innerText || document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    return {
      loadingVisible: vis('board-loading'),
      slowLineVisible: vis('board-slow-line'),
      errorVisible: vis('board-error'),
      errorText: txt('board-error'),
      retryVisible: vis('btn-board-retry'),
      noteVisible: vis('board-offline-note'),
    };
  });
  await shot(page, '13-hanging-network-leaderboard-final.png');
  await page.locator('#btn-board-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible', timeout: 8000 });
  await context.unroute(/\/api\/scores/, hangHandler);
  await sleep(250);

  ok(hangAt1s.loadingVisible || hangSlow.slowLineVisible, 'Leaderboard shows a loading state while the request is pending');
  ok(hangSlow.slowLineVisible && hangSlow.retryVisible, 'Leaderboard shows the slow-network line and Retry at ~8 s');
  eq(hangSlow.slowLineText.includes('Still loading'), true, `slow line text is "${hangSlow.slowLineText}"`);
  ok(hangSlowMs >= 7000 && hangSlowMs < 10000, `slow line appears around 8 s (${hangSlowMs} ms)`);
  eq(hangError.errorVisible, true, 'Leaderboard ends on the calm error card when the request times out');
  eq(hangError.loadingVisible, false, 'Leaderboard spinner is gone after the timeout');
  ok(hangErrorMs >= 9500 && hangErrorMs < 12500, `Leaderboard error card appears around 10 s (${hangErrorMs} ms)`);
  eq(hangError.noteVisible, false, 'Leaderboard error card is not mixed with the offline note');

  const hangRequests = {
    failed: inPhase(results.requests.failed),
    held: inPhase(results.requests.held),
    pageErrors: inPhase(results.pageErrors),
    consoleErrors: inPhase(results.consoleErrors),
  };
  ok(
    hangRequests.held.some((h) => /\/api\/scores/.test(h.url)),
    'the hanging /api/scores request was held at request level',
  );

  results.phases.hangingApi = {
    at1s: hangAt1s,
    slowMs: hangSlowMs,
    slow: hangSlow,
    errorMs: hangErrorMs,
    error: hangError,
    network: hangRequests,
  };

  // ======================================================================
  // 4. Update path: new build V2, back online, reload
  // ======================================================================
  await sleep(250);
  phase = 'online-new-build';
  requestPhase = phase;
  await context.setOffline(false);
  serverBlocked = false;
  currentDistName = 'v2';
  await sleep(200);
  const beforeUpdate = {
    state: await readPageState(page),
    sw: await swInfo(page),
    cache: await cacheInfo(page),
    online: await page.evaluate(() => navigator.onLine),
  };
  ok(beforeUpdate.online === true, 'browser is back online before the update reload');
  ok(beforeUpdate.state.buildLine === `Build ${V1.version}`, 'page is still V1 just before the online reload');
  ok(
    beforeUpdate.cache.keys.length === 1 && beforeUpdate.cache.keys[0] === V1.cacheName,
    'only the V1 nd-shell cache exists just before the update reload',
  );

  const tUpdateReload = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const updateReloadMs = Date.now() - tUpdateReload;
  await sleep(300);
  const afterReloadState = await readPageState(page);
  const afterReloadRefs = { scripts: afterReloadState.scripts, styles: afterReloadState.styles };

  ok(afterReloadState.menuShown, 'first online reload after offline use reaches Home (no white screen)');
  eq(afterReloadState.bootErrorVisible, false, 'no boot error on the first online reload');
  eq(afterReloadState.buildLine, `Build ${V2.version}`, 'first online reload loads the V2 build');
  eq(
    JSON.stringify(afterReloadRefs.scripts),
    JSON.stringify(V2.refs.scripts),
    'page scripts are exactly the V2 hashed scripts',
  );
  eq(
    JSON.stringify(afterReloadRefs.styles),
    JSON.stringify(V2.refs.styles),
    'page styles are exactly the V2 hashed styles',
  );
  ok(
    !afterReloadRefs.scripts.some((s) => V1.refs.scripts.includes(s) && !V2.refs.scripts.includes(s)),
    'no old V1-only script is present in the page after the online reload',
  );

  // Wait for the V2 worker to finish installing (its cache is complete).
  let installInfo = null;
  for (let i = 0; i < 200; i++) {
    installInfo = await swInstallSnapshot(page);
    if (installInfo.cacheKeys.includes(V2.cacheName) && installInfo.installing === null) break;
    await sleep(100);
  }
  const updateInstallMs = Date.now() - tUpdateReload;
  // Wait up to 8 s for the V2 worker to take over if the page asks it to.
  let takeover = null;
  const takeoverDeadline = Date.now() + 8000;
  for (;;) {
    takeover = await swInstallSnapshot(page);
    const took =
      takeover.active === 'activated' &&
      takeover.waiting === null &&
      takeover.installing === null &&
      takeover.cacheKeys.length === 1 &&
      takeover.cacheKeys[0] === V2.cacheName;
    if (took || Date.now() > takeoverDeadline) break;
    await sleep(100);
  }
  const takeoverMs = Date.now() - tUpdateReload;
  const settledState = await readPageState(page);
  const settledSw = await swInfo(page);
  const bannerHidden = await page
    .locator('#sw-update')
    .evaluate((el) => el.hidden)
    .catch(() => true);
  const bannerText = (await page.locator('#sw-update').innerText().catch(() => ''))
    .replace(/\s+/g, ' ')
    .trim();
  await sleep(200);
  await shot(page, '14-online-new-build-after-reload.png');

  ok(
    installInfo && installInfo.cacheKeys.includes(V2.cacheName),
    'the V2 worker installs and fills nd-shell-<V2> after the online reload',
  );
  eq(
    installInfo?.cacheCounts?.[V2.cacheName] ?? 0,
    V2.precacheCount,
    'the installed nd-shell-<V2> cache holds the full V2 precache list',
  );
  ok(
    JSON.stringify(installInfo?.cacheUrls?.[V2.cacheName] || []) ===
      JSON.stringify(V2.precache.map((f) => `/${f}`).sort()),
    'the installed V2 cache URLs match the V2 PRECACHE list',
  );
  ok(settledState.menuShown, 'the page stays on Home after the online reload (no white screen)');
  eq(settledState.bootErrorVisible, false, 'no boot error after the online reload');
  eq(settledState.buildLine, `Build ${V2.version}`, 'the page still shows the V2 build after the online reload');
  ok(settledState.scripts.length > 0 && JSON.stringify(settledState.scripts) === JSON.stringify(V2.refs.scripts), 'the page scripts are the exact V2 scripts after the online reload');
  eq(
    takeover.active,
    'activated',
    'V2 service worker is activated after the online reload (no stale V1 worker)',
  );
  eq(takeover.waiting, null, 'no V2 worker is left waiting after the online reload');
  eq(takeover.installing, null, 'no worker is still installing after the online reload');
  eq(takeover.cacheKeys.length, 1, 'only one shell cache exists after the online reload');
  eq(takeover.cacheKeys[0], V2.cacheName, 'the only shell cache after the online reload is nd-shell-<V2>');
  eq(bannerHidden, true, 'no update banner is shown when the page already runs the waiting build');
  ok(takeoverMs < 12000, `worker takeover completes in <12 s (${takeoverMs} ms)`);

  // Offline reload after the online update: the new shell must stay.
  await context.setOffline(true);
  await sleep(200);
  const tOfflineAfter = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const offlineAfterUpdateMs = Date.now() - tOfflineAfter;
  await sleep(250);
  const offlineAfterState = await readPageState(page);
  const offlineAfterCache = await cacheInfo(page);
  const offlineAfterSw = await swInfo(page);
  await shot(page, '15-offline-reload-after-update.png');

  eq(offlineAfterState.online, false, 'browser is offline for the reload after the update');
  eq(offlineAfterState.buildLine, `Build ${V2.version}`, 'offline reload after the online update keeps the V2 build');
  eq(
    JSON.stringify(offlineAfterState.scripts),
    JSON.stringify(V2.refs.scripts),
    'offline reload after the online update keeps the V2 scripts',
  );
  eq(offlineAfterCache.keys.length, 1, 'offline reload after the online update has one shell cache');
  eq(offlineAfterCache.keys[0], V2.cacheName, 'offline reload after the online update uses nd-shell-<V2>');
  eq(offlineAfterSw.active, 'activated', 'offline reload after the online update has an activated worker');
  eq(offlineAfterSw.waiting, null, 'offline reload after the online update has no waiting worker');
  ok(offlineAfterState.chipVisible, 'offline chip is visible on the offline reload after the update');

  // Back online again: the app stays on V2 and the cache set stays clean.
  await context.setOffline(false);
  await sleep(300);
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => navigator.onLine)) break;
    await sleep(100);
  }
  const tOnlineAgain = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const onlineAgainMs = Date.now() - tOnlineAgain;
  let onlineAgain = null;
  const onlineAgainDeadline = Date.now() + 5000;
  for (;;) {
    onlineAgain = await swInstallSnapshot(page);
    const okState =
      onlineAgain.waiting === null && onlineAgain.cacheKeys.length === 1 && onlineAgain.cacheKeys[0] === V2.cacheName;
    if (okState || Date.now() > onlineAgainDeadline) break;
    await sleep(100);
  }
  const onlineAgainState = await readPageState(page);
  await sleep(200);
  eq(onlineAgainState.buildLine, `Build ${V2.version}`, 'online reload after the offline check stays on the V2 build');
  eq(onlineAgain.cacheKeys.length, 1, 'online reload after the offline check has one shell cache');
  eq(onlineAgain.cacheKeys[0], V2.cacheName, 'online reload after the offline check uses nd-shell-<V2>');
  eq(onlineAgain.waiting, null, 'online reload after the offline check has no waiting worker');

  // Stable reload on the new build.
  const tStable = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await waitForHome(page);
  const stableMs = Date.now() - tStable;
  await sleep(250);
  const stableState = await readPageState(page);
  const stableCache = await cacheInfo(page);
  const stableSw = await swInfo(page);
  eq(stableState.buildLine, `Build ${V2.version}`, 'a further online reload stays on the V2 build');
  eq(stableState.menuShown, true, 'a further online reload reaches Home');
  eq(stableCache.keys.length, 1, 'a further online reload keeps one shell cache');
  eq(stableCache.keys[0], V2.cacheName, 'a further online reload keeps only nd-shell-<V2>');
  eq(stableCache.caches[V2.cacheName]?.count, V2.precacheCount, 'V2 cache holds the full V2 precache list');
  eq(stableSw.active, 'activated', 'a further online reload keeps the V2 worker active');
  eq(stableSw.waiting, null, 'a further online reload has no waiting worker');

  await sleep(250);
  const updateNetwork = {
    failed: inPhase(results.requests.failed),
    httpErrors: inPhase(results.requests.httpErrors),
    serverHits: results.server.hits.filter((h) => h.phase === 'online-new-build'),
    pageErrors: inPhase(results.pageErrors),
    consoleErrors: inPhase(results.consoleErrors),
    newBuildResponses: results.requests.responses.filter(
      (r) => r.phase === 'online-new-build' && r.status === 200 && V2.refs.scripts.includes(new URL(r.url).pathname),
    ),
    v2AssetServerHits: results.server.hits.filter(
      (h) => h.phase === 'online-new-build' && h.action === 'served' && V2.refs.scripts.includes(h.path),
    ),
  };
  eq(updateNetwork.pageErrors.length, 0, 'no page errors during the update path');
  const unexpectedUpdateConsole = updateNetwork.consoleErrors.filter(
    (c) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(c.text),
  );
  eq(unexpectedUpdateConsole.length, 0, 'no unexpected console errors during the update path');
  eq(updateNetwork.httpErrors.length, 0, 'no HTTP 4xx/5xx responses during the update path');
  eq(updateNetwork.failed.length, 0, 'no failed requests during the update path');
  ok(updateNetwork.v2AssetServerHits.length > 0, 'new V2 files came from the network on the first online reload');

  results.phases.onlineNewBuild = {
    beforeUpdate: {
      buildLine: beforeUpdate.state.buildLine,
      scripts: beforeUpdate.state.scripts,
      cacheKeys: beforeUpdate.cache.keys,
      sw: beforeUpdate.sw,
    },
    afterOnlineReload: {
      elapsedMs: updateReloadMs,
      state: settledState,
      sw: settledSw,
      bannerHidden,
      bannerText,
    },
    workerInstall: { elapsedMs: updateInstallMs, ...installInfo },
    workerTakeover: { elapsedMs: takeoverMs, ...takeover },
    offlineReloadAfterUpdate: {
      elapsedMs: offlineAfterUpdateMs,
      state: offlineAfterState,
      sw: offlineAfterSw,
      cacheKeys: offlineAfterCache.keys,
      cacheCounts: Object.fromEntries(Object.entries(offlineAfterCache.caches).map(([k, v]) => [k, v.count])),
    },
    onlineReloadAfterOffline: {
      elapsedMs: onlineAgainMs,
      state: onlineAgainState,
      sw: onlineAgain,
    },
    stableReload: {
      elapsedMs: stableMs,
      buildLine: stableState.buildLine,
      menuShown: stableState.menuShown,
      cacheKeys: stableCache.keys,
      cacheCounts: Object.fromEntries(Object.entries(stableCache.caches).map(([k, v]) => [k, v.count])),
      sw: stableSw,
    },
    network: updateNetwork,
  };
} catch (err) {
  results.fatal = String(err && err.stack ? err.stack : err);
  console.error('FATAL', err);
  process.exitCode = 1;
} finally {
  try {
    results.finishedAt = new Date().toISOString();
    results.checks.total = checks;
    results.checks.failed = failures.length;
    results.checks.passed = checks - failures.length;
    results.failures = failures;
    results.git = (() => {
      try {
        const r = spawnSync('git', ['-c', "safe.directory=*", 'rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
        return r.status === 0 ? r.stdout.trim() : '';
      } catch {
        return '';
      }
    })();
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));
    console.log(`wrote ${path.relative(ROOT, RESULTS_FILE)}`);
  } catch (e) {
    console.error('failed to write results', e);
  }
  if (browser) await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

if (failures.length > 0 || results.fatal) {
  console.error(`OFFLINE PROOF FAILED: ${failures.length} failed check(s), fatal=${results.fatal ? 'yes' : 'no'}`);
  for (const f of failures) console.error(` - ${f}`);
  process.exitCode = 1;
} else {
  console.log(`OFFLINE PROOF PASSED (${checks} checks).`);
}
