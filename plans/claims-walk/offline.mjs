/**
 * Offline walk after ONE online load of the plain release build.
 * Serves dist/ locally, loads the first screen, waits for the service worker
 * precache, STOPS the server, reloads, then tries Campaign and the online
 * screens. Writes plans/claims-walk/offline-<W>x<H>.json and screenshots.
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const DIST = path.resolve('dist');
const OUT_DIR = path.resolve('plans/claims-walk');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};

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

function startServer(port) {
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      res.writeHead(404, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end('{"ok":false}');
      return;
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    let file = path.join(DIST, rel);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(DIST, 'index.html');
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
    if (rel === 'sw.js' || rel === 'index.html' || rel === '.vite/manifest.json') headers['cache-control'] = 'no-store';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({
        server,
        close: () =>
          new Promise((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

async function runSize(browser, width, height) {
  const report = {
    size: `${width}x${height}`, dist: DIST, startedAt: new Date().toISOString(),
    online: {}, cache: {}, offline: {}, campaign: {}, onlineScreens: {},
    errors: [], failed: [], bad: [], consoleWarnings: [], phase: 'online', screenshots: [],
  };
  const shot = async (page, name) => {
    const file = path.join(SHOT_DIR, `${width}x${height}-offline-${name}.png`);
    await page.screenshot({ path: file });
    report.screenshots.push(path.relative(process.cwd(), file));
  };
  const port = await freePort();
  const srv = await startServer(port);
  const BASE = `http://127.0.0.1:${port}`;
  report.base = BASE;
  const context = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => report.errors.push({ phase: report.phase, error: 'PAGEERROR ' + String(e) }));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push({ phase: report.phase, console: m.text() });
    if (m.type() === 'warning') report.consoleWarnings.push(m.text());
  });
  page.on('requestfailed', (r) => report.failed.push({ phase: report.phase, url: r.url(), err: r.failure()?.errorText }));
  page.on('response', (r) => { if (r.status() >= 400) report.bad.push({ phase: report.phase, status: r.status(), url: r.url() }); });

  try {
    // ---- Online load #1: first screen ----
    const t0 = Date.now();
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 45000 });
    await page.waitForFunction(() => ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state), { timeout: 15000 });
    await sleep(600);
    report.online.firstScreenMs = Date.now() - t0;
    report.online.first = await page.evaluate(() => ({
      state: document.getElementById('app')?.dataset.state,
      devToolsMeta: document.querySelector('meta[name="neon-build-dev-tools"]')?.content ?? null,
      launchVisible: (() => { const el = document.getElementById('screen-launch'); if (!el) return false; const c = getComputedStyle(el); return c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01 && el.classList.contains('show'); })(),
      startLabel: (() => { const b = document.getElementById('btn-launch-start'); return b ? (b.innerText || '').replace(/\s+/g, ' ').trim() : null; })(),
      viewport: [innerWidth, innerHeight], docSW: document.documentElement.scrollWidth,
      controller: !!navigator.serviceWorker?.controller,
    }));
    await shot(page, 'online-first');
    // Load the first screen only (no Start tap), then wait for the service worker
    // to control the page and finish the precache.
    await page.waitForFunction(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller), null, { timeout: 20000 });
    report.online.swControllerMs = Date.now() - t0;
    await page.waitForFunction(async () => {
      if (!window.caches) return false;
      const keys = await caches.keys();
      const key = keys.find((k) => k.startsWith('nd-shell-'));
      if (!key) return false;
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      return reqs.length > 10 && reqs.some((r) => new URL(r.url).pathname === '/index.html');
    }, null, { timeout: 30000 });
    report.online.swReadyMs = Date.now() - t0;
    report.cache = await page.evaluate(async () => {
      const keys = await caches.keys();
      const key = keys.find((k) => k.startsWith('nd-shell-')) || null;
      if (!key) return { keys, key: null, urls: 0, bytes: 0 };
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      let bytes = 0;
      for (const req of reqs) {
        const res = await cache.match(req);
        if (res) bytes += (await res.clone().arrayBuffer()).byteLength;
      }
      const swText = await (await fetch('sw.js', { cache: 'no-store' })).text().catch(() => '');
      return {
        keys, key, urls: reqs.length, bytes,
        hasIndex: reqs.some((r) => new URL(r.url).pathname === '/index.html'),
        hasHelpIndex: reqs.some((r) => new URL(r.url).pathname === '/help/index.html'),
        hasSupport: reqs.some((r) => new URL(r.url).pathname === '/support.html'),
        swVersion: (swText.match(/const VERSION = '([^']+)'/) || [])[1] || null,
      };
    });
    report.online.homeVisible = await page.locator('#screen-menu.show').isVisible().catch(() => false);
    report.online.launchStillVisible = await page.locator('#screen-launch.show').isVisible().catch(() => false);
    await sleep(300);

    // ---- STOP THE SERVER ----
    report.phase = 'offline';
    await srv.close();
    report.serverStopped = true;

    // ---- Offline reload ----
    let reloadErr = null;
    const r0 = Date.now();
    try {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (e) {
      reloadErr = String(e);
    }
    report.offline.reloadError = reloadErr;
    report.offline.reloadMs = Date.now() - r0;
    let opened = false;
    try {
      await page.waitForFunction(() => ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state), { timeout: 15000 });
      opened = true;
    } catch (e) {
      report.offline.openError = String(e);
    }
    report.offline.appOpened = opened;
    await sleep(500);
    report.offline.afterReload = await page.evaluate(() => ({
      state: document.getElementById('app')?.dataset.state ?? null,
      launchVisible: (() => { const el = document.getElementById('screen-launch'); if (!el) return false; const c = getComputedStyle(el); return el.classList.contains('show') && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01; })(),
      startLabel: (() => { const b = document.getElementById('btn-launch-start'); return b ? (b.innerText || '').replace(/\s+/g, ' ').trim() : null; })(),
      offlineChip: (() => { const el = document.getElementById('offline-chip'); return !!el && !el.hidden && getComputedStyle(el).display !== 'none'; })(),
      online: navigator.onLine, docSW: document.documentElement.scrollWidth, iw: innerWidth,
      bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      bootError: (() => { const el = document.getElementById('boot-error'); return !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'; })(),
      controller: !!navigator.serviceWorker?.controller,
    }));
    await shot(page, 'reloaded');

    if (opened) {
      if (report.offline.afterReload.state === 'launch') {
        await page.locator('#btn-launch-start').click();
        await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 12000 });
        await sleep(600);
      }
      // Dismiss first-run cards if any appear (fresh save tour / news).
      report.offline.postLaunch = await page.evaluate(() => ({
        state: document.getElementById('app')?.dataset.state,
        calmTour: (() => { const el = document.getElementById('calm-tour'); return !!el && !el.hidden; })(),
        news: (() => { const el = document.getElementById('news-sheet') || document.getElementById('news'); return !!el && !el.hidden; })(),
        menuVisible: !!document.querySelector('#screen-menu.show'),
        campaignBtn: !!document.getElementById('btn-campaign'),
      }));
      // First-run guide and news card (fresh save): record them, then close both to stay on Home.
      const tourOpen = await page.evaluate(() => { const el = document.getElementById('calm-tour'); return !!el && !el.hidden; });
      report.offline.firstRunGuide = tourOpen;
      if (tourOpen) {
        await shot(page, 'first-run-guide');
        await page.locator('#btn-calm-tour-skip').click();
        await page.waitForFunction(() => document.getElementById('calm-tour')?.hidden === true, { timeout: 5000 });
        await sleep(500);
      }
      const newsOpen = await page.evaluate(() => { const el = document.getElementById('news-layer'); return !!el && !el.hidden && el.classList.contains('is-open'); });
      report.offline.newsCard = newsOpen;
      if (newsOpen) {
        await shot(page, 'news-card');
        await page.locator('#news-ok').click();
        await page.waitForFunction(() => { const el = document.getElementById('news-layer'); return !el || el.hidden || !el.classList.contains('is-open'); }, { timeout: 5000 });
        await sleep(500);
      }
      await shot(page, 'menu');

      // ---- Campaign play ----
      const saveBefore = await page.evaluate(() => ({ save: localStorage.getItem('neonDodge.save') || '', campaign: localStorage.getItem('neonDodge.campaign') || '' }));
      const c0 = Date.now();
      try {
        await page.locator('#btn-campaign').click();
        await page.waitForSelector('#screen-levels.show', { state: 'visible', timeout: 8000 });
        report.campaign.levelsOpened = true;
        await page.locator('.level-tile[data-level="1"]').click();
        await page.waitForSelector('#screen-intro.show', { state: 'visible', timeout: 8000 });
        report.campaign.introOpened = true;
        await shot(page, 'campaign-intro');
        await page.locator('#btn-intro-play').click();
        await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 10000 });
        report.campaign.playingStarted = true;
        report.campaign.startMs = Date.now() - c0;
        await sleep(1800);
        report.campaign.duringPlay = await page.evaluate(() => ({
          state: document.getElementById('app')?.dataset.state,
          hudVisible: (() => { const el = document.getElementById('hud'); return !!el && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none'; })(),
          hudScore: document.getElementById('hud-score')?.textContent ?? null,
          hudTime: document.getElementById('hud-time')?.textContent ?? null,
          canvas: (() => { const c = document.getElementById('game'); if (!c) return null; const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })(),
        }));
        await shot(page, 'campaign-play');
        const sampleA = await page.evaluate(() => ({ score: document.getElementById('hud-score')?.textContent, time: document.getElementById('hud-time')?.textContent }));
        await sleep(1800);
        const sampleB = await page.evaluate(() => ({ score: document.getElementById('hud-score')?.textContent, time: document.getElementById('hud-time')?.textContent, state: document.getElementById('app')?.dataset.state }));
        report.campaign.samples = { a: sampleA, b: sampleB, changed: sampleA.score !== sampleB.score || sampleA.time !== sampleB.time };
        // Wait for the run to end (stand still).
        let endState = sampleB.state;
        const deadline = Date.now() + 55000;
        while (!['clear', 'fail', 'gameover'].includes(endState) && Date.now() < deadline) {
          if (endState === 'paused') await page.keyboard.press('Escape');
          await sleep(400);
          endState = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
        }
        report.campaign.endState = endState;
        report.campaign.runMs = Date.now() - c0;
        await sleep(500);
        await shot(page, 'campaign-end');
        const saveAfter = await page.evaluate(() => ({ save: localStorage.getItem('neonDodge.save') || '', campaign: localStorage.getItem('neonDodge.campaign') || '' }));
        report.campaign.saveChanged = saveAfter.save !== saveBefore.save || saveAfter.campaign !== saveBefore.campaign;
        report.campaign.screenEnd = await page.evaluate(() => ({
          clear: !!document.querySelector('#screen-clear.show'),
          fail: !!document.querySelector('#screen-fail.show'),
          gameover: !!document.querySelector('#screen-over.show'),
          body: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        }));
      } catch (e) {
        report.campaign.error = String(e);
        await shot(page, 'campaign-error').catch(() => {});
      }

      // ---- Online-only screens offline ----
      try {
        // Return to menu from wherever we are.
        for (let i = 0; i < 4; i++) {
          const st = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
          if (st === 'menu') break;
          const btn = await page.evaluate(() => {
            const ids = ['btn-menu', 'btn-fail-levels', 'btn-clear-levels', 'btn-menu-pause', 'btn-lobby-close'];
            for (const id of ids) {
              const el = document.getElementById(id);
              if (el && el.offsetParent !== null && !el.hidden) return id;
            }
            return null;
          });
          if (btn) await page.locator('#' + btn).click().catch(() => {});
          else await page.keyboard.press('Escape');
          await sleep(450);
        }
      } catch { /* best effort */ }
      await page.evaluate(() => { document.getElementById('btn-menu')?.click(); });
      await sleep(400);
      const backToMenu = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
      report.onlineScreens.backToMenu = backToMenu;
      if (backToMenu === 'menu') {
        try {
          await page.locator('#btn-board').click();
          await page.waitForSelector('#screen-board.show', { state: 'visible', timeout: 6000 });
          await page.waitForFunction(() => {
            const n = document.getElementById('board-offline-note');
            const e = document.getElementById('board-error');
            const v = (el) => el && !el.hidden && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
            return v(n) || v(e);
          }, null, { timeout: 8000 }).catch(() => {});
          await sleep(300);
          report.onlineScreens.board = await page.evaluate(() => {
            const t = (id) => { const el = document.getElementById(id); const c = el ? getComputedStyle(el) : null; return el && c.display !== 'none' && c.visibility !== 'hidden' && !el.hidden ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null; };
            return { offlineNote: t('board-offline-note'), error: t('board-error'), loading: t('board-loading'), rows: document.querySelectorAll('#board-list > *').length };
          });
          await shot(page, 'board');
          await page.locator('#btn-board-close').click().catch(() => {});
          await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 5000 }).catch(() => {});
          await sleep(300);
        } catch (e) { report.onlineScreens.boardError = String(e); }
        try {
          await page.locator('#btn-duel').click();
          await page.waitForSelector('#screen-duel.show', { state: 'visible', timeout: 6000 });
          await page.waitForFunction(() => {
            const el = document.getElementById('duel-offline-note');
            return el && !el.hidden && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
          }, null, { timeout: 8000 }).catch(() => {});
          await sleep(300);
          report.onlineScreens.duel = await page.evaluate(() => {
            const n = document.getElementById('duel-offline-note');
            const e = document.getElementById('duel-lobby-error');
            return {
              offlineNote: n && !n.hidden && getComputedStyle(n).display !== 'none' ? (n.innerText || '').replace(/\s+/g, ' ').trim() : null,
              error: e ? (e.innerText || '').replace(/\s+/g, ' ').trim() : null,
            };
          });
          await shot(page, 'duel');
          await page.locator('#btn-duel-create').click().catch(() => {});
          await sleep(1600);
          report.onlineScreens.duelAfterCreate = await page.evaluate(() => {
            const e = document.getElementById('duel-lobby-error');
            const s = document.getElementById('duel-lobby-status');
            const c = document.getElementById('duel-copy-status');
            const t = (el) => el && !el.hidden && getComputedStyle(el).display !== 'none' ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
            return { error: t(e), status: t(s), copyStatus: t(c), errorAnywhere: (document.body.innerText.match(/could not connect|try again|connection|offline/i) || [null])[0] };
          });
          await shot(page, 'duel-create');
        } catch (e) { report.onlineScreens.duelError = String(e); }
      }
    }
  } catch (e) {
    report.fatal = String(e) + '\n' + (e.stack || '');
  } finally {
    report.finishedAt = new Date().toISOString();
    const out = path.join(OUT_DIR, `offline-${width}x${height}.json`);
    fs.writeFileSync(out, JSON.stringify(report, null, 2));
    console.log('OFFLINE', width + 'x' + height, JSON.stringify({
      opened: report.offline?.appOpened, reloadMs: report.offline?.reloadMs, first: report.online?.first?.state,
      swReadyMs: report.online?.swReadyMs, cache: report.cache?.key, urls: report.cache?.urls,
      campaign: { started: report.campaign?.playingStarted, end: report.campaign?.endState, samples: report.campaign?.samples, error: report.campaign?.error },
      onlineScreens: report.onlineScreens, errors: report.errors.length, failed: report.failed.length, bad: report.bad.length,
      fatal: report.fatal || null,
    }));
    console.log('OUT', out);
    if (report.errors.length) console.log('ERRORS', JSON.stringify(report.errors.slice(0, 12)));
    if (report.failed.length) console.log('FAILED', JSON.stringify(report.failed.slice(0, 12)));
    if (report.bad.length) console.log('BAD', JSON.stringify(report.bad.slice(0, 12)));
    await context.close().catch(() => {});
    await srv.close().catch(() => {});
  }
}

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const sizes = process.env.W ? [[Number(process.env.W), Number(process.env.H)]] : [[1024, 768], [390, 844]];
  for (const [w, h] of sizes) {
    await runSize(browser, w, h);
  }
} finally {
  await browser.close().catch(() => {});
}
