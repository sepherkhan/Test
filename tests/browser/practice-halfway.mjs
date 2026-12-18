#!/usr/bin/env node
/**
 * Browser check for Pass F HALFWAY PRACTICE at 343 px and 1024 px, EN + zh-Hans.
 * Run from the repo root: node tests/browser/practice-halfway.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-practice-halfway.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-practice-halfway');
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

const PORT = Number(process.env.PHALF_PORT || 3218);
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
  '2': { cleared: true, stars: 2, best: 1100 },
  '15': { cleared: true, stars: 2, best: 1200 },
  '30': { cleared: true, stars: 2, best: 1300 },
  '45': { cleared: true, stars: 2, best: 1400 },
  '60': { cleared: true, stars: 2, best: 1500 },
  '75': { cleared: true, stars: 2, best: 1600 },
};

function initScript(lang, savePatch) {
  const save = { ...SEED, ...(savePatch || {}) };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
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
function near(actual, expected, tolerance, msg) {
  ok(Math.abs(actual - expected) <= tolerance, `${msg} (got ${actual}, expected ~${expected} ±${tolerance})`);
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
  let apiCalls = 0;
  await context.route('**/api/**', (route) => {
    apiCalls += 1;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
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
  return { context, page, errors, apiCalls: () => apiCalls };
}

async function openLevels(page) {
  if (await page.evaluate(() => window.__neonDodge.debugState().screen !== 'levels')) {
    await page.locator('#btn-levels').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels', { timeout: 8_000 });
}

async function inspectLevels(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const cell = document.querySelector('.level-tile[data-level="15"]')?.parentElement;
    const tile = cell?.querySelector('.level-tile');
    const half = cell?.querySelector('.level-halfway-btn');
    const practice = cell?.querySelector('.level-practice-btn');
    const cell3 = document.querySelector('.level-tile[data-level="3"]')?.parentElement;
    const cell1 = document.querySelector('.level-tile[data-level="1"]')?.parentElement;
    const hs = half ? getComputedStyle(half) : null;
    return {
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      htmlLang: document.documentElement.lang,
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      buttons: Array.from(document.querySelectorAll('.level-halfway-btn')).map((b) => b.dataset.halfwayLevel),
      halfText: half?.textContent ?? '',
      practiceText: practice?.textContent ?? '',
      half: half ? rect(half) : null,
      tile: tile ? rect(tile) : null,
      practice: practice ? rect(practice) : null,
      cellGap: cell ? getComputedStyle(cell).rowGap || getComputedStyle(cell).gap : '',
      halfCssHeight: hs?.height ?? '',
      halfAnimation: hs?.animationName ?? '',
      halfTransition: hs?.transitionDuration ?? '',
      cell3Half: cell3?.querySelector('.level-halfway-btn') ? true : false,
      cell1Half: cell1?.querySelector('.level-halfway-btn') ? true : false,
      cell1Practice: cell1?.querySelector('.level-practice-btn') ? true : false,
    };
  });
}

async function waitPlaying(page) {
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'playing' && document.getElementById('app')?.dataset.state === 'playing',
    { timeout: 8_000 },
  );
}

async function pauseQuitToLevels(page) {
  await page.locator('#btn-pause').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', { timeout: 5_000 });
  await page.locator('#btn-menu-pause').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels', { timeout: 5_000 });
}

async function startFromLevel(page, level) {
  await page.locator(`.level-halfway-btn[data-halfway-level="${level}"]`).scrollIntoViewIfNeeded();
  await page.locator(`.level-halfway-btn[data-halfway-level="${level}"]`).click();
  await waitPlaying(page);
}

async function runState(page) {
  return page.evaluate(() => {
    const g = window.__neonDodge;
    const d = g.debugState();
    const e = g.engine;
    const badge = document.getElementById('practice-badge');
    const br = badge.getBoundingClientRect();
    const bossHud = document.getElementById('boss-hud');
    const hr = bossHud.getBoundingClientRect();
    const bcs = getComputedStyle(badge);
    return {
      screen: d.screen,
      time: d.time,
      practice: d.practice,
      playerX: d.playerX,
      playerY: d.playerY,
      obstacles: d.obstacles.length,
      quests: { runId: d.quests.runId, prog: { ...d.quests.prog } },
      sparks: d.save.sparks,
      lastSparks: d.lastSparks,
      runCommitted: d.runCommitted,
      badge: {
        hidden: badge.hidden,
        text: badge.textContent,
        display: bcs.display,
        visibility: bcs.visibility,
        animationName: bcs.animationName,
        transitionDuration: bcs.transitionDuration,
        rect: { top: br.top, bottom: br.bottom, left: br.left, right: br.right, width: br.width, height: br.height },
      },
      appHalfway: document.getElementById('app')?.classList.contains('is-practice-halfway'),
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      bossBarNow: document.getElementById('boss-bar').getAttribute('aria-valuenow'),
      bossLostPips: document.querySelectorAll('#boss-bar i.is-lost').length,
      bossHud: { hidden: bossHud.hidden, top: hr.top },
      boss3: { pips: e.boss3Info.pips, total: e.boss3Info.totalPips, nextWaveAt: e.boss3Info.nextWaveAt, wavesSpawned: e.boss3Info.wavesSpawned },
      boss4: { pips: e.boss4Info.pips, total: e.boss4Info.totalPips, nextGateAt: e.boss4Info.nextGateAt, wavesSpawned: e.boss4Info.wavesSpawned },
      boss5: e.boss5Info ? { pips: e.boss5Info.pips, total: e.boss5Info.totalPips, nextBeatAt: e.boss5Info.nextBeatAt, activeKind: e.boss5Info.activeKind } : null,
      gauntlet: e.gauntletInfo,
    };
  });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const g = window.__neonDodge;
    const d = g.debugState();
    const storage = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) storage[key] = localStorage.getItem(key);
    }
    return {
      save: JSON.stringify(d.save),
      quests: JSON.stringify({ runId: d.quests.runId, prog: d.quests.prog }),
      sparks: d.save.sparks,
      storage,
    };
  });
}

const TEXT = {
  en: { halfway: 'From halfway', badge: 'Practice, no rewards', practice: 'PRACTICE' },
  zh: { halfway: '从中点开始', badge: '练习模式，无奖励', practice: '练习' },
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const COMBOS = [];
  for (const vp of [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) COMBOS.push({ ...vp, lang });
  }
  COMBOS.push(
    {
      name: 'calm-rm-343-en',
      width: 343,
      height: 760,
      lang: 'en',
      savePatch: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    },
    {
      name: 'calm-rm-1024-zh',
      width: 1024,
      height: 768,
      lang: 'zh',
      savePatch: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    },
  );

  for (const combo of COMBOS) {
    const scope = combo.name || `${combo.width}-${combo.lang}`;
    const t = TEXT[combo.lang];
    const { context, page, errors, apiCalls } = await openApp(browser, combo);
    try {
      await openLevels(page);
      const layout = await inspectLevels(page);
      eq(layout.htmlLang, combo.lang === 'zh' ? 'zh-CN' : 'en', `${scope}: html lang`);
      eq(layout.appCalm, combo.savePatch?.calmPlay ? 'true' : 'false', `${scope}: Calm dataset`);
      eq(layout.appReduce, combo.savePatch?.reduceMotion ? 'true' : 'false', `${scope}: Reduce Motion dataset`);
      ok(layout.docSW <= layout.vw, `${scope}: no horizontal overflow (${layout.docSW} <= ${layout.vw})`);
      eq(layout.buttons.join(','), '1,2,15,30,45,60,75', `${scope}: halfway button only on cleared levels`);
      eq(layout.cell3Half, false, `${scope}: uncleared level hides halfway button`);
      eq(layout.cell1Half, true, `${scope}: cleared non-boss level shows halfway button`);
      eq(layout.cell1Practice, false, `${scope}: non-boss level has no PRACTICE button`);
      eq(layout.halfText, t.halfway, `${scope}: halfway button text`);
      eq(layout.practiceText, t.practice, `${scope}: PRACTICE button label unchanged`);
      near(layout.half.height, 48, 0.8, `${scope}: halfway button height 48 px`);
      eq(layout.halfCssHeight, '48px', `${scope}: halfway CSS height 48 px`);
      near(layout.half.top - layout.tile.bottom, 12, 0.9, `${scope}: 12 px gap under Play`);
      near(layout.practice.top - layout.half.bottom, 12, 0.9, `${scope}: 12 px gap above PRACTICE`);
      near(layout.half.left, layout.tile.left, 0.8, `${scope}: halfway aligns left with tile`);
      near(layout.half.width, layout.tile.width, 0.8, `${scope}: halfway matches tile width`);
      eq(layout.halfAnimation, 'none', `${scope}: halfway button static`);
      eq(layout.halfTransition, '0s', `${scope}: halfway button no transition`);

      const before = await snapshot(page);
      const apiBefore = apiCalls();
      await startFromLevel(page, 45);
      let s = await runState(page);
      eq(s.screen, 'playing', `${scope}: halfway starts gameplay directly`);
      eq(s.practice.active, true, `${scope}: practice active`);
      eq(s.practice.halfway, true, `${scope}: halfway flag active`);
      eq(s.practice.level, 45, `${scope}: starts the picked level`);
      eq(s.practice.halfwaySeconds, 37, `${scope}: L45 halfway is 37 s`);
      near(s.time, 37, 0.7, `${scope}: L45 timer starts at half-way`);
      eq(s.playerX, 500, `${scope}: player starts at normal X`);
      eq(s.playerY, 850, `${scope}: player starts at normal Y`);
      eq(s.obstacles, 0, `${scope}: no hazards at the first frame`);
      eq(s.badge.hidden, false, `${scope}: badge shown for the run`);
      eq(s.badge.text, t.badge, `${scope}: badge text`);
      eq(s.badge.display !== 'none' && s.badge.visibility !== 'hidden', true, `${scope}: badge visible`);
      eq(s.appHalfway, true, `${scope}: halfway app class on`);
      eq(s.badge.animationName, 'none', `${scope}: badge static`);
      eq(s.badge.transitionDuration, '0s', `${scope}: badge no transition`);
      ok(s.badge.rect.top >= 0 && s.badge.rect.top < combo.height * 0.35, `${scope}: badge at top of run view`);
      ok(s.badge.rect.left >= 0 && s.badge.rect.right <= combo.width, `${scope}: badge fits viewport`);
      eq(s.bossHud.hidden, false, `${scope}: boss HUD visible`);
      ok(s.badge.rect.bottom <= s.bossHud.top + 0.5, `${scope}: badge sits above boss HUD (${s.badge.rect.bottom} <= ${s.bossHud.top})`);
      eq(s.boss3.pips, 0, `${scope}: L45 boss full health pips`);
      eq(s.boss3.total, 36, `${scope}: L45 boss total pips`);
      eq(s.bossBarNow, '36', `${scope}: L45 boss health meter full`);
      eq(s.bossLostPips, 0, `${scope}: L45 boss HUD full`);
      near(s.boss3.nextWaveAt, 38, 0.7, `${scope}: L45 boss first wave at start + 1 s`);
      eq(s.boss3.wavesSpawned, 0, `${scope}: L45 boss absents before 38 s`);

      await page.waitForFunction(() => window.__neonDodge.engine.boss3Info.wavesSpawned > 0, { timeout: 5_000 });
      s = await runState(page);
      eq(s.boss3.pips, 0, `${scope}: L45 boss still full health when it appears`);
      ok(s.time > 37.9, `${scope}: L45 time reached 38 s`);
      await page.evaluate(() => window.__neonDodge.noteQuestDodge());
      const inRun = await snapshot(page);
      eq(JSON.stringify(inRun.quests), JSON.stringify(before.quests), `${scope}: quest counts unchanged during practice`);
      eq(inRun.sparks, before.sparks, `${scope}: SPARKS unchanged during practice`);

      await page.evaluate(() => window.__neonDodge.debugWin(4321, 38_000));
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'practice-result', { timeout: 5_000 });
      s = await runState(page);
      eq(s.badge.hidden, true, `${scope}: badge hidden after the run`);
      eq(s.appHalfway, false, `${scope}: halfway class cleared after the run`);
      eq(s.sparks, before.sparks, `${scope}: 0 SPARKS granted`);
      eq(s.lastSparks, 0, `${scope}: lastSparks 0`);
      eq(s.runCommitted, false, `${scope}: no run ticket committed`);
      eq(apiCalls(), apiBefore, `${scope}: no API ticket/leaderboard request`);
      const after = await snapshot(page);
      ok(after.storage['nd.st.pracRuns'] === before.storage['nd.st.pracRuns'], `${scope}: practice run counter untouched`);
      ok(after.storage['nd.st.pracBosses'] === before.storage['nd.st.pracBosses'], `${scope}: practice boss counter untouched`);
      ok(after.storage['nd.wgprog'] === before.storage['nd.wgprog'], `${scope}: Weekly Goal untouched`);
      ok(after.storage['nd.qprog'] === before.storage['nd.qprog'], `${scope}: quest progress storage untouched`);
      ok(after.storage['neonDodge.leaderboard'] === before.storage['neonDodge.leaderboard'], `${scope}: leaderboard untouched`);
      const changed = Object.keys(after.storage).filter(
        (key) => key !== 'nd.lvScroll' && key !== 'nd.lang' && after.storage[key] !== before.storage[key],
      );
      eq(changed.join(','), '', `${scope}: no reward/progress storage writes`);

      await page.locator('#btn-practice-retry').click();
      await waitPlaying(page);
      s = await runState(page);
      eq(s.practice.halfway, true, `${scope}: RETRY restarts from halfway`);
      near(s.time, 37, 0.7, `${scope}: RETRY timer at half-way`);
      eq(s.badge.hidden, false, `${scope}: badge back on retry`);

      await pauseQuitToLevels(page);
      s = await runState(page);
      eq(s.badge.hidden, true, `${scope}: QUIT hides badge`);
      await page.locator('.level-tile[data-level="1"]').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'intro', { timeout: 5_000 });
      await page.locator('#btn-intro-play').click();
      await waitPlaying(page);
      s = await runState(page);
      eq(s.practice.active, false, `${scope}: same level restarts as normal campaign`);
      eq(s.practice.halfway, false, `${scope}: halfway flag off after quit`);
      ok(s.time < 2, `${scope}: normal restart timer at 0 (${s.time})`);
      eq(s.badge.hidden, true, `${scope}: normal run has no practice badge`);

      await pauseQuitToLevels(page);
      await startFromLevel(page, 60);
      s = await runState(page);
      eq(s.practice.halfwaySeconds, 45, `${scope}: L60 halfway is 45 s`);
      near(s.time, 45, 0.7, `${scope}: L60 timer at half-way`);
      eq(s.boss4.pips, 0, `${scope}: L60 boss full health pips`);
      eq(s.boss4.total, 45, `${scope}: L60 boss total pips`);
      eq(s.bossBarNow, '45', `${scope}: L60 boss meter full`);
      eq(s.bossLostPips, 0, `${scope}: L60 boss HUD full`);
      near(s.boss4.nextGateAt, 46, 0.7, `${scope}: L60 boss appears after 1 s`);
      await pauseQuitToLevels(page);

      await startFromLevel(page, 75);
      s = await runState(page);
      eq(s.practice.halfwaySeconds, 52, `${scope}: L75 halfway is 52 s`);
      near(s.time, 52, 0.7, `${scope}: L75 timer at half-way`);
      eq(s.boss5?.pips, 0, `${scope}: L75 boss full health pips`);
      eq(s.boss5?.total, 48, `${scope}: L75 boss total pips`);
      eq(s.bossBarNow, '48', `${scope}: L75 boss meter full`);
      eq(s.bossLostPips, 0, `${scope}: L75 boss HUD full`);
      near(s.boss5?.nextBeatAt ?? 0, 53, 0.7, `${scope}: L75 boss first beat after 1 s`);
      await pauseQuitToLevels(page);

      await startFromLevel(page, 15);
      s = await runState(page);
      eq(s.practice.halfwaySeconds, 22, `${scope}: L15 halfway is 22 s`);
      near(s.time, 22, 0.7, `${scope}: L15 timer at half-way`);
      eq(s.gauntlet.start, 27, `${scope}: L15 boss keeps normal spawn time`);
      await pauseQuitToLevels(page);

      await startFromLevel(page, 30);
      s = await runState(page);
      eq(s.practice.halfwaySeconds, 30, `${scope}: L30 halfway is 30 s`);
      near(s.time, 30, 0.7, `${scope}: L30 timer at half-way`);
      eq(s.gauntlet.start, 42, `${scope}: L30 boss keeps normal spawn time`);
      await pauseQuitToLevels(page);

      eq(await page.evaluate(() => window.__neonDodge.debugStartHalfwayPractice(3)), false, `${scope}: uncleared debug start rejected`);

      // Duel and Quick Match show no halfway button.
      await page.evaluate(() => window.__neonDodge.goToMenu());
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 5_000 });
      await page.locator('#btn-duel').click();
      await page.waitForFunction(() => document.getElementById('screen-duel')?.classList.contains('show'), { timeout: 5_000 });
      eq(await page.locator('#screen-duel .level-halfway-btn').count(), 0, `${scope}: Duel has no halfway button`);
      eq(
        await page.evaluate(() => document.querySelectorAll('.screen.show .level-halfway-btn').length),
        0,
        `${scope}: no visible halfway button in Duel`,
      );
      eq(
        await page.evaluate(() => document.getElementById('screen-levels')?.classList.contains('show')),
        false,
        `${scope}: level select closed during Duel`,
      );
      await page.locator('#btn-duel-lobby-back').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 5_000 });
      await page.locator('#btn-quick').click();
      await page.waitForFunction(() => document.getElementById('screen-quick')?.classList.contains('show'), { timeout: 5_000 });
      eq(await page.locator('#screen-quick .level-halfway-btn').count(), 0, `${scope}: Quick Match has no halfway button`);
      eq(
        await page.evaluate(() => document.querySelectorAll('.screen.show .level-halfway-btn').length),
        0,
        `${scope}: no visible halfway button in Quick Match`,
      );
      ok(!(await page.locator('#screen-quick').innerText()).includes(t.halfway), `${scope}: Quick Match has no halfway text`);
      await page.locator('#btn-quick-back').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 5_000 });

      eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS ${scope}`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nHALFWAY PRACTICE BROWSER CHECK (343/1024, EN/zh, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
