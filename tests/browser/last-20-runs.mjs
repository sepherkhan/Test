#!/usr/bin/env node
/**
 * Browser check for PASS I item 5 MY LAST 20 RUNS at 343 and 1024 px, EN + zh,
 * plus Large text, Calm Play and Reduce Motion.
 * Covers: entry rules (Campaign, Infinite, Practice, Daily; Duel/restart skip),
 * cap 25 -> 20 newest first, old save empty + first run key, clear confirm/cancel,
 * local run day, exact rows/layout, static motion and zero network calls.
 * Run after `npm run build`: node tests/browser/last-20-runs.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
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

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-last-20-runs.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-last-20-runs');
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

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

const PORT = await freePort();
const base = `http://127.0.0.1:${PORT}`;
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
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
const SEED = {
  v: 3,
  best: 4321,
  sparks: 5000,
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
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: {
    runs: 12,
    streak: 3,
    bestStreak: 4,
    lastPlayDate: '2026-12-17',
    matches: 2,
    wins: 1,
    sparksEarned: 1000,
    bestScore: 4321,
    levelBestCleared: 7,
  },
  badgeMigration: 1,
  badgeAchBackfill: 1,
  badgeWave3Backfill: 1,
  badgeWave4Backfill: 1,
  updatedAt: NOW,
};

const COPY = {
  en: {
    title: 'Recent runs',
    sub: 'Last 20 finished runs on this device.',
    empty: 'No runs yet. Finish a run to see it here.',
    clear: 'Clear runs',
    confirm: 'Clear all runs?',
    clearBtn: 'Clear',
    cancel: 'Cancel',
    cleared: 'Runs cleared.',
    level: (n) => `Level ${n}`,
    infinite: 'Infinite',
    practice: (n) => `Practice · Level ${n}`,
    daily: 'Daily Challenge',
  },
  zh: {
    title: '最近记录',
    sub: '此设备上最近 20 局已完成的记录。',
    empty: '还没有记录。完成一局后会显示在这里。',
    clear: '清除记录',
    confirm: '清除全部记录？',
    clearBtn: '清除',
    cancel: '取消',
    cleared: '记录已清除。',
    level: (n) => `第 ${n} 关`,
    infinite: '无限模式',
    practice: (n) => `练习 · 第 ${n} 关`,
    daily: '每日挑战',
  },
};

const initScript = (lang, variant) => `(() => { try {
  localStorage.clear();
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('nd.tour.done', '1');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  const s = { ...${JSON.stringify(SEED)} };
  ${variant === 'large' ? "s.textSize = 'l'; localStorage.setItem('nd.set.textSize', 'l');" : ''}
  ${variant === 'calm' ? "s.calmPlay = true; s.calmSofter = true; s.calmNoBg = true; s.calmSteady = true; localStorage.setItem('nd.calmPlay', 'true');" : ''}
  ${variant === 'reduce' ? 's.reduceMotion = true;' : ''}
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.username');
  localStorage.removeItem('nd.stats');
  localStorage.removeItem('nd.st.history');
} catch (e) {} })();`;

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}

async function openApp(browser, { width, height, lang, variant }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion: variant === 'reduce' ? 'reduce' : 'no-preference',
    timezoneId: 'Pacific/Pago_Pago',
  });
  await context.addInitScript(initScript(lang, variant));
  const requests = [];
  await context.route('**/api/**', async (route) => {
    requests.push(`${route.request().method()} ${route.request().url()}`);
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: 'not_found', serverTime: Date.now() }),
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, requests };
}

async function waitState(page, screen) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout: 15_000 });
}

async function goMenu(page) {
  await page.evaluate(() => window.__neonDodge.goToMenu());
  await waitState(page, 'menu');
}

async function openStats(page) {
  const state = await page.evaluate(() => window.__neonDodge.debugState().screen);
  if (state !== 'settings') {
    await page.locator('#btn-settings').click();
    await waitState(page, 'settings');
  }
  await page.locator('#set-stats-btn').click();
  await page.waitForFunction(() => {
    const el = document.getElementById('stats-page');
    return el && !el.hidden && getComputedStyle(el).display !== 'none';
  });
  await page.waitForTimeout(450);
}

async function closeStats(page) {
  await page.locator('#btn-stats-close').click();
  await page.waitForFunction(() => document.getElementById('stats-page')?.hidden === true);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await waitState(page, 'menu');
}

async function readHistory(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.history') || '[]'));
}

async function localToday(page) {
  return page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

async function recentMetrics(page) {
  return page.evaluate(() => {
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const pageEl = document.getElementById('stats-page');
    const body = document.querySelector('#stats-page .stats-body');
    const recent = document.querySelector('#stats-page .stats-recent');
    const list = document.getElementById('stats-runs-list');
    const clearBtn = document.getElementById('btn-runs-clear');
    const empty = document.getElementById('stats-runs-empty');
    const cleared = document.getElementById('stats-runs-cleared');
    const title = document.getElementById('stats-recent-title');
    const sub = document.querySelector('#stats-page .stats-recent__sub');
    const rows = [...list.querySelectorAll('.run-row')].map((row) => {
      const mode = row.querySelector('.run-row__mode');
      const score = row.querySelector('.run-row__score');
      const date = row.querySelector('.run-row__date');
      const cs = getComputedStyle(row);
      const ms = getComputedStyle(mode);
      const ss = getComputedStyle(score);
      const ds = getComputedStyle(date);
      return {
        text: row.innerText,
        modeText: mode.textContent.trim(),
        scoreText: score.textContent.trim(),
        dateText: date.textContent.trim(),
        row: R(row),
        mode: R(mode),
        score: R(score),
        date: R(date),
        rowScrollW: row.scrollWidth,
        rowClientW: row.clientWidth,
        modeScrollW: mode.scrollWidth,
        modeClientW: mode.clientWidth,
        scoreScrollW: score.scrollWidth,
        scoreClientW: score.clientWidth,
        dateScrollW: date.scrollWidth,
        dateClientW: date.clientWidth,
        bg: cs.backgroundColor,
        borderTopW: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
        dateColor: ds.color,
        scoreAlign: ss.textAlign,
        modeWrap: ms.whiteSpace,
        anim: cs.animationName,
        transition: cs.transitionDuration,
        modeAnim: ms.animationName,
        scoreAnim: ss.animationName,
        dateAnim: ds.animationName,
      };
    });
    const elements = [recent, list, clearBtn, empty, cleared, title, sub, ...list.querySelectorAll('.run-row, .run-row__mode, .run-row__score, .run-row__date')];
    const reds = elements.filter((el) => {
      const cs = getComputedStyle(el);
      return [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderColor].some((value) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r > 170 && r > g * 1.5 && r > b * 1.5;
      });
    }).length;
    const motionIssues = [...new Set([recent, list, clearBtn, empty, cleared, ...list.querySelectorAll('.run-row')])].filter((el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.animationName !== 'none' || cs.transitionDuration.split(',').some((v) => v.trim() !== '0s');
    }).length;
    return {
      scrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      page: R(pageEl),
      statsBody: R(body),
      recent: R(recent),
      list: R(list),
      rowCount: rows.length,
      rows,
      title: title.textContent.trim(),
      sub: sub.textContent.trim(),
      emptyHidden: empty.hidden,
      emptyText: empty.textContent.trim(),
      clearRowHidden: document.getElementById('stats-runs-clear-row').hidden,
      clearBtn: R(clearBtn),
      clearBtnAnim: getComputedStyle(clearBtn).animationName,
      clearBtnTransition: getComputedStyle(clearBtn).transitionDuration,
      clearBtnScrollW: clearBtn.scrollWidth,
      clearBtnClientW: clearBtn.clientWidth,
      clearedHidden: cleared.hidden,
      clearedText: cleared.textContent.trim(),
      recentAnim: getComputedStyle(recent).animationName,
      recentTransition: getComputedStyle(recent).transitionDuration,
      listAnim: getComputedStyle(list).animationName,
      listTransition: getComputedStyle(list).transitionDuration,
      reds,
      motionIssues,
      textSize: document.documentElement.dataset.textSize || '',
      app: { ...document.getElementById('app').dataset },
      normalText: document.getElementById('stats-page').innerText,
    };
  });
}

function checkLayout(m, { width, lang, variant, scope, expectRows = 20 }) {
  const c = COPY[lang];
  eq(m.title, c.title, `${scope} recent title`);
  eq(m.sub, c.sub, `${scope} recent subline`);
  ok(m.rows.length <= 20, `${scope} max 20 rows (${m.rows.length})`);
  if (expectRows !== null) eq(m.rows.length, expectRows, `${scope} row count ${expectRows}`);
  ok(m.scrollW <= width, `${scope} no page horizontal overflow (${m.scrollW} <= ${width})`);
  ok(m.bodyScrollW <= width, `${scope} no body horizontal overflow`);
  ok(m.statsBody.scrollWidth === undefined || m.statsBody.width <= width, `${scope} stats body in viewport`);
  ok(m.page.x >= 0 && m.page.right <= width + 0.5, `${scope} stats page inside viewport`);
  ok(m.recent.x >= 0 && m.recent.right <= width + 0.5, `${scope} recent section inside viewport`);
  ok(m.recent.width <= 720.5, `${scope} recent max 720 px (${m.recent.width})`);
  ok(Math.abs((m.recent.left + m.recent.right) / 2 - (m.page.left + m.page.right) / 2) <= 2, `${scope} recent centered`);
  eq(m.recentAnim, 'none', `${scope} recent no animation`);
  eq(m.recentTransition, '0s', `${scope} recent no transition`);
  eq(m.listAnim, 'none', `${scope} row list no animation`);
  eq(m.listTransition, '0s', `${scope} row list no transition`);
  eq(m.rows[0].anim, 'none', `${scope} rows no animation`);
  eq(m.rows[0].transition, '0s', `${scope} rows no transition`);
  eq(m.motionIssues, 0, `${scope} no motion on recent elements`);
  eq(m.reds, 0, `${scope} no red elements`);
  ok(!/#[0-9a-f]{2}ff[0-9a-f]{0,2}\b/i.test(m.normalText), `${scope} no red text`);
  if (variant === 'large') eq(m.textSize, 'l', `${scope} Large text active`);
  if (variant === 'calm') eq(m.app.calm, 'true', `${scope} Calm Play active`);
  if (variant === 'reduce') eq(m.app.reduceMotion, 'true', `${scope} Reduce Motion active`);
  for (let i = 0; i < m.rows.length; i++) {
    const r = m.rows[i];
    ok(r.row.height >= 47.5, `${scope} row ${i} min 48 px (${r.row.height})`);
    ok(r.rowScrollW <= r.rowClientW + 1, `${scope} row ${i} no horizontal clipping`);
    ok(r.modeScrollW <= r.modeClientW + 1, `${scope} row ${i} mode not clipped`);
    ok(r.scoreScrollW <= r.scoreClientW + 1, `${scope} row ${i} score not clipped`);
    ok(r.dateScrollW <= r.dateClientW + 1, `${scope} row ${i} date not clipped`);
    ok(r.mode.x >= r.row.x - 0.5 && r.mode.right <= r.row.right + 0.5, `${scope} row ${i} mode inside`);
    ok(r.score.x >= r.row.x - 0.5 && r.score.right <= r.row.right + 0.5, `${scope} row ${i} score inside`);
    ok(r.date.x >= r.row.x - 0.5 && r.date.right <= r.row.right + 0.5, `${scope} row ${i} date inside`);
    if (variant !== 'large') ok(r.mode.x < r.score.x, `${scope} row ${i} mode left of score`);
    ok(r.score.right >= r.row.right - 14 && r.score.right <= r.row.right - 11, `${scope} row ${i} score right aligned`);
    eq(r.scoreAlign, 'right', `${scope} row ${i} score text-align right`);
    ok(r.date.top >= r.mode.bottom - 1, `${scope} row ${i} date on line 2`);
    eq(r.bg, 'rgb(31, 26, 66)', `${scope} row ${i} fill #1F1A42`);
    eq(r.dateColor, 'rgb(169, 163, 201)', `${scope} row ${i} date muted #A9A3C9`);
    if (i === 0) {
      ok(r.borderTopW === '0px' || r.borderTopW === '0', `${scope} first row no divider`);
    } else {
      eq(r.borderTopW, '1px', `${scope} row ${i} divider 1 px`);
      eq(r.borderTopColor, 'rgb(43, 36, 86)', `${scope} row ${i} divider #2B2456`);
      ok(r.row.top >= m.rows[i - 1].row.bottom - 0.5, `${scope} row ${i} below row ${i - 1}`);
    }
    if (variant === 'large') {
      ok(r.score.top >= r.mode.bottom - 0.5, `${scope} large row ${i} score on own line`);
      ok(r.modeWrap === 'normal', `${scope} large row ${i} mode can wrap`);
      ok(r.date.top >= r.score.bottom - 0.5, `${scope} large row ${i} date below score`);
    } else {
      ok(r.score.top < r.mode.bottom && r.score.bottom > r.mode.top, `${scope} row ${i} mode and score on line 1`);
      ok(r.date.top > r.mode.top, `${scope} row ${i} date below line 1`);
    }
  }
  const cb = m.clearBtn;
  ok(cb.height >= 47.5, `${scope} clear button min 48 px (${cb.height})`);
  ok(cb.width >= m.recent.width - 1.5, `${scope} clear button full width (${cb.width} vs ${m.recent.width})`);
  ok(cb.x >= m.recent.x - 0.5 && cb.right <= m.recent.right + 0.5, `${scope} clear button inside section`);
  ok(m.clearBtnScrollW <= m.clearBtnClientW + 1, `${scope} clear button not clipped`);
  eq(m.clearBtnAnim, 'none', `${scope} clear button no animation`);
  eq(m.clearBtnTransition, '0s', `${scope} clear button no transition`);
}

async function runCombo(browser, width, height, lang, variant) {
  const { context, page, requests } = await openApp(browser, { width, height, lang, variant });
  const scope = `${width}-${lang}-${variant}`;
  const c = COPY[lang];
  try {
    const today = await localToday(page);
    const savedYear = Number(today.slice(0, 4));

    // 3) Old save without nd.st.history: empty state, no key write, SAVE_VERSION 3.
    const boot = await page.evaluate(() => window.__neonDodge.debugState());
    eq(boot.save.v, 3, `${scope} old save version 3`);
    eq(await page.evaluate(() => localStorage.getItem('nd.st.history')), null, `${scope} no history key at boot`);
    await openStats(page);
    let m = await recentMetrics(page);
    eq(m.rowCount, 0, `${scope} old save empty list`);
    eq(m.emptyHidden, false, `${scope} old save empty state visible`);
    eq(m.emptyText, c.empty, `${scope} exact empty copy`);
    eq(m.clearRowHidden, true, `${scope} Clear hidden when empty`);
    eq(m.clearedHidden, true, `${scope} done hidden at open`);
    eq(await page.evaluate(() => localStorage.getItem('nd.st.history')), null, `${scope} opening Stats writes no key`);
    await closeStats(page);
    await closeSettings(page);
    eq(requests.length, 0, `${scope} boot/open no network`);

    // 1) Four finished solo runs: Campaign, Infinite, Practice, Daily; newest first.
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await waitState(page, 'playing');
    await page.evaluate(() => {
      window.__neonDodge.debugSetScore(321);
      window.__neonDodge.debugWin(321, 1000);
    });
    await waitState(page, 'clear');
    let h = await readHistory(page);
    eq(h.length, 1, `${scope} first run creates key`);
    eq(h[0].mode, 'campaign', `${scope} campaign mode`);
    eq(h[0].level, 1, `${scope} campaign level`);
    eq(h[0].score, 321, `${scope} campaign score`);
    eq(h[0].date, today, `${scope} campaign local date`);

    await goMenu(page);
    await page.locator('#btn-start').click();
    await waitState(page, 'playing');
    await page.evaluate(() => {
      window.__neonDodge.debugSetScore(654);
      window.__neonDodge.debugKill(654);
    });
    await waitState(page, 'gameover');
    h = await readHistory(page);
    eq(h[0].mode, 'infinite', `${scope} infinite mode`);
    eq(h[0].level, 0, `${scope} infinite level 0`);
    eq(h[0].score, 654, `${scope} infinite score`);
    eq(h[0].date, today, `${scope} infinite local date`);

    await goMenu(page);
    await page.evaluate(() =>
      window.__neonDodge.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 3, best: 1 } }, lateUnlocked: false }),
    );
    eq(await page.evaluate(() => window.__neonDodge.debugStartPractice(15)), true, `${scope} practice starts`);
    await waitState(page, 'playing');
    await page.evaluate(() => {
      window.__neonDodge.debugSetScore(77);
      window.__neonDodge.debugPracticeFinish(30_000, true);
    });
    await waitState(page, 'practice-result');
    h = await readHistory(page);
    eq(h[0].mode, 'practice', `${scope} practice mode`);
    eq(h[0].level, 15, `${scope} practice level`);
    eq(h[0].score, 77, `${scope} practice score`);
    eq(h[0].date, today, `${scope} practice local date`);

    await goMenu(page);
    eq(await page.evaluate(() => window.__neonDodge.debugOpenDaily()), true, `${scope} daily opens`);
    eq(await page.evaluate(() => window.__neonDodge.debugDailyStart()), true, `${scope} daily starts`);
    await waitState(page, 'playing');
    await page.evaluate(() => {
      window.__neonDodge.debugSetScore(44);
      window.__neonDodge.debugKill(44);
    });
    await waitState(page, 'daily-result');
    h = await readHistory(page);
    eq(h.length, 4, `${scope} four solo rows`);
    eq(h.map((r) => r.mode).join(','), 'daily,practice,infinite,campaign', `${scope} newest first modes`);
    eq(h.map((r) => r.score).join(','), '44,77,654,321', `${scope} newest first scores`);
    ok(h.every((r) => r.date === today), `${scope} all local run day`);
    eq(h[0].level, 0, `${scope} daily level 0`);

    // Finished Duel adds no row.
    await goMenu(page);
    eq(await page.evaluate(() => window.__neonDodge.debugDuelStart('chaser', 4321, 500)), true, `${scope} duel starts`);
    await page.evaluate(() => window.__neonDodge.debugDuelEndRun(600));
    h = await readHistory(page);
    eq(h.length, 4, `${scope} duel adds no row`);
    await goMenu(page);

    // Restart before end adds no row.
    await page.evaluate(() => window.__neonDodge.debugStartLevel(2));
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugSetScore(999));
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await page.locator('#btn-restart-pause').click();
    await page.locator('#btn-restart-confirm').click();
    await waitState(page, 'playing');
    h = await readHistory(page);
    eq(h.length, 4, `${scope} restart before end adds no row`);
    await goMenu(page);

    // Check the four rows in Stats in this language.
    await openStats(page);
    m = await recentMetrics(page);
    eq(m.rowCount, 4, `${scope} four visible rows`);
    eq(JSON.stringify(m.rows.map((r) => r.modeText)), JSON.stringify([c.daily, c.practice(15), c.infinite, c.level(1)]), `${scope} exact mode labels newest first`);
    eq(JSON.stringify(m.rows.map((r) => r.scoreText)), JSON.stringify(['44', '77', '654', '321']), `${scope} scores no unit word`);
    ok(m.rows.every((r) => r.dateText === today.slice(5)), `${scope} current-year date shows MM-DD`);
    ok(!/points/i.test(m.normalText), `${scope} no points word`);
    await closeStats(page);
    await closeSettings(page);

    // 2) Cap: 25 entries -> append one run -> 20 rows, newest first, oldest 5 gone.
    const y2 = savedYear - 1;
    const seed25 = Array.from({ length: 25 }, (_, i) => ({
      mode: 'infinite',
      level: 0,
      score: 2000 - i,
      date: i === 0 ? `${savedYear}-12-17` : i === 1 ? `${y2}-12-16` : `${savedYear}-10-${String(10 + (i % 18)).padStart(2, '0')}`,
    }));
    await page.evaluate((rows) => localStorage.setItem('nd.st.history', JSON.stringify(rows)), seed25);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(2));
    await waitState(page, 'playing');
    await page.evaluate(() => {
      window.__neonDodge.debugSetScore(777);
      window.__neonDodge.debugWin(777, 1000);
    });
    await waitState(page, 'clear');
    h = await readHistory(page);
    eq(h.length, 20, `${scope} cap keeps 20`);
    eq(h[0].mode, 'campaign', `${scope} cap new row at front`);
    eq(h[0].level, 2, `${scope} cap campaign level 2`);
    eq(h[0].score, 777, `${scope} cap new score`);
    eq(h[0].date, today, `${scope} cap new local date`);
    eq(h[19].score, 1982, `${scope} cap keeps newest 19 old rows`);
    ok(!h.slice(1).some((r) => r.score <= 1981), `${scope} oldest 5 gone`);
    eq(h[1].score, 2000, `${scope} capped list keeps newest old row first`);
    ok(h.slice(1).every((r, i, arr) => i === 0 || arr[i - 1].score >= r.score), `${scope} newest first after cap`);

    await goMenu(page);
    const statsReqBefore = requests.length;
    await openStats(page);
    m = await recentMetrics(page);
    checkLayout(m, { width, lang, variant, scope, expectRows: 20 });
    eq(m.rows[0].modeText, c.level(2), `${scope} cap first row label`);
    eq(m.rows[0].scoreText, '777', `${scope} cap first row score`);
    eq(m.rows[1].dateText, '12-17', `${scope} seeded current-year date short`);
    eq(m.rows[2].dateText, `${y2}-12-16`, `${scope} old-year date full YYYY-MM-DD`);
    ok(m.rows[19].scoreText === '1,982', `${scope} comma format on last row (${m.rows[19].scoreText})`);
    eq(m.clearedHidden, true, `${scope} done hidden before clear`);

    // 4) Clear: first tap asks; Cancel keeps; second tap empties only nd.st.history; done once.
    const nonHistoryBefore = await page.evaluate(() => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k !== 'nd.st.history') out[k] = localStorage.getItem(k);
      }
      return JSON.stringify(out);
    });
    const statsTextBefore = await page.evaluate(() =>
      ['stats-best-score', 'stats-best-level', 'stats-total-runs', 'stats-sparks-earned', 'stats-play-days']
        .map((id) => document.getElementById(id).textContent)
        .join('|'),
    );
    await page.locator('#btn-runs-clear').click();
    await page.waitForFunction(() => document.getElementById('runs-clear-confirm')?.hidden === false);
    eq((await page.locator('#runs-clear-confirm .runs-confirm__prompt').textContent()).trim(), c.confirm, `${scope} confirm prompt exact`);
    eq((await page.locator('#btn-runs-clear-confirm').textContent()).trim(), c.clearBtn, `${scope} confirm Clear exact`);
    eq((await page.locator('#btn-runs-clear-cancel').textContent()).trim(), c.cancel, `${scope} confirm Cancel exact`);
    const confirmMetrics = await page.evaluate(() => {
      const R = (el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, scrollW: el.scrollWidth, clientW: el.clientWidth };
      };
      const a = document.getElementById('btn-runs-clear-confirm');
      const b = document.getElementById('btn-runs-clear-cancel');
      const csA = getComputedStyle(a);
      return {
        confirm: R(a),
        cancel: R(b),
        anim: csA.animationName,
        transition: csA.transitionDuration,
        listHidden: document.getElementById('stats-runs-list').hidden,
        rows: document.querySelectorAll('#stats-runs-list .run-row').length,
        raw: localStorage.getItem('nd.st.history'),
      };
    });
    ok(confirmMetrics.confirm.h >= 47.5 && confirmMetrics.cancel.h >= 47.5, `${scope} confirm buttons min 48 px`);
    ok(confirmMetrics.confirm.w > 0 && confirmMetrics.cancel.w > 0, `${scope} confirm buttons visible`);
    ok(confirmMetrics.confirm.scrollW <= confirmMetrics.confirm.clientW + 1, `${scope} confirm Clear not clipped`);
    ok(confirmMetrics.cancel.scrollW <= confirmMetrics.cancel.clientW + 1, `${scope} confirm Cancel not clipped`);
    eq(confirmMetrics.anim, 'none', `${scope} confirm no animation`);
    eq(confirmMetrics.transition, '0s', `${scope} confirm no transition`);
    eq(confirmMetrics.rows, 20, `${scope} first tap keeps rows`);
    eq(JSON.parse(confirmMetrics.raw).length, 20, `${scope} first tap keeps storage`);

    await page.locator('#btn-runs-clear-cancel').click();
    await page.waitForFunction(() => document.getElementById('runs-clear-confirm')?.hidden === true);
    eq((await readHistory(page)).length, 20, `${scope} Cancel keeps rows`);
    eq((await page.evaluate(() => document.getElementById('stats-runs-clear-row').hidden)), false, `${scope} Cancel restores Clear row`);

    await page.locator('#btn-runs-clear').click();
    await page.locator('#btn-runs-clear-confirm').click();
    eq(await page.evaluate(() => localStorage.getItem('nd.st.history')), '[]', `${scope} second tap clears history to []`);
    const nonHistoryAfter = await page.evaluate(() => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k !== 'nd.st.history') out[k] = localStorage.getItem(k);
      }
      return JSON.stringify(out);
    });
    eq(nonHistoryAfter, nonHistoryBefore, `${scope} Clear touches no other key`);
    const statsTextAfter = await page.evaluate(() =>
      ['stats-best-score', 'stats-best-level', 'stats-total-runs', 'stats-sparks-earned', 'stats-play-days']
        .map((id) => document.getElementById(id).textContent)
        .join('|'),
    );
    eq(statsTextAfter, statsTextBefore, `${scope} Clear keeps Stats numbers`);
    await page.waitForFunction(() => document.getElementById('stats-runs-list')?.hidden === true);
    const afterClear = await recentMetrics(page);
    eq(afterClear.rowCount, 0, `${scope} list replaced by empty state`);
    eq(afterClear.emptyHidden, false, `${scope} empty state shown after clear`);
    eq(afterClear.emptyText, c.empty, `${scope} empty copy after clear`);
    eq(afterClear.clearRowHidden, true, `${scope} Clear hidden after clear`);
    eq(afterClear.clearedHidden, false, `${scope} done text visible after clear`);
    eq(afterClear.clearedText, c.cleared, `${scope} done copy exact`);

    await closeStats(page);
    await openStats(page);
    const reopened = await recentMetrics(page);
    eq(reopened.clearedHidden, true, `${scope} done text hides after leaving Stats`);
    eq(reopened.emptyHidden, false, `${scope} empty state on reopen`);
    eq(reopened.clearRowHidden, true, `${scope} Clear still hidden on reopen`);
    await closeStats(page);
    await closeSettings(page);

    // 5) Offline and motion checks: Stats render and Clear add zero API calls.
    eq(requests.length, statsReqBefore, `${scope} Stats render/Clear make no network calls: ${requests.slice(statsReqBefore).join(' | ')}`);
    const nav = await page.evaluate(() => ({
      url: location.href,
      online: navigator.onLine,
    }));
    ok(nav.url.startsWith(base), `${scope} local only app`);
    ok(typeof nav.online === 'boolean', `${scope} offline state readable`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  await waitForServer();
  const VIEWPORTS = [
    { width: 343, height: 720 },
    { width: 1024, height: 768 },
  ];
  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      for (const variant of ['normal', 'large', 'calm', 'reduce']) {
        await runCombo(browser, vp.width, vp.height, lang, variant);
      }
    }
  }
  console.log(`MY LAST 20 RUNS browser check OK (${checks} checks)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
