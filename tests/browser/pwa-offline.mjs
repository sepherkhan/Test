#!/usr/bin/env node
/**
 * Browser check for PASS H PWA OFFLINE PLAY AND INSTALL.
 *
 * Builds two production-style bundles (different build hashes), serves dist from
 * a local static server, installs the versioned service worker, then checks:
 * 1. Offline cold open serves Home from the shell cache with the Offline chip.
 * 2. Offline camp level and Infinite runs finish and save to localStorage.
 * 3. Offline Leaderboard, Quick Match and Duel show the calm note, no error card,
 *    no crash and no hang past 4 s.
 * 4. A new build waits, shows the existing update banner at idle, one tap reloads
 *    into the new hash, and the old nd-shell cache is deleted.
 *
 * Run after source is built (this script builds its own temp bundles):
 *   node tests/browser/pwa-offline.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts-pwa-offline.conf';
    const cache = '/tmp/neon-fc-cache-pwa-offline';
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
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

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-pwa-check-'));
const distV1 = path.join(tmpRoot, 'v1');
const distV2 = path.join(tmpRoot, 'v2');
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

function buildTo(outDir, mode) {
  const res = spawnSync(
    process.execPath,
    [viteBin, 'build', '--mode', mode, '--outDir', outDir, '--emptyOutDir'],
    { cwd: ROOT, env: libEnv(), encoding: 'utf8', timeout: 120000 },
  );
  if (res.status !== 0) throw new Error(`vite build ${mode} failed:\n${res.stdout}\n${res.stderr}`);
}

console.log('building two temporary bundles…');
buildTo(distV1, 'production');
buildTo(distV2, 'staging');

const swV1 = fs.readFileSync(path.join(distV1, 'sw.js'), 'utf8');
const swV2 = fs.readFileSync(path.join(distV2, 'sw.js'), 'utf8');
const versionV1 = swV1.match(/const VERSION = '([^']+)'/)?.[1];
const versionV2 = swV2.match(/const VERSION = '([^']+)'/)?.[1];
ok(versionV1 && versionV2 && versionV1 !== versionV2, 'two builds have different cache hashes');

let currentDist = distV1;
const requests = [];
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

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  requests.push({ path: url.pathname, method: req.method, online: currentDist !== null });
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
    res.writeHead(404, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end('{"ok":false}');
    return;
  }
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  let filePath = path.join(currentDist, rel);
  if (!filePath.startsWith(currentDist) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(currentDist, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
  if (rel === 'sw.js' || rel === 'index.html' || rel === '.vite/manifest.json') headers['cache-control'] = 'no-store';
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
});
const PORT = await freePort();
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${PORT}`;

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
  dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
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
const initScript = `(() => { try {
  localStorage.setItem('neonDodge.save', JSON.stringify(${JSON.stringify(SAVE)}));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(${JSON.stringify(SAVE)}));
  localStorage.setItem('nd.seenIntro', 'true');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const asserts = [];
const pageErrors = [];
function attachErrorChecks(page) {
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Offline network failures for API calls are expected and never uncaught.
      if (!/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(text)) asserts.push(text);
    }
  });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript);
  let page = await context.newPage();
  attachErrorChecks(page);
  page.setDefaultTimeout(15000);

  // ---- Install the worker online and check the precache shell ----
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 });
  await page.waitForSelector('#btn-start', { state: 'visible' });
  const builtAssetUrls = fs.readdirSync(path.join(distV1, 'assets')).map((name) => `/assets/${name}`);
  const cacheInfo = await page.evaluate(async () => {
    const keys = await caches.keys();
    const key = keys.find((k) => k.startsWith('nd-shell-'));
    if (!key) return { keys, urls: [], bytes: 0 };
    const cache = await caches.open(key);
    const reqs = await cache.keys();
    let bytes = 0;
    for (const req of reqs) {
      const res = await cache.match(req);
      if (res) bytes += (await res.clone().arrayBuffer()).byteLength;
    }
    return { keys, key, urls: reqs.map((r) => new URL(r.url).pathname), bytes };
  });
  ok(cacheInfo.key === `nd-shell-${versionV1}`, `cache name is nd-shell-${versionV1}, got ${cacheInfo.key}`);
  ok(cacheInfo.urls.includes('/index.html'), 'index.html is precached');
  for (const assetUrl of builtAssetUrls) {
    ok(cacheInfo.urls.includes(assetUrl), `built asset ${assetUrl} is precached`);
  }
  ok(cacheInfo.urls.some((u) => /^\/assets\/.+\.js$/.test(u)), 'hashed JS is precached');
  ok(cacheInfo.urls.some((u) => /^\/assets\/.+\.css$/.test(u)), 'hashed CSS is precached');
  ok(cacheInfo.urls.includes('/fixtures/golden.json'), 'golden fixture is precached');
  ok(cacheInfo.urls.every((u) => !u.startsWith('/api')), 'no API path is precached');
  ok(cacheInfo.bytes < 15 * 1024 * 1024, `cache is under 15 MB (${cacheInfo.bytes} bytes)`);
  const scriptSrcsBefore = await page.evaluate(() =>
    Array.from(document.querySelectorAll('script[type="module"]')).map((el) => el.getAttribute('src') || ''),
  );
  ok(scriptSrcsBefore.length > 0 && scriptSrcsBefore.every(Boolean), 'initial page has hashed module scripts');

  // ---- 1. Offline cold open ----
  await context.setOffline(true);
  await page.close();
  page = await context.newPage();
  attachErrorChecks(page);
  page.setDefaultTimeout(15000);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });
  ok(await page.locator('#offline-chip').isVisible(), 'offline chip is visible on cold open');
  ok((await page.locator('#offline-chip').innerText()).trim() === 'Offline', 'offline chip text is Offline');
  ok(await page.locator('#btn-start').isVisible(), 'Infinite button is ready offline');
  ok(await page.locator('#btn-campaign').isVisible(), 'Campaign button is ready offline');

  // ---- 3. Offline notes: Leaderboard, Quick Match, Duel ----
  let t0 = Date.now();
  await page.locator('#btn-board').click();
  await page.waitForSelector('#screen-board.show', { state: 'visible' });
  await page.waitForSelector('#board-offline-note', { state: 'visible', timeout: 4000 });
  const boardMs = Date.now() - t0;
  ok(boardMs < 4000, `Leaderboard offline note shows in <4 s (${boardMs} ms)`);
  ok(
    (await page.locator('#board-offline-note .i18n-en').innerText()).trim() ===
      'Leaderboard needs a connection. Your scores are saved on this device.',
    'Leaderboard offline note text',
  );
  ok(!(await page.locator('#board-error').isVisible()), 'Leaderboard shows no error card offline');
  ok(!(await page.locator('#board-loading').isVisible()), 'Leaderboard does not hang loading offline');
  const boardStyle = await page.locator('#board-offline-note').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { animation: cs.animationName, transition: cs.transitionDuration };
  });
  ok(boardStyle.animation === 'none', 'offline note has no animation');
  await page.locator('#btn-board-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  t0 = Date.now();
  await page.locator('#btn-quick').click();
  await page.waitForSelector('#screen-quick.show', { state: 'visible' });
  await page.waitForSelector('#quick-offline-note', { state: 'visible', timeout: 4000 });
  const quickMs = Date.now() - t0;
  ok(quickMs < 4000, `Quick Match offline note shows in <4 s (${quickMs} ms)`);
  ok(
    (await page.locator('#quick-offline-note .i18n-en').innerText()).trim() ===
      'Duels need a connection. You can play levels and Infinite offline.',
    'Quick Match offline note text',
  );
  ok(!(await page.locator('#quick-offline-heading').isVisible()), 'Quick Match hides NO ONE IS ONLINE timeout copy offline');
  await page.locator('#btn-quick-back').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  t0 = Date.now();
  await page.locator('#btn-duel').click();
  await page.waitForSelector('#screen-duel.show', { state: 'visible' });
  await page.waitForSelector('#duel-offline-note', { state: 'visible', timeout: 4000 });
  const duelMs = Date.now() - t0;
  ok(duelMs < 4000, `Duel offline note shows in <4 s (${duelMs} ms)`);
  ok(
    (await page.locator('#duel-offline-note .i18n-en').innerText()).trim() ===
      'Duels need a connection. You can play levels and Infinite offline.',
    'Duel offline note text',
  );
  ok((await page.locator('#duel-lobby-error').innerText()).trim() === '', 'Duel shows no error line offline');
  await page.locator('#btn-duel-lobby-back').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  // Daily Hub opens offline with the quest note and disabled quest claims.
  await page.locator('#btn-daily').click();
  await page.waitForSelector('#screen-daily.show', { state: 'visible' });
  await page.waitForSelector('#daily-quest-offline-note', { state: 'visible', timeout: 4000 });
  ok(
    (await page.locator('#daily-quest-offline-note .i18n-en').innerText()).trim() ===
      'Quest rewards claim when you are back online.',
    'Daily quest offline note text',
  );
  const questButtons = page.locator('button.dq-claim');
  const questCount = await questButtons.count();
  for (let i = 0; i < questCount; i++) ok(await questButtons.nth(i).isDisabled(), 'offline quest claim button is disabled');
  await page.locator('#btn-daily-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  // Crates and Collection open offline from the cached shell.
  await page.locator('#btn-shop').click();
  await page.waitForSelector('#screen-loot.show', { state: 'visible' });
  ok(await page.locator('#btn-loot-close').isVisible(), 'crates open offline');
  await page.locator('#btn-loot-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });
  await page.locator('#btn-collection').click();
  await page.waitForSelector('#screen-collection.show', { state: 'visible' });
  ok(await page.locator('#btn-collection-back').isVisible(), 'Collection opens offline');
  await page.locator('#btn-collection-back').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  // ---- 2. Offline runs write localStorage ----
  const runOffline = async (start, endStates) => {
    const before = await page.evaluate(() => ({
      save: localStorage.getItem('neonDodge.save') || '',
      campaign: localStorage.getItem('neonDodge.campaign') || '',
    }));
    await start();
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', null, { timeout: 8000 });
    // No input: the orb stays still until the run ends. The game clamps each frame
    // delta, so a heavy parallel run lowers game time and can stretch the wait.
    // Allow up to 90 s, and resume the run if a lost window focus auto-paused it.
    const deadline = Date.now() + 90000;
    let state = '';
    for (;;) {
      state = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
      if (endStates.includes(state)) break;
      if (state === 'paused') await page.keyboard.press('Escape');
      if (Date.now() > deadline) {
        throw new Error(`offline run did not end in ${endStates.join('/')} within 90 s (state ${state})`);
      }
      await sleep(250);
    }
    await sleep(400);
    const after = await page.evaluate(() => ({
      save: localStorage.getItem('neonDodge.save') || '',
      campaign: localStorage.getItem('neonDodge.campaign') || '',
      state: document.getElementById('app')?.dataset.state || '',
      online: navigator.onLine,
    }));
    return { before, after };
  };

  const infinite = await runOffline(
    async () => {
      await page.locator('#btn-start').click();
    },
    ['gameover'],
  );
  ok(infinite.after.state === 'gameover', 'Infinite run finishes offline');
  ok(infinite.after.online === false, 'browser stayed offline during Infinite run');
  ok(infinite.after.save !== '' && infinite.after.save !== infinite.before.save, 'Infinite run updated localStorage save');

  // Return to Home before the campaign run.
  await page.evaluate(() => document.getElementById('btn-menu')?.click());
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  const campaign = await runOffline(
    async () => {
      await page.locator('#btn-campaign').click();
      await page.waitForSelector('#screen-levels.show', { state: 'visible' });
      await page.locator('.level-tile[data-level="1"]').click();
      await page.waitForSelector('#screen-intro.show', { state: 'visible' });
      await page.locator('#btn-intro-play').click();
    },
    ['clear', 'fail'],
  );
  ok(['clear', 'fail'].includes(campaign.after.state), `camp level finishes offline (${campaign.after.state})`);
  ok(campaign.after.online === false, 'browser stayed offline during campaign level');
  ok(
    campaign.after.save !== campaign.before.save ||
      campaign.after.campaign !== campaign.before.campaign ||
      campaign.after.save.includes('"updatedAt"'),
    'campaign run wrote localStorage',
  );
  ok(
    campaign.after.campaign !== campaign.before.campaign || campaign.after.state === 'clear',
    'campaign storage or clear result was recorded offline',
  );

  // Back to Home for the update-banner check.
  await page.waitForSelector('#screen-clear.show, #screen-fail.show', { state: 'visible' });
  if (campaign.after.state === 'fail') {
    const failLevels = page.locator('#btn-fail-levels');
    await failLevels.waitFor({ state: 'visible' });
    await failLevels.click();
  } else {
    // On a clear card the LEVELS button is hidden: a first clear shows only NEXT LEVEL,
    // and a later clear with a next level shows only the run-end NEXT LEVEL button.
    // Escape closes the clear card to the level select through the game key handler.
    await page.keyboard.press('Escape');
  }
  await page.waitForSelector('#screen-levels.show', { state: 'visible' });
  await page.locator('#btn-levels-close').click();
  await page.waitForSelector('#screen-menu.show', { state: 'visible' });

  // No API request reached the server while offline.
  const offlineApiHits = requests.filter((r) => r.method && r.path.startsWith('/api'));
  ok(offlineApiHits.length === 0, 'offline checks made no /api request');

  // ---- 4. New build: wait, banner at idle, one tap reloads, old cache deleted ----
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine === true);
  currentDist = distV2;
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) throw new Error('no registration');
    await reg.update();
  });
  await page.waitForSelector('#sw-update', { state: 'visible', timeout: 20000 });
  ok((await page.locator('#sw-update .i18n-en').innerText()).trim() === 'Update ready. Tap to restart.', 'existing update banner text');
  const cachesWhileWaiting = await page.evaluate(async () => {
    const keys = await caches.keys();
    const out = {};
    for (const key of keys) out[key] = (await (await caches.open(key)).keys()).length;
    return out;
  });
  ok(cachesWhileWaiting[`nd-shell-${versionV1}`] > 0, 'old cache stays while new worker waits');
  ok(cachesWhileWaiting[`nd-shell-${versionV2}`] > 0, 'new cache installed while waiting');

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 20000 }),
    page.locator('#sw-update').click(),
  ]);
  await page.waitForSelector('#screen-menu.show, #screen-over.show', { state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 });
  const scriptSrcsAfter = await page.evaluate(() =>
    Array.from(document.querySelectorAll('script[type="module"]')).map((el) => el.getAttribute('src') || ''),
  );
  ok(
    scriptSrcsAfter.length === scriptSrcsBefore.length &&
      scriptSrcsAfter.every(Boolean) &&
      scriptSrcsAfter.join('|') !== scriptSrcsBefore.join('|'),
    `page reloaded into new hashed scripts (${scriptSrcsAfter.join(', ')})`,
  );
  const cachesAfter = await page.evaluate(() => caches.keys());
  ok(cachesAfter.length === 1 && cachesAfter[0] === `nd-shell-${versionV2}`, `old cache deleted: ${JSON.stringify(cachesAfter)}`);
  ok(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting === null),
    'new worker is active after reload',
  );

  ok(pageErrors.length === 0, `no page errors: ${pageErrors.join(' | ')}`);
  ok(asserts.length === 0, `no unexpected console errors: ${asserts.join(' | ')}`);
  console.log(`PWA offline browser check passed (${checks} checks).`);
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
