#!/usr/bin/env node
/**
 * Browser check for Pass E DAILY CHALLENGE RUN at 343 px and 1024 px, EN + zh-Hans,
 * plus Calm (no sound) and Reduce Motion (static scores/layout).
 * Run after `npm run build`: node tests/browser/daily-challenge-run.mjs
 * Starts a local Vite dev server (?debug) on a free port and mocks all /api/** requests.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-daily-challenge.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-daily-challenge');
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
  v: 1,
  best: 12345,
  sparks: 5000,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
  },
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
};

const initScript = (lang, overrides = {}) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LiveQA717');
  const s = { ...${JSON.stringify(SEED)}, ...${JSON.stringify(overrides)} };
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.removeItem('nd.dcday');
  localStorage.removeItem('nd.dcbest');
  localStorage.removeItem('nd.weeklyGoalRuns');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
} catch (e) {} })();`;

const EXPECT = {
  en: {
    title: 'DAILY CHALLENGE',
    note: 'ONE FIXED RUN TODAY',
    best: (n) => `BEST TODAY ${n}`,
    tries: (n) => `TRIES LEFT ${n}`,
    play: 'START RUN',
    done: 'TRIES DONE',
  },
  zh: {
    title: '每日挑战',
    note: '今日固定路线',
    best: (n) => `今日最佳 ${n}`,
    tries: (n) => `剩余次数 ${n}`,
    play: '开始',
    done: '次数用完',
  },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}

async function openApp(browser, { width, height, lang, overrides = {} }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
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

async function clickDaily(page) {
  await page.locator('#btn-daily').click();
  await waitState(page, 'daily');
  await page.waitForSelector('#daily-challenge-run');
}

async function cardMetrics(page) {
  return page.evaluate(() => {
    const card = document.getElementById('daily-challenge-run');
    const title = card.querySelector('.dc-card__title');
    const note = card.querySelector('.dc-card__note');
    const best = card.querySelector('.dc-card__best');
    const tries = card.querySelector('.dc-card__tries');
    const btn = card.querySelector('button.dc-start');
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const visibleText = (root, selector) => {
      const els = Array.from(root.querySelectorAll(selector));
      const el = els.find((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0);
      return el ? (el.textContent ?? '').trim() : '';
    };
    const cs = getComputedStyle(card);
    const tcs = getComputedStyle(title);
    const ncs = getComputedStyle(note);
    const scs = getComputedStyle(best);
    const bcs = getComputedStyle(btn);
    const red = [];
    for (const el of [card, ...card.querySelectorAll('*')]) {
      const c = getComputedStyle(el);
      for (const v of [c.color, c.backgroundColor, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.borderRightColor]) {
        const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m && Number(m[1]) > 180 && Number(m[2]) < 100 && Number(m[3]) < 100) red.push(v);
      }
    }
    const dailyList = document.getElementById('daily-list');
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      card: R(card),
      paddingTop: cs.paddingTop,
      paddingLeft: cs.paddingLeft,
      radius: cs.borderTopLeftRadius,
      bg: cs.backgroundColor,
      color: cs.color,
      titleFont: tcs.fontSize,
      statFont: scs.fontSize,
      noteColor: ncs.color,
      title: R(title),
      note: R(note),
      best: R(best),
      tries: R(tries),
      btn: R(btn),
      btnBg: bcs.backgroundColor,
      btnColor: bcs.color,
      btnDisabled: btn.disabled,
      titleAnim: tcs.animationName,
      titleTransition: tcs.transitionDuration,
      btnAnim: bcs.animationName,
      btnTransition: bcs.transitionDuration,
      childCount: dailyList.children.length,
      thirdId: dailyList.children[2]?.id,
      mediaCount: card.querySelectorAll('img, svg, picture').length,
      visible: {
        title: visibleText(card, '.dc-card__title .dc-en, .dc-card__title .dc-zh'),
        note: visibleText(card, '.dc-card__note .dc-en, .dc-card__note .dc-zh'),
        best: visibleText(card, '.dc-card__best .dc-en, .dc-card__best .dc-zh'),
        tries: visibleText(card, '.dc-card__tries .dc-en, .dc-card__tries .dc-zh'),
        btn: visibleText(btn, '.dc-start__en, .dc-start__zh'),
      },
      innerText: card.innerText.trim(),
      red,
    };
  });
}

async function resultMetrics(page) {
  return page.evaluate(() => {
    const screen = document.getElementById('screen-daily-result');
    const card = screen.querySelector('.dc-result-card');
    const title = screen.querySelector('.dc-result-title');
    const score = document.getElementById('daily-result-score');
    const play = document.getElementById('btn-daily-result-play');
    const back = document.getElementById('btn-daily-result-back');
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const cs = getComputedStyle(card);
    const red = [];
    for (const el of [screen, ...screen.querySelectorAll('*')]) {
      const c = getComputedStyle(el);
      for (const v of [c.color, c.backgroundColor, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.borderRightColor]) {
        const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m && Number(m[1]) > 180 && Number(m[2]) < 100 && Number(m[3]) < 100) red.push(v);
      }
    }
    return {
      vw: innerWidth,
      scrollW: document.documentElement.scrollWidth,
      card: R(card),
      bg: cs.backgroundColor,
      color: cs.color,
      scoreText: (score.textContent ?? '').trim(),
      scoreFinal: score.getAttribute('data-final'),
      playText: (play.textContent ?? '').trim(),
      playDisabled: play.disabled,
      playRect: R(play),
      backRect: R(back),
      playAnim: getComputedStyle(play).animationName,
      playTransition: getComputedStyle(play).transitionDuration,
      titleAnim: getComputedStyle(title).animationName,
      titleTransition: getComputedStyle(title).transitionDuration,
      innerText: screen.innerText.trim(),
      red,
    };
  });
}

async function checkCardLayout(m, { width, lang }) {
  const t = EXPECT[lang];
  eq(m.vw, width, `viewport ${width}`);
  ok(m.scrollW <= width, `no horizontal overflow at ${width}: ${m.scrollW}`);
  eq(m.radius, '16px', 'card radius 16');
  eq(m.paddingTop, '12px', 'card padding 12');
  eq(m.bg, 'rgb(11, 15, 26)', 'BG #0B0F1A');
  eq(m.color, 'rgb(245, 247, 255)', 'TEXT #F5F7FF');
  eq(m.noteColor, 'rgb(46, 230, 214)', 'ACCENT #2EE6D6 on note');
  if (!m.btnDisabled) eq(m.btnBg, 'rgb(46, 230, 214)', 'ACCENT #2EE6D6 on button');
  eq(m.titleFont, '16px', 'title 16 px');
  eq(m.statFont, '14px', 'stats 14 px');
  eq(m.mediaCount, 0, 'plain text card: no image/svg');
  eq(m.thirdId, 'daily-challenge-run', 'Daily Challenge Run is third card');
  ok(m.childCount >= 5, 'card is before the quests section');
  ok(m.btn.h >= 44, `button min touch 44: ${m.btn.h}`);
  eq(m.btn.h, 48, 'button 48 high');
  ok(m.red.length === 0, `no red in card: ${m.red.join(', ')}`);
  eq(m.visible.title, t.title, 'visible title');
  eq(m.visible.note, t.note, 'visible note');
  ok(!/SPARKS|reward|chest|badge|leaderboard|rank|percent|countdown|midnight|ends in|all-time/i.test(m.innerText), 'card has no forbidden text');
  ok(!/[\u4e00-\u9fff]/.test(m.innerText) || lang === 'zh', 'EN card shows no Chinese');
  if (lang === 'zh') {
    ok(/[\u4e00-\u9fff]/.test(m.innerText), 'zh card shows Chinese');
    ok(!m.innerText.includes('DAILY CHALLENGE') && !m.innerText.includes('START RUN'), 'zh card hides EN copy');
  } else {
    ok(!m.innerText.includes('每日挑战') && !m.innerText.includes('开始'), 'EN card hides zh copy');
  }
  if (width === 343) {
    ok(Math.abs(m.card.x - 16) <= 0.75, `343 left margin 16: ${m.card.x}`);
    ok(Math.abs(m.card.w - 311) <= 0.75, `343 card width 311: ${m.card.w}`);
    ok(Math.abs(m.card.right - (343 - 16)) <= 0.75, `343 right margin 16: ${m.card.right}`);
    ok(Math.abs(parseFloat(m.paddingLeft) - 12) <= 0.5, `343 card padding 12: ${m.paddingLeft}`);
    ok(Math.abs(m.btn.w - 280) <= 0.75, `343 button width 280: ${m.btn.w}`);
    ok(Math.abs(m.btn.h - 48) <= 0.75, '343 button height 48');
    ok(m.btn.x >= m.card.x + 11.5 && m.btn.right <= m.card.right - 11.5, '343 button inside card padding');
    ok(m.best.bottom <= m.tries.y + 1, '343 stats stack as two lines');
  } else {
    ok(Math.abs(m.card.w - 956) <= 0.75, `1024 card max 956: ${m.card.w}`);
    ok(m.card.x >= 32 && m.card.x <= 35.5, `1024 side margin 32-34: ${m.card.x}`);
    ok(Math.abs(m.card.right - m.card.x - m.card.w) <= 1, 'card width math');
    eq(m.btn.w, 160, '1024 button width 160');
    eq(m.btn.h, 48, '1024 button height 48');
    ok(Math.abs(m.best.y - m.tries.y) <= 2, `1024 stats in one row best=${JSON.stringify(m.best)} tries=${JSON.stringify(m.tries)}`);
    ok(m.best.right <= m.tries.x, '1024 best before tries');
    ok(m.title.right <= m.best.x, '1024 title left of stats');
    ok(m.btn.x > m.tries.right, '1024 button right of stats');
    ok(m.btn.right <= m.card.right - 10, '1024 button inside card');
  }
}

async function checkResult(m, { width, lang, expectedBest, expectedTries, playLabel, scoreDigits }) {
  const t = EXPECT[lang];
  ok(m.scrollW <= width, `result no horizontal overflow at ${width}`);
  eq(m.bg, 'rgb(11, 15, 26)', 'result BG #0B0F1A');
  eq(m.color, 'rgb(245, 247, 255)', 'result TEXT #F5F7FF');
  ok(m.red.length === 0, `result no red: ${m.red.join(', ')}`);
  ok(m.scoreText.replace(/,/g, '') === String(scoreDigits), `result score text ${m.scoreText} = ${scoreDigits}`);
  eq(m.scoreFinal, String(scoreDigits), 'result score data-final');
  ok(m.innerText.includes(t.best(expectedBest)), `result visible ${t.best(expectedBest)}`);
  ok(m.innerText.includes(t.tries(expectedTries)), `result visible ${t.tries(expectedTries)}`);
  ok(m.playText.includes(playLabel), `result play label ${playLabel}`);
  ok(!/SPARKS|reward|chest|badge|leaderboard|rank|percent|%|countdown|midnight|ends in|all-time/i.test(m.innerText), 'result no forbidden text');
  ok(m.playRect.h >= 44 && m.backRect.h >= 44, 'result buttons >=44 touch');
  ok(m.playRect.x >= m.card.x && m.playRect.right <= m.card.right && m.backRect.right <= m.card.right, 'result buttons inside card');
}

async function runStandard(browser, width, height, lang) {
  const { context, page, requests } = await openApp(browser, { width, height, lang });
  const t = EXPECT[lang];
  const scope = `${width}-${lang}`;
  try {
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), DAY);
    await clickDaily(page);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), `${DAY}|0`, `${scope} fresh day stored`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '0', `${scope} fresh best 0`);

    let m = await cardMetrics(page);
    await checkCardLayout(m, { width, lang });
    eq(m.visible.best, t.best(0), `${scope} initial best`);
    eq(m.visible.tries, t.tries(3), `${scope} initial tries`);
    eq(m.visible.btn, t.play, `${scope} initial play`);
    ok(!m.innerText.includes('12345') && !m.innerText.includes('12,345'), `${scope} card shows no all-time best`);

    const saveBefore = await page.evaluate(() => JSON.stringify(window.__neonDodge.debugState().save));
    const sparksBeforeRun = await page.evaluate(() => window.__neonDodge.debugState().save.sparks);
    const questsBefore = await page.evaluate(() => JSON.stringify(window.__neonDodge.debugState().quests.view));
    const campaignBefore = await page.evaluate(() => localStorage.getItem('neonDodge.campaign'));
    const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());

    await page.locator('#daily-challenge-run .dc-start').click();
    await waitState(page, 'playing');
    let st = await page.evaluate(() => window.__neonDodge.debugState());
    ok(st.dailyChallenge.active, `${scope} daily active`);
    eq(st.dailyChallenge.triesUsed, 1, `${scope} try 1 used`);
    eq(st.patternModifier, 'none', `${scope} no modifier cycle`);
    eq(st.dailyChallenge.engineDailyMode, true, `${scope} engine daily mode`);
    ok(st.dailyChallenge.planPreview.length > 0, `${scope} plan preview exists`);
    ok(
      st.dailyChallenge.planPreview.every((e) => e.atMs < 60000 && e.gap >= 128 && e.gap <= 260 && e.speed >= 320 && e.speed <= 1400),
      `${scope} plan bounds`,
    );
    eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), `${DAY}|1`, `${scope} try 1 stored`);

    await page.waitForTimeout(1150);
    st = await page.evaluate(() => window.__neonDodge.debugState());
    ok(st.speed <= 1400 && st.speed >= 320, `${scope} live speed in bounds: ${st.speed}`);
    ok(st.obstacles.every((o) => o.kind === 'slab' && o.vy >= 320 && o.vy <= 1400), `${scope} only seeded slabs in live run`);

    await page.evaluate(() => window.__neonDodge.debugKill(1234));
    await waitState(page, 'daily-result');
    await wait(700);
    let r = await resultMetrics(page);
    await checkResult(r, { width, lang, expectedBest: 1234, expectedTries: 2, playLabel: t.play, scoreDigits: 1234 });
    ok(!r.innerText.includes('12345') && !r.innerText.includes('12,345'), `${scope} result shows no all-time best`);
    st = await page.evaluate(() => window.__neonDodge.debugState());
    eq(st.dailyChallenge.result?.ended, 'hit', `${scope} ended hit`);
    eq(st.dailyChallenge.result?.best, 1234, `${scope} best 1234`);
    eq(st.dailyChallenge.result?.triesLeft, 2, `${scope} tries left 2`);
    eq(st.dailyChallenge.weeklyGoalRuns, 1, `${scope} weekly hook +1`);
    eq(st.save.sparks, sparksBeforeRun, `${scope} 0 SPARKS paid`);
    eq(st.save.best, 12345, `${scope} all-time best untouched`);
    eq(JSON.stringify(st.save), saveBefore, `${scope} save untouched by daily run`);
    eq(JSON.stringify(st.quests.view), questsBefore, `${scope} daily quest untouched`);
    eq(await page.evaluate(() => localStorage.getItem('neonDodge.campaign')), campaignBefore, `${scope} campaign/badges untouched`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '1234', `${scope} best today stored`);
    const expectedKeys = [...keysBefore];
    if (!expectedKeys.includes('nd.st.last')) expectedKeys.push('nd.st.last');
    if (!expectedKeys.includes('nd.st.history')) expectedKeys.push('nd.st.history');
    expectedKeys.sort();
    eq(JSON.stringify(await page.evaluate(() => Object.keys(localStorage).sort())), JSON.stringify(expectedKeys), `${scope} no extra keys`);
    eq(await page.evaluate(() => localStorage.getItem('nd.st.last')), 'daily', `${scope} continue key remembers daily`);
    eq(JSON.stringify(st.boardLastSubmit), 'null', `${scope} no leaderboard submit`);

    await page.locator('#btn-daily-result-back').click();
    await waitState(page, 'daily');
    m = await cardMetrics(page);
    eq(m.visible.best, t.best(1234), `${scope} card best updated`);
    eq(m.visible.tries, t.tries(2), `${scope} card tries updated`);

    // Try 2: lower score does not replace best today.
    await page.locator('#daily-challenge-run .dc-start').click();
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugKill(600));
    await waitState(page, 'daily-result');
    await wait(700);
    r = await resultMetrics(page);
    await checkResult(r, { width, lang, expectedBest: 1234, expectedTries: 1, playLabel: t.play, scoreDigits: 600 });
    st = await page.evaluate(() => window.__neonDodge.debugState());
    eq(st.dailyChallenge.result?.best, 1234, `${scope} best stays highest today`);
    eq(st.dailyChallenge.weeklyGoalRuns, 2, `${scope} weekly hook +1 second`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '1234', `${scope} stored best still 1234`);
    await page.locator('#btn-daily-result-back').click();
    await waitState(page, 'daily');
    m = await cardMetrics(page);
    eq(m.visible.best, t.best(1234), `${scope} card best after lower score`);
    eq(m.visible.tries, t.tries(1), `${scope} card tries 1`);

    // Try 3: Pause -> Quit uses one try, scores 0, no weekly credit, returns to hub.
    await page.locator('#daily-challenge-run .dc-start').click();
    await waitState(page, 'playing');
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    const pauseBest = await page.locator('#pause-best').textContent();
    ok((pauseBest ?? '').includes('1,234') && !(pauseBest ?? '').includes('12,345'), `${scope} pause best is today only: ${pauseBest}`);
    await page.locator('#btn-menu-pause').click();
    await waitState(page, 'daily');
    st = await page.evaluate(() => window.__neonDodge.debugState());
    eq(st.dailyChallenge.triesUsed, 3, `${scope} try 3 used`);
    eq(st.dailyChallenge.triesLeft, 0, `${scope} tries left 0`);
    eq(st.dailyChallenge.weeklyGoalRuns, 2, `${scope} quit no weekly credit`);
    eq(st.dailyChallenge.result?.ended, 'quit', `${scope} quit recorded`);
    eq(st.dailyChallenge.result?.score, 0, `${scope} quit score 0`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), `${DAY}|3`, `${scope} stored 3 tries`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '1234', `${scope} quit keeps best`);
    m = await cardMetrics(page);
    await checkCardLayout(m, { width, lang });
    eq(m.visible.best, t.best(1234), `${scope} done card best`);
    eq(m.visible.tries, t.tries(0), `${scope} done card tries`);
    eq(m.visible.btn, t.done, `${scope} done button copy`);
    eq(m.btnDisabled, true, `${scope} done button disabled`);
    await page.locator('#daily-challenge-run .dc-start').evaluate((el) => el.click());
    await waitState(page, 'daily');
    eq((await page.evaluate(() => window.__neonDodge.debugState())).dailyChallenge.triesUsed, 3, `${scope} done card cannot start`);

    // Forward jump: reset once for current date.
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), NEXT);
    await clickDaily(page);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), `${NEXT}|0`, `${scope} forward jump stored day|0`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '0', `${scope} forward jump resets best`);
    m = await cardMetrics(page);
    eq(m.visible.best, t.best(0), `${scope} forward card best 0`);
    eq(m.visible.tries, t.tries(3), `${scope} forward card tries 3`);
    eq(m.visible.btn, t.play, `${scope} forward card play re-enabled`);

    // Clock back: keep stored date/tries/best, no extra tries/reset.
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await page.evaluate((day) => {
      localStorage.setItem('nd.dcday', '2026-12-20|2');
      localStorage.setItem('nd.dcbest', '777');
      window.__neonDodge.debugSetToday(day);
    }, DAY);
    await clickDaily(page);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), '2026-12-20|2', `${scope} clock back keeps day/tries`);
    eq(await page.evaluate(() => localStorage.getItem('nd.dcbest')), '777', `${scope} clock back keeps best`);
    m = await cardMetrics(page);
    eq(m.visible.best, t.best(777), `${scope} clock back card best`);
    eq(m.visible.tries, t.tries(1), `${scope} clock back card tries`);
    st = await page.evaluate(() => window.__neonDodge.debugState());
    eq(st.dailyChallenge.dateKey, '2026-12-20', `${scope} clock back date key`);
    eq(st.dailyChallenge.triesUsed, 2, `${scope} clock back tries 2`);

    eq(requests.length, 0, `${scope} no network calls: ${requests.join(' | ')}`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
}

async function runCalm(browser, width, height) {
  const { context, page, requests } = await openApp(browser, {
    width,
    height,
    lang: 'en',
    overrides: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true },
  });
  const scope = `${width}-calm`;
  try {
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), DAY);
    await clickDaily(page);
    eq(await page.evaluate(() => document.getElementById('app').dataset.calm), 'true', `${scope} calm mode active`);
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#daily-challenge-run .dc-start').click();
    await waitState(page, 'playing');
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await page.locator('#btn-resume').click();
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugKill(500));
    await waitState(page, 'daily-result');
    await wait(120);
    const score = await page.locator('#daily-result-score').textContent();
    eq((score ?? '').replace(/,/g, ''), '500', `${scope} calm result static/score`);
    const stats = await page.evaluate(() => window.__neonDodge.debugState().audio);
    eq(stats.calm, true, `${scope} audio calm flag`);
    eq(stats.played, 0, `${scope} no sound in Calm: ${stats.played} ${stats.recent.join(',')}`);
    await page.locator('#btn-daily-result-back').click();
    await waitState(page, 'daily');
    eq((await page.evaluate(() => window.__neonDodge.debugState().audio)).played, 0, `${scope} no sound on back`);
    eq(requests.length, 0, `${scope} no network`);
  } finally {
    await context.close();
  }
}

async function runReducedMotion(browser, width, height, lang) {
  const { context, page, requests } = await openApp(browser, {
    width,
    height,
    lang,
    overrides: { reduceMotion: true },
  });
  const scope = `${width}-${lang}-rm`;
  try {
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), DAY);
    await clickDaily(page);
    eq(await page.evaluate(() => document.getElementById('app').dataset.reduceMotion), 'true', `${scope} RM flag`);
    let m = await cardMetrics(page);
    await checkCardLayout(m, { width, lang });
    eq(m.titleAnim, 'none', `${scope} RM title has no motion`);
    eq(m.btnAnim, 'none', `${scope} RM button has no motion`);
    eq(m.titleTransition, '0s', `${scope} RM title no transition`);
    eq(m.btnTransition, '0s', `${scope} RM button no transition`);
    await page.locator('#daily-challenge-run .dc-start').click();
    await waitState(page, 'playing');
    await page.evaluate(() => window.__neonDodge.debugKill(4321));
    await waitState(page, 'daily-result');
    const r = await resultMetrics(page);
    await checkResult(r, { width, lang, expectedBest: 4321, expectedTries: 2, playLabel: EXPECT[lang].play, scoreDigits: 4321 });
    eq(r.titleAnim, 'none', `${scope} RM result title no motion`);
    eq(r.playAnim, 'none', `${scope} RM result button no motion`);
    eq(r.titleTransition, '0s', `${scope} RM result title no transition`);
    eq(r.playTransition, '0s', `${scope} RM result button no transition`);
    eq(requests.length, 0, `${scope} no network`);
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
      await runStandard(browser, vp.width, vp.height, lang);
    }
    await runCalm(browser, vp.width, vp.height);
    await runReducedMotion(browser, vp.width, vp.height, 'en');
  }
  console.log(`PASS daily-challenge-run browser checks (${checks} checks, 343/1024 EN+zh, Calm, RM)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
