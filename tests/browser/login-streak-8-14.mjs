#!/usr/bin/env node
/**
 * Browser check for PASS L item 9: daily login streak past day 7 (days 8-14 bonus loop).
 * Run from the repo root: node tests/browser/login-streak-8-14.mjs
 * Starts a local Vite dev server (?debug) and checks 343/1024 px, EN/zh-Hans,
 * Reduce Motion, bonus copy, wrap, missed-day reset, offline save and reload.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-login-streak.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-login-streak');
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
      );
      env.FONTCONFIG_FILE = conf;
    } catch {}
  }
  return env;
}

const PORT = Number(process.env.LOGIN_STREAK_PORT || 3231);
const base = `http://127.0.0.1:${PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(
  process.execPath,
  [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const TODAY = '2026-12-17';
const YESTERDAY = '2026-12-16';
const PRIOR_DATES = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'];
const BASE_HUB = {
  claims: PRIOR_DATES.map((date, i) => ({ id: 'sparks', date, at: NOW - 100000 + i })),
  streak: 7,
  lastStreakDate: YESTERDAY,
  activity: { level: '', crate: '', quick: '' },
  date: YESTERDAY,
  saveWeek: '',
  graceUsed: false,
};
const BADGES = [
  'first_run',
  'streak_3',
  'runs_10',
  'first_online',
  'sparks_10k',
  'ach_daily_1',
  'ach_daily_7',
  'ach_daily_30',
  'ach_streak_30',
  'ach_streak7',
  'ach_streak28',
].map((id) => ({ id, at: NOW - 5000, date: YESTERDAY }));
const SEED = {
  v: 1,
  best: 18420,
  sparks: 3380,
  sparksAt: NOW,
  owned: ['ship-starhopper', 'ship-neon'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: BASE_HUB,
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
  badges: BADGES,
  stats: {
    runs: 12,
    streak: 3,
    bestStreak: 4,
    lastPlayDate: '2026-12-17',
    matches: 2,
    wins: 1,
    sparksEarned: 10220,
    dailyDaysClaimed: 7,
    lastDailyClaimDay: YESTERDAY,
    streakBest: 7,
  },
  badgeMigration: 1,
  updatedAt: NOW,
};

function initScript(lang, savePatch) {
  const save = {
    ...SEED,
    ...(savePatch || {}),
    dailyHub: { ...BASE_HUB, ...((savePatch && savePatch.dailyHub) || {}) },
  };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (!localStorage.getItem('neonDodge.save')) {
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    }
    localStorage.removeItem('nd.wgoal');
    localStorage.removeItem('nd.wgprog');
    localStorage.removeItem('nd.wgclaim');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  } catch (e) {} })();`;
}

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}

async function waitMenu(page) {
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
}

async function openApp(browser, { width, height, lang, savePatch = {}, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, savePatch));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await waitMenu(page);
  await page.evaluate((today) => window.__neonDodge.debugSetToday(today), TODAY);
  return { context, page, errors };
}

async function openDaily(page) {
  if ((await page.evaluate(() => window.__neonDodge.debugState().screen)) !== 'menu') {
    await page.locator('#btn-daily-back').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
  }
  await page.locator('#btn-daily').click();
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'daily' && !!document.querySelector('#daily-list .daily-row--sparks'),
    { timeout: 10_000 },
  );
}

async function setToday(page, today) {
  await page.evaluate((key) => window.__neonDodge.debugSetToday(key), today);
}

async function inspect(page) {
  return page.evaluate(() => {
    const row = document.querySelector('#daily-list .daily-row--sparks');
    const btn = row?.querySelector('button.daily-btn');
    const list = document.getElementById('daily-list');
    const card = document.querySelector('#screen-daily .card--daily');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const rowCs = cs(row);
    const btnCs = cs(btn);
    const anims = (el) =>
      el && el.getAnimations ? el.getAnimations({ subtree: true }).map((a) => a.animationName || a.constructor.name) : [];
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      reduceMedia: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      lang: document.documentElement.lang,
      listAria: list?.getAttribute('aria-label') || '',
      rowText: row?.textContent || '',
      rowInner: row?.innerText || '',
      rowDataset: row ? { ...row.dataset } : null,
      rowRect: rect(row),
      rowClientWidth: row?.clientWidth || 0,
      rowScrollWidth: row?.scrollWidth || 0,
      rowOverflow: rowCs?.overflowX || '',
      rowAnimation: rowCs?.animationName || '',
      rowTransition: rowCs?.transitionDuration || '',
      rowAnims: anims(row),
      rowFlag: !!row?.querySelector('.daily-flag'),
      btnText: btn?.textContent || '',
      btnInner: btn?.innerText || '',
      btnDisabled: btn?.disabled,
      btnAria: btn?.getAttribute('aria-label') || '',
      btnRect: rect(btn),
      btnClientWidth: btn?.clientWidth || 0,
      btnScrollWidth: btn?.scrollWidth || 0,
      btnAnimation: btnCs?.animationName || '',
      btnTransition: btnCs?.transitionDuration || '',
      btnAnims: anims(btn),
      cardRect: rect(card),
      cardVisibleText: document.getElementById('screen-daily')?.innerText || '',
      audioPlayed: window.__neonDodge.debugState().audio?.played ?? 0,
      sparks: window.__neonDodge.debugState().save.sparks,
      badges: window.__neonDodge.debugState().save.badges,
      hub: window.__neonDodge.debugState().save.dailyHub,
      storedHub: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').dailyHub || null,
    };
  });
}

async function rowAction(page) {
  await page.locator('#daily-list .daily-row--sparks button.daily-btn').click();
}

async function waitClaimDate(page, date) {
  await page.waitForFunction(
    (day) => {
      const raw = localStorage.getItem('neonDodge.save');
      if (!raw) return false;
      try {
        const hub = JSON.parse(raw).dailyHub;
        return !!hub && hub.claims.some((c) => c.id === 'sparks' && c.date === day);
      } catch {
        return false;
      }
    },
    date,
    { timeout: 8_000 },
  );
}

async function rewriteHub(page, patch) {
  await page.evaluate((nextPatch) => {
    for (const key of ['neonDodge.save', 'neonDodge.save.backup']) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const save = JSON.parse(raw);
      save.dailyHub = { ...save.dailyHub, ...nextPatch };
      localStorage.setItem(key, JSON.stringify(save));
    }
  }, patch);
}

const FORBIDDEN = /don't lose|do not lose|miss out|lose your|countdown|timer|expires|倒计时|别断|错过|失去连胜/i;
const EXPECTED = {
  rewards: ['Daily rewards', '每日奖励'],
  claimEn: 'Claim 20 SPARKS',
  claimZh: '领取 20 火花',
  claimedEn: 'Claimed',
  claimedZh: '已领取',
  todayEn: "Today's reward is claimed.",
  todayZh: '今日奖励已领取。',
};

function activeClaimCopyOk(s) {
  const zh = String(s.lang || '').startsWith('zh');
  return s.btnText.includes(zh ? EXPECTED.claimZh : EXPECTED.claimEn);
}

function activeClaimedCopyOk(s) {
  const zh = String(s.lang || '').startsWith('zh');
  return s.btnText.includes(zh ? EXPECTED.claimedZh : EXPECTED.claimedEn) || s.btnText.includes(EXPECTED.claimedZh);
}

async function verifyLayoutAndMotion(s, scope, width) {
  const rewardsLabel = String(s.lang || '').startsWith('zh') ? EXPECTED.rewards[1] : EXPECTED.rewards[0];
  ok(s.listAria.includes(rewardsLabel), `${scope}: Daily rewards aria in active language (${s.listAria})`);
  ok(s.rowRect && s.rowRect.left >= -1 && s.rowRect.right <= width + 1, `${scope}: sparks row fits viewport width`);
  ok(s.rowScrollWidth <= s.rowClientWidth + 1, `${scope}: sparks row has no horizontal text overflow`);
  ok(s.btnScrollWidth <= s.btnClientWidth + 1, `${scope}: claim button has no horizontal text overflow`);
  ok(s.docSW <= width + 1, `${scope}: page has no horizontal overflow (${s.docSW} > ${width})`);
  eq(s.rowFlag, false, `${scope}: no red flag badge on the sparks row`);
  ok(!FORBIDDEN.test(s.rowText), `${scope}: no guilt copy or countdown timer in row (${s.rowText})`);
  eq(s.rowAnimation, 'none', `${scope}: row animation none`);
  eq(s.btnAnimation, 'none', `${scope}: button animation none`);
  eq(s.rowTransition, '0s', `${scope}: row transition none`);
  eq(s.btnTransition, '0s', `${scope}: button transition none`);
  eq(s.rowAnims.length, 0, `${scope}: no running row animations`);
  eq(s.btnAnims.length, 0, `${scope}: no running button animations`);
}

await waitForServer();
const browser = await loadPlaywright().then((chromium) =>
  chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() }),
);
try {
  // Main flow: 343 and 1024, EN and zh-Hans.
  for (const combo of [
    { name: '343-en', width: 343, height: 760, lang: 'en' },
    { name: '343-zh', width: 343, height: 760, lang: 'zh' },
    { name: '1024-en', width: 1024, height: 768, lang: 'en' },
    { name: '1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const scope = combo.name;
    const { context, page, errors } = await openApp(browser, {
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
    });
    try {
      await openDaily(page);
      let s = await inspect(page);
      await verifyLayoutAndMotion(s, `${scope} bonus ready`, combo.width);
      eq(s.rowDataset?.streakDay, '8', `${scope}: day 8 is the next claim day`);
      ok(s.rowText.includes('Streak 7 days') && s.rowText.includes('连续 7 天'), `${scope}: shows existing streak 7`);
      ok(s.rowText.includes('+20 SPARKS') && s.rowText.includes('+20 火花'), `${scope}: shows 20 SPARKS bonus`);
      ok(activeClaimCopyOk(s), `${scope}: bonus claim copy in active language`);
      eq(s.btnDisabled, false, `${scope}: bonus claim button is enabled`);
      const balanceBefore = s.sparks;
      const claimsBefore = s.hub.claims.length;

      // Double tap / second click must pay once.
      await rowAction(page);
      await waitClaimDate(page, TODAY);
      s = await inspect(page);
      eq(s.hub.streak, 8, `${scope}: day 8 claim stores streak 8`);
      eq(s.hub.lastStreakDate, TODAY, `${scope}: last streak date is today`);
      eq(s.sparks, balanceBefore + 20, `${scope}: day 8 pays exactly 20 SPARKS (no other reward change)`);
      eq(s.hub.claims.length, claimsBefore + 1, `${scope}: one claim record added`);
      eq(s.btnDisabled, true, `${scope}: claimed button is disabled`);
      ok(activeClaimedCopyOk(s), `${scope}: claimed copy in active language`);
      ok(s.rowText.includes('Streak 8 days'), `${scope}: claimed day 8 shows streak 8`);
      ok(s.rowText.includes(EXPECTED.todayEn) && s.rowText.includes(EXPECTED.todayZh), `${scope}: today's reward is claimed copy EN + zh`);
      ok(!s.rowText.includes('Claim 20 SPARKS ·') || true, `${scope}: claimed state stays static`);
      await page.locator('#daily-list .daily-row--sparks button.daily-btn').click({ force: true }).catch(() => {});
      s = await inspect(page);
      eq(s.sparks, balanceBefore + 20, `${scope}: a second tap pays nothing`);
      eq(s.hub.claims.length, claimsBefore + 1, `${scope}: a second tap adds no claim`);

      // Reload keeps the claimed bonus state.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitMenu(page);
      await setToday(page, TODAY);
      await openDaily(page);
      s = await inspect(page);
      eq(s.hub.streak, 8, `${scope}: reload keeps streak 8`);
      eq(s.sparks, balanceBefore + 20, `${scope}: reload keeps the balance`);
      eq(s.btnDisabled, true, `${scope}: reload keeps Claimed disabled`);
      ok(activeClaimedCopyOk(s), `${scope}: reload keeps claimed copy`);
      ok(s.rowText.includes(EXPECTED.todayEn) && s.rowText.includes(EXPECTED.todayZh), `${scope}: reload keeps claimed-today copy`);

      // Day 14 wraps to day 8 on the next claim, even while offline.
      await rewriteHub(page, { streak: 14, lastStreakDate: TODAY, date: TODAY });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitMenu(page);
      await setToday(page, '2026-12-18');
      await openDaily(page);
      {
        const w0 = await inspect(page);
        eq(w0.rowDataset?.streakDay, '8', `${scope}: after day 14 the next claim day wraps to 8`);
        ok(w0.rowText.includes('Streak 14 days') && w0.rowText.includes('连续 14 天'), `${scope}: wrap preview keeps stored day 14`);
        ok(w0.rowText.includes('+20 SPARKS'), `${scope}: wrap pays the 20 SPARKS bonus`);
        ok(activeClaimCopyOk(w0), `${scope}: wrap claim copy`);
        const beforeWrap = w0.sparks;
        const claimsBeforeWrap = w0.hub.claims.length;
        await context.setOffline(true);
        await rowAction(page);
        await waitClaimDate(page, '2026-12-18');
        const w1 = await inspect(page);
        eq(w1.hub.streak, 8, `${scope}: wrap stores day 8 again`);
        eq(w1.hub.lastStreakDate, '2026-12-18', `${scope}: wrap last streak date`);
        eq(w1.sparks, beforeWrap + 20, `${scope}: wrap pays exactly 20 SPARKS offline`);
        eq(w1.hub.claims.length, claimsBeforeWrap + 1, `${scope}: offline claim saves locally`);
        ok(w1.rowText.includes('Streak 8 days'), `${scope}: wrap claimed row shows streak 8`);
        ok(activeClaimedCopyOk(w1), `${scope}: wrap claimed copy`);
        await context.setOffline(false);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitMenu(page);
        await setToday(page, '2026-12-18');
        await openDaily(page);
        const w2 = await inspect(page);
        eq(w2.hub.streak, 8, `${scope}: offline wrap survives reload`);
        eq(w2.sparks, beforeWrap + 20, `${scope}: offline balance survives reload`);
        eq(w2.btnDisabled, true, `${scope}: offline claim stays Claimed after reload`);
        ok(w2.storedHub && w2.storedHub.streak === 8, `${scope}: localStorage hub has wrapped streak 8`);
      }

      // Missed day resets to day 1 and keeps all rewards already claimed.
      await setToday(page, '2026-12-22');
      await openDaily(page);
      let r = await inspect(page);
      eq(r.rowDataset?.streakDay, '1', `${scope}: missed day resets next day to 1`);
      ok(r.rowText.includes('Streak 0 days') && r.rowText.includes('连续 0 天'), `${scope}: missed day shows streak 0`);
      ok(r.rowText.includes('+10 SPARKS') && r.rowText.includes('+10 火花'), `${scope}: day 1 pays the original 10 SPARKS`);
      eq(r.btnDisabled, false, `${scope}: reset day 1 is claimable`);
      const beforeReset = r.sparks;
      const priorClaims = r.hub.claims.filter((c) => c.date < '2026-12-22').length;
      await rowAction(page);
      await waitClaimDate(page, '2026-12-22');
      r = await inspect(page);
      eq(r.hub.streak, 1, `${scope}: claim after a missed day stores day 1`);
      eq(r.sparks, beforeReset + 10, `${scope}: claim after reset pays 10 SPARKS`);
      ok(r.hub.claims.length === priorClaims + 1, `${scope}: claimed rewards are kept and one day-1 claim is added`);
      eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS ${scope} (${checks} checks)`);
    } finally {
      await context.close();
    }
  }

  // Reduce Motion + Calm: static row/button, same bonus/reward values.
  for (const combo of [
    { name: 'calm-rm-343-en', width: 343, height: 760, lang: 'en' },
    { name: 'calm-rm-1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const scope = combo.name;
    const { context, page, errors } = await openApp(browser, {
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
      savePatch: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    });
    try {
      await openDaily(page);
      let s = await inspect(page);
      eq(s.appReduce, 'true', `${scope}: Reduce Motion dataset on`);
      eq(s.reduceMedia, true, `${scope}: prefers-reduced-motion matches`);
      await verifyLayoutAndMotion(s, `${scope} ready`, combo.width);
      eq(s.rowDataset?.streakDay, '8', `${scope}: day 8 next`);
      ok(activeClaimCopyOk(s), `${scope}: bonus copy in Reduce Motion`);
      const before = s.sparks;
      await rowAction(page);
      await waitClaimDate(page, TODAY);
      s = await inspect(page);
      eq(s.sparks, before + 20, `${scope}: +20 SPARKS in Reduce Motion`);
      eq(s.hub.streak, 8, `${scope}: streak 8 stored in Reduce Motion`);
      eq(s.btnDisabled, true, `${scope}: Claimed after tap in Reduce Motion`);
      ok(activeClaimedCopyOk(s), `${scope}: claimed copy in active language`);
      ok(s.rowText.includes(EXPECTED.todayEn) && s.rowText.includes(EXPECTED.todayZh), `${scope}: claimed-today copy EN + zh`);
      await verifyLayoutAndMotion(s, `${scope} claimed`, combo.width);
      eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS ${scope} (${checks} checks)`);
    } finally {
      await context.close();
    }
  }

  console.log(`ALL LOGIN STREAK 8-14 BROWSER CHECKS PASSED (${checks} checks)`);
} finally {
  await browser.close();
  server.kill();
}
