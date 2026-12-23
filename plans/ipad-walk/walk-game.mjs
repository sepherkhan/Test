import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const width = Number(process.env.W || 1024), height = Number(process.env.H || 768);
const tag = process.env.OUT_TAG || '';
const shotDir = path.resolve('plans/ipad-walk/screenshots', tag || '.');
fs.mkdirSync(shotDir, { recursive: true });
const shot = (name) => path.join(shotDir, `${width}x${height}-${name}.png`);
const report = { size: `${width}x${height}`, tag: tag || 'final', steps: {}, audits: {}, errors: [], failed: [], bad: [], consoleWarnings: [] };
const log = (...a) => console.log(...a);
const now = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: now, owned: ['ship-starhopper', 'ship-neon'], skin: 'ship-starhopper', skinAt: now,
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
  localStorage.removeItem('neonDodge.leaderboard'); localStorage.removeItem('neonDodge.blockedNames'); localStorage.removeItem('nd.lvScroll');
} catch(e){} })();`;
const ROWS = [
  { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: now - 1000 },
  { rank: 2, name: 'MAXIMILIAN_ALEXANDRIA_99_THE_THIRD_THE_SECOND', score: 2834, mode: 'infinite', when: now - 2000 },
  { rank: 3, name: 'LiveQA616', score: 175, mode: 'infinite', when: now - 3000 },
  { rank: 4, name: '超级无敌霹雳雷霆闪电小笼包', score: 52, mode: 'infinite', when: now - 4000 },
  { rank: 5, name: 'REVPROOF', score: 52, mode: 'infinite', when: now - 5000 },
  { rank: 6, name: 'DepthProbe', score: 42, mode: 'campaign', when: now - 6000 },
];

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await ctx.addInitScript(initSeed);
await ctx.route('**/api/**', async (route) => {
  const req = route.request(); const u = new URL(req.url());
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (u.pathname === '/api/scores' && req.method() === 'GET') return json(200, { ok: true, rank: 3, best: 9000, rows: ROWS, total: ROWS.length });
  return json(200, { ok: true, rows: [], total: 0, searching: false, match: null, room: null, serverTime: Date.now() });
});
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = []; const failed = []; const bad = []; const warns = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); if (m.type() === 'warning') warns.push(m.text()); });
page.on('requestfailed', (r) => failed.push({ url: r.url(), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) bad.push({ status: r.status(), url: r.url() }); });
const wait = (ms) => page.waitForTimeout(ms);

const getSave = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('neonDodge.save') || '{}');
  const owned = Array.isArray(s.owned) ? s.owned.slice().sort() : [];
  let h = 2166136261;
  for (const id of owned) { for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } }
  return { sparks: s.sparks, best: s.best, ownedCount: owned.length, ownedHash: h, calmPlay: s.calmPlay, reduceMotion: s.reduceMotion, skin: s.skin };
});
const saveStats = async (key) => { report.steps[key] = await getSave(); return report.steps[key]; };
const waitMenu = async () => { await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 }); await wait(350); };

const audit = async (key, rootSel) => {
  const data = await page.evaluate(({ rootSel }) => {
    const root = rootSel ? document.querySelector(rootSel) : document.body;
    if (!root) return { error: 'missing ' + rootSel };
    const vw = innerWidth, vh = innerHeight;
    const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01 && r.width > 0.5 && r.height > 0.5; };
    const desc = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase()) + (el.getAttribute('aria-label') ? '[' + el.getAttribute('aria-label') + ']' : '') + ' "' + (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 42) + '"';
    const rr = root.getBoundingClientRect();
    const rootRect = { left: +rr.left.toFixed(1), top: +rr.top.toFixed(1), right: +rr.right.toFixed(1), bottom: +rr.bottom.toFixed(1), width: +rr.width.toFixed(1), height: +rr.height.toFixed(1) };
    const allButtons = [...root.querySelectorAll('button, a.btn, [role="button"]')].filter(vis).map((el) => {
      const r = el.getBoundingClientRect();
      return { name: desc(el), id: el.id || null, x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), insideViewport: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5 };
    });
    const smallTargets = allButtons.filter((b) => b.w < 43.9 || b.h < 43.9).map((b) => ({ name: b.name, w: b.w, h: b.h }));
    const overlaps = [];
    for (let i = 0; i < allButtons.length; i++) for (let j = i + 1; j < allButtons.length; j++) {
      const a = allButtons[i], b = allButtons[j];
      const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1 && ox * oy > 4) overlaps.push([a.name, b.name, +ox.toFixed(1), +oy.toFixed(1)]);
    }
    const cutText = []; const offViewport = [];
    for (const el of root.querySelectorAll('*')) {
      if (!vis(el)) continue;
      const cs = getComputedStyle(el);
      const direct = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.replace(/\s+/g, ' ').trim()).join(' ');
      if (!direct) continue;
      const range = document.createRange(); range.selectNodeContents(el); const tr = range.getBoundingClientRect();
      if (tr.left < -0.5 || tr.right > vw + 0.5) offViewport.push({ name: desc(el), text: direct.slice(0, 32), left: +tr.left.toFixed(1), right: +tr.right.toFixed(1) });
      if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) cutText.push({ name: desc(el), why: 'overflowX', sw: el.scrollWidth, cw: el.clientWidth, text: direct.slice(0, 32) });
      if ((cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 1) cutText.push({ name: desc(el), why: 'overflowY', sh: el.scrollHeight, ch: el.clientHeight, text: direct.slice(0, 32) });
    }
    return { label: rootSel || 'body', rootRect, inner: [vw, vh], docSW: document.documentElement.scrollWidth, docSH: document.documentElement.scrollHeight, bodySW: document.body.scrollWidth, horizontalScroll: document.documentElement.scrollWidth > vw + 1, buttonCount: allButtons.length, smallTargets, overlaps: overlaps.slice(0, 20), cutText: cutText.slice(0, 25), offViewport: offViewport.slice(0, 25) };
  }, { rootSel });
  report.audits[key] = data;
  log('AUDIT', key, JSON.stringify({ docSW: data.docSW, inner: data.inner, horizontal: data.horizontalScroll, btns: data.buttonCount, small: data.smallTargets?.length, overlaps: data.overlaps?.length, cut: data.cutText?.length, off: data.offViewport?.length }));
  return data;
};

const analyzeFrames = async (frames) => {
  const urls = frames.map((b) => 'data:image/png;base64,' + b.toString('base64'));
  return page.evaluate(async (urls) => {
    const out = [];
    for (const url of urls) {
      const blob = await (await fetch(url)).blob();
      const img = await createImageBitmap(blob);
      const w = 160, h = Math.max(1, Math.round(w * img.height / img.width));
      const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data; const n = w * h;
      let sum = 0, max = 0, black = 0, purple = 0, sr = 0, sg = 0, sb = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        sum += lum; sr += r; sg += gg; sb += b;
        if (lum > max) max = lum;
        if (lum < 8) black++;
        if (r > 60 && b > 90 && b > gg * 1.35 && r > gg * 1.2) purple++;
      }
      out.push({ mean: +(sum / n).toFixed(2), max: +max.toFixed(1), blackFrac: +(black / n).toFixed(4), purpleFrac: +(purple / n).toFixed(4), meanRGB: [+(sr / n).toFixed(1), +(sg / n).toFixed(1), +(sb / n).toFixed(1)] });
    }
    return out;
  }, urls);
};

async function captureReveal(modeKey, shots) {
  await page.locator('#btn-loot-open-one').click();
  await page.waitForFunction(() => !document.getElementById('loot-view-spin')?.hidden || !document.getElementById('loot-view-reveal')?.hidden, { timeout: 8000 });
  const started = Date.now();
  const frames = []; const times = []; let revealAt = null; let doneAt = null; let first = null; let mid = null; let last = null;
  for (let guard = 0; guard < 80; guard++) {
    const st = await page.evaluate(() => ({
      spin: !document.getElementById('loot-view-spin')?.hidden,
      reveal: !document.getElementById('loot-view-reveal')?.hidden,
      actions: !document.getElementById('loot-reveal-actions')?.hidden,
      stage: document.getElementById('loot-view-reveal')?.dataset.secretStage || null,
    }));
    if (st.reveal) {
      if (revealAt === null) revealAt = Date.now();
      const buf = await page.screenshot();
      frames.push(buf); times.push(Date.now() - revealAt);
      if (!first) first = buf;
      last = buf;
      if (st.actions) { doneAt = Date.now(); break; }
    }
    await page.waitForTimeout(140);
  }
  if (frames.length > 2) mid = frames[Math.floor(frames.length / 2)];
  if (first) await fs.promises.writeFile(shot(shots.early), first);
  if (mid) await fs.promises.writeFile(shot(shots.mid), mid);
  if (last) await fs.promises.writeFile(shot(shots.done), last);
  await wait(120);
  const stats = await analyzeFrames(frames);
  const meanDeltas = stats.slice(1).map((s, i) => +(s.mean - stats[i].mean).toFixed(2));
  const revealInfo = await page.evaluate(() => {
    const v = document.getElementById('loot-view-reveal');
    const card = document.getElementById('loot-reveal-card');
    const actions = document.getElementById('loot-reveal-actions');
    const cr = card.getBoundingClientRect(); const ar = actions.getBoundingClientRect();
    const btns = [...actions.querySelectorAll('.btn')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, text: (b.innerText || '').replace(/\s+/g, ' ').trim(), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; });
    const cs = getComputedStyle(card);
    return {
      stage: v.dataset.secretStage, tier: document.getElementById('loot-reveal-tier').textContent, name: document.getElementById('loot-reveal-name').textContent,
      note: document.getElementById('loot-reveal-note').textContent, card: { x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1), bottom: +cr.bottom.toFixed(1) },
      actions: { x: +ar.x.toFixed(1), y: +ar.y.toFixed(1), w: +ar.width.toFixed(1), h: +ar.height.toFixed(1), right: +ar.right.toFixed(1), bottom: +ar.bottom.toFixed(1) }, btns,
      cardBg: cs.backgroundImage, cardBorder: cs.borderColor, cardAnim: cs.animationName, appCalm: document.getElementById('app').dataset.calm, appSofter: document.getElementById('app').dataset.softer, appReduce: document.getElementById('app').dataset.reduceMotion,
      screenClass: document.getElementById('screen-loot').className,
    };
  });
  const out = { mode: modeKey, revealDurationMs: doneAt && revealAt ? doneAt - revealAt : null, totalFromClickMs: doneAt ? doneAt - started : null, frameCount: frames.length, frameTimesMs: times, meanDeltas, stats, revealInfo };
  report.steps['reveal_' + modeKey] = out;
  log('REVEAL', modeKey, JSON.stringify({ duration: out.revealDurationMs, total: out.totalFromClickMs, frames: frames.length, minMean: Math.min(...stats.map((s) => s.mean)).toFixed(2), maxMean: Math.max(...stats.map((s) => s.mean)).toFixed(2), maxDelta: Math.max(...meanDeltas.map(Math.abs)).toFixed(2), maxPurple: Math.max(...stats.map((s) => s.purpleFrac)).toFixed(4), maxBlack: Math.max(...stats.map((s) => s.blackFrac)).toFixed(4), actionsW: revealInfo.actions.w, actionsRight: revealInfo.actions.right, lastBtn: revealInfo.btns[revealInfo.btns.length - 1] }));
  return out;
}

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await waitMenu();
  await wait(500);
  const boot = await page.evaluate(() => ({
    state: document.getElementById('app')?.dataset.state, orientation: screen.orientation?.type || null, inner: [innerWidth, innerHeight],
    viewportMeta: document.querySelector('meta[name="viewport"]')?.content, themeColor: document.querySelector('meta[name="theme-color"]')?.content,
    appleStatus: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content,
    devToolsMeta: document.querySelector('meta[name="neon-build-dev-tools"]')?.content, hasDevPanel: !!document.getElementById('dev-panel'),
    safeProbe: (() => { const el = document.getElementById('safe-probe'); if (!el) return null; const c = getComputedStyle(el); return { top: c.paddingTop, right: c.paddingRight, bottom: c.paddingBottom, left: c.paddingLeft }; })(),
    cssVars: ['--safe-top', '--safe-right', '--safe-bottom', '--safe-left'].reduce((o, k) => { o[k] = getComputedStyle(document.documentElement).getPropertyValue(k).trim(); return o; }, {}),
    screenPadding: (() => { const c = getComputedStyle(document.getElementById('screen-menu')); return { top: c.paddingTop, right: c.paddingRight, bottom: c.paddingBottom, left: c.paddingLeft }; })(),
    menuScroll: (() => { const el = document.querySelector('#screen-menu .menu'); return { sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth, scrollTop: el.scrollTop }; })(),
    bottomBarCount: document.querySelectorAll('#screen-menu .menu-bottom > button').length,
    bottomBarIds: [...document.querySelectorAll('#screen-menu .menu-bottom > button')].map((b) => b.id),
    runningAnimations: document.getAnimations().filter((a) => a.playState === 'running').length,
    onboarding: (() => { const el = document.getElementById('onboarding'); return el ? { hidden: el.hidden, visible: getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' } : null; })(),
  }));
  report.steps.boot = boot;
  log('BOOT', JSON.stringify(boot));
  await audit('menu', '#screen-menu');
  await page.screenshot({ path: shot('menu-top') });
  await page.evaluate(() => { const el = document.querySelector('#screen-menu .menu'); el.scrollTop = el.scrollHeight; });
  await wait(250);
  const menuBottom = await page.evaluate(() => {
    const bar = document.querySelector('#screen-menu .menu-bottom'); const rb = bar.getBoundingClientRect();
    const btns = [...bar.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, text: (b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 24), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1), inViewport: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5 }; });
    const el = document.querySelector('#screen-menu .menu');
    return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, bar: { top: +rb.top.toFixed(1), bottom: +rb.bottom.toFixed(1), height: +rb.height.toFixed(1) }, count: btns.length, btns, allInViewport: btns.every((b) => b.inViewport) };
  });
  report.steps.menuBottom = menuBottom;
  log('MENU BOTTOM', JSON.stringify({ count: menuBottom.count, allInViewport: menuBottom.allInViewport, bar: menuBottom.bar, scroll: [menuBottom.scrollTop, menuBottom.scrollHeight, menuBottom.clientHeight], minH: Math.min(...menuBottom.btns.map((b) => b.h)), minW: Math.min(...menuBottom.btns.map((b) => b.w)) }));
  await page.screenshot({ path: shot('menu-bottom') });
  await saveStats('save_initial');

  // Settings + DEV panel + cheats
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'));
  await wait(450);
  await page.screenshot({ path: shot('settings') });
  await audit('settings', '#screen-settings');
  for (let i = 0; i < 7; i++) await page.locator('#set-version-row').click();
  await page.waitForFunction(() => !document.getElementById('dev-panel')?.hidden, { timeout: 6000 });
  await wait(250);
  await page.screenshot({ path: shot('dev-panel') });
  await audit('dev_panel', '#dev-panel');
  const cheatMsgs = {};
  for (const code of ['SPARKS50000', 'ALLSKINS', 'UNLOCKALL', 'STARS25']) {
    await page.locator('#dev-cheat-input').fill(code);
    await page.locator('#btn-dev-apply').click();
    await wait(180);
    cheatMsgs[code] = (await page.locator('#dev-cheat-msg').textContent()).trim();
  }
  report.steps.cheats = cheatMsgs;
  log('CHEATS', JSON.stringify(cheatMsgs));
  await saveStats('save_after_cheats');
  log('SAVE AFTER CHEATS', JSON.stringify(report.steps.save_after_cheats));
  await page.locator('#btn-dev-close').click();
  await page.locator('#btn-settings-close').click();
  await waitMenu();

  // Shop / crate sheet / crate open / reveal
  await page.locator('#btn-shop').click();
  await page.waitForFunction(() => document.getElementById('screen-loot')?.classList.contains('show'));
  await wait(550);
  await page.screenshot({ path: shot('shop') });
  await audit('shop', '#screen-loot');
  const shopInfo = await page.evaluate(() => {
    const grid = document.getElementById('shop-grid-scroll');
    return { tiles: document.querySelectorAll('.shop-tile').length, balance: document.getElementById('loot-balance')?.textContent, grid: { sh: grid.scrollHeight, ch: grid.clientHeight, sw: grid.scrollWidth, cw: grid.clientWidth }, viewport: [innerWidth, innerHeight] };
  });
  report.steps.shop = shopInfo;
  await page.locator('.shop-tile').first().click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden);
  await wait(350);
  await page.screenshot({ path: shot('crate-sheet') });
  await audit('crate_sheet', '#shop-sheet');
  const sheetInfo = await page.evaluate(() => {
    const sh = document.getElementById('shop-sheet'); const sr = sh.getBoundingClientRect();
    const ob = document.getElementById('btn-loot-odds-sheet'); const or = ob.getBoundingClientRect();
    const od = document.getElementById('shop-odds-panel'); const odr = od.getBoundingClientRect();
    const odBody = document.getElementById('shop-odds-body');
    const rows = [...od.querySelectorAll('.shop-odds-row')].map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim());
    return {
      title: document.getElementById('shop-sheet-title')?.textContent, sheet: { x: +sr.x.toFixed(1), y: +sr.y.toFixed(1), w: +sr.width.toFixed(1), h: +sr.height.toFixed(1), bottom: +sr.bottom.toFixed(1), sh: sh.scrollHeight, ch: sh.clientHeight, sw: sh.scrollWidth, cw: sh.clientWidth, overflowY: getComputedStyle(sh).overflowY },
      oddsBtn: { x: +or.x.toFixed(1), y: +or.y.toFixed(1), w: +or.width.toFixed(1), h: +or.height.toFixed(1), bottom: +or.bottom.toFixed(1), insideSheet: or.bottom <= sr.bottom + 0.5 && or.top >= sr.top - 0.5, text: ob.textContent.trim() },
      oddsPanel: { x: +odr.x.toFixed(1), y: +odr.y.toFixed(1), w: +odr.width.toFixed(1), h: +odr.height.toFixed(1), bottom: +odr.bottom.toFixed(1), sh: od.scrollHeight, ch: od.clientHeight, sw: od.scrollWidth, cw: od.clientWidth, title: od.querySelector('.shop-odds__title')?.textContent, rows, secret: document.getElementById('shop-odds-secret')?.innerText.replace(/\s+/g, ' ').trim(), bodyH: odBody.getBoundingClientRect().height },
    };
  });
  report.steps.crateSheet = sheetInfo;
  log('CRATE SHEET', JSON.stringify(sheetInfo));
  await page.evaluate(() => { document.getElementById('shop-sheet').scrollTop = document.getElementById('shop-sheet').scrollHeight; });
  await wait(250);
  await page.screenshot({ path: shot('crate-sheet-scrolled') });
  const sheetScrolled = await page.evaluate(() => { const sh = document.getElementById('shop-sheet'); const sr = sh.getBoundingClientRect(); const r = document.getElementById('btn-loot-odds-sheet').getBoundingClientRect(); return { scrollTop: sh.scrollTop, maxScroll: sh.scrollHeight - sh.clientHeight, oddsBtnInside: r.bottom <= sr.bottom + 0.5 && r.top >= sr.top - 0.5, oddsBtn: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1) }, sheetBottom: +sr.bottom.toFixed(1) }; });
  report.steps.crateSheetScrolled = sheetScrolled;
  log('CRATE SHEET SCROLLED', JSON.stringify(sheetScrolled));
  await page.evaluate(() => { document.getElementById('shop-sheet').scrollTop = 0; });
  await wait(200);
  await captureReveal('normal', { early: 'reveal-early', mid: 'reveal-mid', done: 'reveal-done' });
  await audit('reveal', '#loot-view-reveal');
  await wait(150);
  await page.screenshot({ path: shot('reveal-done') });
  await saveStats('save_after_crate');
  await page.locator('#btn-loot-reveal-done').click();
  await wait(350);
  await page.locator('#btn-loot-close').click();
  await waitMenu();

  // Collection
  await page.locator('#btn-collection').click();
  await page.waitForFunction(() => document.getElementById('screen-collection')?.classList.contains('show'));
  await wait(500);
  await page.screenshot({ path: shot('collection') });
  await audit('collection', '#screen-collection');
  const colInfo = await page.evaluate(() => {
    const card = document.querySelector('#screen-collection .col-card'); const r = card.getBoundingClientRect();
    const grid = document.querySelector('.col-grid');
    return { title: document.getElementById('collection-title')?.textContent, count: document.getElementById('collection-count')?.textContent, showing: document.getElementById('collection-showing')?.textContent, cards: document.querySelectorAll('#collection-grid > *').length, card: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1) }, grid: grid ? { sh: grid.scrollHeight, ch: grid.clientHeight, sw: grid.scrollWidth, cw: grid.clientWidth } : null };
  });
  report.steps.collection = colInfo;
  log('COLLECTION', JSON.stringify(colInfo));
  await page.locator('#btn-collection-back').click();
  await waitMenu();

  // Levels
  await page.locator('#btn-levels').click();
  await page.waitForFunction(() => document.getElementById('screen-levels')?.classList.contains('show'));
  await wait(450);
  await page.evaluate(() => { document.querySelector('.levels-scroll').scrollTop = 0; });
  await wait(250);
  await page.screenshot({ path: shot('levels') });
  await audit('levels', '#screen-levels');
  const levelsInfo = await page.evaluate(() => { const sc = document.querySelector('.levels-scroll'); const h = document.querySelector('.levels-head'); const hr = h.getBoundingClientRect(); const sr = sc.getBoundingClientRect(); return { tiles: document.querySelectorAll('.level-tile').length, tile15: !!document.querySelector('.level-tile[data-level="15"]'), tile40: !!document.querySelector('.level-tile[data-level="40"]'), scroll: { sh: sc.scrollHeight, ch: sc.clientHeight, sw: sc.scrollWidth, cw: sc.clientWidth, top: sc.scrollTop }, head: { top: +hr.top.toFixed(1), bottom: +hr.bottom.toFixed(1) }, scrollRect: { top: +sr.top.toFixed(1), bottom: +sr.bottom.toFixed(1) } }; });
  report.steps.levels = levelsInfo;
  log('LEVELS', JSON.stringify(levelsInfo));
  // boss level 15
  await page.locator('.level-tile[data-level="15"]').click();
  await page.waitForFunction(() => document.getElementById('screen-intro')?.classList.contains('show'));
  await wait(400);
  await page.screenshot({ path: shot('boss-intro') });
  await audit('boss_intro', '#screen-intro');
  const bossIntro = await page.evaluate(() => ({ eyebrow: document.getElementById('intro-eyebrow')?.textContent, title: document.getElementById('intro-title')?.textContent, bossHidden: document.getElementById('intro-boss')?.hidden, bossText: (document.getElementById('intro-boss')?.innerText || '').replace(/\s+/g, ' ').trim(), goal: document.getElementById('intro-goal')?.textContent }));
  report.steps.bossIntro = bossIntro;
  log('BOSS INTRO', JSON.stringify(bossIntro));
  await page.locator('#btn-intro-play').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing');
  await wait(900);
  await page.screenshot({ path: shot('boss-play') });
  const bossPlay = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, campaignHudHidden: document.getElementById('campaign-hud')?.hidden, bossHudHidden: document.getElementById('boss-hud')?.hidden, campaignLabel: document.getElementById('campaign-level-label')?.textContent, bossName: document.getElementById('boss-name')?.textContent, bossPhase: document.getElementById('boss-phase')?.textContent, levelChip: document.getElementById('level-chip')?.innerText.replace(/\s+/g, ' ').trim() }));
  report.steps.bossPlay = bossPlay;
  log('BOSS PLAY', JSON.stringify(bossPlay));
  await audit('boss_play_visible', '.hud');
  await page.locator('#btn-pause').click();
  await page.waitForFunction(() => document.getElementById('screen-pause')?.classList.contains('show'));
  await wait(350);
  await page.screenshot({ path: shot('pause') });
  await audit('pause', '#screen-pause');
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await waitMenu();
  // level 40
  await page.locator('#btn-levels').click();
  await page.waitForFunction(() => document.getElementById('screen-levels')?.classList.contains('show'));
  await wait(350);
  await page.locator('.level-tile[data-level="40"]').click();
  await page.waitForFunction(() => document.getElementById('screen-intro')?.classList.contains('show'));
  await wait(350);
  await page.screenshot({ path: shot('level40-intro') });
  await audit('level40_intro', '#screen-intro');
  const lv40Intro = await page.evaluate(() => ({ eyebrow: document.getElementById('intro-eyebrow')?.textContent, title: document.getElementById('intro-title')?.textContent, goal: document.getElementById('intro-goal')?.textContent, bossHidden: document.getElementById('intro-boss')?.hidden }));
  report.steps.level40Intro = lv40Intro;
  log('LEVEL40 INTRO', JSON.stringify(lv40Intro));
  await page.locator('#btn-intro-play').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing');
  await wait(900);
  await page.screenshot({ path: shot('level40-play') });
  const lv40Play = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, bossHudHidden: document.getElementById('boss-hud')?.hidden, campaignLabel: document.getElementById('campaign-level-label')?.textContent }));
  report.steps.level40Play = lv40Play;
  log('LEVEL40 PLAY', JSON.stringify(lv40Play));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await waitMenu();

  // Duel lobby
  await page.locator('#btn-duel').click();
  await page.waitForFunction(() => document.getElementById('screen-duel')?.classList.contains('show'));
  await wait(500);
  await page.screenshot({ path: shot('duel') });
  await audit('duel', '#screen-duel');
  const duelInfo = await page.evaluate(() => {
    const sc = document.getElementById('screen-duel'); const lobby = sc.querySelector('.duel-lobby__content'); const r = lobby?.getBoundingClientRect();
    return { state: document.getElementById('app')?.dataset.state, screen: sc.className, lobby: r ? { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1) } : null, buttons: [...sc.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => ({ id: b.id, text: (b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30), h: +b.getBoundingClientRect().height.toFixed(1) })).slice(0, 12) };
  });
  report.steps.duel = duelInfo;
  log('DUEL', JSON.stringify(duelInfo));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await waitMenu();

  // Leaderboard (mocked API)
  await page.locator('#btn-board').click();
  await page.waitForFunction(() => document.getElementById('screen-board')?.classList.contains('show'));
  await wait(800);
  await page.screenshot({ path: shot('board') });
  await audit('board', '#screen-board');
  const boardInfo = await page.evaluate(() => {
    const card = document.querySelector('#screen-board .card'); const r = card?.getBoundingClientRect();
    return { rows: [...document.querySelectorAll('#board-list .board-row')].length, rowTexts: [...document.querySelectorAll('#board-list .board-row')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 110)), title: document.querySelector('.board-title')?.textContent, player: document.getElementById('board-player')?.textContent, card: r ? { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1) } : null, tabs: [...document.querySelectorAll('.board-tab')].map((t) => ({ text: t.innerText.trim(), h: +t.getBoundingClientRect().height.toFixed(1) })) };
  });
  report.steps.board = boardInfo;
  log('BOARD', JSON.stringify(boardInfo));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await waitMenu();
  await saveStats('save_after_main');

  // Calm Play check
  await saveStats('save_before_calm');
  const animBeforeCalm = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'));
  await wait(400);
  await page.evaluate(() => document.getElementById('set-calm-play').click());
  await wait(450);
  await page.screenshot({ path: shot('settings-calm') });
  const calmState = await page.evaluate(() => ({ checked: document.getElementById('set-calm-play')?.checked, appCalm: document.getElementById('app')?.dataset.calm, appSofter: document.getElementById('app')?.dataset.softer, appStillBg: document.getElementById('app')?.dataset.stillBg, appSteady: document.getElementById('app')?.dataset.steady, saveCalm: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').calmPlay }));
  report.steps.calmState = calmState;
  log('CALM STATE', JSON.stringify(calmState));
  await audit('settings_calm', '#screen-settings');
  await saveStats('save_after_calm_toggle');
  await page.locator('#btn-settings-close').click();
  await waitMenu();
  const animAfterCalm = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  report.steps.animations = { animBeforeCalm, animAfterCalm };
  log('ANIMATIONS', JSON.stringify(report.steps.animations));
  await page.screenshot({ path: shot('menu-calm') });
  await page.locator('#btn-shop').click();
  await page.waitForFunction(() => document.getElementById('screen-loot')?.classList.contains('show'));
  await wait(450);
  await page.locator('.shop-tile').first().click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden);
  await wait(300);
  await captureReveal('calm', { early: 'calm-reveal-early', mid: 'calm-reveal-mid', done: 'calm-reveal-done' });
  await audit('calm_reveal', '#loot-view-reveal');
  await saveStats('save_after_calm_crate');
  await page.locator('#btn-loot-reveal-done').click();
  await wait(350);
  await page.locator('#btn-loot-close').click();
  await waitMenu();
  // turn Calm off
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'));
  await wait(350);
  await page.evaluate(() => document.getElementById('set-calm-play').click());
  await wait(350);
  const calmOff = await page.evaluate(() => ({ checked: document.getElementById('set-calm-play')?.checked, appCalm: document.getElementById('app')?.dataset.calm, saveCalm: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').calmPlay }));
  report.steps.calmOff = calmOff;
  log('CALM OFF', JSON.stringify(calmOff));
  await page.locator('#btn-settings-close').click();
  await waitMenu();
  await saveStats('save_after_calm_off');

  // Reduce Motion (OS media preference)
  await saveStats('save_before_reduce');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await waitMenu();
  await wait(400);
  await saveStats('save_after_reduce_reload');
  const reduceState = await page.evaluate(() => ({ appReduce: document.getElementById('app')?.dataset.reduceMotion, media: matchMedia('(prefers-reduced-motion: reduce)').matches, runningAnimations: document.getAnimations().filter((a) => a.playState === 'running').length }));
  report.steps.reduceState = reduceState;
  log('REDUCE STATE', JSON.stringify(reduceState));
  await page.screenshot({ path: shot('menu-reduce-motion') });
  await audit('menu_reduce_motion', '#screen-menu');
  await page.locator('#btn-shop').click();
  await page.waitForFunction(() => document.getElementById('screen-loot')?.classList.contains('show'));
  await wait(450);
  await page.locator('.shop-tile').first().click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden);
  await wait(300);
  await captureReveal('reduce', { early: 'reduce-reveal-early', mid: 'reduce-reveal-mid', done: 'reduce-reveal-done' });
  await audit('reduce_reveal', '#loot-view-reveal');
  await saveStats('save_after_reduce_crate');
  await page.locator('#btn-loot-reveal-done').click();
  await wait(350);
  await page.locator('#btn-loot-close').click();
  await waitMenu();
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Fresh first-load context (no save) for load proof at this size
  const freshCtx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const freshPage = await freshCtx.newPage();
  const freshErrors = [];
  freshPage.on('pageerror', (e) => freshErrors.push(String(e)));
  freshPage.on('console', (m) => { if (m.type() === 'error') freshErrors.push(m.text()); });
  await freshPage.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await freshPage.waitForFunction(() => ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state), { timeout: 15000 });
  await freshPage.waitForTimeout(600);
  await freshPage.screenshot({ path: shot('first-load') });
  const freshLaunch = await freshPage.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, launchVisible: (() => { const el = document.getElementById('screen-launch'); if (!el) return false; const c = getComputedStyle(el); return c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01; })(), launchText: (document.getElementById('screen-launch')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140), docSW: document.documentElement.scrollWidth, iw: innerWidth }));
  let launchClicked = false;
  if (freshLaunch.state === 'launch') {
    await freshPage.locator('#btn-launch-start').click();
    launchClicked = true;
    await freshPage.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 12000 });
    await freshPage.waitForTimeout(700);
    await freshPage.screenshot({ path: shot('first-load-menu') });
  }
  const freshInfo = await freshPage.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, onboardingVisible: (() => { const el = document.getElementById('onboarding'); if (!el) return false; const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01; })(), onboardingText: (document.getElementById('onboarding')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120), docSW: document.documentElement.scrollWidth, iw: innerWidth, devToolsMeta: document.querySelector('meta[name="neon-build-dev-tools"]')?.content, errors: [] }));
  freshInfo.launch = freshLaunch;
  freshInfo.launchClicked = launchClicked;
  freshInfo.errors = freshErrors;
  report.steps.freshLoad = freshInfo;
  log('FRESH LOAD', JSON.stringify(freshInfo));
  await freshCtx.close();

} catch (e) {
  report.fatal = String(e) + '\n' + (e.stack || '');
  log('FATAL', report.fatal);
} finally {
  report.errors = errors; report.failed = failed; report.bad = bad; report.consoleWarnings = warns.slice(0, 20);
  log('ERRORS', JSON.stringify(errors));
  log('FAILED', JSON.stringify(failed));
  log('BAD', JSON.stringify(bad));
  const outFile = path.resolve('plans/ipad-walk', `${tag ? tag + '-' : ''}game-audit-${width}x${height}.json`);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  log('WROTE', outFile);
  await browser.close();
}
