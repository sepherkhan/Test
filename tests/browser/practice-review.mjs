#!/usr/bin/env node
/**
 * Browser checks for PASS L item 6 PRACTICE REPLAY REVIEW at 343 and 1024 px,
 * EN + zh-Hans, plus Calm Play + Reduce Motion. Covers exact copy, static
 * canvas drawing, no animation or rAF, canvas hidden from SR, SR text
 * alternative, cut note, zero hits legend, two-tap clear, abort/quit discard,
 * Boss Chain Practice review, no SPARKS change, SAVE_VERSION 3 and no network.
 * Run after build (or against vite dev): node tests/browser/practice-review.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-practice-review.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-practice-review');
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

const PORT = Number(process.env.PRACTICE_REVIEW_PORT || 3237);
const base = `http://127.0.0.1:${PORT}`;
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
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
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 18420,
  sparks: 3380,
  sparksAt: NOW,
  owned: ['ship-starhopper', 'ship-neon'],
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
  calmPlay: false,
  calmSofter: false,
  calmNoBg: false,
  calmSteady: false,
};
const CLEARED = {
  '1': { cleared: true, stars: 3, best: 1000 },
  '15': { cleared: true, stars: 2, best: 1200 },
  '30': { cleared: true, stars: 2, best: 1300 },
};
const CUT_RUN = {
  v: 1,
  timeMs: 180000,
  cut: true,
  bestReach: 12,
  segments: [[0, 12]],
  path: [
    [0, 500, 850],
    [500, 520, 840],
    [1000, 560, 820],
    [1500, 580, 810],
  ],
  hits: [{ t: 14000, x: 500, y: 850 }],
};
const ZERO_HIT_RUN = {
  v: 1,
  timeMs: 72000,
  cut: false,
  bestReach: 15,
  segments: [[0, 15]],
  path: [
    [0, 500, 850],
    [500, 530, 845],
  ],
  hits: [],
};

const COPY = {
  en: {
    button: 'Review last run',
    title: 'Practice review',
    path: 'Your path',
    hit: 'Hit here',
    time: (v) => `Run time: ${v}`,
    hits: (v) => `Hits: ${v}`,
    best: (v) => `Best reach: ${v}`,
    hitAt: (i, v) => `Hit ${i} at ${v}`,
    empty: 'No practice run to review yet.',
    clear: 'Clear review',
    confirm: 'Clear this practice review?',
    cut: 'Replay cut at 3:00.',
    sr: 'Practice review. Run time 1 minute 12 seconds. Hits 1. Hit at 0 minutes 14 seconds, level 15.',
    srCut: 'Practice review. Run time 3 minutes 0 seconds. Hits 1. Hit at 0 minutes 14 seconds, level 12. Replay cut at 3:00.',
    srZero: 'Practice review. Run time 1 minute 12 seconds. Hits 0.',
  },
  zh: {
    button: '回顾上一局',
    title: '练习回顾',
    path: '你的路线',
    hit: '受击位置',
    time: (v) => `用时：${v}`,
    hits: (v) => `受击：${v} 次`,
    best: (v) => `最远到达：${v}`,
    hitAt: (i, v) => `第 ${i} 次受击 ${v}`,
    empty: '还没有可回顾的练习对局。',
    clear: '清除记录',
    confirm: '清除这份练习回顾？',
    cut: '回顾在 3:00 处截断。',
    sr: '练习回顾。用时 1 分 12 秒。受击 1 次。受击于 0 分 14 秒，第 15 关。',
    srCut: '练习回顾。用时 3 分 0 秒。受击 1 次。受击于 0 分 14 秒，第 12 关。回顾在 3:00 处截断。',
    srZero: '练习回顾。用时 1 分 12 秒。受击 0 次。',
  },
};

function initScript(lang, savePatch) {
  const save = { ...SEED, ...(savePatch || {}) };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('nd.st.history');
    localStorage.removeItem('nd.st.last');
    localStorage.removeItem('nd.st.pracLast');
    localStorage.removeItem('nd.st.pracRuns');
    localStorage.removeItem('nd.st.pracBosses');
    localStorage.removeItem('nd.st.pracBossRecord');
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

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
let referenceCanvas = null;

async function openApp({ width, height, lang, savePatch = {}, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, savePatch));
  let apiCalls = 0;
  let externalCalls = 0;
  await context.route('**/api/**', (route) => {
    apiCalls += 1;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:')) externalCalls++;
  });
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  await page.evaluate(
    ({ cleared }) => {
      window.__neonDodge.debugSetToday('2026-12-17');
      window.__neonDodge.debugMergeCampaign({ levels: cleared, lateUnlocked: false });
    },
    { cleared: CLEARED },
  );
  return { context, page, errors, apiCalls: () => apiCalls, externalCalls: () => externalCalls };
}

async function openLevels(page) {
  if (await page.evaluate(() => window.__neonDodge.debugState().screen !== 'levels')) {
    await page.locator('#btn-levels').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels', { timeout: 8_000 });
}
async function waitScreen(page, screen) {
  await page.waitForFunction((expected) => window.__neonDodge.debugState().screen === expected, screen, { timeout: 8_000 });
}
async function waitPlaying(page) {
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'playing' && document.getElementById('app')?.dataset.state === 'playing',
    { timeout: 8_000 },
  );
}
async function storageSnapshot(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) out[key] = localStorage.getItem(key);
    }
    return out;
  });
}
async function pauseQuitToLevels(page) {
  await page.locator('#btn-pause').click();
  await waitScreen(page, 'paused');
  await page.locator('#btn-menu-pause').click();
  await waitScreen(page, 'levels');
}
async function reviewState(page) {
  return page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const q = (sel) => document.querySelector(sel);
    const card = q('#screen-practice-review .practice-review-card');
    const screen = $('screen-practice-review');
    const cs = (el) => {
      const s = getComputedStyle(el);
      return { animation: s.animationName, transition: s.transitionDuration, color: s.color, bg: s.backgroundColor };
    };
    const canvas = $('practice-review-canvas');
    let bright = 0;
    let dataUrl = '';
    let canvasHash = '';
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 2166136261;
      for (let i = 0; i < img.length; i += 4) {
        if (Math.abs(img[i] - 11) + Math.abs(img[i + 1] - 15) + Math.abs(img[i + 2] - 26) > 30) bright++;
        hash = Math.imul(hash ^ img[i], 16777619);
        hash = Math.imul(hash ^ img[i + 1], 16777619);
        hash = Math.imul(hash ^ img[i + 2], 16777619);
        hash = Math.imul(hash ^ img[i + 3], 16777619);
      }
      canvasHash = (hash >>> 0).toString(16);
      dataUrl = canvas.toDataURL();
    }
    const rect = card ? card.getBoundingClientRect() : null;
    const visible = Array.from(document.querySelectorAll('#screen-practice-review *')).filter((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    });
    const reds = visible
      .map((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor, s.borderTopColor, s.borderBottomColor, s.borderLeftColor, s.borderRightColor];
      })
      .flat()
      .filter((v) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || '');
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r >= 160 && r > g * 1.45 && r > b * 1.45;
      }).length;
    const animList = screen.getAnimations ? screen.getAnimations({ subtree: true }) : [];
    const screenAnims = animList.length;
    const screenAnimDetails = animList.map((a) => ({
      target: a.effect?.target?.id || a.effect?.target?.className || a.effect?.target?.tagName || '?',
      name: a.animationName || '',
      prop: a.transitionProperty || '',
    }));
    return {
      screen: window.__neonDodge.debugState().screen,
      title: $('practice-review-title')?.textContent ?? '',
      legendPath: $('practice-review-legend-path')?.textContent ?? '',
      legendHit: $('practice-review-legend-hit')?.textContent ?? '',
      time: $('practice-review-time')?.textContent ?? '',
      hits: $('practice-review-hits')?.textContent ?? '',
      best: $('practice-review-best')?.textContent ?? '',
      hitList: $('practice-review-hit-list')?.textContent ?? '',
      cutHidden: $('practice-review-cut')?.hidden,
      cutText: $('practice-review-cut')?.textContent ?? '',
      sr: $('practice-review-sr')?.textContent ?? '',
      srClass: $('practice-review-sr')?.className ?? '',
      emptyHidden: $('practice-review-empty')?.hidden,
      emptyText: $('practice-review-empty')?.textContent ?? '',
      bodyHidden: $('practice-review-body')?.hidden,
      clearHidden: $('btn-practice-review-clear')?.hidden,
      actionsHidden: $('practice-review-actions')?.hidden,
      confirmHidden: $('practice-review-confirm')?.hidden,
      confirmText: $('practice-review-confirm-text')?.textContent ?? '',
      canvasAria: canvas?.getAttribute('aria-hidden') ?? '',
      canvasRole: canvas?.getAttribute('role') ?? '',
      canvasBright: bright,
      canvasHash,
      canvasLength: dataUrl.length,
      screenStyle: cs(screen),
      cardStyle: cs(card),
      screenAnims,
      screenAnimDetails,
      reds,
      docSW: document.documentElement.scrollWidth,
      vw: innerWidth,
      cardRect: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, w: rect.width, h: rect.height, scrollH: card.scrollHeight, clientH: card.clientHeight } : null,
      buttons: {
        result: { hidden: $('btn-practice-review')?.hidden, text: $('btn-practice-review')?.textContent ?? '' },
        chain: { hidden: $('btn-chain-review')?.hidden, text: $('btn-chain-review')?.textContent ?? '' },
        levelsRowHidden: $('levels-practice-review')?.hidden,
        levelsBtn: { hidden: $('btn-levels-practice-review')?.hidden, text: $('btn-levels-practice-review')?.textContent ?? '' },
        introRowHidden: $('practice-review-row')?.hidden,
        introBtn: { hidden: $('btn-practice-review-intro')?.hidden, text: $('btn-practice-review-intro')?.textContent ?? '' },
      },
    };
  });
}

let failed = 0;
function checkCombo(cond, msg) {
  if (!cond) {
    failed++;
    console.error(`FAIL: ${msg}`);
  }
  ok(cond, msg);
}

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ];
  const calmPatch = { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, reduceMotion: true };

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const c = COPY[lang];
      const { context, page, errors, apiCalls, externalCalls } = await openApp({
        width: vp.width,
        height: vp.height,
        lang,
      });
      try {
        await openLevels(page);
        const before = await storageSnapshot(page);
        const debugBefore = await page.evaluate(() => {
          const d = window.__neonDodge.debugState();
          return { sparks: d.save.sparks, version: d.save.v };
        });
        eq(before['nd.st.pracLast'], undefined, `${scope}: no review key for a new player`);

        let st = await reviewState(page);
        checkCombo(st.buttons.result.hidden === true, `${scope}: result review button hidden for a new player`);
        checkCombo(st.buttons.chain.hidden === true, `${scope}: chain review button hidden for a new player`);
        checkCombo(st.buttons.levelsRowHidden === true, `${scope}: levels review row hidden for a new player`);
        checkCombo(st.buttons.levelsBtn.hidden === true, `${scope}: levels review button hidden for a new player`);
        checkCombo(st.buttons.levelsBtn.text === c.button, `${scope}: review button copy ${c.button} (${st.buttons.levelsBtn.text})`);

        // Practice intro entry: review row stays hidden until a run exists.
        await page.locator('.level-practice-btn[data-practice-level="15"]').click();
        await waitScreen(page, 'intro');
        checkCombo((await page.evaluate(() => document.getElementById('practice-review-row')?.hidden)) === true, `${scope}: practice entry review row hidden with no run`);
        await page.locator('#btn-intro-play').click();
        await waitPlaying(page);
        await page.waitForTimeout(750);
        checkCombo((await page.evaluate(() => localStorage.getItem('nd.st.pracLast'))) === null, `${scope}: no review saved before the run finishes`);

        // Finish the run with one death hit at 00:14 and a 01:12 result.
        await page.evaluate(() => {
          window.__neonDodge.debugSetTime(14);
          window.__neonDodge.debugKill(0);
          window.__neonDodge.debugPracticeFinish(72_000, true);
        });
        await waitScreen(page, 'practice-result');
        const storedRaw = await page.evaluate(() => localStorage.getItem('nd.st.pracLast'));
        const stored = JSON.parse(storedRaw);
        checkCombo(new TextEncoder().encode(storedRaw).length <= 6 * 1024, `${scope}: stored review <= 6 KB (${new TextEncoder().encode(storedRaw).length})`);
        eq(stored.timeMs, 72_000, `${scope}: stored time 72 s`);
        eq(stored.hits.length, 1, `${scope}: stored 1 hit`);
        eq(stored.hits[0].t, 14_000, `${scope}: hit time 14 s`);
        eq(stored.bestReach, 15, `${scope}: best reach 15`);
        checkCombo(stored.path.length >= 1 && stored.path.length <= 360, `${scope}: stored path within 360 (${stored.path.length})`);
        checkCombo(stored.path.every((p) => Array.isArray(p) && p.length === 3), `${scope}: compact path tuples`);
        checkCombo(Object.keys(stored.hits[0]).sort().join(',') === 't,x,y', `${scope}: hit shape {t,x,y}`);

        const afterRun = await storageSnapshot(page);
        const debugAfter = await page.evaluate(() => {
          const d = window.__neonDodge.debugState();
          return { sparks: d.save.sparks, version: d.save.v, screen: d.screen };
        });
        eq(debugAfter.sparks, debugBefore.sparks, `${scope}: 0 SPARKS change after run`);
        eq(debugAfter.version, 3, `${scope}: SAVE_VERSION 3`);
        eq(apiCalls(), 0, `${scope}: no /api call after run`);
        eq(externalCalls(), 0, `${scope}: no external request after run`);
        checkCombo(JSON.parse(afterRun['neonDodge.save']).sparks === debugBefore.sparks, `${scope}: save sparks unchanged`);
        checkCombo(afterRun['nd.st.history'] !== undefined, `${scope}: run history still written`);

        // Result card button opens the static review screen.
        await page.waitForTimeout(450);
        const resultBtn = await page.evaluate(() => {
          const btn = document.getElementById('btn-practice-review');
          const r = btn.getBoundingClientRect();
          return { hidden: btn.hidden, text: btn.textContent, w: r.width, h: r.height };
        });
        checkCombo(resultBtn.hidden === false && resultBtn.text === c.button, `${scope}: result Review last run visible (${resultBtn.text})`);
        checkCombo(resultBtn.h >= 47.4, `${scope}: result review button >= 48 px (${resultBtn.h})`);
        await page.locator('#btn-practice-review').click();
        await waitScreen(page, 'practice-review');

        st = await reviewState(page);
        eq(st.title, c.title, `${scope}: title exact`);
        eq(st.legendPath, c.path, `${scope}: path legend exact`);
        eq(st.legendHit, c.hit, `${scope}: hit legend exact`);
        eq(st.time, c.time('01:12'), `${scope}: time copy exact`);
        eq(st.hits, c.hits('1'), `${scope}: hits copy exact`);
        eq(st.best, c.best('15'), `${scope}: best reach copy exact`);
        eq(st.hitList, c.hitAt(1, '00:14'), `${scope}: hit line copy exact`);
        eq(st.sr, c.sr, `${scope}: static SR block exact`);
        eq(st.srClass, 'sr-only', `${scope}: SR block uses sr-only`);
        checkCombo(st.canvasAria === 'true', `${scope}: canvas aria-hidden true`);
        checkCombo(st.canvasRole === 'presentation', `${scope}: canvas role presentation`);
        checkCombo(st.canvasBright > 100, `${scope}: canvas has static drawing (${st.canvasBright})`);
        checkCombo(st.cutHidden === true, `${scope}: cut note hidden under 180 s`);
        checkCombo(st.emptyHidden === true && st.bodyHidden === false, `${scope}: body shown, empty hidden with run`);
        checkCombo(st.screenStyle.animation === 'none' && st.cardStyle.animation === 'none', `${scope}: no review animations`);
        checkCombo(st.screenStyle.transition.split(',').every((v) => v.trim() === '0s'), `${scope}: no review screen transition (${st.screenStyle.transition})`);
        checkCombo(st.cardStyle.transition.split(',').every((v) => v.trim() === '0s'), `${scope}: no review card transition (${st.cardStyle.transition})`);
        eq(st.screenAnims, 0, `${scope}: no running animations in review (${JSON.stringify(st.screenAnimDetails)})`);
        eq(st.reds, 0, `${scope}: no red in review`);
        checkCombo(st.docSW <= st.vw, `${scope}: no horizontal overflow (${st.docSW} <= ${st.vw})`);
        checkCombo(st.cardRect && st.cardRect.left >= 0 && st.cardRect.right <= st.vw + 0.5, `${scope}: card fits width`);
        checkCombo(st.cardRect && st.cardRect.top >= 0 && st.cardRect.bottom <= vp.height + 0.5, `${scope}: card fits height`);
        const data1 = st.canvasHash;
        await page.waitForTimeout(450);
        const st2 = await reviewState(page);
        eq(st2.canvasHash, data1, `${scope}: canvas is static over time (no moving trail)`);
        eq(st2.cardStyle.animation, 'none', `${scope}: card stays animation none`);

        // Back returns to the result card, then Back to levels shows the entry row.
        await page.locator('#btn-practice-review-back').click();
        await waitScreen(page, 'practice-result');
        await page.locator('#btn-practice-back').click();
        await waitScreen(page, 'levels');
        st = await reviewState(page);
        checkCombo(st.buttons.levelsRowHidden === false && st.buttons.levelsBtn.text === c.button, `${scope}: levels review row visible when a run exists`);
        await page.locator('#btn-levels-practice-review').click();
        await waitScreen(page, 'practice-review');
        eq((await reviewState(page)).title, c.title, `${scope}: levels row opens review`);
        await page.locator('#btn-practice-review-back').click();
        await waitScreen(page, 'levels');

        // Abort/quit mid-run saves nothing and keeps the previous review.
        const savedBeforeAbort = await page.evaluate(() => localStorage.getItem('nd.st.pracLast'));
        await page.evaluate(() => window.__neonDodge.debugStartPractice(15));
        await waitPlaying(page);
        await page.waitForTimeout(350);
        await pauseQuitToLevels(page);
        eq(await page.evaluate(() => localStorage.getItem('nd.st.pracLast')), savedBeforeAbort, `${scope}: quit discards active run`);

        // Clear uses two taps and removes only nd.st.pracLast.
        await page.locator('#btn-levels-practice-review').click();
        await waitScreen(page, 'practice-review');
        const beforeClear = await storageSnapshot(page);
        await page.locator('#btn-practice-review-clear').click();
        st = await reviewState(page);
        checkCombo(st.confirmHidden === false && st.confirmText === c.confirm, `${scope}: first clear tap shows confirm exact (${st.confirmText})`);
        checkCombo(st.actionsHidden === true, `${scope}: first clear tap hides actions`);
        eq(await page.evaluate(() => localStorage.getItem('nd.st.pracLast')), beforeClear['nd.st.pracLast'], `${scope}: first clear tap keeps storage`);
        await page.locator('#btn-practice-review-clear-cancel').click();
        st = await reviewState(page);
        checkCombo(st.confirmHidden === true && st.actionsHidden === false, `${scope}: cancel restores actions`);
        eq(await page.evaluate(() => localStorage.getItem('nd.st.pracLast')), beforeClear['nd.st.pracLast'], `${scope}: cancel keeps storage`);
        await page.locator('#btn-practice-review-clear').click();
        await page.locator('#btn-practice-review-clear-confirm').click();
        const afterClear = await storageSnapshot(page);
        eq(afterClear['nd.st.pracLast'], undefined, `${scope}: second clear tap removes nd.st.pracLast`);
        const keys = new Set([...Object.keys(beforeClear), ...Object.keys(afterClear)]);
        keys.delete('nd.st.pracLast');
        let othersEqual = true;
        for (const key of keys) if (beforeClear[key] !== afterClear[key]) othersEqual = false;
        checkCombo(othersEqual, `${scope}: clear touches no other storage key`);
        st = await reviewState(page);
        eq(st.screen, 'practice-review', `${scope}: clear stays on review screen`);
        checkCombo(st.emptyHidden === false && st.emptyText === c.empty, `${scope}: empty copy exact on review screen (${st.emptyText})`);
        checkCombo(st.bodyHidden === true && st.clearHidden === true, `${scope}: empty hides body and clear`);
        checkCombo(st.sr === c.empty, `${scope}: SR text becomes empty copy`);
        await page.locator('#btn-practice-review-back').click();
        await waitScreen(page, 'levels');
        st = await reviewState(page);
        checkCombo(st.buttons.levelsRowHidden === true && st.buttons.levelsBtn.hidden === true, `${scope}: new-player entry hidden again after clear`);
        checkCombo(st.buttons.result.hidden === true && st.buttons.chain.hidden === true, `${scope}: result and chain review buttons hidden after clear`);

        // Saved 180 s cut run: cut note + minimum 180 point/SR path + same static drawing.
        await page.evaluate((run) => localStorage.setItem('nd.st.pracLast', JSON.stringify(run)), CUT_RUN);
        await page.evaluate(() => window.__neonDodge.debugOpenPracticeReview());
        await waitScreen(page, 'practice-review');
        st = await reviewState(page);
        checkCombo(st.cutHidden === false && st.cutText === c.cut, `${scope}: cut note exact (${st.cutText})`);
        eq(st.time, c.time('03:00'), `${scope}: cut run time 03:00`);
        eq(st.best, c.best('12'), `${scope}: seeded best reach 12`);
        eq(st.sr, c.srCut, `${scope}: SR cut block exact`);
        if (!referenceCanvas) {
          referenceCanvas = st.canvasHash;
        } else eq(st.canvasHash, referenceCanvas, `${scope}: same static review drawing across modes/viewports`);
        await page.locator('#btn-practice-review-back').click();
        await waitScreen(page, 'levels');

        // Zero hits: legend keeps the hit symbol and the count line shows Hits: 0.
        await page.evaluate((run) => localStorage.setItem('nd.st.pracLast', JSON.stringify(run)), ZERO_HIT_RUN);
        await page.evaluate(() => window.__neonDodge.debugOpenPracticeReview());
        await waitScreen(page, 'practice-review');
        st = await reviewState(page);
        eq(st.hits, c.hits('0'), `${scope}: zero hits copy exact`);
        eq(st.legendHit, c.hit, `${scope}: hit legend kept with zero hits`);
        eq(st.hitList, '', `${scope}: no hit rows with zero hits`);
        eq(st.cutHidden, true, `${scope}: cut note hidden without cut`);
        eq(st.sr, c.srZero, `${scope}: SR zero hits block exact`);
        const legendSwatch = await page.evaluate(() => {
          const el = document.querySelector('#screen-practice-review .practice-review-swatch--hit');
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        checkCombo(legendSwatch === true, `${scope}: hit symbol visible with zero hits`);
        await page.locator('#btn-practice-review-back').click();
        await waitScreen(page, 'levels');

        // Boss Chain Practice follows the same review rule on finish.
        await page.evaluate(() => localStorage.removeItem('nd.st.pracLast'));
        const sparksBeforeChain = await page.evaluate(() => window.__neonDodge.debugState().save.sparks);
        await page.locator('#btn-chain-start').click();
        await waitPlaying(page);
        await page.evaluate(() => window.__neonDodge.debugWin(1000, 1000));
        await waitScreen(page, 'chain-countdown');
        await page.evaluate(() => window.__neonDodge.debugSkipChainCountdown());
        await waitPlaying(page);
        await page.evaluate(() => window.__neonDodge.debugKill(0));
        await waitScreen(page, 'chain-result');
        const chainStored = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.pracLast') || 'null'));
        checkCombo(chainStored !== null, `${scope}: chain finish saves a practice review`);
        checkCombo(chainStored && chainStored.bestReach === 30, `${scope}: chain review best reach 30 (${chainStored?.bestReach})`);
        checkCombo(chainStored && chainStored.hits.length === 1, `${scope}: chain review keeps the hit (${chainStored?.hits?.length})`);
        checkCombo(await page.evaluate(() => document.getElementById('btn-chain-review')?.hidden === false), `${scope}: chain result shows Review last run`);
        eq(await page.locator('#btn-chain-review').textContent(), c.button, `${scope}: chain review button text`);
        await page.locator('#btn-chain-review').click();
        await waitScreen(page, 'practice-review');
        st = await reviewState(page);
        eq(st.title, c.title, `${scope}: chain review opens the same static screen`);
        eq(st.best, c.best('30'), `${scope}: chain review best reach line`);
        eq(await page.evaluate(() => window.__neonDodge.debugState().save.sparks), sparksBeforeChain, `${scope}: 0 SPARKS change through chain review`);
        eq(await page.evaluate(() => window.__neonDodge.debugState().save.v), 3, `${scope}: save version stays 3 after chain review`);
        eq(apiCalls(), 0, `${scope}: stay 0 /api calls`);
        eq(externalCalls(), 0, `${scope}: stay 0 external requests`);
        eq(errors.length, 0, `${scope}: no page or console errors (${errors.join('; ')})`);
      } finally {
        await context.close();
      }
      console.log(`  PASS ${scope} (${checks} checks)`);
    }
  }

  // Calm Play + Reduce Motion: same static screen, no animations, same drawing.
  for (const combo of [
    { name: 'calm-rm-343-en', width: 343, height: 760, lang: 'en' },
    { name: 'calm-rm-1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const { context, page, errors, apiCalls, externalCalls } = await openApp({
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
      savePatch: calmPatch,
      reducedMotion: 'reduce',
    });
    try {
      await openLevels(page);
      const mode = await page.evaluate(() => ({
        calm: document.getElementById('app')?.dataset.calm,
        reduce: document.getElementById('app')?.dataset.reduceMotion,
      }));
      eq(mode.calm, 'true', `${combo.name}: Calm active`);
      eq(mode.reduce, 'true', `${combo.name}: Reduce Motion active`);
      await page.evaluate((run) => localStorage.setItem('nd.st.pracLast', JSON.stringify(run)), CUT_RUN);
      await page.evaluate(() => window.__neonDodge.debugOpenPracticeReview());
      await waitScreen(page, 'practice-review');
      const st = await reviewState(page);
      const c = COPY[combo.lang];
      eq(st.title, c.title, `${combo.name}: title exact`);
      eq(st.time, c.time('03:00'), `${combo.name}: time exact`);
      eq(st.cutHidden, false, `${combo.name}: cut note visible`);
      eq(st.sr, c.srCut, `${combo.name}: SR exact`);
      checkCombo(st.screenStyle.animation === 'none' && st.cardStyle.animation === 'none', `${combo.name}: static animation none`);
      checkCombo(st.screenStyle.transition.split(',').every((v) => v.trim() === '0s'), `${combo.name}: transition none`);
      eq(st.screenAnims, 0, `${combo.name}: no DOM animations`);
      eq(st.reds, 0, `${combo.name}: no red`);
      eq(st.canvasHash, referenceCanvas, `${combo.name}: same static drawing as normal mode`);
      await page.waitForTimeout(350);
      eq((await reviewState(page)).canvasHash, st.canvasHash, `${combo.name}: canvas stays static`);
      eq(apiCalls(), 0, `${combo.name}: 0 /api calls`);
      eq(externalCalls(), 0, `${combo.name}: 0 external requests`);
      eq(errors.length, 0, `${combo.name}: no page or console errors`);
    } finally {
      await context.close();
    }
    console.log(`  PASS ${combo.name}`);
  }

  if (failed > 0) throw new Error(`${failed} checks failed`);
  console.log(`\nPRACTICE REVIEW BROWSER CHECK (343/1024, EN/zh, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
