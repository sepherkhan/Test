#!/usr/bin/env node
/**
 * Browser check for PASS G item 1: HOME CONTINUE.
 * 343x720 + 1024x768, EN + zh, Calm Play and Reduce Motion.
 * Run after `npm run build`: node tests/browser/home-continue.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-home-continue.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-home-continue');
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

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 12345,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

const initScript = (lang, overrides = {}, lastKey = null) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  if (sessionStorage.getItem('__hcInit')) return;
  sessionStorage.setItem('__hcInit', '1');
  localStorage.setItem('neonDodge.username', 'ContinueQA718');
  const s = { ...${JSON.stringify(SEED)}, ...${JSON.stringify(overrides)} };
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.removeItem('nd.dcday');
  localStorage.removeItem('nd.dcbest');
  localStorage.removeItem('nd.weeklyGoalRuns');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  localStorage.setItem('nd.tutDone', 'true');
  localStorage.setItem('nd.tour.done', '1');
  if (${JSON.stringify(lastKey)} === null) localStorage.removeItem('nd.st.last');
  else localStorage.setItem('nd.st.last', ${JSON.stringify(lastKey)});
  ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
} catch (e) {} })();`;

const TEXT = {
  en: {
    continue: 'Continue',
    level34: 'LEVEL 34 · BEAM WALK',
    inf: 'INFINITE',
    daily: 'DAILY CHALLENGE',
    duel: 'DUEL A FRIEND',
    play: 'START RUN',
    back: 'BACK',
  },
  zh: {
    continue: '继续',
    level34: '关卡 34 · 光束漫步',
    inf: '无限模式',
    daily: '每日挑战',
    duel: '好友对战',
    play: '开始',
    back: '返回',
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

async function openApp(browser, { width, height, lang, overrides = {}, lastKey = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, overrides, lastKey));
  const requests = [];
  await context.route('**/api/**', async (route) => {
    requests.push(`${route.request().method()} ${route.request().url()}`);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0 }),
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

async function reloadMenu(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
}

async function unlockThrough(page, lastOpen) {
  await page.evaluate((n) => {
    const levels = {};
    for (let id = 1; id < n; id++) levels[String(id)] = { cleared: true, stars: 3, best: 1000 };
    window.__neonDodge.debugMergeCampaign({ levels });
  }, lastOpen);
}

async function homeMetrics(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const byId = (id) => document.getElementById(id);
    const btn = byId('btn-home-continue');
    const menu = document.querySelector('#screen-menu .menu');
    const play = byId('btn-home-play');
    const daily = byId('btn-daily');
    const season = byId('btn-season');
    const control = byId('home-control-line');
    const install = byId('install-save-note');
    const save = byId('save-warning');
    const cs = getComputedStyle(btn);
    const red = [];
    for (const el of [btn, ...btn.querySelectorAll('*')]) {
      const c = getComputedStyle(el);
      for (const v of [c.color, c.backgroundColor, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.borderRightColor]) {
        const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m && Number(m[1]) > 180 && Number(m[2]) < 100 && Number(m[3]) < 100) red.push(v);
      }
    }
    const order = (a, b) => Boolean(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      hidden: btn.hidden,
      visible: !btn.hidden && btn.getClientRects().length > 0,
      btn: R(btn),
      menu: R(menu),
      play: R(play),
      daily: R(daily),
      season: R(season),
      control: R(control),
      installPresent: Boolean(install),
      savePresent: Boolean(save),
      installInMenu: Boolean(install && menu && menu.contains(install)),
      saveInMenu: Boolean(save && menu && menu.contains(save)),
      playBeforeContinue: order(play, btn),
      continueBeforeControl: order(btn, control),
      continueBeforeDaily: order(btn, daily),
      continueBeforeSeason: order(btn, season),
      title: byId('home-continue-title')?.textContent ?? '',
      sub: byId('home-continue-sub')?.textContent ?? '',
      aria: btn.getAttribute('aria-label') ?? '',
      animationName: cs.animationName,
      transitionDuration: cs.transitionDuration,
      opacity: cs.opacity,
      textRed: red,
    };
  });
}

function checkHidden(m, scope) {
  ok(m.hidden === true, `${scope}: Continue is hidden (${JSON.stringify({ hidden: m.hidden, visible: m.visible })})`);
  ok(!m.visible, `${scope}: hidden Continue has no box`);
  ok((m.btn?.w ?? 0) === 0 && (m.btn?.h ?? 0) === 0, `${scope}: hidden Continue takes no space`);
}

function checkLayout(m, scope, vp) {
  ok(m.visible, `${scope}: Continue is visible`);
  ok(m.btn.w <= 343.5, `${scope}: Continue width <= 343 (${m.btn.w})`);
  ok(m.btn.h >= 47.5, `${scope}: Continue min height >= 48 (${m.btn.h})`);
  const expectedW = Math.min(343, m.vw - 24);
  ok(m.btn.w >= expectedW - 4, `${scope}: Continue full width in its single column (${m.btn.w} vs ${expectedW})`);
  ok(Math.abs(m.btn.x + m.btn.w / 2 - m.vw / 2) <= 1.5, `${scope}: Continue centered in one column`);
  ok(m.btn.bottom <= m.control.y + 0.5, `${scope}: Continue sits under Play and before the control line`);
  ok(m.play.bottom <= m.btn.y + 1, `${scope}: Continue is directly under the main Play button`);
  ok(m.scrollW <= vp.width + 1, `${scope}: no horizontal overflow (${m.scrollW} > ${vp.width})`);
  ok(m.textRed.length === 0, `${scope}: Continue uses no red (${m.textRed.join(', ')})`);
  ok(m.playBeforeContinue && m.continueBeforeControl, `${scope}: Play before Continue in focus order, then control`);
  ok(m.continueBeforeDaily && m.continueBeforeSeason, `${scope}: Daily and Season rows remain after Home Play`);
  ok(m.installPresent && m.savePresent && m.installInMenu && m.saveInMenu, `${scope}: install note and save notice remain in Home`);
  ok(m.daily && m.daily.w > 0 && m.season && m.season.w > 0, `${scope}: Daily Hub and Season cards stay present`);
  ok(m.animationName === 'none', `${scope}: Continue has no slide/fade animation (${m.animationName})`);
  ok(m.transitionDuration === '0s', `${scope}: Continue has no transition (${m.transitionDuration})`);
  eq(m.opacity, '1', `${scope}: Continue is fully visible without fade`);
}

async function standardFlow(browser, vp, lang) {
  const scope = `${vp.width}-${lang}`;
  const tx = TEXT[lang];
  const { context, page } = await openApp(browser, { width: vp.width, height: vp.height, lang });
  try {
    // (1) Empty key: no button.
    let m = await homeMetrics(page);
    checkHidden(m, `${scope} empty`);
    eq(await page.evaluate(() => localStorage.getItem('nd.st.last')), null, `${scope}: nd.st.last default missing until a run starts`);

    // (3) Old key camp:999: hidden.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'camp:999'));
    await reloadMenu(page);
    m = await homeMetrics(page);
    checkHidden(m, `${scope} camp:999`);

    // Locked level: hidden on a fresh save.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'camp:34'));
    await reloadMenu(page);
    m = await homeMetrics(page);
    checkHidden(m, `${scope} locked camp:34`);

    // (2) Unlock 1-33, start level 34, go Home through pause/quit/levels/close.
    await unlockThrough(page, 34);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(34));
    await waitState(page, 'playing');
    eq(await page.evaluate(() => localStorage.getItem('nd.st.last')), 'camp:34', `${scope}: starting level 34 writes camp:34`);
    await page.locator('#btn-pause').click();
    await waitState(page, 'paused');
    await page.locator('#btn-menu-pause').click();
    await waitState(page, 'levels');
    await page.locator('#btn-levels-close').click();
    await waitState(page, 'menu');
    await wait(120);
    m = await homeMetrics(page);
    checkLayout(m, `${scope} level 34`, vp);
    eq(m.title, tx.continue, `${scope}: Continue label`);
    eq(m.sub, tx.level34, `${scope}: level 34 sub-label`);
    ok(m.aria.includes(tx.continue) && m.aria.includes(tx.level34), `${scope}: aria-label includes title and sub-label`);

    // Season rollover must not clear nd.st.last or hide Continue.
    await page.evaluate(() => window.__neonDodge.debugSetNow?.('2027-03-15T12:00:00+08:00'));
    await page.locator('#btn-season').click();
    await waitState(page, 'season');
    await page.locator('#btn-season-back').click();
    await waitState(page, 'menu');
    await page.evaluate(() => window.__neonDodge.debugSetNow?.(null));
    eq(await page.evaluate(() => localStorage.getItem('nd.st.last')), 'camp:34', `${scope}: season rollover keeps nd.st.last`);
    m = await homeMetrics(page);
    checkLayout(m, `${scope} after rollover`, vp);

    // Tap opens level 34 setup and never starts a run or timer.
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'intro');
    eq(await page.locator('#intro-eyebrow').textContent(), lang === 'zh' ? '关卡 34' : 'LEVEL 34', `${scope}: intro level eyebrow`);
    eq(await page.locator('#intro-title').textContent(), lang === 'zh' ? '光束漫步' : 'BEAM WALK', `${scope}: intro level title`);
    const timeAtSetup = await page.evaluate(() => window.__neonDodge.debugState().time);
    await wait(220);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'intro', `${scope}: stays on setup, no auto-start`);
    eq(await page.evaluate(() => window.__neonDodge.debugState().time), timeAtSetup, `${scope}: no run timer advances on setup`);
    ok((await page.locator('#intro-title').textContent()) !== '', `${scope}: setup is visible`);
  } finally {
    await context.close();
  }
}

async function modeFlows(browser, vp, lang) {
  const scope = `${vp.width}-${lang}-modes`;
  const tx = TEXT[lang];
  const { context, page, requests } = await openApp(browser, { width: vp.width, height: vp.height, lang });
  try {
    // Infinite: opens setup, never starts until explicit Start.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'inf'));
    await reloadMenu(page);
    await wait(120);
    let m = await homeMetrics(page);
    checkLayout(m, `${scope} inf`, vp);
    eq(m.sub, tx.inf, `${scope}: Infinite sub-label`);
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'infinite');
    ok(await page.locator('#screen-infinite').evaluate((el) => el.classList.contains('show')), `${scope}: Infinite setup screen shown`);
    eq(await page.locator('#btn-infinite-start').textContent(), tx.play, `${scope}: Infinite setup start label`);
    eq(await page.locator('#btn-infinite-back').textContent(), tx.back, `${scope}: Infinite setup back label`);
    await wait(220);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'infinite', `${scope}: Infinite setup does not auto-start`);
    eq(await page.evaluate(() => window.__neonDodge.debugState().time), 0, `${scope}: Infinite setup has no run timer`);
    await page.locator('#btn-infinite-start').click();
    await waitState(page, 'playing');
    eq(await page.evaluate(() => localStorage.getItem('nd.st.last')), 'inf', `${scope}: explicit Infinite Start writes inf`);

    // Daily: opens Daily Hub setup with no auto-start.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'daily'));
    await reloadMenu(page);
    await wait(120);
    m = await homeMetrics(page);
    checkLayout(m, `${scope} daily`, vp);
    eq(m.sub, tx.daily, `${scope}: Daily sub-label`);
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'daily');
    await wait(220);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'daily', `${scope}: Daily Hub does not auto-start`);
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    m = await homeMetrics(page);
    ok(m.visible && m.sub === tx.daily, `${scope}: Continue remains after Daily back`);

    // Duel with no open room: opens lobby start, no network, no auto-start.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'duel'));
    await reloadMenu(page);
    await wait(120);
    m = await homeMetrics(page);
    checkLayout(m, `${scope} duel`, vp);
    eq(m.sub, tx.duel, `${scope}: Duel sub-label`);
    const before = requests.length;
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'duel-lobby');
    eq(await page.locator('#duel-lobby-start').evaluate((el) => el.hidden), false, `${scope}: Duel lobby start panel shown`);
    eq(await page.locator('#duel-lobby-waiting').evaluate((el) => el.hidden), true, `${scope}: Duel lobby waiting panel hidden with no room`);
    await wait(180);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'duel-lobby', `${scope}: Duel with no room does not auto-start`);
    eq(requests.length, before, `${scope}: Duel lobby open with no room makes no network call`);

    // Invalid value hides even after modes were valid.
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'camp:999'));
    await reloadMenu(page);
    m = await homeMetrics(page);
    checkHidden(m, `${scope} bad key`);
  } finally {
    await context.close();
  }
}

async function calmFlow(browser, vp, lang) {
  const scope = `${vp.width}-${lang}-calm`;
  const tx = TEXT[lang];
  const { context, page } = await openApp(browser, {
    width: vp.width,
    height: vp.height,
    lang,
    overrides: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true },
  });
  try {
    await page.evaluate(() => {
      localStorage.setItem('nd.st.last', 'camp:34');
    });
    await unlockThrough(page, 34);
    await reloadMenu(page);
    await wait(120);
    eq(await page.evaluate(() => document.getElementById('app').dataset.calm), 'true', `${scope}: calm mode active`);
    const m = await homeMetrics(page);
    checkLayout(m, `${scope}`, vp);
    eq(m.title, tx.continue, `${scope}: Continue label in Calm`);
    eq(m.sub, tx.level34, `${scope}: sub-label in Calm`);
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'intro');
    eq(await page.locator('#intro-title').textContent(), lang === 'zh' ? '光束漫步' : 'BEAM WALK', `${scope}: same level 34 setup in Calm`);
    await wait(180);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'intro', `${scope}: Calm flow never auto-starts`);
    const audio = await page.evaluate(() => window.__neonDodge.debugState().audio);
    eq(audio.calm, true, `${scope}: calm audio flag`);
    eq(audio.played, 0, `${scope}: no sound in Calm`);
  } finally {
    await context.close();
  }
}

async function reducedMotionFlow(browser, vp, lang) {
  const scope = `${vp.width}-${lang}-rm`;
  const tx = TEXT[lang];
  const { context, page } = await openApp(browser, {
    width: vp.width,
    height: vp.height,
    lang,
    overrides: { reduceMotion: true },
  });
  try {
    await page.evaluate(() => localStorage.setItem('nd.st.last', 'camp:34'));
    await unlockThrough(page, 34);
    await reloadMenu(page);
    await wait(120);
    eq(await page.evaluate(() => document.getElementById('app').dataset.reduceMotion), 'true', `${scope}: RM flag`);
    const m = await homeMetrics(page);
    checkLayout(m, `${scope}`, vp);
    eq(m.title, tx.continue, `${scope}: Continue shown in Reduce Motion`);
    eq(m.sub, tx.level34, `${scope}: sub-label in Reduce Motion`);
    eq(m.animationName, 'none', `${scope}: Reduce Motion has no slide or fade`);
    eq(m.transitionDuration, '0s', `${scope}: Reduce Motion has no transition`);
    await page.locator('#btn-home-continue').click();
    await waitState(page, 'intro');
    await wait(180);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'intro', `${scope}: RM setup stays, no auto-start`);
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
      await standardFlow(browser, vp, lang);
      await modeFlows(browser, vp, lang);
      await calmFlow(browser, vp, lang);
      await reducedMotionFlow(browser, vp, lang);
    }
  }
  console.log(`PASS home-continue browser checks (${checks} checks, 343/1024 EN+zh, Calm, RM)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
