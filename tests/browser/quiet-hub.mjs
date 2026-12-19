#!/usr/bin/env node
/**
 * Browser check for PASS H item 3 QUIET DAILY HUB.
 * Run from the repo root: node tests/browser/quiet-hub.mjs
 * Covers 343 px and 1024 px, EN + zh, toggle persistence, hidden/revealed dots,
 * read-only progress and login keys, reward-ready and new-day edges,
 * Calm Play / Reduce Motion static behavior and 48 px row height.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-quiet-hub.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-quiet-hub');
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

const PORT = Number(process.env.QHUB_PORT || 3238);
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
await waitForServer();

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const BASE_SAVE = {
  v: 3,
  best: 120,
  sparks: 50,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: true,
  soundAt: NOW,
  music: true,
  musicAt: NOW,
  volume: 70,
  volumeAt: NOW,
  mute: false,
  muteAt: NOW,
  volSfx: 70,
  volMusic: 70,
  lang: 'en',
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

function initScript(cfg) {
  const save = { ...BASE_SAVE, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__quiet_seeded')) {
      localStorage.clear();
      const d = new Date();
      const today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
      const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
      const yesterday = [y.getFullYear(), String(y.getMonth() + 1).padStart(2, '0'), String(y.getDate()).padStart(2, '0')].join('-');
      window.__today = today;
      window.__yesterday = yesterday;
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.newsSeen', 'passD-1');
      localStorage.setItem('nd.qday', today);
      localStorage.setItem('nd.qprog', JSON.stringify({ run: 2, dodge: 0, level: 0 }));
      localStorage.setItem('nd.qclaim', '[]');
      localStorage.setItem('nd.st.loginDay', '2');
      localStorage.setItem('nd.st.loginLastClaim', yesterday);
      ${cfg.quietOn ? "localStorage.setItem('nd.set.quietHub', 'true');" : ''}
      sessionStorage.setItem('__quiet_seeded', '1');
    }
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

async function openApp(browser, cfg) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? 760;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function openSettings(page) {
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 10_000 });
  await page.waitForTimeout(500);
}

async function dotsState(page) {
  return page.evaluate(() => {
    const read = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        hidden: el.hidden,
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        transitionDuration: cs.transitionDuration,
        animationName: cs.animationName,
        rect: el.getBoundingClientRect().toJSON(),
      };
    };
    const card = document.getElementById('btn-daily');
    const visible = Array.from(document.querySelectorAll('#btn-daily .daily-dot')).filter((el) => {
      const cs = getComputedStyle(el);
      return !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
    });
    return {
      card: card ? { rect: card.getBoundingClientRect().toJSON(), quiet: card.dataset.quietHub, hiddenByQuiet: card.dataset.quietHubHidden } : null,
      quest: read('daily-quest-dot'),
      login: read('daily-login-dot'),
      visibleCount: visible.length,
      visibleIds: visible.map((el) => el.id),
    };
  });
}

async function settingsState(page) {
  return page.evaluate(() => {
    const row = document.getElementById('set-quiet-hub-row');
    const input = document.getElementById('set-quiet-hub');
    const label = row?.querySelector('.set-row__label');
    const desc = row?.querySelector('.set-row__desc');
    const track = row?.querySelector('.set-switch__track');
    const r = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    const calm = document.getElementById('settings-calm');
    const rows = Array.from(calm?.querySelectorAll('.set-row') || []).map((el) => el.id || el.querySelector('input')?.id);
    const css = (el) => (el ? getComputedStyle(el) : null);
    return {
      row: r(row),
      label: r(label),
      desc: r(desc),
      input: r(input),
      labelText: label?.textContent,
      descText: desc?.textContent,
      inputChecked: input?.checked,
      inputAria: input?.getAttribute('aria-label'),
      rowOrder: rows,
      trackTransition: track ? css(track).transitionDuration : null,
      trackAfterTransition: track ? getComputedStyle(track, '::after').transitionDuration : null,
      quietColor: getComputedStyle(document.documentElement).getPropertyValue('--quiet-color') || '',
      cardVisibleDots: document.querySelectorAll('#btn-daily .daily-dot:not([hidden])').length,
    };
  });
}

async function readonlySnapshot(page) {
  return page.evaluate(() => ({
    qday: localStorage.getItem('nd.qday'),
    qprog: localStorage.getItem('nd.qprog'),
    qclaim: localStorage.getItem('nd.qclaim'),
    loginDay: localStorage.getItem('nd.st.loginDay'),
    loginLastClaim: localStorage.getItem('nd.st.loginLastClaim'),
  }));
}

const browser = await loadPlaywright().then((chromium) =>
  chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() }),
);
try {
  for (const width of [343, 1024]) {
    const { context, page, errors } = await openApp(browser, { width });
    const today = await page.evaluate(() => window.__today);

    // Default off, normal dots visible on Home.
    const normal = await dotsState(page);
    eq(normal.visibleCount, 2, `${width}: default off shows both normal dots`);
    ok(normal.visibleIds.includes('daily-quest-dot') && normal.visibleIds.includes('daily-login-dot'), `${width}: both dot ids visible by default`);
    eq(await page.evaluate(() => localStorage.getItem('nd.set.quietHub')), null, `${width}: quiet key starts unset (default off)`);

    const beforeToggle = await readonlySnapshot(page);
    await openSettings(page);
    const s0 = await settingsState(page);
    eq(s0.labelText, 'Quiet Daily Hub', `${width}: EN label`);
    eq(s0.descText, 'Rewards still count while dots are hidden.', `${width}: EN helper`);
    eq(s0.inputChecked, false, `${width}: switch off by default`);
    ok(s0.row && s0.row.height >= 48, `${width}: quiet row >= 48px (got ${s0.row?.height})`);
    ok(s0.desc.top >= s0.label.top && s0.desc.top >= s0.label.bottom - 2, `${width}: helper line sits under label`);
    ok(s0.desc.bottom <= s0.row.bottom + 1, `${width}: helper stays inside row`);
    ok(s0.row.right <= width + 1 && s0.row.left >= -1, `${width}: row fits viewport width`);
    eq(s0.rowOrder.join(','), 'set-calm-play,set-calm-softer,set-calm-nobg,set-calm-steady,set-one-thumb,set-quiet-hub-row,set-remind-row', `${width}: row order in Calm play`);

    // Toggle on: save key written, read-only keys unchanged.
    await page.locator('#set-quiet-hub').click({ force: true });
    eq(await page.evaluate(() => localStorage.getItem('nd.set.quietHub')), 'true', `${width}: toggle writes nd.set.quietHub=true`);
    ok((await readonlySnapshot(page)).qday === beforeToggle.qday, `${width}: qday unchanged by toggle`);
    ok((await readonlySnapshot(page)).qprog === beforeToggle.qprog, `${width}: qprog unchanged by toggle`);
    ok((await readonlySnapshot(page)).loginDay === beforeToggle.loginDay, `${width}: loginDay unchanged by toggle`);
    ok((await readonlySnapshot(page)).loginLastClaim === beforeToggle.loginLastClaim, `${width}: loginLastClaim unchanged by toggle`);

    // Close settings: Home has no dots.
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    await page.waitForTimeout(200);
    let dots = await dotsState(page);
    eq(dots.visibleCount, 0, `${width}: quiet on hides all dots on Home`);
    eq(dots.visibleIds.length, 0, `${width}: no visible dot ids`);
    ok(dots.quest.hidden && dots.login.hidden, `${width}: both dots hidden while quiet is unrevealed`);

    // Reload: quiet still on, dots stay hidden until Daily Hub opens.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
    dots = await dotsState(page);
    eq(dots.visibleCount, 0, `${width}: reload keeps dots hidden while quiet on`);

    // Open Daily Hub: reward still claimable; then Home dots follow normal rules.
    await page.locator('#btn-daily').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'daily', { timeout: 10_000 });
    const claimable = await page.evaluate(() => {
      const quest = document.getElementById('daily-quest-run');
      const claim = quest?.querySelector('button[data-quest-id="run"]');
      return {
        hasQuestRow: !!quest,
        claimReady: !!claim && !claim.disabled,
        qprog: localStorage.getItem('nd.qprog'),
        qday: localStorage.getItem('nd.qday'),
        loginDay: localStorage.getItem('nd.st.loginDay'),
        loginLastClaim: localStorage.getItem('nd.st.loginLastClaim'),
      };
    });
    ok(claimable.hasQuestRow, `${width}: Daily Hub still shows quest row`);
    ok(claimable.claimReady, `${width}: ready quest reward stays claimable after opening Daily Hub`);
    ok(claimable.qprog === beforeToggle.qprog && claimable.qday === beforeToggle.qday, `${width}: opening Daily Hub leaves ready quest progress intact`);
    ok(claimable.loginDay === beforeToggle.loginDay && claimable.loginLastClaim === beforeToggle.loginLastClaim, `${width}: opening Daily Hub leaves login keys intact`);
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'daily', `${width}: Daily Hub opened`);
    await page.locator('#btn-daily-back').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    await page.waitForTimeout(200);
    dots = await dotsState(page);
    eq(dots.visibleCount, 2, `${width}: dots follow normal rules after Daily Hub opens`);
    ok(dots.visibleIds.includes('daily-quest-dot') && dots.visibleIds.includes('daily-login-dot'), `${width}: both normal dots return after open`);

    // New day while quiet is on: dots stay hidden in this launch until Daily Hub opens again? (fresh launch simulated below)
    await page.evaluate(() => window.__neonDodge.debugSetToday(null));

    // Toggle off writes false and dots follow normal rules immediately.
    await openSettings(page);
    await page.locator('#set-quiet-hub').click({ force: true });
    eq(await page.evaluate(() => localStorage.getItem('nd.set.quietHub')), 'false', `${width}: toggle off writes nd.set.quietHub=false`);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    dots = await dotsState(page);
    eq(dots.visibleCount, 2, `${width}: toggle off restores normal dots`);
    eq(errors.length, 0, `${width}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // zh localization, 343 width, plus no red / static dot styles.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, lang: 'zh', quietOn: true });
    await openSettings(page);
    const s = await settingsState(page);
    eq(s.labelText, '每日中心免打扰', 'zh: label');
    eq(s.descText, '隐藏提示时，奖励仍会累计。', 'zh: helper');
    eq(s.inputAria, '每日中心免打扰', 'zh: aria label');
    ok(s.row && s.row.height >= 48, `zh: row >= 48px (got ${s.row?.height})`);
    eq(s.inputChecked, true, 'zh: persisted quiet setting shows checked');
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    const dots = await dotsState(page);
    eq(dots.visibleCount, 0, 'zh: quiet on hides Home dots');
    eq(errors.length, 0, `zh: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // Edge: new day while quiet on, fresh launch -> hidden. Then after opening Daily Hub dots are normal (quest resets, login ready).
  {
    const { context, page, errors } = await openApp(browser, { width: 343, quietOn: true });
    const today = await page.evaluate(() => window.__today);
    const yesterday = await page.evaluate(() => window.__yesterday);
    // Simulate a new day by rewinding stored quest day/login claim one day while keeping quiet on and reloading.
    await page.evaluate(
      ({ today, yesterday }) => {
        const d = new Date(today + 'T12:00:00');
        const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2);
        const prevKey = [prev.getFullYear(), String(prev.getMonth() + 1).padStart(2, '0'), String(prev.getDate()).padStart(2, '0')].join('-');
        localStorage.setItem('nd.qday', prevKey);
        localStorage.setItem('nd.qprog', JSON.stringify({ run: 2, dodge: 0, level: 0 }));
        localStorage.setItem('nd.qclaim', '[]');
        localStorage.setItem('nd.st.loginLastClaim', prevKey);
      },
      { today, yesterday },
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
    const dots1 = await dotsState(page);
    eq(dots1.visibleCount, 0, 'new day + quiet on: dots stay hidden on Home');
    await page.locator('#btn-daily').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'daily', { timeout: 10_000 });
    await page.locator('#btn-daily-back').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    const dots2 = await dotsState(page);
    ok(dots2.visibleIds.includes('daily-login-dot'), 'new day after Daily Hub open: login dot follows normal ready rule');
    ok(!dots2.visibleIds.includes('daily-quest-dot'), 'new day after Daily Hub open: old-day quest dot is not shown');
    eq(errors.length, 0, `new day: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // Reduce Motion: no transition/animation on switch and dots; dots still hidden when quiet.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, reducedMotion: true, quietOn: true });
    await openSettings(page);
    const s = await settingsState(page);
    ok(s.trackTransition === '0s', `RM: switch track transition 0s (got ${s.trackTransition})`);
    ok(s.trackAfterTransition === '0s', `RM: switch knob transition 0s (got ${s.trackAfterTransition})`);
    const dotStyles = await page.evaluate(() => {
      const el = document.getElementById('daily-quest-dot');
      const cs = getComputedStyle(el);
      return { duration: cs.transitionDuration, animation: cs.animationName, bg: cs.backgroundColor };
    });
    eq(dotStyles.duration, '0s', 'RM: dot transition none');
    eq(dotStyles.animation, 'none', 'RM: dot animation none');
    await context.close();
  }

  // Calm play on: static dots (no animation), row still present and quiet works.
  {
    const { context, page, errors } = await openApp(browser, { width: 343 });
    await page.evaluate(() => {
      const raw = localStorage.getItem('neonDodge.save');
      const save = JSON.parse(raw);
      save.calmPlay = true;
      save.calmSofter = true;
      save.calmNoBg = true;
      save.calmSteady = true;
      localStorage.setItem('neonDodge.save', JSON.stringify(save));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(save));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
    const calmDot = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('#btn-daily .daily-dot'));
      return { animation: cs.animationName, transition: cs.transitionDuration, calm: document.getElementById('app')?.dataset.calmPlay };
    });
    eq(calmDot.animation, 'none', 'Calm: dot animation none');
    ok(calmDot.transition === '0s', `Calm: dot transition none (got ${calmDot.transition})`);
    await openSettings(page);
    const s = await settingsState(page);
    ok(s.row && s.row.height >= 48, `Calm: quiet row still rendered (got ${s.row?.height})`);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    await page.locator('#btn-daily').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'daily', { timeout: 10_000 });
    await page.locator('#btn-daily-back').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    await openSettings(page);
    await page.locator('#set-quiet-hub').click({ force: true });
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
    const dots = await dotsState(page);
    eq(dots.visibleCount, 0, 'Calm: quiet toggle hides dots');
    eq(errors.length, 0, `Calm: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  console.log(`quiet-hub browser checks passed: ${checks}`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
