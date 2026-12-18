#!/usr/bin/env node
/**
 * Browser check for Pass F LOCAL RUN STATS at 343 px and 1024 px, EN + zh:
 * Home > Settings > Stats opens the page, rows are 48 px with label left / value right,
 * SPARKS +50 rises 50, same UTC+8 day adds no day, no streak text, Calm Play and Reduce Motion.
 * Run after `npm run build`: node tests/browser/local-stats.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-local-stats.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-local-stats');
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

const DAY = '2026-12-17';
const NEXT = '2026-12-18';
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
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: {
    runs: 12,
    streak: 3,
    bestStreak: 4,
    lastPlayDate: DAY,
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
    title: 'Stats',
    labels: ['Best score', 'Best level', 'Total runs', 'SPARKS earned on this device', 'Play days'],
    since: 'Since this update',
  },
  zh: {
    title: '统计',
    labels: ['最高分', '最高关卡', '总游玩次数', '本设备累计获得火花', '游玩天数'],
    since: '自本次更新起',
  },
};

const initScript = (lang, overrides = {}) => `(() => { try {
  localStorage.clear();
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LocalStatsQA');
  const s = { ...${JSON.stringify(SEED)}, ...${JSON.stringify(overrides)} };
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('nd.stats');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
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

async function openApp(browser, { width, height, lang, overrides = {}, reducedMotion = 'no-preference' }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  await context.addInitScript(initScript(lang, overrides));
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

async function openStatsFromHome(page) {
  await page.locator('#btn-settings').click();
  await waitState(page, 'settings');
  await page.locator('#set-stats-btn').click();
  await page.waitForFunction(() => {
    const el = document.getElementById('stats-page');
    return el && !el.hidden && getComputedStyle(el).display !== 'none';
  });
  // Let the Settings card entrance animation finish so rects are true layout px.
  await page.waitForTimeout(500);
}

async function closeStats(page) {
  await page.locator('#btn-stats-close').click();
  await page.waitForFunction(() => document.getElementById('stats-page')?.hidden === true);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await waitState(page, 'menu');
}

async function statsMetrics(page) {
  return page.evaluate(() => {
    const pageEl = document.getElementById('stats-page');
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    };
    const rows = Array.from(pageEl.querySelectorAll('.stats-row'));
    const title = document.getElementById('stats-title');
    const list = pageEl.querySelector('.stats-list');
    const tcs = getComputedStyle(title);
    const lcs = getComputedStyle(list);
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      page: R(pageEl),
      list: R(list),
      title: R(title),
      titleAnim: tcs.animationName,
      titleTransition: tcs.transitionDuration,
      listAnim: lcs.animationName,
      listTransition: lcs.transitionDuration,
      sinceHidden: document.getElementById('stats-since-update').hidden,
      sinceText: (document.getElementById('stats-since-update').textContent ?? '').trim(),
      text: pageEl.innerText,
      html: pageEl.innerHTML,
      rows: rows.map((row) => {
        const label = row.querySelector('.stats-row__label');
        const value = row.querySelector('.stats-row__value');
        const cs = getComputedStyle(row);
        const lcs2 = getComputedStyle(label);
        const vcs = getComputedStyle(value);
        return {
          id: row.id,
          label: (label.textContent ?? '').trim(),
          value: (value.textContent ?? '').trim(),
          row: R(row),
          labelRect: R(label),
          valueRect: R(value),
          anim: cs.animationName,
          transition: cs.transitionDuration,
          labelWhiteSpace: lcs2.whiteSpace,
          labelTransform: lcs2.textTransform,
          valueWhiteSpace: vcs.whiteSpace,
        };
      }),
    };
  });
}

function checkStatsLayout(m, { width, lang, scope }) {
  ok(m.scrollW <= width, `${scope} no horizontal page overflow (${m.scrollW} <= ${width})`);
  ok(m.bodyScrollW <= width, `${scope} no body overflow (${m.bodyScrollW} <= ${width})`);
  ok(m.page.x >= 0 && m.page.right <= width + 0.5, `${scope} stats page inside viewport`);
  ok(m.list.x >= 0 && m.list.right <= width + 0.5, `${scope} stats list inside viewport`);
  eq(m.rows.length, 5, `${scope} five stats rows`);
  eq(JSON.stringify(m.rows.map((r) => r.label)), JSON.stringify(COPY[lang].labels), `${scope} row labels in order`);
  eq(m.rows.map((r) => r.id).join(','), [
    'stats-row-best-score',
    'stats-row-best-level',
    'stats-row-total-runs',
    'stats-row-sparks-earned',
    'stats-row-play-days',
  ].join(','), `${scope} row order`);
  for (let i = 0; i < m.rows.length; i++) {
    const r = m.rows[i];
    eq(Math.round(r.row.h), 48, `${scope} row ${i} is 48 px (got ${r.row.h})`);
    ok(r.labelRect.x < r.valueRect.x, `${scope} row ${i} label left of value`);
    ok(r.valueRect.right <= r.row.right + 0.5, `${scope} row ${i} value inside row`);
    ok(r.row.x >= m.list.x - 0.5 && r.row.right <= m.list.right + 0.5, `${scope} row ${i} inside list`);
    if (i > 0) ok(r.row.y >= m.rows[i - 1].row.bottom - 0.5, `${scope} row ${i} below row ${i - 1}`);
    ok(r.labelRect.x >= r.row.x - 0.5 && r.valueRect.right <= r.row.right + 0.5, `${scope} row ${i} content inside`);
  }
  ok(!/streak|you missed a day|missed a day|percentile|\brank\b/i.test(m.text), `${scope} no streak/rank/percentile text`);
  ok(!/streak|you missed a day|missed a day|percentile|\brank\b/i.test(m.html), `${scope} no streak/rank/percentile markup`);
  eq(m.titleAnim, 'none', `${scope} stats title no animation`);
  eq(m.titleTransition, '0s', `${scope} stats title no transition`);
  eq(m.listAnim, 'none', `${scope} stats list no animation`);
  eq(m.listTransition, '0s', `${scope} stats list no transition`);
  if (lang === 'zh') {
    for (const r of m.rows) eq(r.labelTransform, 'none', `${scope} zh label not uppercased`);
  }
}

async function runFull(browser, width, height, lang) {
  const { context, page, requests } = await openApp(browser, { width, height, lang });
  const scope = `${width}-${lang}`;
  try {
    // Any boot-time SPARKS grant is legitimate; read the current total-earned source.
    const boot = await page.evaluate(() => ({
      save: JSON.parse(localStorage.getItem('neonDodge.save')),
      raw: localStorage.getItem('nd.stats'),
    }));
    const bootSparks = boot.save.stats.sparksEarned;

    // Reach Stats from Home via Settings.
    await openStatsFromHome(page);
    eq((await page.locator('#stats-title').textContent())?.trim(), COPY[lang].title, `${scope} stats title`);
    let m = await statsMetrics(page);
    eq(m.sinceHidden, true, `${scope} v3 total-earned seed has no since-update note`);
    checkStatsLayout(m, { width, lang, scope });
    eq(m.rows[0].value, '4321', `${scope} seeds best score from save`);
    eq(m.rows[1].value, '7', `${scope} seeds best level from save`);
    eq(m.rows[2].value, '0', `${scope} runs start at 0`);
    eq(m.rows[3].value, String(bootSparks), `${scope} seeds SPARKS from total-earned source`);
    eq(m.rows[4].value, '0', `${scope} play days start at 0`);
    eq(await page.evaluate(() => localStorage.getItem('nd.stats')), boot.raw, `${scope} opening Stats writes nothing`);
    eq(requests.length, 0, `${scope} opening Stats makes no network calls: ${requests.join(' | ')}`);

    await closeStats(page);
    await closeSettings(page);

    // (a) Grant 50 SPARKS: the earned counter rises by exactly 50.
    let seeded = await page.evaluate(() => {
      const raw = localStorage.getItem('nd.stats');
      return raw ? JSON.parse(raw) : null;
    });
    if (!seeded) {
      await page.evaluate(() => window.__neonDodge.debugGrantSparks(10));
      seeded = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
      eq(seeded.sparksEarned, bootSparks + 10, `${scope} first write seeds from total earned + grant`);
    } else {
      eq(seeded.sparksEarned, bootSparks, `${scope} existing seed matches total earned source`);
    }
    await page.evaluate(() => window.__neonDodge.debugGrantSparks(50));
    const afterGrant = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
    eq(afterGrant.sparksEarned - seeded.sparksEarned, 50, `${scope} grant 50 SPARKS rises counter by 50`);

    await openStatsFromHome(page);
    m = await statsMetrics(page);
    eq(m.rows[3].value, String(afterGrant.sparksEarned), `${scope} Stats page shows the new earned total`);
    checkStatsLayout(m, { width, lang, scope });
    await closeStats(page);
    await closeSettings(page);

    // (b) Same UTC+8 day adds no extra play day; next day adds one.
    await page.evaluate((d) => window.__neonDodge.debugSetToday(d), DAY);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugWin(250));
    await waitState(page, 'clear');
    let stats = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
    eq(stats.runs, 1, `${scope} first finished run adds 1 run`);
    eq(stats.dayCount, 1, `${scope} first finished run adds 1 play day`);
    eq(stats.lastDay, DAY, `${scope} lastDay stored as UTC+8 day`);
    const sparksAfterFirstRun = stats.sparksEarned;

    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugWin(200));
    await waitState(page, 'clear');
    stats = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
    eq(stats.runs, 2, `${scope} second finished run adds 1 run`);
    eq(stats.dayCount, 1, `${scope} same UTC+8 day adds no play day`);
    eq(stats.lastDay, DAY, `${scope} same UTC+8 day keeps lastDay`);
    ok(stats.sparksEarned >= sparksAfterFirstRun, `${scope} run SPARKS never decrease earned counter`);

    await page.evaluate((d) => window.__neonDodge.debugSetToday(d), NEXT);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugWin(100));
    await waitState(page, 'clear');
    stats = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
    eq(stats.runs, 3, `${scope} third finished run adds 1 run`);
    eq(stats.dayCount, 2, `${scope} next UTC+8 day adds 1 play day`);
    eq(stats.lastDay, NEXT, `${scope} lastDay moves to next UTC+8 day`);

    // Repeating the same recorded UTC+8 date adds no play day.
    await page.evaluate((d) => window.__neonDodge.debugSetToday(d), NEXT);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugWin(90));
    await waitState(page, 'clear');
    stats = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.stats')));
    eq(stats.runs, 4, `${scope} repeated same-date run adds 1 run`);
    eq(stats.dayCount, 2, `${scope} repeated same-date run adds no play day`);

    eq((await page.evaluate(() => Object.keys(localStorage).filter((k) => /streak/i.test(k) && k === 'nd.stats'))).length, 0, `${scope} no streak key`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
}

async function runCalmOrReduced(browser, width, height, lang, mode) {
  const isCalm = mode === 'calm';
  const overrides = isCalm
    ? { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true }
    : { reduceMotion: true };
  const { context, page, requests } = await openApp(browser, {
    width,
    height,
    lang,
    overrides,
    reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference',
  });
  const scope = `${width}-${lang}-${mode}`;
  try {
    await openStatsFromHome(page);
    const appData = await page.evaluate(() => ({ ...document.getElementById('app').dataset }));
    if (isCalm) eq(appData.calm, 'true', `${scope} calm mode active`);
    else eq(appData.reduceMotion, 'true', `${scope} reduce motion active`);
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    const m = await statsMetrics(page);
    checkStatsLayout(m, { width, lang, scope });
    // Opening/closing the page itself plays no sounds (calm) and keeps motion off.
    await closeStats(page);
    await page.locator('#set-stats-btn').click();
    await page.waitForFunction(() => document.getElementById('stats-page')?.hidden === false);
    const audio = await page.evaluate(() => window.__neonDodge.debugState().audio);
    if (isCalm) eq(audio.played, 0, `${scope} Stats page plays no sound in Calm: ${audio.recent.join(',')}`);
    eq(requests.length, 0, `${scope} no network calls`);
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
      await runFull(browser, vp.width, vp.height, lang);
    }
  }
  await runCalmOrReduced(browser, 343, 720, 'en', 'calm');
  await runCalmOrReduced(browser, 1024, 768, 'zh', 'reduce');
  console.log(`LOCAL RUN STATS browser check passed: ${checks} checks`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
