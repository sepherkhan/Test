#!/usr/bin/env node
/**
 * Browser check for PASS K item 6 LOW-END PERFORMANCE MODE.
 * Run from the repo root: node tests/browser/low-end-perf-mode.mjs
 * Covers nd.set.lowFx toggle/save/reload, EN/zh at 343/1024 px with Large text,
 * Calm Play + lowFx and Reduce Motion + lowFx still active, each background
 * theme at next run start, 40-draw-call cap, particle cap 60 and no red.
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
  const candidates = [path.join(ROOT, 'node_modules', 'playwright', 'index.mjs'), 'playwright'];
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
  if (fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-low-end-perf-mode.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-low-end-perf-mode');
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

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const base = `http://127.0.0.1:${port}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
for (let i = 0; i < 120; i++) {
  if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
  if (i === 119) throw new Error(`vite dev server did not start:\n${serverLog}`);
}

const NOW = Date.UTC(2026, 11, 18, 6, 0, 0);
const SEED_SAVE = {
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
    lastPlayDate: '2026-12-18',
    matches: 2,
    wins: 1,
    sparksEarned: 10220,
  },
  badgeMigration: 1,
  updatedAt: NOW,
};

const COPY = {
  en: {
    label: 'Low-end mode',
    desc: 'Fewer effects for older devices.',
    sr: 'Low-end mode. Fewer effects.',
    on: 'On',
    off: 'Off',
  },
  zh: {
    label: '低特效模式',
    desc: '适合较旧设备，减少特效。',
    sr: '低特效模式。减少特效。',
    on: '开',
    off: '关',
  },
};

function initScript(cfg = {}) {
  const save = { ...SEED_SAVE, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__lowfx_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      localStorage.setItem('nd.newsSeen', 'passD-1');
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.textSize ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(cfg.textSize)});` : ''}
      ${cfg.lowFx !== undefined ? `localStorage.setItem('nd.set.lowFx', ${JSON.stringify(String(cfg.lowFx))});` : ''}
      ${cfg.bgTheme ? `localStorage.setItem('nd.set.bgTheme', ${JSON.stringify(cfg.bgTheme)});` : ''}
      sessionStorage.setItem('__lowfx_seeded', '1');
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
function deepEq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
  checks++;
}

async function openApp(browser, cfg = {}) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? (width < 600 ? 720 : 768);
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(cfg));
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' }));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function waitForSettingsSettled(page) {
  // The settings card plays a 0.4 s scale-in animation. A fixed sleep can end
  // while the card is still scaled under CPU load, so wait for it to finish
  // and for two frames with the same card rect before any measurement.
  await page.waitForFunction(
    () => {
      const screen = document.getElementById('screen-settings');
      const card = screen?.querySelector('.set-card');
      if (!screen?.classList.contains('show') || !card) return false;
      const anims = typeof card.getAnimations === 'function' ? card.getAnimations({ subtree: true }) : [];
      if (anims.some((a) => a.playState === 'running')) return false;
      const r = card.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    },
    { timeout: 10_000 },
  );
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const screen = document.getElementById('screen-settings');
        const card = screen?.querySelector('.set-card');
        let prev = '';
        let stable = 0;
        const step = () => {
          if (!card) {
            resolve();
            return;
          }
          const r = card.getBoundingClientRect();
          const now = [r.top, r.left, r.width, r.height].map((n) => n.toFixed(2)).join(',');
          stable = now === prev ? stable + 1 : 0;
          prev = now;
          const anims = typeof card.getAnimations === 'function' ? card.getAnimations({ subtree: true }) : [];
          if (stable >= 2 && !anims.some((a) => a.playState === 'running')) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
}

async function openSettings(page) {
  await page.locator('#btn-settings').click();
  await page.waitForFunction(
    () =>
      !!window.__neonDodge &&
      window.__neonDodge.debugState().screen === 'settings' &&
      document.getElementById('screen-settings')?.classList.contains('show'),
    { timeout: 10_000 },
  );
  await waitForSettingsSettled(page);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'menu' && document.getElementById('screen-menu')?.classList.contains('show'),
    { timeout: 10_000 },
  );
  await page.waitForTimeout(200);
}

async function readLowFx(page) {
  return page.evaluate(() => {
    const row = document.getElementById('set-low-fx-row');
    const input = document.getElementById('set-low-fx');
    const label = document.querySelector('label[for="set-low-fx"]');
    const desc = row?.querySelector('[data-i18n="set.lowFx.desc"]') || null;
    const state = document.getElementById('settings-low-fx-state');
    const sw = row?.querySelector('.set-switch') || null;
    const track = row?.querySelector('.set-switch__track') || null;
    const card = document.querySelector('#screen-settings .set-card');
    const body = document.getElementById('set-body');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const dbg = window.__neonDodge.debugState();
    const app = document.getElementById('app');
    const textOk = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    };
    return {
      rowExists: !!row,
      inDisplay: !!row?.closest('#settings-display'),
      label: label?.textContent?.trim() || '',
      desc: desc?.textContent?.trim() || '',
      aria: input?.getAttribute('aria-label') || '',
      state: state?.textContent?.trim() || '',
      checked: !!input?.checked,
      key: localStorage.getItem('nd.set.lowFx'),
      appLowFx: app.dataset.lowFx,
      appCalm: app.dataset.calm,
      appCalmPlay: app.dataset.calmPlay,
      appStillBg: app.dataset.stillBg,
      appReduceMotion: app.dataset.reduceMotion,
      htmlSize: document.documentElement.dataset.textSize,
      docSW: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      row: rect(row),
      card: rect(card),
      sw: rect(sw),
      track: rect(track),
      labelVisible: textOk(label),
      descVisible: textOk(desc),
      stateVisible: textOk(state),
      labelFits: !!label && label.scrollWidth <= label.clientWidth + 1,
      descFits: !!desc && desc.scrollWidth <= desc.clientWidth + 1,
      rowFits: !!row && row.scrollWidth <= row.clientWidth + 1,
      bodySW: body ? body.scrollWidth : 0,
      bodyCW: body ? body.clientWidth : 0,
      dbgLowFx: dbg.lowFx,
      info: dbg.lowFxInfo,
    };
  });
}

async function snapshotStorage(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      out[k] = localStorage.getItem(k);
    }
    return out;
  });
}

async function scanReds(page, rootSelector) {
  return page.evaluate((rootSel) => {
    const root = document.querySelector(rootSel) || document.body;
    const isRed = (r, g, b) => {
      if (r < 130) return false;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const d = max - min;
      if (d === 0) return false;
      let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
      return hue <= 25 || hue >= 305;
    };
    const bad = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      if (el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      for (const k of ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor']) {
        const m = cs[k].match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) continue;
        if (isRed(Number(m[1]), Number(m[2]), Number(m[3]))) {
          bad.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 32), k, v: cs[k] });
        }
      }
    }
    return bad.slice(0, 30);
  }, rootSelector);
}

async function readGame(page) {
  return page.evaluate(() => {
    const g = window.__neonDodge;
    const s = g.debugState();
    return {
      screen: s.screen,
      lowFx: s.lowFx,
      lowFxInfo: s.lowFxInfo,
      calm: s.calm,
      calmPlay: s.calmPlay,
      reducedMotion: s.reducedMotion,
      shakeScale: s.shakeScale,
      bgTheme: s.bgTheme,
      bgThemeApplied: s.bgThemeApplied,
      bgThemeOffset: s.bgThemeOffset,
      juice: s.juice,
      score: s.score,
      time: s.time,
    };
  });
}

async function startLevel(page) {
  await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
  await page.evaluate(() => window.__neonDodge.debugGod());
}

async function stressAndMeasure(page, { baseline = false } = {}) {
  await page.evaluate(() => {
    window.__neonDodge.debugSetCombo(20);
    window.__neonDodge.debugPerfReset();
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__neonDodge.debugPerfReset());
  for (let i = 0; i < 18; i++) {
    await page.evaluate(() => window.__neonDodge.debugStar(0, -10));
    await page.waitForTimeout(55);
  }
  await page.waitForTimeout(450);
  return page.evaluate(() => ({
    perf: window.__neonDodge.debugPerf(),
    state: window.__neonDodge.debugState(),
  }));
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  // 1. Default off, toggle on/off, only nd.set.lowFx changes, save unchanged, reload keeps it.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en' });
    try {
      await openSettings(page);
      let info = await readLowFx(page);
      eq(info.rowExists, true, 'Low-end row exists');
      eq(info.inDisplay, true, 'Low-end row is in Display options');
      eq(info.checked, false, 'default lowFx is off');
      eq(info.state, 'Off', 'default state shows Off');
      eq(info.key, null, 'default writes no nd.set.lowFx key');
      eq(info.dbgLowFx, false, 'debug lowFx off by default');
      eq(info.appLowFx, 'false', 'app data-low-fx false by default');
      eq(info.dbgLowFx === false, true, 'debug lowFx default');
      deepEq(await scanReds(page, '#set-low-fx-row'), [], 'default row has no red');

      const before = await snapshotStorage(page);
      await page.locator('#set-low-fx').click();
      await page.waitForFunction(() => localStorage.getItem('nd.set.lowFx') === 'true', null, { timeout: 4_000 });
      await page.waitForFunction(() => document.getElementById('settings-low-fx-state')?.textContent?.trim() === 'On', null, { timeout: 4_000 });
      info = await readLowFx(page);
      eq(info.checked, true, 'toggle on checks the switch');
      eq(info.key, 'true', 'toggle on writes nd.set.lowFx true');
      eq(info.dbgLowFx, true, 'toggle on applies debug lowFx immediately');
      eq(info.appLowFx, 'true', 'toggle on sets app data-low-fx');
      eq(info.info?.enabled, true, 'lowFx info enabled');
      eq(info.info?.engine, true, 'lowFx info engine flag');
      eq(info.info?.renderer, true, 'lowFx info renderer flag');
      const afterOn = await snapshotStorage(page);
      for (const key of Object.keys(afterOn)) {
        if (key === 'nd.set.lowFx') {
          eq(afterOn[key], 'true', 'only new nd.set.lowFx key is true');
        } else {
          ok(key in before, `toggle on writes no new key ${key}`);
          eq(afterOn[key], before[key], `toggle on leaves ${key} unchanged`);
        }
      }
      for (const key of Object.keys(before)) ok(key in afterOn, `toggle on keeps ${key}`);

      // Reload keeps lowFx on and the checked switch.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15_000,
      });
      const boot = await page.evaluate(() => ({
        key: localStorage.getItem('nd.set.lowFx'),
        dbg: window.__neonDodge.debugState().lowFx,
        app: document.getElementById('app').dataset.lowFx,
        save: localStorage.getItem('neonDodge.save'),
      }));
      eq(boot.key, 'true', 'reload keeps nd.set.lowFx true');
      eq(boot.dbg, true, 'reload applies lowFx from storage');
      eq(boot.app, 'true', 'reload sets app data-low-fx');
      eq(boot.save, afterOn['neonDodge.save'], 'reload leaves save unchanged');
      await openSettings(page);
      info = await readLowFx(page);
      eq(info.checked, true, 'reload switch is checked');
      eq(info.state, 'On', 'reload state shows On');

      // Toggle off saves false and survives reload.
      await page.locator('#set-low-fx').click();
      await page.waitForFunction(() => localStorage.getItem('nd.set.lowFx') === 'false', null, { timeout: 4_000 });
      await page.waitForFunction(() => document.getElementById('settings-low-fx-state')?.textContent?.trim() === 'Off', null, { timeout: 4_000 });
      info = await readLowFx(page);
      eq(info.checked, false, 'toggle off unchecks the switch');
      eq(info.key, 'false', 'toggle off writes nd.set.lowFx false');
      eq(info.dbgLowFx, false, 'toggle off applies immediately');
      eq(info.appLowFx, 'false', 'toggle off clears app flag');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15_000,
      });
      await openSettings(page);
      info = await readLowFx(page);
      eq(info.checked, false, 'reload after off keeps switch unchecked');
      eq(info.state, 'Off', 'reload after off shows Off');
      eq(info.key, 'false', 'reload after off keeps false key');

      // Unknown stored value reads off (does not apply true).
      await page.evaluate(() => localStorage.setItem('nd.set.lowFx', 'maybe'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15_000,
      });
      await openSettings(page);
      info = await readLowFx(page);
      eq(info.checked, false, 'unknown value reads off');
      eq(info.dbgLowFx, false, 'unknown value does not enable lowFx');
      deepEq(errors, [], 'toggle/reload check has no page errors');
      console.log('  PASS toggle save + reload (only nd.set.lowFx changes)');
    } finally {
      await context.close();
    }
  }

  // 2. EN and zh at 343 and 1024 px with Large text: exact copy, layout, hit target, toggle and no red.
  for (const vp of [
    { name: '343', width: 343, height: 720 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const { context, page, errors } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        textSize: 'l',
      });
      try {
        const tx = COPY[lang];
        await openSettings(page);
        let info = await readLowFx(page);
        eq(info.htmlSize, 'l', `${vp.name}-${lang}: Large text active`);
        deepEq(
          { label: info.label, desc: info.desc, aria: info.aria },
          { label: tx.label, desc: tx.desc, aria: `${tx.sr}${lang === 'zh' ? '，' : ', '}${lang === 'zh' ? tx.off : tx.off.toLowerCase()}` },
          `${vp.name}-${lang}: exact lowFx copy`,
        );
        eq(info.state, tx.off, `${vp.name}-${lang}: state Off copy`);
        eq(info.labelVisible && info.descVisible && info.stateVisible, true, `${vp.name}-${lang}: text visible`);
        ok(info.labelFits, `${vp.name}-${lang}: label fits (${info.label})`);
        ok(info.descFits, `${vp.name}-${lang}: desc fits`);
        ok(info.rowFits, `${vp.name}-${lang}: row fits`);
        ok(info.row && info.row.left >= -1 && info.row.right <= info.vw + 1, `${vp.name}-${lang}: row inside viewport (${JSON.stringify(info.row)})`);
        ok(info.card && info.row && info.row.width <= info.card.width + 1, `${vp.name}-${lang}: row inside settings card`);
        ok(info.sw && info.sw.width >= 43.5 && info.sw.height >= 43.5, `${vp.name}-${lang}: switch hit target at least 44px (${JSON.stringify(info.sw)})`);
        ok(info.track && info.track.width >= 44 && info.track.height >= 24, `${vp.name}-${lang}: switch track visible`);
        ok(info.docSW <= info.vw, `${vp.name}-${lang}: no horizontal page overflow (${info.docSW} <= ${info.vw})`);
        ok(info.bodySW <= info.bodyCW + 1, `${vp.name}-${lang}: settings body no horizontal overflow`);
        deepEq(await scanReds(page, '#set-low-fx-row'), [], `${vp.name}-${lang}: lowFx row has no red`);
        deepEq(await scanReds(page, '#settings-display'), [], `${vp.name}-${lang}: Display group has no red`);

        await page.locator('#set-low-fx').click();
        await page.waitForFunction(() => localStorage.getItem('nd.set.lowFx') === 'true', null, { timeout: 4_000 });
        await page.waitForFunction((on) => document.getElementById('settings-low-fx-state')?.textContent?.trim() === on, tx.on, {
          timeout: 4_000,
        });
        info = await readLowFx(page);
        eq(info.checked, true, `${vp.name}-${lang}: toggle on checked`);
        eq(info.state, tx.on, `${vp.name}-${lang}: toggle on state text`);
        deepEq(await scanReds(page, '#set-low-fx-row'), [], `${vp.name}-${lang}: checked row has no red`);
        await page.locator('#set-low-fx').click();
        await page.waitForFunction(() => localStorage.getItem('nd.set.lowFx') === 'false', null, { timeout: 4_000 });
        eq(errors.length, 0, `${vp.name}-${lang}: no page/console errors (${errors.join('; ')})`);
        console.log(`  PASS copy/layout/Large-text/no-red (${vp.name}-${lang})`);
      } finally {
        await context.close();
      }
    }
  }

  // 3. Calm Play + lowFx: calm still wins (no particles, no trail, no glow, still background, <=40 draws).
  {
    const calmSave = { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, stillBg: true, softerFx: true, steadyField: true };
    const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en', savePatch: calmSave });
    try {
      await openSettings(page);
      await page.locator('#set-low-fx').click();
      await page.waitForFunction(() => localStorage.getItem('nd.set.lowFx') === 'true', null, { timeout: 4_000 });
      const flags = await page.evaluate(() => {
        const app = document.getElementById('app');
        return { calm: app.dataset.calm, calmPlay: app.dataset.calmPlay, stillBg: app.dataset.stillBg, lowFx: app.dataset.lowFx };
      });
      deepEq(flags, { calm: 'true', calmPlay: 'true', stillBg: 'true', lowFx: 'true' }, 'Calm Play stays on after lowFx toggle');
      await closeSettings(page);
      await startLevel(page);
      await page.evaluate(() => {
        window.__neonDodge.debugSetCombo(20);
        window.__neonDodge.debugStar(0, -10);
      });
      await page.waitForTimeout(500);
      let g = await readGame(page);
      eq(g.lowFx, true, 'calm+lowFx: lowFx on');
      eq(g.calmPlay, true, 'calm+lowFx: Calm Play still on');
      eq(g.shakeScale, 0, 'calm+lowFx: shake stays zero');
      eq(g.lowFxInfo.particleCount, 0, 'calm+lowFx: no particles');
      eq(g.juice.trail.length, 0, 'calm+lowFx: no trail');
      eq(g.juice.glows.length, 0, 'calm+lowFx: no glow');
      eq(g.bgThemeOffset, 0, 'calm+lowFx: theme backdrop still');
      ok(g.lowFxInfo.ambientCount <= 12, `calm+lowFx: ambient dots <= 12 (${g.lowFxInfo.ambientCount})`);
      ok(g.lowFxInfo.frameDrawCalls <= 40, `calm+lowFx: frame draw calls <= 40 (${g.lowFxInfo.frameDrawCalls})`);
      const stress = await stressAndMeasure(page);
      eq(stress.state.lowFx, true, 'calm+lowFx: lowFx still on after stress');
      eq(stress.state.calmPlay, true, 'calm+lowFx: Calm Play still on after stress');
      ok(stress.perf.frames > 0, 'calm+lowFx: perf frames measured');
      ok(stress.perf.maxDrawCalls <= 40, `calm+lowFx: max draw calls <= 40 (${stress.perf.maxDrawCalls})`);
      ok(stress.perf.particles === 0, `calm+lowFx: perf particles 0 (${stress.perf.particles})`);
      eq(stress.state.bgThemeOffset, 0, 'calm+lowFx: theme offset remains 0');
      eq(errors.length, 0, `calm+lowFx: no page errors (${errors.join('; ')})`);
      console.log(`  PASS Calm Play + lowFx still (avg ${stress.perf.avgDrawCalls}, max ${stress.perf.maxDrawCalls})`);
    } finally {
      await context.close();
    }
  }

  // 4. Reduce Motion + lowFx: Reduce Motion still wins (no trail/glow/shake, static theme, <=40 draws).
  {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 720,
      lang: 'en',
      lowFx: true,
      reducedMotion: 'reduce',
      savePatch: { reduceMotion: true },
    });
    try {
      await openSettings(page);
      let info = await readLowFx(page);
      eq(info.checked, true, 'rm+lowFx: stored lowFx true');
      await closeSettings(page);
      await startLevel(page);
      await page.evaluate(() => {
        window.__neonDodge.debugSetCombo(20);
        window.__neonDodge.debugStar(0, -10);
      });
      await page.waitForTimeout(500);
      let g = await readGame(page);
      eq(g.lowFx, true, 'rm+lowFx: lowFx on');
      eq(g.reducedMotion, true, 'rm+lowFx: Reduce Motion still on');
      eq(g.shakeScale, 0, 'rm+lowFx: shake stays zero');
      eq(g.juice.trail.length, 0, 'rm+lowFx: no trail');
      eq(g.juice.glows.length, 0, 'rm+lowFx: no glow');
      eq(g.bgThemeOffset, 0, 'rm+lowFx: theme backdrop still');
      ok(g.lowFxInfo.ambientCount <= 12, `rm+lowFx: ambient <= 12 (${g.lowFxInfo.ambientCount})`);
      ok(g.lowFxInfo.particleCount <= 60, `rm+lowFx: particle count <= 60 (${g.lowFxInfo.particleCount})`);
      ok(g.lowFxInfo.frameDrawCalls <= 40, `rm+lowFx: frame draws <= 40 (${g.lowFxInfo.frameDrawCalls})`);
      const stress = await stressAndMeasure(page);
      eq(stress.state.lowFx, true, 'rm+lowFx: lowFx still on after stress');
      eq(stress.state.reducedMotion, true, 'rm+lowFx: Reduce Motion still on after stress');
      ok(stress.perf.frames > 0, 'rm+lowFx: perf frames measured');
      ok(stress.perf.maxDrawCalls <= 40, `rm+lowFx: max draw calls <= 40 (${stress.perf.maxDrawCalls})`);
      ok(stress.perf.particles <= 60, `rm+lowFx: particles <= 60 (${stress.perf.particles})`);
      eq(stress.state.bgThemeOffset, 0, 'rm+lowFx: offset remains 0');
      eq(errors.length, 0, `rm+lowFx: no page errors (${errors.join('; ')})`);
      console.log(`  PASS Reduce Motion + lowFx still (avg ${stress.perf.avgDrawCalls}, max ${stress.perf.maxDrawCalls})`);
    } finally {
      await context.close();
    }
  }

  // 5. Draw-call stress with lowFx on: <=40 per frame, particles <=60, ambient <=12; baseline off measured.
  let baselineMax = 0;
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en' });
    try {
      await startLevel(page);
      const base = await stressAndMeasure(page, { baseline: true });
      baselineMax = base.perf.maxDrawCalls;
      ok(base.perf.frames > 0, `baseline: frames measured (${base.perf.frames})`);
      ok(base.perf.maxDrawCalls > 40, `baseline: draw calls checked above budget (max ${base.perf.maxDrawCalls})`);
      deepEq(errors, [], 'baseline: no page errors');
      console.log(`  baseline (lowFx off) avg ${base.perf.avgDrawCalls}, max ${base.perf.maxDrawCalls}`);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en', lowFx: true });
    try {
      await startLevel(page);
      const { perf, state } = await stressAndMeasure(page);
      const info = state.lowFxInfo;
      eq(state.lowFx, true, 'stress lowFx: enabled');
      eq(info.enabled, true, 'stress lowFx: info enabled');
      eq(info.engine, true, 'stress lowFx: engine flag');
      eq(info.renderer, true, 'stress lowFx: renderer flag');
      eq(info.particleHardCap, 60, 'stress lowFx: hard particle cap 60');
      eq(info.trailCap, 8, 'stress lowFx: trail cap 8');
      eq(info.ambientCap, 12, 'stress lowFx: ambient cap 12');
      eq(info.maxDrawCalls, 40, 'stress lowFx: draw budget 40');
      ok(perf.frames > 0, 'stress lowFx: frames measured');
      ok(perf.maxDrawCalls <= 40, `stress lowFx: max draw calls <= 40 (${perf.maxDrawCalls})`);
      ok(perf.avgDrawCalls <= 40, `stress lowFx: avg draw calls <= 40 (${perf.avgDrawCalls})`);
      ok(perf.particles <= 60, `stress lowFx: perf particles <= 60 (${perf.particles})`);
      ok(info.particleCount <= 60, `stress lowFx: state particles <= 60 (${info.particleCount})`);
      ok(info.ambientCount <= 12, `stress lowFx: ambient <= 12 (${info.ambientCount})`);
      ok(info.frameDrawCalls <= 40, `stress lowFx: frame draw calls <= 40 (${info.frameDrawCalls})`);
      eq(state.bgThemeOffset, 0, 'stress lowFx: theme backdrop static');
      eq(state.juice.trail.length, 0, 'stress lowFx: trail off');
      eq(state.juice.glows.length, 0, 'stress lowFx: glow off');
      ok(perf.maxDrawCalls < baselineMax, `stress lowFx: max ${perf.maxDrawCalls} is under baseline ${baselineMax}`);
      eq(errors.length, 0, `stress lowFx: no page errors (${errors.join('; ')})`);
      console.log(`  PASS lowFx draw budget (avg ${perf.avgDrawCalls}, max ${perf.maxDrawCalls} <= 40, particles ${perf.particles} <= 60)`);
    } finally {
      await context.close();
    }
  }

  // 6. Each background theme applies at the next run start with lowFx on; static backdrop; no red.
  for (const theme of ['default', 'first_light', 'aurora', 'echo_field']) {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en', lowFx: true });
    try {
      await page.evaluate(async (now) => {
        const mod = await import('/src/game/badges.ts');
        const ids = ['ach_season5', ...mod.BADGE_IDS.slice(0, 24)];
        window.__neonDodge.debugMergeSave({
          badges: ids.map((id, i) => ({ id, at: now + i, date: '2026-12-18' })),
        });
      }, NOW);
      await page.waitForFunction(
        () => (window.__neonDodge.debugState().bgThemesUnlocked || []).includes('aurora'),
        null,
        { timeout: 5_000 },
      );
      await page.evaluate(() =>
        window.__neonDodge.debugMergeCampaign({ levels: { '60': { cleared: true, stars: 3, best: 9999 } } }),
      );
      await page.waitForFunction(
        () => (window.__neonDodge.debugState().bgThemesUnlocked || []).length === 4,
        null,
        { timeout: 5_000 },
      );
      await openSettings(page);
      await page.locator('#set-bg-btn').click();
      await page.waitForFunction(() => document.getElementById('bg-sheet') && !document.getElementById('bg-sheet').hidden, null, {
        timeout: 4_000,
      });
      await page.locator(`.bg-option[data-bg-theme="${theme}"]`).click();
      await page.waitForFunction(() => document.getElementById('bg-sheet')?.hidden === true, null, { timeout: 4_000 });
      const sel = await page.evaluate(() => window.__neonDodge.debugState().bgTheme);
      eq(sel, theme, `${theme}: selected in Settings`);
      await closeSettings(page);
      await startLevel(page);
      await page.waitForTimeout(400);
      const a = await readGame(page);
      eq(a.lowFx, true, `${theme}: lowFx on`);
      eq(a.bgThemeApplied, theme, `${theme}: applied at next run start`);
      eq(a.bgThemeOffset, 0, `${theme}: backdrop offset 0`);
      ok(a.lowFxInfo.ambientCount <= 12, `${theme}: ambient <= 12 (${a.lowFxInfo.ambientCount})`);
      ok(a.lowFxInfo.frameDrawCalls <= 40, `${theme}: frame draws <= 40 (${a.lowFxInfo.frameDrawCalls})`);
      await page.waitForTimeout(400);
      const b = await readGame(page);
      eq(b.bgThemeOffset, 0, `${theme}: backdrop stays static`);
      eq(b.lowFxInfo.frameDrawCalls <= 40, true, `${theme}: draws stay <= 40`);
      deepEq(await scanReds(page, '#set-low-fx-row'), [], `${theme}: row no red in DOM`);
      eq(errors.length, 0, `${theme}: no page errors (${errors.join('; ')})`);
      console.log(`  PASS theme ${theme} at next run start with lowFx`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nLOW-END PERFORMANCE MODE BROWSER CHECK: PASS (${checks} assertions, baseline max ${baselineMax})`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
