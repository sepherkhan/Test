/**
 * Player-claim walk on the DEV-tools build (VITE_DEV_TOOLS=1).
 * Checks each printed claim at the given viewport against the live DOM and
 * writes plans/claims-walk/claims-<W>x<H>.json plus screenshots.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const width = Number(process.env.W || 1024), height = Number(process.env.H || 768);
const OUT_DIR = path.resolve('plans/claims-walk');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => page.screenshot({ path: path.join(SHOT_DIR, `${width}x${height}-${name}.png`) });

const NOW = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: NOW, owned: ['ship-starhopper', 'ship-neon'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW, reduceMotion: false, reduceMotionAt: NOW,
  haptics: false, hapticsAt: NOW, premiumPity: 0, premiumPityAt: NOW, onboarded: true, onboardedAt: NOW, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 }, badgeMigration: 1, updatedAt: NOW,
  calmPlay: false, calmPlayAt: NOW, calmSofter: false, calmNoBg: false, calmSteady: false,
};
const initSeed = `(() => { try {
  if (localStorage.getItem('neonDodge.save')) return;
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','LiveQA616');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
  localStorage.removeItem('neonDodge.leaderboard'); localStorage.removeItem('neonDodge.blockedNames'); localStorage.removeItem('neonDodge.nameReportLog');
} catch(e){} })();`;
const ROWS = [
  { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: NOW - 1000 },
  { rank: 2, name: 'MAXIMILIAN_ALEXANDRIA_99_THE_THIRD_THE_SECOND', score: 2834, mode: 'infinite', when: NOW - 2000 },
  { rank: 3, name: 'LiveQA616', score: 175, mode: 'infinite', when: NOW - 3000 },
  { rank: 4, name: '超级无敌霹雳雷霆闪电小笼包', score: 52, mode: 'infinite', when: NOW - 4000 },
  { rank: 5, name: 'REVPROOF', score: 52, mode: 'infinite', when: NOW - 5000 },
  { rank: 6, name: 'DepthProbe', score: 42, mode: 'campaign', when: NOW - 6000 },
];
function makeRoom({ code = 'GEP9', role = 'owner', status = 'open' } = {}) {
  const now = Date.now();
  const owner = { name: 'LiveQA616', host: true, you: role === 'owner', side: 'a' };
  const guest = role === 'guest' ? { name: 'BOB', host: false, you: true, side: 'b', bot: false } : null;
  return {
    code, status, seed: 1234, roundNo: 1, seatToken: null, owner, guest,
    hostName: 'LiveQA616', guestName: guest ? 'BOB' : null,
    opponent: guest ? { kind: 'player', side: 'b', name: 'BOB', bot: false } : null,
    you: { side: role === 'owner' ? 'a' : 'b', isOwner: role === 'owner', isGuest: role === 'guest', name: 'LiveQA616' },
    bot: false, botTier: 'none', botInfo: { available: true, ready: false, joined: false, afterMs: 0, waitMs: 0 },
    waitingMs: 0, waitingSince: now, createdAt: now, updatedAt: now, expiresAt: now + 30 * 60 * 1000,
    startAt: null, matchId: null, match: null, powerUps: null, powerupTimes: null, serverNow: now,
  };
}

async function routes(ctx) {
  await ctx.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/scores' && req.method() === 'GET') return json(200, { ok: true, rank: 3, best: 9000, rows: ROWS, total: ROWS.length });
    if ((u.pathname === '/api/rooms/create' || u.pathname === '/api/rooms/poll') && (req.method() === 'POST' || req.method() === 'GET')) {
      return json(200, { ok: true, room: makeRoom(), serverTime: Date.now() });
    }
    if (u.pathname === '/api/leaderboard/report' || u.pathname === '/api/report') return json(200, { ok: true, serverTime: Date.now() });
    return json(200, { ok: true, rows: [], total: 0, searching: false, match: null, room: null, serverTime: Date.now() });
  });
}

const report = {
  size: `${width}x${height}`, base: BASE, startedAt: new Date().toISOString(),
  fresh: {}, claims: {}, cssFixes: {}, errors: [], failed: [], bad: [], consoleWarnings: [], screenshots: [],
};
const collect = (page, label) => {
  page.on('pageerror', (e) => report.errors.push({ label, error: 'PAGEERROR ' + String(e) }));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push({ label, console: m.text() });
    if (m.type() === 'warning') report.consoleWarnings.push(m.text());
  });
  page.on('requestfailed', (r) => report.failed.push({ label, url: r.url(), err: r.failure()?.errorText }));
  page.on('response', (r) => { if (r.status() >= 400) report.bad.push({ label, status: r.status(), url: r.url() }); });
};
const waitMenu = async (page) => {
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await sleep(350);
};
const getSaveStats = (page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('neonDodge.save') || '{}');
  const owned = Array.isArray(s.owned) ? s.owned.slice().sort() : [];
  let h = 2166136261;
  for (const id of owned) for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return { sparks: s.sparks, best: s.best, ownedCount: owned.length, ownedHash: h, calmPlay: s.calmPlay, reduceMotion: s.reduceMotion };
});
const docInfo = (page) => page.evaluate(() => ({
  docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth, iw: innerWidth, ih: innerHeight,
  horizontalScroll: document.documentElement.scrollWidth > innerWidth + 1,
  metaDevTools: document.querySelector('meta[name="neon-build-dev-tools"]')?.content ?? null,
}));

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

try {
  // ================= FRESH context: first screen + first-run campaign path =================
  {
    const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await routes(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    collect(page, 'fresh');
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state), { timeout: 15000 });
    await sleep(600);
    report.fresh.firstScreen = await page.evaluate(() => {
      const b = document.getElementById('btn-launch-start');
      const r = b?.getBoundingClientRect();
      const sc = document.getElementById('screen-launch');
      const c = sc ? getComputedStyle(sc) : null;
      return {
        state: document.getElementById('app')?.dataset.state,
        launchVisible: !!sc && sc.classList.contains('show') && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01,
        screenLabel: sc?.getAttribute('aria-label') ?? null,
        launchText: (sc?.innerText || '').replace(/\s+/g, ' ').trim(),
        button: b ? { text: (b.innerText || '').replace(/\s+/g, ' ').trim(), visible: !!(r.width > 1 && r.height > 1), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight } : null,
        docSW: document.documentElement.scrollWidth, iw: innerWidth,
      };
    });
    await shot(page, 'claim-01-first-screen');
    report.screenshots.push(`${width}x${height}-claim-01-first-screen.png`);

    // Tap 1: Start
    const taps = [];
    await page.locator('#btn-launch-start').click();
    taps.push({ n: 1, tap: 'Start (#btn-launch-start)' });
    await waitMenu(page);
    await sleep(500);
    report.fresh.afterStart = await page.evaluate(() => {
      const tour = document.getElementById('calm-tour');
      const news = document.getElementById('news-layer');
      const v = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
      return {
        state: document.getElementById('app')?.dataset.state,
        calmTourOpen: v(tour), newsOpen: v(news),
        tourCard: tour ? { step: tour.dataset.step, card: tour.dataset.card, title: document.getElementById('calm-tour-title')?.textContent, progress: document.getElementById('calm-tour-progress')?.textContent, next: document.getElementById('btn-calm-tour-next')?.textContent, skip: document.getElementById('btn-calm-tour-skip')?.textContent } : null,
        menuVisible: !!document.querySelector('#screen-menu.show'),
      };
    });
    await shot(page, 'claim-02-fresh-after-start');
    report.screenshots.push(`${width}x${height}-claim-02-fresh-after-start.png`);

    // Walk the first-run guide to its primary end button (Next, Next, Start First Run).
    if (report.fresh.afterStart.calmTourOpen) {
      await page.locator('#btn-calm-tour-next').click(); await sleep(200);
      await page.locator('#btn-calm-tour-next').click(); await sleep(250);
      const card3 = await page.evaluate(() => ({
        step: document.getElementById('calm-tour')?.dataset.step,
        title: document.getElementById('calm-tour-title')?.textContent,
        primary: document.getElementById('btn-calm-tour-next')?.textContent,
      }));
      report.fresh.guideCard3 = card3;
      await shot(page, 'claim-03-fresh-guide-card3');
      report.screenshots.push(`${width}x${height}-claim-03-fresh-guide-card3.png`);
      taps.push({ n: 2, tap: 'Next (#btn-calm-tour-next)' }, { n: 3, tap: 'Next (#btn-calm-tour-next)' }, { n: 4, tap: `guide primary "${card3.primary}"` });
      await page.locator('#btn-calm-tour-next').click();
      let started = false;
      try {
        await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 8000 });
        started = true;
      } catch { /* record below */ }
      await sleep(900);
      report.fresh.afterGuidePrimary = await page.evaluate(() => ({
        state: document.getElementById('app')?.dataset.state,
        calmTourOpen: (() => { const el = document.getElementById('calm-tour'); return !!el && !el.hidden; })(),
        newsOpen: (() => { const el = document.getElementById('news-layer'); return !!el && !el.hidden && el.classList.contains('is-open'); })(),
        campaignHudVisible: (() => { const el = document.getElementById('campaign-hud'); return !!el && !el.hidden && getComputedStyle(el).display !== 'none'; })(),
        campaignLabel: document.getElementById('campaign-level-label')?.textContent ?? null,
        hudScore: document.getElementById('hud-score')?.textContent ?? null,
      }));
      report.fresh.afterGuidePrimary.started = started;
      await shot(page, 'claim-04-fresh-guide-started');
      report.screenshots.push(`${width}x${height}-claim-04-fresh-guide-started.png`);
    }
    report.fresh.tapsToCampaign = taps;
    await ctx.close();
  }

  // ================= SEEDED context: returning player =================
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(initSeed);
  await routes(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  collect(page, 'seeded');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await waitMenu(page);
  await sleep(500);
  report.seededBoot = await page.evaluate(() => ({
    state: document.getElementById('app')?.dataset.state,
    menuVisible: !!document.querySelector('#screen-menu.show'),
    user: localStorage.getItem('neonDodge.username'),
    devToolsMeta: document.querySelector('meta[name="neon-build-dev-tools"]')?.content ?? null,
    hasDevPanel: !!document.getElementById('dev-panel'),
  }));

  // ---- DEV cheats ----
  await page.locator('#btn-settings').click();
  await page.waitForSelector('#screen-settings.show', { state: 'visible' });
  await sleep(400);
  for (let i = 0; i < 7; i++) await page.locator('#set-version-row').click();
  await page.waitForFunction(() => !document.getElementById('dev-panel')?.hidden, { timeout: 6000 });
  await sleep(200);
  const cheatMsgs = {};
  for (const code of ['SPARKS50000', 'ALLSKINS', 'UNLOCKALL', 'STARS25']) {
    await page.locator('#dev-cheat-input').fill(code);
    await page.locator('#btn-dev-apply').click();
    await sleep(180);
    cheatMsgs[code] = (await page.locator('#dev-cheat-msg').textContent()).trim();
  }
  report.cheats = { messages: cheatMsgs, save: await getSaveStats(page) };
  await page.locator('#btn-dev-close').click();
  await page.locator('#btn-settings-close').click();
  await waitMenu(page);

  // ---- Claim: Campaign starts in two taps (returning player) ----
  {
    const before = await docInfo(page);
    const t0 = Date.now();
    await page.locator('#btn-home-play').click();
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 10000 });
    await sleep(700);
    report.claims.campaignTwoTaps = await page.evaluate(() => ({
      state: document.getElementById('app')?.dataset.state,
      campaignHudVisible: (() => { const el = document.getElementById('campaign-hud'); return !!el && !el.hidden && getComputedStyle(el).display !== 'none'; })(),
      campaignLabel: document.getElementById('campaign-level-label')?.textContent ?? null,
      hudTime: document.getElementById('hud-time')?.textContent ?? null,
      score: document.getElementById('hud-score')?.textContent ?? null,
    }));
    report.claims.campaignTwoTaps.msFromPlayTap = Date.now() - t0;
    report.claims.campaignTwoTaps.before = before;
    report.claims.campaignTwoTaps.taps = ['Home is the first screen for a returning save (launch card was already seen)', 'tap Play (#btn-home-play)'];
    await shot(page, 'claim-05-campaign-playing');
    report.screenshots.push(`${width}x${height}-claim-05-campaign-playing.png`);
  }
  // Reload back to Home.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitMenu(page);
  await sleep(400);

  // Also test the Campaign card route: CAMPAIGN -> level tile -> intro Play.
  {
    await page.locator('#btn-campaign').click();
    await page.waitForSelector('#screen-levels.show', { state: 'visible', timeout: 8000 });
    await sleep(400);
    report.claims.campaignCardRoute = { levelsOpened: true };
    await shot(page, 'claim-06-campaign-levels');
    report.screenshots.push(`${width}x${height}-claim-06-campaign-levels.png`);
    await page.locator('.level-tile[data-level="1"]').click();
    await page.waitForSelector('#screen-intro.show', { state: 'visible', timeout: 8000 });
    await sleep(350);
    report.claims.campaignCardRoute.intro = await page.evaluate(() => ({
      eyebrow: document.getElementById('intro-eyebrow')?.textContent,
      title: document.getElementById('intro-title')?.textContent,
      play: document.getElementById('btn-intro-play')?.innerText?.replace(/\s+/g, ' ').trim(),
    }));
    await shot(page, 'claim-07-campaign-intro');
    report.screenshots.push(`${width}x${height}-claim-07-campaign-intro.png`);
    await page.locator('#btn-intro-play').click();
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 10000 });
    await sleep(600);
    report.claims.campaignCardRoute.playing = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, label: document.getElementById('campaign-level-label')?.textContent }));
    report.claims.campaignCardRoute.tapsFromHome = ['CAMPAIGN (#btn-campaign)', 'level tile 1 (.level-tile[data-level="1"])', 'Play (#btn-intro-play)'];
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitMenu(page);
  await sleep(400);

  // ---- Install banner (second launch) ----
  report.cssFixes.installBanner = await page.evaluate(() => {
    const banner = document.getElementById('install-banner');
    const v = (el) => { if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return !el.hidden && c.display !== 'none' && c.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
    const box = (id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { visible: v(el), text: (el.innerText || '').replace(/\s+/g, ' ').trim(), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
    return { bannerVisible: v(banner), add: box('btn-install-add'), later: box('btn-install-later'), docSW: document.documentElement.scrollWidth, iw: innerWidth };
  });

  // ---- Claim: Collection in the bottom bar ----
  {
    report.claims.collection = { button: await page.evaluate(() => {
      const b = document.getElementById('btn-collection');
      const r = b.getBoundingClientRect();
      return { inBottomBar: !!b.closest('.menu-bottom'), label: b.getAttribute('aria-label'), text: (b.innerText || '').replace(/\s+/g, ' ').trim(), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
    }) };
    await page.locator('#btn-collection').click();
    await page.waitForSelector('#screen-collection.show', { state: 'visible', timeout: 8000 });
    await sleep(500);
    report.claims.collection.screen = await page.evaluate(() => {
      const card = document.querySelector('#screen-collection .col-card');
      const grid = document.querySelector('.col-grid');
      const cr = card?.getBoundingClientRect();
      return {
        title: document.getElementById('collection-title')?.textContent,
        count: (document.getElementById('collection-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
        showing: (document.getElementById('collection-showing')?.textContent || '').replace(/\s+/g, ' ').trim(),
        cards: document.querySelectorAll('#collection-grid > *').length,
        card: cr ? { x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1), bottom: +cr.bottom.toFixed(1) } : null,
        grid: grid ? { sh: grid.scrollHeight, ch: grid.clientHeight, sw: grid.scrollWidth, cw: grid.clientWidth } : null,
        docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      };
    });
    await shot(page, 'claim-08-collection');
    report.screenshots.push(`${width}x${height}-claim-08-collection.png`);
    await page.locator('#btn-collection-back').click();
    await waitMenu(page);
  }

  // ---- Claim: crates screen, odds panel, 0% Secret + no-Secret line ----
  {
    await page.locator('#btn-shop').click();
    await page.waitForSelector('#screen-loot.show', { state: 'visible', timeout: 8000 });
    await sleep(500);
    report.claims.crates = { picker: await page.evaluate(() => {
      const grid = document.getElementById('shop-grid-scroll');
      const tiles = [...document.querySelectorAll('.shop-tile')];
      return {
        title: (document.getElementById('loot-title')?.textContent || '').trim(),
        tiles: tiles.length,
        crateIds: tiles.map((t) => t.dataset.crate),
        balance: (document.getElementById('loot-balance')?.textContent || '').trim(),
        grid: grid ? { sh: grid.scrollHeight, ch: grid.clientHeight, sw: grid.scrollWidth, cw: grid.clientWidth } : null,
        docSW: document.documentElement.scrollWidth, iw: innerWidth,
      };
    }) };
    await shot(page, 'claim-09-crates-picker');
    report.screenshots.push(`${width}x${height}-claim-09-crates-picker.png`);

    const balanceBefore = report.claims.crates.picker.balance;
    const candidates = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'deep_sea', 'big_top', 'robot_lab'];
    let chosen = null;
    for (const id of candidates) {
      const tile = page.locator(`.shop-tile[data-crate="${id}"]`);
      if (!(await tile.count())) continue;
      await tile.scrollIntoViewIfNeeded();
      await tile.click();
      await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 5000 });
      await sleep(250);
      const noSecret = await page.evaluate(() => document.getElementById('shop-odds-secret')?.dataset.noSecret === 'true');
      if (noSecret) { chosen = id; break; }
      await page.locator('#btn-shop-sheet-close').click();
      await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === true, { timeout: 5000 });
      await sleep(200);
    }
    report.claims.crates.noSecretCrate = chosen;
    if (chosen) {
      await sleep(350);
      report.claims.crates.sheet = await page.evaluate(() => {
        const sh = document.getElementById('shop-sheet'); const sr = sh.getBoundingClientRect();
        const ob = document.getElementById('btn-loot-odds-sheet'); const or = ob.getBoundingClientRect();
        const od = document.getElementById('shop-odds-panel'); const odr = od.getBoundingClientRect();
        const sec = document.getElementById('shop-odds-secret');
        const vis = (el) => { if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01 && r.width > 0.5 && r.height > 0.5; };
        return {
          title: document.getElementById('shop-sheet-title')?.textContent,
          sheet: { x: +sr.x.toFixed(1), y: +sr.y.toFixed(1), w: +sr.width.toFixed(1), h: +sr.height.toFixed(1), bottom: +sr.bottom.toFixed(1), sh: sh.scrollHeight, ch: sh.clientHeight, sw: sh.scrollWidth, cw: sh.clientWidth, scrollTop: sh.scrollTop, overflowY: getComputedStyle(sh).overflowY },
          oddsBtn: { visible: vis(ob), x: +or.x.toFixed(1), y: +or.y.toFixed(1), w: +or.width.toFixed(1), h: +or.height.toFixed(1), top: +or.top.toFixed(1), bottom: +or.bottom.toFixed(1), insideSheet: or.top >= sr.top - 0.5 && or.bottom <= sr.bottom + 0.5 && or.left >= sr.left - 0.5 && or.right <= sr.right + 0.5, inViewport: or.top >= 0 && or.bottom <= innerHeight, text: (ob.innerText || '').trim() },
          oddsPanel: { x: +odr.x.toFixed(1), y: +odr.y.toFixed(1), w: +odr.width.toFixed(1), h: +odr.height.toFixed(1), bottom: +odr.bottom.toFixed(1), sh: od.scrollHeight, ch: od.clientHeight, title: (od.querySelector('.shop-odds__title')?.textContent || '').trim(), rows: [...od.querySelectorAll('.shop-odds-row')].map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim()), secretText: (sec?.innerText || '').replace(/\s+/g, ' ').trim(), secretNoSecret: sec?.dataset.noSecret, secretVisible: vis(sec) },
          docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
        };
      });
      await shot(page, 'claim-10-no-secret-sheet');
      report.screenshots.push(`${width}x${height}-claim-10-no-secret-sheet.png`);
      await page.evaluate(() => { const sh = document.getElementById('shop-sheet'); if (sh) sh.scrollTop = sh.scrollHeight; });
      await sleep(250);
      report.claims.crates.sheetScrolled = await page.evaluate(() => {
        const sh = document.getElementById('shop-sheet'); const sr = sh.getBoundingClientRect();
        const ob = document.getElementById('btn-loot-odds-sheet'); const or = ob.getBoundingClientRect();
        return { scrollTop: sh.scrollTop, maxScroll: sh.scrollHeight - sh.clientHeight, oddsBtnInside: or.top >= sr.top - 0.5 && or.bottom <= sr.bottom + 0.5, oddsBtn: { top: +or.top.toFixed(1), bottom: +or.bottom.toFixed(1) }, sheetBottom: +sr.bottom.toFixed(1), sheetTop: +sr.top.toFixed(1) };
      });
      await shot(page, 'claim-11-no-secret-sheet-scrolled');
      report.screenshots.push(`${width}x${height}-claim-11-no-secret-sheet-scrolled.png`);
      await page.evaluate(() => { const sh = document.getElementById('shop-sheet'); if (sh) sh.scrollTop = 0; });
      await sleep(200);

      // Open the Crate odds view before opening any crate.
      await page.locator('#btn-loot-odds-sheet').click();
      await page.waitForFunction(() => !document.getElementById('loot-view-odds')?.hidden, { timeout: 6000 });
      await sleep(400);
      report.claims.crates.oddsView = await page.evaluate(() => {
        const v = document.getElementById('loot-view-odds'); const vr = v.getBoundingClientRect();
        const body = document.getElementById('loot-odds-body');
        const note = body?.querySelector('.loot-odds-no-secret');
        const rows = [...(body?.querySelectorAll('.loot-odds-row') || [])].map((r) => ({ tier: r.dataset.tier, text: (r.innerText || '').replace(/\s+/g, ' ').trim() }));
        const secretRow = body?.querySelector('.loot-odds-row[data-tier="secret"]');
        return {
          title: document.getElementById('loot-odds-title')?.textContent,
          crateLine: document.getElementById('loot-odds-crate')?.textContent,
          rows,
          secretRowText: secretRow ? (secretRow.innerText || '').replace(/\s+/g, ' ').trim() : null,
          secretRowHas0: secretRow ? /0(\.0+)?%/.test(secretRow.innerText || '') : false,
          noSecretNote: note ? (note.innerText || '').replace(/\s+/g, ' ').trim() : null,
          noSecretNoteVisible: !!note && getComputedStyle(note).display !== 'none' && getComputedStyle(note).visibility !== 'hidden',
          view: { x: +vr.x.toFixed(1), y: +vr.y.toFixed(1), w: +vr.width.toFixed(1), h: +vr.height.toFixed(1), bottom: +vr.bottom.toFixed(1), sh: v.scrollHeight, ch: v.clientHeight },
          balance: (document.getElementById('loot-balance')?.textContent || '').trim(),
          docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
        };
      });
      report.claims.crates.oddsView.balanceUnchanged = report.claims.crates.oddsView.balance === balanceBefore;
      await shot(page, 'claim-12-odds-view');
      report.screenshots.push(`${width}x${height}-claim-12-odds-view.png`);
      await page.locator('#btn-loot-odds-close').click();
      await page.waitForFunction(() => document.getElementById('loot-view-odds')?.hidden === true, { timeout: 5000 });
      await sleep(250);
      await page.locator('#btn-shop-sheet-close').click();
      await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === true, { timeout: 5000 });
      await sleep(250);
    }
    await page.locator('#btn-loot-close').click();
    await waitMenu(page);
  }

  // ---- Claim: Report and Block on a leaderboard name ----
  {
    await page.locator('#btn-board').click();
    await page.waitForSelector('#screen-board.show', { state: 'visible', timeout: 8000 });
    await page.waitForSelector('#board-list .board-row', { state: 'visible', timeout: 8000 });
    await sleep(500);
    report.claims.board = { rows: await page.evaluate(() => [...document.querySelectorAll('#board-list .board-row')].map((r) => ({ text: (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), hasMenu: !!r.querySelector('.row-menu-btn'), menuLabel: r.querySelector('.row-menu-btn')?.getAttribute('aria-label') ?? null }))) };
    await shot(page, 'claim-13-board');
    report.screenshots.push(`${width}x${height}-claim-13-board.png`);
    const menuBtn = page.locator('#board-list .board-row .row-menu-btn').first();
    await menuBtn.scrollIntoViewIfNeeded();
    await menuBtn.click();
    await page.waitForFunction(() => { const el = document.getElementById('name-menu'); return !!el && !el.hidden && el.classList.contains('is-open'); }, { timeout: 6000 });
    await sleep(350);
    report.claims.board.nameMenu = await page.evaluate(() => {
      const v = (el) => { if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return !el.hidden && c.display !== 'none' && c.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
      const box = (id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { visible: v(el), text: (el.innerText || '').replace(/\s+/g, ' ').trim(), disabled: el.disabled, x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
      return {
        title: (document.querySelector('#name-menu h3, #name-menu .name-menu__title, #name-menu [id*="title"]')?.textContent || '').trim(),
        text: (document.getElementById('name-menu')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200),
        report: box('btn-name-menu-report'), block: box('btn-name-menu-block'), cancel: box('btn-name-menu-cancel'),
        docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      };
    });
    await shot(page, 'claim-14-board-name-menu');
    report.screenshots.push(`${width}x${height}-claim-14-board-name-menu.png`);
    // Tap Block and verify it hides that name locally.
    const rowNameBefore = await page.evaluate(() => document.querySelector('#board-list .board-row .board-row__name')?.textContent || '');
    await page.locator('#btn-name-menu-block').click();
    await page.waitForFunction(() => document.getElementById('name-menu')?.hidden === true, { timeout: 5000 });
    await sleep(400);
    report.claims.board.afterBlock = await page.evaluate((beforeName) => ({
      blocked: localStorage.getItem('neonDodge.blockedNames'),
      rowCount: document.querySelectorAll('#board-list .board-row').length,
      firstName: document.querySelector('#board-list .board-row .board-row__name')?.textContent || null,
      nameStillShown: [...document.querySelectorAll('#board-list .board-row__name')].some((el) => (el.textContent || '').trim() === beforeName.trim()),
      rows: [...document.querySelectorAll('#board-list .board-row')].map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)),
    }), rowNameBefore);
    report.claims.board.afterBlock.blockedNameBefore = rowNameBefore.trim();
    await shot(page, 'claim-15-board-after-block');
    report.screenshots.push(`${width}x${height}-claim-15-board-after-block.png`);
    await page.locator('#btn-board-close').click();
    await waitMenu(page);
  }

  // ---- Claim: Duel room code and where it is typed ----
  {
    await page.locator('#btn-duel').click();
    await page.waitForSelector('#screen-duel.show', { state: 'visible', timeout: 8000 });
    await page.waitForFunction(() => { const el = document.getElementById('duel-lobby'); return el && !el.hidden; }, { timeout: 8000 });
    await sleep(450);
    report.claims.duel = { lobby: await page.evaluate(() => {
      const v = (el) => { if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return !el.hidden && c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0.5 && r.height > 0.5; };
      const input = document.getElementById('duel-lobby-code-input');
      const ir = input.getBoundingClientRect();
      const jb = document.getElementById('btn-duel-join');
      const jr = jb.getBoundingClientRect();
      return {
        title: document.getElementById('duel-lobby-title')?.textContent,
        lobbyVisible: v(document.getElementById('duel-lobby')),
        createText: (document.getElementById('btn-duel-create')?.innerText || '').trim(),
        joinLabel: (document.getElementById('duel-lobby-code-label')?.innerText || '').replace(/\s+/g, ' ').trim(),
        codeBoxes: [...document.querySelectorAll('#duel-code-boxes .duel-code-box')].map((b) => { const r = b.getBoundingClientRect(); return { text: (b.innerText || '').trim(), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; }),
        input: { id: input.id, ariaLabel: input.getAttribute('aria-label'), maxLength: input.maxLength, autocapitalize: input.getAttribute('autocapitalize'), rect: { x: +ir.x.toFixed(1), y: +ir.y.toFixed(1), w: +ir.width.toFixed(1), h: +ir.height.toFixed(1) }, hiddenClass: input.className },
        hint: (document.getElementById('duel-lobby-code-hint')?.innerText || '').replace(/\s+/g, ' ').trim(),
        joinBtn: { text: (jb.innerText || '').trim(), disabled: jb.disabled, w: +jr.width.toFixed(1), h: +jr.height.toFixed(1) },
        waitingHidden: document.getElementById('duel-lobby-waiting')?.hidden,
        docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      };
    }) };
    await shot(page, 'claim-16-duel-lobby');
    report.screenshots.push(`${width}x${height}-claim-16-duel-lobby.png`);

    // Tap the middle of the code boxes (a real touch lands on the hidden input that
    // covers them) and type a lowercase code: it must uppercase and enable Join.
    const boxCenter = await page.evaluate(() => {
      const r = document.querySelector('#duel-code-boxes .duel-code-box')?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    });
    if (boxCenter) await page.touchscreen.tap(boxCenter.x, boxCenter.y);
    else await page.locator('#duel-lobby-code-input').click({ force: true });
    await sleep(200);
    await page.keyboard.type('gep9');
    await sleep(350);
    report.claims.duel.typed = await page.evaluate(() => {
      const input = document.getElementById('duel-lobby-code-input');
      const jb = document.getElementById('btn-duel-join');
      return {
        inputValue: input.value,
        activeElement: document.activeElement?.id || document.activeElement?.tagName,
        boxes: [...document.querySelectorAll('#duel-code-boxes .duel-code-box')].map((b) => (b.innerText || '').trim()),
        joinDisabled: jb.disabled,
        joinText: (jb.innerText || '').trim(),
        hint: (document.getElementById('duel-lobby-code-hint')?.innerText || '').replace(/\s+/g, ' ').trim(),
      };
    });
    await shot(page, 'claim-17-duel-code-typed');
    report.screenshots.push(`${width}x${height}-claim-17-duel-code-typed.png`);

    // Create room: the server code must show in the 4 cells.
    await page.locator('#btn-duel-create').click();
    await page.waitForFunction(() => {
      const waiting = document.getElementById('duel-lobby-waiting');
      if (!waiting || waiting.hidden) return false;
      const cells = [...document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell')];
      return cells.length === 4 && cells.every((c) => (c.textContent || '').trim().length === 1);
    }, { timeout: 10000 });
    await sleep(350);
    report.claims.duel.created = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell')];
      const disp = document.getElementById('duel-lobby-code-display');
      const copy = document.getElementById('btn-duel-copy');
      const r = copy.getBoundingClientRect();
      const cr = disp.getBoundingClientRect();
      return {
        waitingVisible: !document.getElementById('duel-lobby-waiting')?.hidden,
        code: cells.map((c) => (c.textContent || '').trim()).join(''),
        codeAriaLabel: disp.getAttribute('aria-label'),
        cells: cells.map((c) => { const b = c.getBoundingClientRect(); return { text: (c.textContent || '').trim(), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; }),
        displayRect: { x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1) },
        label: (document.querySelector('#duel-lobby-waiting .duel-lobby__wait-label')?.innerText || '').replace(/\s+/g, ' ').trim(),
        copy: { text: (copy.innerText || '').replace(/\s+/g, ' ').trim(), w: +r.width.toFixed(1), h: +r.height.toFixed(1), visible: r.width > 1 && r.height > 1 },
        status: (document.getElementById('duel-lobby-waiting-status')?.innerText || '').trim(),
        error: (document.getElementById('duel-lobby-error')?.innerText || '').trim(),
        docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      };
    });
    await shot(page, 'claim-18-duel-room-code');
    report.screenshots.push(`${width}x${height}-claim-18-duel-room-code.png`);
    await page.locator('#btn-duel-lobby-back').click();
    await waitMenu(page);
  }

  // ---- Claim: Settings with Calm Play and Reduce Motion ----
  {
    await page.locator('#btn-settings').click();
    await page.waitForSelector('#screen-settings.show', { state: 'visible', timeout: 8000 });
    await sleep(450);
    const settingsInfo = () => page.evaluate(() => {
      const v = (el) => { if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return !el.hidden && c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0.5 && r.height > 0.5; };
      const calm = document.getElementById('set-calm-play');
      const calmRow = calm?.closest('.set-row');
      const rmNote = document.getElementById('settings-rm-note');
      const rmTextEls = [...document.querySelectorAll('#screen-settings *')].filter((el) => v(el) && /reduce motion/i.test(el.textContent || '') && ![...el.children].some((c) => /reduce motion/i.test(c.textContent || ''))).map((el) => ({ tag: el.tagName, id: el.id || null, cls: String(el.className).slice(0, 40), text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120) }));
      const controls = [...document.querySelectorAll('#screen-settings input, #screen-settings [role="switch"], #screen-settings select')].map((el) => {
        const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
        return { id: el.id || null, type: el.type || el.getAttribute('role'), label: (label?.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80), checked: !!el.checked };
      });
      const calmRect = calmRow?.getBoundingClientRect();
      return {
        open: !!document.querySelector('#screen-settings.show'),
        calmPlay: { exists: !!calm, visible: v(calm), checked: !!calm?.checked, rowText: (calmRow?.innerText || '').replace(/\s+/g, ' ').trim(), rowRect: calmRect ? { w: +calmRect.width.toFixed(1), h: +calmRect.height.toFixed(1) } : null, ariaLabel: calm?.getAttribute('aria-label') },
        reduceMotionControls: controls.filter((c) => /reduce|motion/i.test(c.label) || /reduce|motion/i.test(c.id || '')),
        allControls: controls,
        reduceMotionTextVisible: rmTextEls,
        rmNote: { hidden: rmNote?.hidden, visible: v(rmNote), text: (rmNote?.textContent || '').replace(/\s+/g, ' ').trim() },
        devicePrefersReduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
        appReduceMotion: document.getElementById('app')?.dataset.reduceMotion ?? null,
        appCalm: document.getElementById('app')?.dataset.calm ?? null,
        runningAnimations: (document.getAnimations ? document.getAnimations().filter((a) => a.playState === 'running').length : null),
        docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      };
    });
    report.claims.settings = { deviceOff: await settingsInfo() };
    await shot(page, 'claim-19-settings');
    report.screenshots.push(`${width}x${height}-claim-19-settings.png`);
    await page.locator('#settings-calm').scrollIntoViewIfNeeded();
    await sleep(250);
    await shot(page, 'claim-20-settings-calm');
    report.screenshots.push(`${width}x${height}-claim-20-settings-calm.png`);

    // Toggle Calm Play on and confirm the save/SPARKS/Collection stay unchanged.
    const saveBefore = await getSaveStats(page);
    await page.locator('label[for="set-calm-play"]').click();
    await sleep(400);
    const saveAfter = await getSaveStats(page);
    report.claims.settings.calmToggle = { before: saveBefore, after: saveAfter, delta: { sparks: saveAfter.sparks - saveBefore.sparks, ownedCount: saveAfter.ownedCount - saveBefore.ownedCount, ownedHashSame: saveAfter.ownedHash === saveBefore.ownedHash, calmPlay: saveAfter.calmPlay }, appCalm: await page.evaluate(() => document.getElementById('app')?.dataset.calm) };
    await page.locator('label[for="set-calm-play"]').click();
    await sleep(250);

    // Device Reduce Motion ON: reload, then read Settings again.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitMenu(page);
    await sleep(350);
    await page.locator('#btn-settings').click();
    await page.waitForSelector('#screen-settings.show', { state: 'visible', timeout: 8000 });
    await sleep(450);
    report.claims.settings.deviceOn = await settingsInfo();
    await page.locator('#settings-calm').scrollIntoViewIfNeeded();
    await sleep(250);
    await shot(page, 'claim-21-settings-reduce-device');
    report.screenshots.push(`${width}x${height}-claim-21-settings-reduce-device.png`);
    await page.locator('#btn-settings-close').click();
    await waitMenu(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }

  // Menu doc width after all checks.
  report.menuDoc = await docInfo(page);
} catch (e) {
  report.fatal = String(e) + '\n' + (e.stack || '');
  console.log('FATAL', report.fatal);
} finally {
  report.finishedAt = new Date().toISOString();
  const out = path.join(OUT_DIR, `claims-${width}x${height}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log('CLAIMS', width + 'x' + height, JSON.stringify({
    boot: report.seededBoot,
    firstScreen: report.fresh?.firstScreen?.button, afterStart: report.fresh?.afterStart?.calmTourOpen,
    guideCard3: report.fresh?.guideCard3, afterGuide: report.fresh?.afterGuidePrimary, taps: report.fresh?.tapsToCampaign?.length,
    twoTaps: report.claims?.campaignTwoTaps, cardRoute: report.claims?.campaignCardRoute?.intro,
    collection: report.claims?.collection?.screen && { count: report.claims.collection.screen.count, cards: report.claims.collection.screen.cards, inBar: report.claims.collection.button?.inBottomBar },
    crates: report.claims?.crates && { noSecretCrate: report.claims.crates.noSecretCrate, sheet: { btnInside: report.claims.crates.sheet?.oddsBtn?.insideSheet, btnInViewport: report.claims.crates.sheet?.oddsBtn?.inViewport, sh: report.claims.crates.sheet?.sheet?.sh, ch: report.claims.crates.sheet?.sheet?.ch, panelH: report.claims.crates.sheet?.oddsPanel?.h, rows: report.claims.crates.sheet?.oddsPanel?.rows, secret: report.claims.crates.sheet?.oddsPanel?.secretText }, oddsView: report.claims.crates.oddsView && { secretRow: report.claims.crates.oddsView.secretRowText, has0: report.claims.crates.oddsView.secretRowHas0, note: report.claims.crates.oddsView.noSecretNote, balanceUnchanged: report.claims.crates.oddsView.balanceUnchanged } },
    boardMenu: report.claims?.board?.nameMenu && { report: report.claims.board.nameMenu.report?.visible, block: report.claims.board.nameMenu.block?.visible, afterBlock: report.claims.board.afterBlock?.rows },
    duel: report.claims?.duel && { typed: report.claims.duel.typed, created: { code: report.claims.duel.created?.code, label: report.claims.duel.created?.label, copy: report.claims.duel.created?.copy?.text } },
    settings: report.claims?.settings && { off: { calmPlay: report.claims.settings.deviceOff?.calmPlay, rmControls: report.claims.settings.deviceOff?.reduceMotionControls, rmText: report.claims.settings.deviceOff?.reduceMotionTextVisible, rmNote: report.claims.settings.deviceOff?.rmNote }, on: { appRM: report.claims.settings.deviceOn?.appReduceMotion, rmNote: report.claims.settings.deviceOn?.rmNote } },
    installBanner: report.cssFixes?.installBanner && { visible: report.cssFixes.installBanner.bannerVisible, add: report.cssFixes.installBanner.add?.h, later: report.cssFixes.installBanner.later?.h },
    errors: report.errors.length, failed: report.failed.length, bad: report.bad.length,
    fatal: report.fatal || null,
  }));
  console.log('OUT', out);
  if (report.errors.length) console.log('ERRORS', JSON.stringify(report.errors.slice(0, 10)));
  if (report.failed.length) console.log('FAILED', JSON.stringify(report.failed.slice(0, 10)));
  if (report.bad.length) console.log('BAD', JSON.stringify(report.bad.slice(0, 10)));
  await browser.close().catch(() => {});
}
