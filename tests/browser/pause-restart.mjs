#!/usr/bin/env node
/**
 * Browser check for Pass F PAUSE-MENU RESTART at 343 px and 1024 px, EN + zh-Hans,
 * plus Calm Play and Reduce Motion.
 * Run from the repo root: node tests/browser/pause-restart.mjs
 * Starts a local Vite dev server (?debug) on a free port and mocks /api/**.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-pause-restart.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-pause-restart');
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

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await wait(250);
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}

const DAY = '2026-12-17';
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const STARTER = 'ship-starhopper';
const SEED = {
  v: 1,
  best: 0,
  sparks: 5000,
  sparksAt: NOW,
  owned: [STARTER],
  skin: STARTER,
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
  calmPlay: false,
  calmPlayAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: DAY, matches: 2, wins: 1, sparksEarned: 5000 },
  badgeMigration: 1,
  updatedAt: NOW,
};
const CAMPAIGN = { version: 1, levels: {}, unlockedCosmetics: [], achievements: {}, daily: [] };

const initScript = (lang, overrides = {}) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LiveQA717');
  const s = { ...${JSON.stringify(SEED)}, ...${JSON.stringify(overrides)} };
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  const c = ${JSON.stringify(CAMPAIGN)};
  localStorage.setItem('neonDodge.campaign', JSON.stringify(c));
  localStorage.setItem('neonDodge.campaign.backup', JSON.stringify(c));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  localStorage.setItem('nd.passDSeen', '1');
  ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
} catch (e) {} })();`;

const TEXT = {
  en: {
    resume: 'Resume',
    restart: 'Restart',
    quit: 'QUIT',
    title: 'Restart run?',
    note: "Restarting loses this run's score.",
    cancel: 'Cancel',
  },
  zh: {
    resume: '继续',
    restart: '重新开始',
    quit: '退出',
    title: '重新开始本局？',
    note: '重新开始将放弃本局分数。',
    cancel: '取消',
  },
};

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg} (got ${actual}, expected ${expected} ±${tol})`);
  checks++;
}

async function openApp(browser, { width, height, lang, overrides = {}, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, overrides));
  await context.route('**/api/**', (route) =>
    route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: 'not_found', serverTime: Date.now() }),
    }),
  );
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|404/i.test(m.text())) errors.push(m.text());
  });
  page.setDefaultTimeout(15_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function waitState(page, screen) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout: 15_000 });
}

async function pauseMetrics(page) {
  return page.evaluate(() => {
    const R = (id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
    };
    const visible = (id) => {
      const el = document.getElementById(id);
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    };
    const card = document.querySelector('.pause-card').getBoundingClientRect();
    const actions = Array.from(document.querySelectorAll('.pause-actions > button')).map((b) => b.id);
    const confirm = document.getElementById('pause-confirm');
    const sheet = document.querySelector('.pause-confirm__sheet').getBoundingClientRect();
    const btn = (id) => {
      const el = document.getElementById(id);
      const cs = getComputedStyle(el);
      return {
        id,
        text: el.innerText.trim(),
        rect: R(id),
        animationName: cs.animationName,
        transitionDuration: cs.transitionDuration,
      };
    };
    const visText = (el) =>
      Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3 || (n.nodeType === 1 && getComputedStyle(n).display !== 'none'))
        .map((n) => n.textContent.trim())
        .filter(Boolean)
        .join(' ');
    const scs = getComputedStyle(document.querySelector('.pause-confirm__sheet'));
    const cbs = getComputedStyle(document.getElementById('pause-confirm-backdrop'));
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      card: { x: card.x, y: card.y, w: card.width, h: card.height, bottom: card.bottom, right: card.right },
      actions,
      visible: {
        resume: visible('btn-resume'),
        restart: visible('btn-restart-pause'),
        quit: visible('btn-menu-pause'),
      },
      resume: btn('btn-resume'),
      restart: btn('btn-restart-pause'),
      quit: btn('btn-menu-pause'),
      util: Array.from(document.querySelectorAll('.pause-utility-btn')).map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText.trim(), x: r.x, y: r.y, w: r.width, h: r.height };
      }),
      confirmHidden: confirm.hidden,
      confirming: document.getElementById('screen-pause').classList.contains('is-confirming'),
      title: visText(document.getElementById('pause-confirm-title')),
      note: visText(document.getElementById('pause-confirm-note')),
      cancel: btn('btn-restart-cancel'),
      confirm: btn('btn-restart-confirm'),
      sheet: {
        x: sheet.x,
        y: sheet.y,
        w: sheet.width,
        h: sheet.height,
        bottom: sheet.bottom,
        right: sheet.right,
        animationName: scs.animationName,
        transitionDuration: scs.transitionDuration,
      },
      backdropAnimation: cbs.animationName,
      backdropTransition: cbs.transitionDuration,
      state: document.getElementById('app').dataset.state,
      screenPauseShow: document.getElementById('screen-pause').classList.contains('show'),
    };
  });
}

function checkPauseLayout(m, { width, lang }) {
  const t = TEXT[lang];
  const scope = `${width}-${lang}`;
  ok(m.scrollW <= width, `${scope} no horizontal overflow: ${m.scrollW}`);
  ok(m.screenPauseShow, `${scope} pause screen shown`);
  eq(m.state, 'paused', `${scope} paused state`);
  ok(m.card.y >= 0 && m.card.bottom <= m.vh + 0.5, `${scope} card fits height: ${m.card.y}-${m.card.bottom}`);
  ok(m.card.x >= 0 && m.card.right <= width + 0.5, `${scope} card fits width`);
  eq(m.actions.join(','), 'btn-resume,btn-restart-pause,btn-menu-pause', `${scope} button order Resume, Restart, Quit`);
  ok(m.visible.resume && m.visible.restart && m.visible.quit, `${scope} Resume/Restart/Quit visible`);
  eq(m.resume.text, t.resume, `${scope} Resume label`);
  eq(m.restart.text, t.restart, `${scope} Restart label`);
  if (lang === 'en') eq(m.quit.text, t.quit, `${scope} Quit label`);
  else ok(m.quit.text.includes(t.quit) && !/[A-Za-z]/.test(m.quit.text), `${scope} Quit label zh`);
  near(m.resume.rect.h, 48, 0.75, `${scope} Resume 48 high`);
  near(m.restart.rect.h, 48, 0.75, `${scope} Restart 48 high`);
  near(m.quit.rect.h, 48, 0.75, `${scope} Quit 48 high`);
  ok(m.resume.rect.y < m.restart.rect.y && m.restart.rect.y < m.quit.rect.y, `${scope} vertical order`);
  near(m.restart.rect.y - m.resume.rect.bottom, 12, 0.75, `${scope} Restart 12 px under Resume`);
  near(m.quit.rect.y - m.restart.rect.bottom, 12, 0.75, `${scope} Quit 12 px under Restart`);
  ok(m.restart.rect.x >= m.card.x && m.restart.rect.right <= m.card.right, `${scope} Restart inside card`);
  ok(m.util.every((u) => u.h >= 44 && u.y >= m.quit.rect.bottom), `${scope} utility row below Quit`);
  ok(m.util.every((u) => u.text.length > 0 && u.x >= m.card.x && u.x + u.w <= m.card.right + 0.5), `${scope} utility row fits`);
  ok(!m.util.some((u) => /restart/i.test(u.text) || /重新开始/.test(u.text)), `${scope} utilities are not Restart`);
  eq(m.confirmHidden, true, `${scope} confirm hidden before Restart`);
  eq(m.confirming, false, `${scope} not confirming before Restart`);
  eq(m.restart.animationName, 'none', `${scope} Restart static`);
  eq(m.restart.transitionDuration, '0s', `${scope} Restart no transition`);
}

function checkConfirmLayout(m, { width, lang }) {
  const t = TEXT[lang];
  const scope = `${width}-${lang}`;
  ok(m.scrollW <= width, `${scope} confirm no horizontal overflow`);
  eq(m.state, 'paused', `${scope} confirm keeps pause open`);
  eq(m.screenPauseShow, true, `${scope} pause stays mounted`);
  eq(m.confirmHidden, false, `${scope} confirm sheet visible`);
  eq(m.confirming, true, `${scope} pause card marked confirming`);
  eq(m.title, t.title, `${scope} confirm title`);
  eq(m.note, t.note, `${scope} confirm warning`);
  eq(m.cancel.text, t.cancel, `${scope} Cancel label`);
  eq(m.confirm.text, t.restart, `${scope} Confirm Restart label`);
  ok(m.sheet.x >= 0 && m.sheet.right <= width + 0.5, `${scope} sheet fits width`);
  ok(m.sheet.y >= 0 && m.sheet.bottom <= m.vh + 0.5, `${scope} sheet fits height`);
  near(m.cancel.rect.h, 48, 0.75, `${scope} Cancel 48 high`);
  near(m.confirm.rect.h, 48, 0.75, `${scope} Confirm Restart 48 high`);
  ok(m.cancel.rect.x < m.confirm.rect.x, `${scope} Cancel left of Restart`);
  near(m.confirm.rect.x - m.cancel.rect.right, 12, 0.75, `${scope} confirm buttons 12 px apart`);
  ok(m.confirm.rect.right <= m.sheet.right && m.cancel.rect.x >= m.sheet.x, `${scope} confirm buttons inside sheet`);
  ok(m.cancel.rect.y >= m.sheet.y && m.cancel.rect.bottom <= m.sheet.bottom, `${scope} buttons fit sheet height`);
  if (width === 343) {
    near(m.sheet.w, 311, 0.75, `${scope} 343 sheet width 311`);
    near(m.sheet.x, 16, 0.75, `${scope} 343 sheet margin 16`);
  } else {
    near(m.sheet.w, 380, 0.75, `${scope} 1024 sheet max 380`);
  }
  eq(m.sheet.animationName, 'none', `${scope} sheet static`);
  eq(m.sheet.transitionDuration, '0s', `${scope} sheet no transition`);
  eq(m.confirm.animationName, 'none', `${scope} confirm button static`);
  eq(m.confirm.transitionDuration, '0s', `${scope} confirm button no transition`);
  eq(m.backdropAnimation, 'none', `${scope} backdrop static`);
  eq(m.backdropTransition, '0s', `${scope} backdrop no transition`);
}

async function cleanRestartResult(page) {
  return page.evaluate(() => {
    const g = window.__neonDodge;
    const before = g.debugState();
    const confirm = document.getElementById('btn-restart-confirm');
    confirm.click();
    const s = g.debugState();
    const firstRunId = s.quests.runId;
    confirm.click();
    const s2 = g.debugState();
    return {
      beforeRunId: before.quests.runId,
      afterRunId: firstRunId,
      secondRunId: s2.quests.runId,
      state: document.getElementById('app').dataset.state,
      screen: s.screen,
      score: s.score,
      time: s.time,
      combo: s.combo,
      feverTime: s.feverTime,
      obstacles: s.obstacles.length,
      pickups: s.pickups.length,
      ready: s.ready,
      playerX: s.playerX,
      playerY: s.playerY,
      worldW: s.worldW,
      countdown: document.getElementById('countdown').textContent,
      confirmHidden: document.getElementById('pause-confirm').hidden,
      confirming: document.getElementById('screen-pause').classList.contains('is-confirming'),
      pauseShow: document.getElementById('screen-pause').classList.contains('show'),
      restartHidden: document.getElementById('btn-restart-pause').hidden,
      sparks: s.save.sparks,
      saveVersion: s.save.v,
      questsView: JSON.stringify(s.quests.view),
      questProg: JSON.stringify(s.quests.prog),
      activeLevel: s.activeLevel,
    };
  });
}

function checkCleanResult(r, { start, scope, runChanged = true }) {
  eq(r.state, 'playing', `${scope} playing after confirm`);
  eq(r.screen, 'playing', `${scope} screen playing`);
  eq(r.score, 0, `${scope} score reset to 0`);
  eq(r.time, 0, `${scope} timer reset to 0`);
  eq(r.combo, 0, `${scope} combo reset to 0`);
  eq(r.feverTime, 0, `${scope} fever reset`);
  eq(r.obstacles, 0, `${scope} spawns cleared`);
  eq(r.pickups, 0, `${scope} pickups cleared`);
  eq(r.ready, 0, `${scope} ready timer 0`);
  eq(r.countdown, '', `${scope} no countdown`);
  near(r.playerX, r.worldW / 2, 0.5, `${scope} player x back to centre`);
  near(r.playerY, start.playerY, 0.5, `${scope} player y back to start`);
  eq(r.confirmHidden, true, `${scope} confirm closed`);
  eq(r.confirming, false, `${scope} confirming cleared`);
  eq(r.pauseShow, false, `${scope} pause closed`);
  eq(r.restartHidden, true, `${scope} Restart hidden while playing`);
  eq(r.secondRunId, r.afterRunId, `${scope} double tap does not start a second run`);
  if (runChanged) ok(r.afterRunId !== r.beforeRunId, `${scope} new run id`);
}

async function runStandard(browser, width, height, lang) {
  const { context, page, errors } = await openApp(browser, { width, height, lang });
  const scope = `${width}-${lang}`;
  try {
    await page.evaluate((day) => {
      window.__neonDodge.debugSetToday(day);
      const g = window.__neonDodge;
      // Seed existing SPARKS and quest progress so Restart can be checked against them.
      g.debugMergeSave({ sparks: 4321 });
      localStorage.setItem('nd.qday', day);
      localStorage.setItem('nd.qhi', day);
      localStorage.setItem('nd.qprog', JSON.stringify({ run: 1, dodge: 7, level: 0 }));
      localStorage.setItem('nd.qclaim', '[]');
    }, DAY);
    await page.locator('#btn-start').click();
    await waitState(page, 'playing');
    const start = await page.evaluate(() => {
      const s = window.__neonDodge.debugState();
      return { playerX: s.playerX, playerY: s.playerY, worldW: s.worldW, sparks: s.save.sparks, saveVersion: s.save.v };
    });
    await wait(120);
    await page.evaluate(() => {
      const g = window.__neonDodge;
      g.debugSetScore(4321);
      g.debugSetTime(12.5);
      g.debugSetCombo(9);
      g.engine.player.x = 120;
    });
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await wait(120);
    let m = await pauseMetrics(page);
    checkPauseLayout(m, { width, lang });
    const pausedBeforeCancel = await page.evaluate(() => {
      const s = window.__neonDodge.debugState();
      return { score: s.score, time: s.time, combo: s.combo };
    });
    ok(pausedBeforeCancel.score > 4000, `${scope} dirty paused score`);
    ok(pausedBeforeCancel.time > 12, `${scope} dirty paused time`);
    eq(pausedBeforeCancel.combo, 9, `${scope} dirty paused combo`);

    //Restart opens the confirm sheet; Cancel closes it without restarting.
    await page.locator('#btn-restart-pause').click();
    await page.waitForFunction(() => !document.getElementById('pause-confirm').hidden);
    await wait(80);
    m = await pauseMetrics(page);
    checkConfirmLayout(m, { width, lang });
    await page.locator('#btn-restart-cancel').click();
    await page.waitForFunction(() => document.getElementById('pause-confirm').hidden);
    const afterCancel = await page.evaluate(() => {
      const s = window.__neonDodge.debugState();
      return { screen: s.screen, score: s.score, time: s.time, combo: s.combo, runId: s.quests.runId, confirming: document.getElementById('screen-pause').classList.contains('is-confirming') };
    });
    eq(afterCancel.screen, 'paused', `${scope} Cancel keeps paused`);
    eq(afterCancel.score, pausedBeforeCancel.score, `${scope} Cancel keeps score`);
    eq(afterCancel.time, pausedBeforeCancel.time, `${scope} Cancel keeps time`);
    eq(afterCancel.combo, pausedBeforeCancel.combo, `${scope} Cancel keeps combo`);
    eq(afterCancel.confirming, false, `${scope} Cancel clears confirming`);

    // Reopen with a double tap: the sheet opens once; then double tap confirm: one clean run, second tap ignored.
    await page.evaluate(() => {
      const btn = document.getElementById('btn-restart-pause');
      btn.click();
      btn.click();
    });
    await page.waitForFunction(() => !document.getElementById('pause-confirm').hidden);
    const confirmCount = await page.locator('#pause-confirm').count();
    eq(confirmCount, 1, `${scope} double tap opens one confirm sheet`);
    const beforeRun = await page.evaluate(() => window.__neonDodge.debugState().quests.runId);
    const first = await cleanRestartResult(page);
    first.beforeRunId = beforeRun;
    checkCleanResult(first, { start, scope });
    eq(first.sparks, start.sparks, `${scope} Restart keeps SPARKS`);
    eq(JSON.parse(first.questProg).dodge, 7, `${scope} Restart keeps quest dodge count`);
    eq(JSON.parse(first.questProg).run, 1, `${scope} Restart keeps quest run count`);
    eq(first.saveVersion, start.saveVersion, `${scope} save version unchanged`);

    // (c) two restarts in a row leave a clean run each time.
    await page.evaluate(() => {
      const g = window.__neonDodge;
      g.debugSetScore(2222);
      g.debugSetTime(22);
      g.debugSetCombo(11);
      g.engine.player.x = 260;
    });
    await wait(120);
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await page.locator('#btn-restart-pause').click();
    await page.waitForFunction(() => !document.getElementById('pause-confirm').hidden);
    const beforeSecond = await page.evaluate(() => window.__neonDodge.debugState().quests.runId);
    const second = await cleanRestartResult(page);
    second.beforeRunId = beforeSecond;
    checkCleanResult(second, { start, scope });
    eq(second.sparks, start.sparks, `${scope} second Restart keeps SPARKS`);

    // (a) Campaign Restart keeps SPARKS, quest counts and saved achievements.
    const campaign = await page.evaluate(() => {
      const g = window.__neonDodge;
      g.debugStartLevel(2);
      const s = g.debugState();
      return {
        screen: s.screen,
        activeLevel: s.activeLevel,
        playerY: s.playerY,
        worldW: s.worldW,
        sparks: s.save.sparks,
        saveVersion: s.save.v,
        achievements: JSON.stringify(s.campaign.achievements),
        daily: JSON.stringify(s.save.daily),
        statsRuns: s.save.stats.runs,
        questsView: JSON.stringify(s.quests.view),
        questProg: JSON.stringify(s.quests.prog),
      };
    });
    eq(campaign.screen, 'playing', `${scope} campaign started`);
    eq(campaign.activeLevel, 2, `${scope} campaign level 2 active`);
    await page.evaluate(() => {
      const g = window.__neonDodge;
      g.debugSetScore(3333);
      g.debugSetTime(8);
      g.debugSetCombo(5);
      g.engine.player.x = 150;
    });
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await page.locator('#btn-restart-pause').click();
    await page.waitForFunction(() => !document.getElementById('pause-confirm').hidden);
    const beforeCampaign = await page.evaluate(() => window.__neonDodge.debugState().quests.runId);
    const camp = await cleanRestartResult(page);
    camp.beforeRunId = beforeCampaign;
    checkCleanResult(camp, {
      start: { playerY: campaign.playerY },
      scope: `${scope} campaign`,
      runChanged: true,
    });
    eq(camp.activeLevel, 2, `${scope} campaign stays on level 2`);
    eq(camp.sparks, campaign.sparks, `${scope} campaign Restart keeps SPARKS`);
    eq(camp.saveVersion, campaign.saveVersion, `${scope} campaign save version unchanged`);
    eq(camp.questsView, campaign.questsView, `${scope} campaign Restart keeps quest view`);
    eq(camp.questProg, campaign.questProg, `${scope} campaign Restart keeps quest counts`);
    const afterCampaign = await page.evaluate(() => {
      const s = window.__neonDodge.debugState();
      return {
        achievements: JSON.stringify(s.campaign.achievements),
        daily: JSON.stringify(s.save.daily),
        statsRuns: s.save.stats.runs,
      };
    });
    eq(afterCampaign.achievements, campaign.achievements, `${scope} campaign Restart keeps achievements`);
    eq(afterCampaign.daily, campaign.daily, `${scope} campaign Restart keeps daily counters`);
    eq(afterCampaign.statsRuns, campaign.statsRuns, `${scope} campaign Restart keeps run count`);

    eq(errors.length, 0, `${scope} no page errors: ${errors.join('; ')}`);
    console.log(`  PASS ${scope}`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
}

async function runModes(browser, width, height) {
  const scope = `${width}-modes`;
  // Duel and Quick Match never show the pause Restart button.
  {
    const { context, page, errors } = await openApp(browser, { width, height, lang: 'en' });
    try {
      await page.evaluate(() => window.__neonDodge.debugDuelStart('setter', 1234));
      await waitState(page, 'duel-run');
      await page.locator('#btn-duel-pause').click();
      await waitState(page, 'duel-paused');
      const duel = await page.evaluate(() => {
        const btn = document.getElementById('btn-restart-pause');
        const card = document.getElementById('duel-pause-card');
        btn.click();
        return {
          screenPauseShow: document.getElementById('screen-pause').classList.contains('show'),
          btnHidden: btn.hidden,
          duelCardHidden: card.hidden,
          duelHasRestart: !!card.querySelector('#btn-restart-pause'),
          confirmHidden: document.getElementById('pause-confirm').hidden,
          state: document.getElementById('app').dataset.state,
          text: card.innerText,
        };
      });
      eq(duel.state, 'duel-paused', `${scope} duel paused`);
      eq(duel.btnHidden, true, `${scope} duel hides pause Restart`);
      eq(duel.screenPauseShow, false, `${scope} duel uses its own pause card`);
      eq(duel.duelCardHidden, false, `${scope} duel pause card visible`);
      eq(duel.duelHasRestart, false, `${scope} duel pause card has no Restart`);
      eq(duel.confirmHidden, true, `${scope} duel cannot open confirm`);
      ok(!/Restart|重新开始/i.test(duel.text), `${scope} duel pause text has no Restart`);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await openApp(browser, { width, height, lang: 'en' });
    try {
      await page.locator('#btn-quick').click();
      await waitState(page, 'quick');
      const quick = await page.evaluate(() => {
        const btn = document.getElementById('btn-restart-pause');
        const quickScreen = document.getElementById('screen-quick');
        const pause = document.getElementById('screen-pause');
        const visibleButtons = Array.from(quickScreen.querySelectorAll('button')).filter((el) => {
          const cs = getComputedStyle(el);
          return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
        });
        btn.click();
        return {
          quickShow: quickScreen.classList.contains('show'),
          pauseShow: pause.classList.contains('show'),
          btnHidden: btn.hidden,
          confirmHidden: document.getElementById('pause-confirm').hidden,
          state: document.getElementById('app').dataset.state,
          quickHasRestart: visibleButtons.some((el) => el.id === 'btn-restart-pause' || /Restart|重新开始/i.test(el.innerText)),
        };
      });
      eq(quick.state, 'quick', `${scope} quick screen`);
      eq(quick.quickShow, true, `${scope} quick shown`);
      eq(quick.pauseShow, false, `${scope} pause panel not shown in quick`);
      eq(quick.btnHidden, true, `${scope} quick hides pause Restart`);
      eq(quick.quickHasRestart, false, `${scope} quick has no Restart button`);
      eq(quick.confirmHidden, true, `${scope} quick cannot open confirm`);
    } finally {
      await context.close();
    }
  }
  // Revive: hidden while the revive offer and countdown are open; a forced confirm tap cannot restart.
  {
    const { context, page, errors } = await openApp(browser, { width, height, lang: 'en' });
    try {
      await page.evaluate(() => window.__neonDodge.debugStartLevel(2));
      await waitState(page, 'playing');
      await page.evaluate(() => window.__neonDodge.debugKill(120));
      await waitState(page, 'fail');
      await page.waitForSelector('#btn-revive-fail:not([hidden])');
      const before = await page.evaluate(() => {
        const s = window.__neonDodge.debugState();
        document.getElementById('btn-restart-pause').click();
        return {
          phase: s.revive.phase,
          where: s.revive.where,
          btnHidden: document.getElementById('btn-restart-pause').hidden,
          pauseShow: document.getElementById('screen-pause').classList.contains('show'),
          confirmHidden: document.getElementById('pause-confirm').hidden,
          state: document.getElementById('app').dataset.state,
        };
      });
      eq(before.phase, 'offered', `${scope} revive offered`);
      eq(before.where, 'fail', `${scope} campaign fail revive offered`);
      eq(before.btnHidden, true, `${scope} revive hides pause Restart`);
      eq(before.pauseShow, false, `${scope} revive has no pause panel`);
      eq(before.confirmHidden, true, `${scope} revive cannot open confirm`);
      eq(before.state, 'fail', `${scope} revive stays on fail screen`);

      await page.locator('#btn-revive-fail').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().revive.phase === 'countdown');
      const during = await page.evaluate(() => {
        const s = window.__neonDodge.debugState();
        const score = s.score;
        document.getElementById('btn-restart-confirm').click();
        const s2 = window.__neonDodge.debugState();
        return {
          phase: s2.revive.phase,
          state: document.getElementById('app').dataset.state,
          scoreSame: s2.score === score,
          countShown: !document.getElementById('revive-fail-count').hidden,
        };
      });
      eq(during.countShown, true, `${scope} revive countdown shown`);
      eq(during.phase, 'countdown', `${scope} restart blocked during revive countdown`);
      eq(during.state, 'fail', `${scope} forced confirm does not restart during revive`);
      eq(during.scoreSame, true, `${scope} forced confirm keeps revive run score`);
      eq(errors.length, 0, `${scope} revive no page errors: ${errors.join('; ')}`);
    } finally {
      await context.close();
    }
  }
}

async function runCalmReducedMotion(browser, width, height, lang) {
  const { context, page, errors } = await openApp(browser, {
    width,
    height,
    lang,
    overrides: { calmPlay: true, reduceMotion: true },
    reducedMotion: 'reduce',
  });
  const scope = `${width}-${lang}-calm-rm`;
  try {
    const flags = await page.evaluate(() => ({
      calm: document.getElementById('app').dataset.calm,
      reduce: document.getElementById('app').dataset.reduceMotion,
    }));
    eq(flags.calm, 'true', `${scope} Calm Play active`);
    eq(flags.reduce, 'true', `${scope} Reduce Motion active`);
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-start').click();
    await waitState(page, 'playing');
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await wait(80);
    let m = await pauseMetrics(page);
    checkPauseLayout(m, { width, lang });
    await page.locator('#btn-restart-pause').click();
    await page.waitForFunction(() => !document.getElementById('pause-confirm').hidden);
    await wait(60);
    m = await pauseMetrics(page);
    checkConfirmLayout(m, { width, lang });
    const r = await cleanRestartResult(page);
    eq(r.state, 'playing', `${scope} restarts in Calm/RM`);
    eq(r.score, 0, `${scope} clean score in Calm/RM`);
    eq(r.time, 0, `${scope} clean timer in Calm/RM`);
    eq(r.countdown, '', `${scope} no countdown in Calm/RM`);
    const audio = await page.evaluate(() => window.__neonDodge.debugState().audio);
    eq(audio.calm, true, `${scope} Calm audio flag`);
    eq(audio.played, 0, `${scope} no sound in Calm: ${audio.played} ${audio.recent.join(',')}`);
    eq(errors.length, 0, `${scope} no page errors: ${errors.join('; ')}`);
    console.log(`  PASS ${scope}`);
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
      await runStandard(browser, vp.width, vp.height, lang);
      await runCalmReducedMotion(browser, vp.width, vp.height, lang);
    }
    await runModes(browser, vp.width, vp.height);
  }
  console.log(`PASS pause-restart browser checks (${checks} checks, 343/1024 EN+zh, Calm, RM)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
