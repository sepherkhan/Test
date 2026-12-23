/**
 * CSS-fix confirmation walk on the DEV-tools build.
 * Re-checks the 5 fixes from plans/ipad-walk-2026-12-21.md at tablet and phone sizes
 * and records phone-layout sanity (no horizontal scroll) on each screen visited.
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
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','CssQA');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
  localStorage.removeItem('neonDodge.leaderboard');
} catch(e){} })();`;

const report = { size: `${width}x${height}`, base: BASE, startedAt: new Date().toISOString(), fixes: {}, phone: {}, errors: [], failed: [], bad: [], screenshots: [] };
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await ctx.addInitScript(initSeed);
await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0 }) }));
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => report.errors.push('PAGEERROR ' + String(e)));
page.on('console', (m) => { if (m.type() === 'error') report.errors.push('CONSOLE ' + m.text()); });
page.on('requestfailed', (r) => report.failed.push({ url: r.url(), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) report.bad.push({ status: r.status(), url: r.url() }); });

const doc = () => page.evaluate(() => ({
  docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth, iw: innerWidth, ih: innerHeight,
  horizontalScroll: document.documentElement.scrollWidth > innerWidth + 1,
  metaDevTools: document.querySelector('meta[name="neon-build-dev-tools"]')?.content ?? null,
}));
const menu = async () => { await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 }); await sleep(350); };
const notePhone = async (screen) => { report.phone[screen] = await doc(); };
const leaveRun = async () => {
  await page.keyboard.press('Escape');
  await sleep(400);
  let st = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  if (st === 'paused') {
    await page.locator('#btn-menu-pause').click().catch(() => {});
    await sleep(450);
    if (await page.locator('#pause-confirm').isVisible().catch(() => false)) await page.locator('#btn-pause-confirm-yes').click().catch(() => {});
    await sleep(450);
    st = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  }
  if (st !== 'menu') {
    await page.evaluate(() => { document.getElementById('btn-menu')?.click(); });
    await sleep(350);
    st = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  }
  if (st !== 'menu') { await page.reload({ waitUntil: 'domcontentloaded' }); await menu(); }
};

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await menu();
  report.fixes.seeded = await doc();

  // ---------- FIX 3: HUD Pause and Sound buttons no overlap (live run, before any cheat toasts) ----------
  await page.locator('#btn-home-play').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 9000 });
  await sleep(650);
  const hud = await page.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), left: +b.left.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), right: +b.right.toFixed(1) }; };
    const pause = document.getElementById('btn-pause'); const sound = document.getElementById('btn-sound-hud');
    const p = r(pause), s = r(sound);
    const paint = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, pointerEvents: cs.pointerEvents, hidden: el.hidden }; };
    const overlap = p && s ? Math.max(0, Math.min(p.right, s.right) - Math.max(p.x, s.x)) * Math.max(0, Math.min(p.bottom, s.bottom) - Math.max(p.y, s.y)) : null;
    const hit = (() => { if (!s) return null; const el = document.elementFromPoint(s.x + s.w / 2, s.y + s.h / 2); return el ? { id: el.id || null, cls: String(el.className || '').slice(0, 40), insideSound: !!(sound && (el === sound || sound.contains(el))) } : null; })();
    return {
      appState: document.getElementById('app')?.dataset.state,
      pause: p, sound: s, overlapAreaPx2: overlap ? +overlap.toFixed(1) : 0,
      pauseVisible: !!(pause && p && p.w > 1 && p.h > 1 && getComputedStyle(pause).visibility !== 'hidden'),
      soundVisible: !!(sound && s && s.w > 1 && s.h > 1 && getComputedStyle(sound).visibility !== 'hidden'),
      pausePaint: paint(pause), soundPaint: paint(sound),
      soundPainted: !!(sound && parseFloat(getComputedStyle(sound).opacity) > 0.05 && getComputedStyle(sound).display !== 'none' && getComputedStyle(sound).visibility !== 'hidden' && !sound.hidden),
      pausePaintZ: { pause: getComputedStyle(pause).zIndex, sound: getComputedStyle(sound).zIndex, pauseParent: getComputedStyle(pause.parentElement).zIndex, soundParent: getComputedStyle(sound.parentElement).zIndex },
      insideViewport: !!(p && s && p.x >= 0 && p.right <= innerWidth && p.y >= 0 && p.bottom <= innerHeight && s.x >= 0 && s.right <= innerWidth && s.y >= 0 && s.bottom <= innerHeight),
      hitAtSoundCenter: hit, docSW: document.documentElement.scrollWidth, iw: innerWidth,
    };
  });
  await shot(page, 'css-05-hud-actions');
  report.screenshots.push(`${width}x${height}-css-05-hud-actions.png`);
  await notePhone('hud');
  report.fixes.hudActions = hud;
  await leaveRun();

  // Unlock DEV panel and apply cheats (SPARKS, ALLSKINS, UNLOCKALL, STARS25).
  await page.locator('#btn-settings').click();
  await page.waitForSelector('#screen-settings.show', { state: 'visible', timeout: 8000 });
  for (let i = 0; i < 7; i++) await page.locator('#set-version-row').click();
  await page.waitForFunction(() => !document.getElementById('dev-panel')?.hidden, { timeout: 6000 });
  const cheatMsgs = {};
  for (const code of ['SPARKS50000', 'ALLSKINS', 'UNLOCKALL', 'STARS25']) {
    await page.locator('#dev-cheat-input').fill(code);
    await page.locator('#btn-dev-apply').click();
    await sleep(220);
    cheatMsgs[code] = ((await page.locator('#dev-cheat-msg').textContent()) || '').trim();
  }
  await page.locator('#btn-dev-close').click();
  await page.locator('#btn-settings-close').click();
  await menu();
  report.cheats = cheatMsgs;

  // ---------- FIX 1: crate sheet + Crate odds button inside ----------
  await page.locator('#btn-shop').click();
  await page.waitForSelector('#screen-loot.show', { state: 'visible', timeout: 8000 });
  await sleep(450);
  await page.locator('.shop-tile[data-crate="volcano"]').click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 7000 });
  await sleep(450);
  const sheetMetrics = () => page.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), left: +b.left.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), right: +b.right.toFixed(1) }; };
    const sheet = document.getElementById('shop-sheet');
    const panel = document.getElementById('shop-odds-panel');
    const btn = document.getElementById('btn-loot-odds-sheet');
    const secret = document.getElementById('shop-odds-secret');
    const sb = r(sheet); const bb = r(btn);
    return {
      sheetBox: sb, sheetScroll: sheet ? { sh: sheet.scrollHeight, ch: sheet.clientHeight, sw: sheet.scrollWidth, cw: sheet.clientWidth, scrollTop: sheet.scrollTop, overflowY: getComputedStyle(sheet).overflowY } : null,
      btn: bb, btnText: btn?.innerText?.replace(/\s+/g, ' ').trim(),
      btnInsideSheet: !!(sb && bb && bb.top >= sb.top - 0.5 && bb.bottom <= sb.bottom + 0.5 && bb.left >= sb.left - 0.5 && bb.right <= sb.right + 0.5),
      btnInViewport: !!(bb && bb.top >= 0 && bb.bottom <= innerHeight && bb.left >= 0 && bb.right <= innerWidth),
      oddsPanelH: panel ? +panel.getBoundingClientRect().height.toFixed(1) : null,
      oddsRows: [...document.querySelectorAll('#shop-odds-panel .shop-odds-row')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()),
      secretText: (secret?.innerText || '').replace(/\s+/g, ' ').trim(),
      secretNoSecret: secret?.dataset.noSecret ?? null,
      docSW: document.documentElement.scrollWidth, iw: innerWidth,
    };
  });
  const noSecretBefore = await sheetMetrics();
  await shot(page, 'css-01-no-secret-sheet');
  report.screenshots.push(`${width}x${height}-css-01-no-secret-sheet.png`);
  await page.evaluate(() => { const s = document.getElementById('shop-sheet'); if (s) s.scrollTop = s.scrollHeight; });
  await sleep(250);
  const noSecretScrolled = await sheetMetrics();
  await shot(page, 'css-02-no-secret-sheet-scrolled');
  report.screenshots.push(`${width}x${height}-css-02-no-secret-sheet-scrolled.png`);
  await notePhone('crate-sheet');
  // Secret-crate comparison sheet (Secret row shows 0.1%).
  await page.evaluate(() => { const s = document.getElementById('shop-sheet'); if (s) s.scrollTop = 0; });
  await page.locator('#btn-shop-sheet-close').click();
  await sleep(300);
  await page.locator('.shop-tile[data-crate="spaceship"]').click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 7000 });
  await sleep(450);
  const secretCrateSheet = await sheetMetrics();
  await page.evaluate(() => { const s = document.getElementById('shop-sheet'); if (s) s.scrollTop = s.scrollHeight; });
  await sleep(200);
  await shot(page, 'css-03-secret-crate-sheet');
  report.screenshots.push(`${width}x${height}-css-03-secret-crate-sheet.png`);
  report.fixes.crateSheet = { noSecretBefore, noSecretScrolled, secretCrateSheet };

  // ---------- FIX 2: reveal actions width / centering ----------
  await page.locator('#btn-loot-open-one').click();
  await page.waitForFunction(() => { const v = document.getElementById('loot-view-reveal'); const a = document.getElementById('loot-reveal-actions'); return !!(v && !v.hidden && a && !a.hidden); }, { timeout: 16000 });
  await sleep(300);
  const revealMetrics = await page.evaluate(() => {
    const actions = document.getElementById('loot-reveal-actions');
    const card = document.getElementById('loot-reveal-card');
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), left: +b.left.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), right: +b.right.toFixed(1) }; };
    const ab = r(actions);
    return {
      actionsBox: ab, expectedW: Math.min(innerWidth, 480), centeredOffsetPx: ab ? +Math.abs(ab.x - (innerWidth - ab.w) / 2).toFixed(2) : null,
      insideViewport: !!(ab && ab.x >= -0.5 && ab.right <= innerWidth + 0.5 && ab.bottom <= innerHeight + 0.5),
      docSW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
      buttons: [...actions.querySelectorAll('.btn')].map((b) => { const q = b.getBoundingClientRect(); return { id: b.id, text: (b.innerText || '').replace(/\s+/g, ' ').trim(), w: +q.width.toFixed(1), h: +q.height.toFixed(1) }; }),
      cardBox: r(card),
      runningAnimations: document.getAnimations().filter((a) => a.playState === 'running').length,
    };
  });
  await shot(page, 'css-04-reveal-actions');
  report.screenshots.push(`${width}x${height}-css-04-reveal-actions.png`);
  await notePhone('reveal');
  report.fixes.revealActions = revealMetrics;
  await page.locator('#btn-loot-reveal-done').click();
  await sleep(320);
  await page.locator('#btn-loot-close').click();
  await menu();

  // ---------- FIX 4: practice buttons 128 x 44 on tablet, usable on phone ----------
  await page.locator('#btn-levels').click();
  await page.waitForFunction(() => document.getElementById('screen-levels')?.classList.contains('show'), { timeout: 8000 });
  await sleep(400);
  await page.evaluate(() => document.querySelector('.level-tile[data-level="15"]')?.scrollIntoView({ block: 'center' }));
  await sleep(450);
  const practice = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const btns = [...document.querySelectorAll('.level-practice-btn')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); const cell = b.closest('.level-cell')?.getBoundingClientRect(); return { level: b.dataset.practiceLevel || null, text: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 30), w: +r.width.toFixed(1), h: +r.height.toFixed(1), x: +r.x.toFixed(1), right: +r.right.toFixed(1), insideCell: !!(cell && r.left >= cell.left - 0.5 && r.right <= cell.right + 0.5) }; });
    const half = [...document.querySelectorAll('.level-halfway-btn')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; });
    return {
      practiceCount: btns.length, btns, minH: btns.length ? Math.min(...btns.map((b) => b.h)) : null, minW: btns.length ? Math.min(...btns.map((b) => b.w)) : null,
      maxW: btns.length ? Math.max(...btns.map((b) => b.w)) : null, allInsideCell: btns.every((b) => b.insideCell),
      halfwayCount: half.length, halfwayMaxW: half.length ? Math.max(...half.map((b) => b.w)) : null,
      docSW: document.documentElement.scrollWidth, iw: innerWidth,
    };
  });
  await shot(page, 'css-06-levels-practice');
  report.screenshots.push(`${width}x${height}-css-06-levels-practice.png`);
  await notePhone('levels');
  report.fixes.practiceButtons = practice;
  await page.locator('#btn-levels-close').click();
  await menu();
  await notePhone('menu');

  // ---------- FIX 5: install banner buttons 44 px ----------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await menu();
  await sleep(700);
  const banner = await page.evaluate(() => {
    const b = document.getElementById('install-banner');
    const vis = !!(b && !b.hidden && getComputedStyle(b).display !== 'none');
    if (!vis) return { visible: false };
    const r = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); return { w: +q.width.toFixed(1), h: +q.height.toFixed(1) }; };
    const add = document.getElementById('btn-install-add') || b.querySelector('.install-banner__btn--primary, .install-banner__btn');
    const later = document.getElementById('btn-install-later') || [...b.querySelectorAll('.install-banner__btn')][1];
    return { visible: true, buttons: [...b.querySelectorAll('.install-banner__btn, button')].map((x) => ({ id: x.id || null, text: (x.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30), ...r(x) })), add: r(add), later: r(later), docSW: document.documentElement.scrollWidth, iw: innerWidth };
  });
  if (banner.visible) {
    await shot(page, 'css-07-install-banner');
    report.screenshots.push(`${width}x${height}-css-07-install-banner.png`);
    const later = page.locator('#install-banner .install-banner__btn').last();
    if (await later.isVisible().catch(() => false)) await later.click().catch(() => {});
  }
  report.fixes.installBanner = banner;
} catch (e) {
  report.fatal = String(e) + '\n' + (e.stack || '');
  console.log('FATAL', report.fatal);
} finally {
  report.finishedAt = new Date().toISOString();
  const out = path.join(OUT_DIR, `css-fixes-${width}x${height}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  const f = report.fixes;
  const compact = {
    crateSheet: f.crateSheet && {
      sheet: f.crateSheet.noSecretBefore.sheetBox, scroll: f.crateSheet.noSecretBefore.sheetScroll,
      btn: f.crateSheet.noSecretBefore.btn, btnInside: f.crateSheet.noSecretBefore.btnInsideSheet, btnInView: f.crateSheet.noSecretBefore.btnInViewport,
      insideAfterScroll: f.crateSheet.noSecretScrolled.btnInsideSheet, inViewAfterScroll: f.crateSheet.noSecretScrolled.btnInViewport,
      panelH: f.crateSheet.noSecretBefore.oddsPanelH, rows: f.crateSheet.noSecretBefore.oddsRows, secret: f.crateSheet.noSecretBefore.secretText,
      secretCrateText: f.crateSheet.secretCrateSheet.secretText,
    },
    reveal: f.revealActions && { box: f.revealActions.actionsBox, expW: f.revealActions.expectedW, centOff: f.revealActions.centeredOffsetPx, inside: f.revealActions.insideViewport, buttons: f.revealActions.buttons, running: f.revealActions.runningAnimations },
    hud: f.hudActions && { pause: f.hudActions.pause, sound: f.hudActions.sound, overlap: f.hudActions.overlapAreaPx2, hit: f.hudActions.hitAtSoundCenter, inside: f.hudActions.insideViewport, soundPainted: f.hudActions.soundPainted, pausePaint: f.hudActions.pausePaint, soundPaint: f.hudActions.soundPaint, z: f.hudActions.pausePaintZ },
    practice: f.practiceButtons && { n: f.practiceButtons.practiceCount, minH: f.practiceButtons.minH, minW: f.practiceButtons.minW, maxW: f.practiceButtons.maxW, insideCell: f.practiceButtons.allInsideCell, halfMaxW: f.practiceButtons.halfwayMaxW },
    banner: f.installBanner,
    phone: report.phone,
    errors: report.errors.length, failed: report.failed.length, bad: report.bad.length, fatal: report.fatal || null,
  };
  console.log('CSSFIX', width + 'x' + height, JSON.stringify(compact));
  console.log('OUT', out);
  await browser.close().catch(() => {});
}
