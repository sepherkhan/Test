import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const shotDir = path.resolve('plans/ipad-walk/screenshots/before-fix');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const now = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: now, owned: ['ship-starhopper'], skin: 'ship-starhopper', skinAt: now,
  theme: 'midnight', themeAt: now, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: now, music: false, musicAt: now, volume: 70, volumeAt: now, ballSpeed: 100, ballSpeedAt: now,
  controls: 'drag', controlsAt: now, leftHanded: false, leftHandedAt: now, shake: 'full', shakeAt: now, reduceMotion: false, reduceMotionAt: now,
  haptics: false, hapticsAt: now, premiumPity: 0, premiumPityAt: now, onboarded: true, onboardedAt: now, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 }, badgeMigration: 1, updatedAt: now,
  calmPlay: false, calmPlayAt: now, calmSofter: false, calmNoBg: false, calmSteady: false,
};
const initSeed = `(() => { try {
  if (localStorage.getItem('neonDodge.save')) return;
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','LiveQA616');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
} catch(e){} })();`;

for (const [width, height] of [[1024, 768], [820, 1180]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(initSeed);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const events = { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], apiRequests: [] };
  page.on('pageerror', (e) => events.pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') events.consoleErrors.push(m.text()); });
  page.on('requestfailed', (r) => events.failedRequests.push({ url: r.url(), method: r.method(), err: r.failure()?.errorText }));
  page.on('response', (r) => {
    const u = r.url();
    if (u.startsWith(BASE + '/api/')) events.apiRequests.push({ method: r.request().method(), url: u, status: r.status(), contentType: r.headers()['content-type'] || '' });
    if (r.status() >= 400) events.badResponses.push({ status: r.status(), url: u, method: r.request().method() });
  });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForTimeout(400);

  // Leaderboard (hits GET /api/scores on the preview host).
  await page.locator('#btn-board').click();
  await page.waitForFunction(() => document.getElementById('screen-board')?.classList.contains('show'), { timeout: 8000 });
  await page.waitForTimeout(1800);
  const boardState = await page.evaluate(() => ({
    rows: document.querySelectorAll('#board-list .board-row').length,
    errorVisible: (() => { const el = document.getElementById('board-error'); if (!el) return false; const c = getComputedStyle(el); return !el.hidden && c.display !== 'none' && c.visibility !== 'hidden'; })(),
    errorText: (document.getElementById('board-error')?.innerText || document.querySelector('.board-error')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    cardText: (document.querySelector('#screen-board .card')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 280),
  }));
  await page.screenshot({ path: path.join(shotDir, `${width}x${height}-preview-host-board.png`) });

  // Duel lobby, then Create room to exercise the duel API on the preview host.
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.locator('#btn-duel').click();
  await page.waitForFunction(() => document.getElementById('screen-duel')?.classList.contains('show'), { timeout: 8000 });
  await page.waitForTimeout(400);
  const duelBefore = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, text: (document.getElementById('screen-duel')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) }));
  await page.locator('#btn-duel-create').click();
  await page.waitForTimeout(1800);
  const duelAfter = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, text: (document.getElementById('screen-duel')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 240) }));
  await page.screenshot({ path: path.join(shotDir, `${width}x${height}-preview-host-duel.png`) });

  const noise = events.apiRequests.filter((e) => e.url.startsWith(BASE + '/api/'));
  const otherBad = events.badResponses.filter((e) => !e.url.startsWith(BASE + '/api/'));
  const report = {
    size: `${width}x${height}`,
    boardState,
    duelBefore,
    duelAfter,
    events,
    previewHostNoise: {
      note: 'Requests to the local Vite preview host /api/**; no API backend runs in vite preview.',
      apiRequests: noise,
      consoleErrorsFromApi: events.consoleErrors,
      failedRequestsFromApi: events.failedRequests.filter((e) => e.url.startsWith(BASE + '/api/')),
      badResponsesFromApi: events.badResponses.filter((e) => e.url.startsWith(BASE + '/api/')),
    },
    otherBadResponses: otherBad,
  };
  const out = path.resolve('plans/ipad-walk', `preview-noise-${width}x${height}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log('PREVIEW', width + 'x' + height, JSON.stringify({ boardState: { rows: boardState.rows, errorVisible: boardState.errorVisible, errorText: boardState.errorText }, apiRequests: events.apiRequests, consoleErrors: events.consoleErrors, failedRequests: events.failedRequests, otherBad, duelBefore, duelAfter }));
  await ctx.close();
}
await browser.close();
