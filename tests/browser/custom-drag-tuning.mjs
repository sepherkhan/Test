#!/usr/bin/env node
/**
 * Browser check for PASS K item 7: CUSTOM DRAG TUNING (Drag sensitivity).
 * Run after `npm run build`: node tests/browser/custom-drag-tuning.mjs
 * Covers default 1.0, saving/reloading 0.8/1.0/1.25, drag delta scaling,
 * edge clamps, Normal mapping, relative iPad drag and touch offset,
 * pause/resume no carried drag, mid-run setting change, one-thumb,
 * EN/zh at 343/1024 px, Large text and no red.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-custom-drag.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-custom-drag');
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
await waitForServer();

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
  volSfx: 70,
  volSfxAt: NOW,
  volMusic: 70,
  volMusicAt: NOW,
  muted: false,
  mutedAt: NOW,
  mute: false,
  muteAt: NOW,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmSofterAt: NOW,
  calmNoBg: false,
  calmNoBgAt: NOW,
  calmSteady: false,
  calmSteadyAt: NOW,
  textSize: 'm',
  textSizeAt: NOW,
  contrast: false,
  contrastAt: NOW,
  oneThumb: false,
  oneThumbAt: NOW,
  updatedAt: NOW,
};

const COPY = {
  en: {
    group: 'Controls',
    label: 'Drag sensitivity',
    desc: 'Changes how far your drag moves the player.',
    options: ['Slow', 'Normal', 'Fast'],
    sr: ['Drag sensitivity, Slow', 'Drag sensitivity, Normal', 'Drag sensitivity, Fast'],
  },
  zh: {
    group: '操作',
    label: '拖动灵敏度',
    desc: '调整拖动时玩家移动的距离。',
    options: ['慢', '标准', '快'],
    sr: ['拖动灵敏度，慢', '拖动灵敏度，标准', '拖动灵敏度，快'],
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
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg} (got ${actual}, expected ${expected} ± ${tol})`);
  checks++;
}

async function openApp(browser, options = {}) {
  const {
    width = 343,
    height = 740,
    lang = 'en',
    key = null,
    textSize = 'm',
    oneThumb = false,
    reducedMotion = 'no-preference',
    userAgent = undefined,
    hasTouch = width < 600,
    isMobile = width < 600,
  } = options;
  const save = { ...SEED, lang, textSize, oneThumb };
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch,
    deviceScaleFactor: 1,
    reducedMotion,
    ...(userAgent ? { userAgent } : {}),
  });
  await context.addInitScript(`(() => { try {
    if (sessionStorage.getItem('__dragSeed')) return;
    sessionStorage.setItem('__dragSeed', '1');
    localStorage.clear();
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.st.last', 'camp:1');
    localStorage.setItem('nd.installNoteSeen', '0');
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.set.oneThumb', ${JSON.stringify(String(oneThumb))});
    localStorage.setItem('nd.set.textSize', ${JSON.stringify(textSize)});
    localStorage.setItem('nd.set.volSfx', '70');
    localStorage.setItem('nd.set.volMusic', '70');
    localStorage.setItem('nd.set.muted', 'false');
    ${key === null ? '' : `localStorage.setItem('nd.set.dragScale', ${JSON.stringify(String(key))});`}
  } catch (e) {} })();`);
  await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded' });
  await waitForMenu(page);
  return { context, page, errors };
}

async function waitForMenu(page) {
  await page.waitForFunction(
    () => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu' && document.getElementById('app')?.dataset.state === 'menu',
    null,
    { timeout: 15_000 },
  );
  await wait(350);
}

async function waitForSettingsCardAnimation(page) {
  await page.evaluate(async () => {
    const card = document.querySelector('#screen-settings .card');
    if (!card || typeof card.getAnimations !== 'function') return;
    // Let the .show class start the card-in animation, then wait for it to finish.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.all(card.getAnimations().map((anim) => anim.finished.catch(() => {})));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

async function openSettings(page) {
  if ((await page.evaluate(() => window.__neonDodge.debugState().screen)) !== 'settings') {
    await page.locator('#btn-settings').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', null, { timeout: 8_000 });
  await waitForSettingsCardAnimation(page);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'settings', null, { timeout: 8_000 });
  await wait(150);
}

async function startInfinite(page) {
  await page.locator('#btn-start').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 8_000 });
  await page.evaluate(() => window.__neonDodge.debugGod());
  await wait(350);
}

const RECT = `(sel) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return null;
  const cs = getComputedStyle(el);
  const b = el.getBoundingClientRect();
  return { display: cs.display, vis: cs.visibility, hidden: el.hidden, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom), r: Math.round(b.right) };
}`;

async function controlsInfo(page) {
  return page.evaluate(() => {
    const group = document.getElementById('settings-controls');
    const row = document.querySelector('.set-row--dragscale');
    const btns = ['set-drag-slow', 'set-drag-normal', 'set-drag-fast'].map((id) => document.getElementById(id));
    const body = document.getElementById('set-body');
    const card = document.querySelector('.set-card');
    const viewportW = window.innerWidth;
    const clipped = [];
    for (const el of [row, ...btns]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) clipped.push({ id: el.id, sw: el.scrollWidth, cw: el.clientWidth });
      if (r.left < -1 || r.right > viewportW + 1) clipped.push({ id: el.id || 'row', left: r.left, right: r.right });
    }
    const reds = [];
    const root = group || document.body;
    const parse = (text) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(text || ''));
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const isRed = (rgb) => {
      if (!rgb) return false;
      const [r, g, b] = rgb;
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
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor']) {
        if (isRed(parse(cs[prop]))) reds.push({ el: el.id || el.className || el.tagName, prop, val: cs[prop] });
      }
    }
    const R = (sel) => {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!el) return null;
      const cs = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      return { display: cs.display, vis: cs.visibility, hidden: el.hidden, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom), r: Math.round(b.right) };
    };
    return {
      groups: Array.from(document.querySelectorAll('#screen-settings .set-group')).map((g) => g.dataset.group),
      title: document.getElementById('set-g-controls')?.textContent?.trim(),
      label: document.getElementById('set-drag-sensitivity-label')?.textContent?.trim(),
      desc: document.querySelector('.set-row--dragscale .set-row__desc')?.textContent?.trim(),
      options: btns.map((b) => b?.textContent?.trim()),
      sr: btns.map((b) => b?.getAttribute('aria-label')),
      values: btns.map((b) => b?.dataset.dragScale),
      pressed: btns.map((b) => b?.getAttribute('aria-pressed')),
      heights: btns.map((b) => Math.round(b.getBoundingClientRect().height)),
      widths: btns.map((b) => Math.round(b.getBoundingClientRect().width)),
      key: localStorage.getItem('nd.set.dragScale'),
      appScale: document.getElementById('app')?.dataset.dragScale,
      dbgScale: window.__neonDodge.debugState().dragScale,
      row: R(row),
      buttons: btns.map((b) => R(b)),
      card: R(card),
      body: { sw: body.scrollWidth, cw: body.clientWidth, sh: body.scrollHeight, ch: body.clientHeight },
      docSW: document.documentElement.scrollWidth,
      vw: viewportW,
      clipped,
      reds,
      htmlTextSize: document.documentElement.dataset.textSize,
    };
  });
}

async function dragDelta(page, opts = {}) {
  const { startFrac = 0.5, deltaPx = 60, moves = 1, yFrac = 0.55 } = opts;
  return page.evaluate(
    ({ startFrac, deltaPx, moves, yFrac }) => {
      const canvas = document.getElementById('game');
      const r = canvas.getBoundingClientRect();
      const x0 = r.left + r.width * startFrac;
      const y = r.top + r.height * yFrac;
      const fire = (type, x, y, id = 41) => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          pointerId: id,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
        });
        canvas.dispatchEvent(ev);
      };
      fire('pointerdown', x0, y);
      const start = window.__neonDodge.debugState().targetX;
      for (let i = 1; i <= moves; i++) fire('pointermove', x0 + (deltaPx * i) / moves, y);
      const end = window.__neonDodge.debugState().targetX;
      fire('pointerup', x0 + deltaPx, y);
      const dbg = window.__neonDodge.debugState();
      return { start, end, delta: end - start, worldW: dbg.worldW, rect: { left: r.left, top: r.top, width: r.width, height: r.height } };
    },
    { startFrac, deltaPx, moves, yFrac },
  );
}

async function verticalDrag(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById('game');
    const r = canvas.getBoundingClientRect();
    const x = r.left + r.width * 0.5;
    const y = r.top + r.height * 0.55;
    const fire = (type, y2) => {
      const ev = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y2,
        pointerId: 42,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
      });
      canvas.dispatchEvent(ev);
    };
    const before = window.__neonDodge.debugState();
    fire('pointerdown', y);
    fire('pointermove', -5000);
    const up = window.__neonDodge.debugState();
    fire('pointermove', 5000);
    const down = window.__neonDodge.debugState();
    fire('pointerup', 5000);
    return { targetUp: up.targetX, targetDown: down.targetX, playerYBefore: before.playerY, playerYAfter: down.playerY };
  });
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  // ---------------------------------------------------------------------------
  // A. Default Normal, exact EN UI, save/reload each option, unknown + write fail
  // ---------------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en' });
    try {
      await openSettings(page);
      let info = await controlsInfo(page);
      eq(info.groups.includes('controls'), true, 'A: Controls group present');
      eq(info.groups[info.groups.indexOf('sound') + 1], 'controls', 'A: Controls follows Sound');
      eq(info.title, COPY.en.group, 'A: group title EN');
      eq(info.label, COPY.en.label, 'A: label EN');
      eq(info.desc, COPY.en.desc, 'A: note EN');
      eq(JSON.stringify(info.options), JSON.stringify(COPY.en.options), 'A: options EN');
      eq(JSON.stringify(info.sr), JSON.stringify(COPY.en.sr), 'A: SR labels EN');
      eq(JSON.stringify(info.values), JSON.stringify(['0.8', '1', '1.25']), 'A: option values');
      eq(JSON.stringify(info.pressed), JSON.stringify(['false', 'true', 'false']), 'A: Normal selected by default');
      eq(info.key, null, 'A: default leaves key missing (1.0 Normal)');
      eq(info.dbgScale, 1, 'A: default debug dragScale 1.0');
      eq(info.appScale, '1', 'A: default app data dragScale 1');
      for (const h of info.heights) ok(h >= 44, `A: option target >= 44 px (got ${h})`);
      ok(info.card && info.card.x >= -1 && info.card.r <= info.vw + 1, 'A: settings card inside viewport');
      ok(info.body.sw <= info.body.cw + 1, 'A: settings body has no horizontal scroll');
      eq(info.clipped.length, 0, `A: no clipped/offscreen Controls items (${JSON.stringify(info.clipped)})`);
      eq(info.reds.length, 0, `A: no red in Controls UI (${JSON.stringify(info.reds)})`);

      const saveBefore = await page.evaluate(() => localStorage.getItem('neonDodge.save'));
      const cases = [
        ['set-drag-slow', '0.8', '0.8'],
        ['set-drag-normal', '1', '1'],
        ['set-drag-fast', '1.25', '1.25'],
      ];
      for (const [id, key, value] of cases) {
        await openSettings(page);
        await page.locator('#' + id).click();
        await page.waitForFunction((k) => localStorage.getItem('nd.set.dragScale') === k, key, { timeout: 4_000 });
        info = await controlsInfo(page);
        eq(info.key, key, `A: ${id} writes nd.set.dragScale ${key}`);
        eq(info.dbgScale, Number(value), `A: ${id} applies live scale ${value}`);
        eq(info.appScale, String(Number(value)), `A: ${id} app data scale`);
        eq(
          JSON.stringify(info.pressed),
          JSON.stringify([id === 'set-drag-slow' ? 'true' : 'false', id === 'set-drag-normal' ? 'true' : 'false', id === 'set-drag-fast' ? 'true' : 'false']),
          `A: ${id} aria-pressed`,
        );
        eq(await page.evaluate(() => localStorage.getItem('neonDodge.save')), saveBefore, `A: ${id} leaves save object unchanged`);
        // Reload: option survives.
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForMenu(page);
        eq(await page.evaluate(() => window.__neonDodge.debugState().dragScale), Number(value), `A: reload keeps debug dragScale ${value}`);
        await openSettings(page);
        info = await controlsInfo(page);
        eq(info.key, key, `A: reload keeps nd.set.dragScale ${key}`);
        eq(
          JSON.stringify(info.pressed),
          JSON.stringify([id === 'set-drag-slow' ? 'true' : 'false', id === 'set-drag-normal' ? 'true' : 'false', id === 'set-drag-fast' ? 'true' : 'false']),
          `A: reload keeps ${id} selected`,
        );
        eq(info.dbgScale, Number(value), `A: reload keeps debug scale ${value}`);
      }

      // Unknown stored values fall back to Normal without overwriting the key.
      await page.evaluate(() => localStorage.setItem('nd.set.dragScale', 'bogus'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForMenu(page);
      await openSettings(page);
      info = await controlsInfo(page);
      eq(info.dbgScale, 1, 'A: unknown key falls back to Normal');
      eq(JSON.stringify(info.pressed), JSON.stringify(['false', 'true', 'false']), 'A: unknown key selects Normal');
      eq(info.key, 'bogus', 'A: unknown key stays untouched on read');

      // Write failure keeps the old value and UI.
      await page.evaluate(() => {
        window.__origSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === 'nd.set.dragScale') throw new DOMException('QuotaExceededError');
          return window.__origSetItem.call(this, k, v);
        };
      });
      await page.locator('#set-drag-slow').click();
      await wait(100);
      info = await controlsInfo(page);
      eq(info.dbgScale, 1, 'A: write failure keeps Normal scale');
      eq(JSON.stringify(info.pressed), JSON.stringify(['false', 'true', 'false']), 'A: write failure keeps Normal selected');
      await page.evaluate(() => {
        Storage.prototype.setItem = window.__origSetItem;
      });
      eq(errors.length, 0, `A: no page errors (${errors.join('; ')})`);
      console.log('  PASS default, EN copy, save/reload each option, unknown, write failure (343-en)');
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // B. Delta scaling, no input movement, edge clamps, pause/resume, mid-run change
  // ---------------------------------------------------------------------------
  for (const scale of [0.8, 1, 1.25]) {
    const key = String(scale);
    const scope = `B-${scale}`;
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en', key });
    try {
      await startInfinite(page);
      let dbg = await page.evaluate(() => window.__neonDodge.debugState());
      eq(dbg.dragScale, scale, `${scope}: scale applied to input before run`);
      const settleX = dbg.playerX;
      const settleTarget = dbg.targetX;
      await page.evaluate(() => window.__neonDodge.debugGod());
      await wait(450);
      dbg = await page.evaluate(() => window.__neonDodge.debugState());
      near(dbg.playerX, settleX, 0.01, `${scope}: no movement without input`);
      near(dbg.targetX, settleTarget, 0.01, `${scope}: no auto-move target change`);

      // Right drag: start point is unscaled, delta scales.
      const right = await dragDelta(page, { startFrac: 0.5, deltaPx: 60 });
      const worldW = right.worldW;
      const minX = 38;
      const maxX = worldW - 38;
      const expectedStart = clamp(0.5 * worldW, minX, maxX);
      const expectedDelta = ((60 / right.rect.width) * worldW) * scale;
      near(right.start, expectedStart, 0.6, `${scope}: touch start point unscaled`);
      near(right.delta, expectedDelta, 0.7, `${scope}: right drag delta uses ${scale}`);
      await wait(60);
      const left = await dragDelta(page, { startFrac: 0.55, deltaPx: -35 });
      const expectedStartL = clamp(0.55 * worldW, minX, maxX);
      const expectedDeltaL = ((-35 / left.rect.width) * worldW) * scale;
      near(left.start, expectedStartL, 0.6, `${scope}: left touch start unscaled`);
      near(left.delta, expectedDeltaL, 0.7, `${scope}: left drag delta uses ${scale}`);

      // Edge clamps: huge drags to left/right clamp; up/down leave x and y fixed.
      await wait(60);
      const farRight = await dragDelta(page, { startFrac: 0.5, deltaPx: 8000 });
      near(farRight.end, maxX, 0.5, `${scope}: clamps at right edge`);
      await wait(60);
      const farLeft = await dragDelta(page, { startFrac: 0.5, deltaPx: -8000 });
      near(farLeft.end, minX, 0.5, `${scope}: clamps at left edge`);
      await wait(60);
      const vert = await verticalDrag(page);
      const startCenter = clamp(0.5 * worldW, minX, maxX);
      near(vert.targetUp, startCenter, 0.6, `${scope}: top drag leaves target x unchanged`);
      near(vert.targetDown, startCenter, 0.6, `${scope}: bottom drag leaves target x unchanged`);
      near(vert.playerYAfter, vert.playerYBefore, 0.01, `${scope}: vertical drag does not move player y`);

      // Pause/resume resets the anchor; a stale pointermove carries no drag.
      await wait(60);
      await dragDelta(page, { startFrac: 0.5, deltaPx: 45 });
      await wait(60);
      await page.locator('#btn-pause').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 6_000 });
      await wait(160);
      await page.locator('#btn-resume').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 6_000 });
      await wait(120);
      const pausedResume = await page.evaluate(() => window.__neonDodge.debugState());
      await page.evaluate(() => {
        const canvas = document.getElementById('game');
        const r = canvas.getBoundingClientRect();
        for (const type of ['pointermove']) {
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: r.left + r.width * 0.9,
              clientY: r.top + r.height * 0.5,
              pointerId: 41,
              pointerType: 'touch',
              isPrimary: true,
              button: 0,
            }),
          );
        }
      });
      await wait(200);
      const afterStale = await page.evaluate(() => window.__neonDodge.debugState());
      near(afterStale.targetX, pausedResume.targetX, 0.01, `${scope}: stale move after resume does not carry drag`);
      near(afterStale.playerX, pausedResume.playerX, 0.01, `${scope}: stale move after resume does not move player`);
      const fresh = await dragDelta(page, { startFrac: 0.5, deltaPx: 40 });
      const freshExpected = ((40 / fresh.rect.width) * fresh.worldW) * scale;
      near(fresh.delta, freshExpected, 0.7, `${scope}: fresh drag after resume uses ${scale}`);

      // Mid-run setting change: same run continues, next drag uses the new scale.
      if (scale === 1) {
        await wait(250);
        const before = await page.evaluate(() => window.__neonDodge.debugState());
        ok(before.time > 0 || before.score > 0, 'B-1: run has progress before pause-settings');
        await page.locator('#btn-pause').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 6_000 });
        const paused = await page.evaluate(() => window.__neonDodge.debugState());
        await page.locator('#btn-settings-pause').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', null, { timeout: 6_000 });
        await page.locator('#set-drag-fast').click();
        await page.waitForFunction(() => localStorage.getItem('nd.set.dragScale') === '1.25', null, { timeout: 4_000 });
        const mid = await page.evaluate(() => window.__neonDodge.debugState());
        eq(mid.dragScale, 1.25, 'B-1: mid-run change applies live');
        near(mid.score, paused.score, 0.01, 'B-1: mid-run change does not reset score');
        near(mid.time, paused.time, 0.01, 'B-1: mid-run change does not reset time');
        await page.locator('#btn-settings-close').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 6_000 });
        await page.locator('#btn-resume').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 6_000 });
        await wait(120);
        const resumed = await page.evaluate(() => window.__neonDodge.debugState());
        ok(resumed.time >= paused.time - 0.01, 'B-1: same run continues after setting change');
        ok(resumed.score >= paused.score - 0.01, 'B-1: score continues after setting change');
        const changed = await dragDelta(page, { startFrac: 0.5, deltaPx: 40 });
        near(changed.delta, ((40 / changed.rect.width) * changed.worldW) * 1.25, 0.7, 'B-1: next drag move uses 1.25');
      }
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`  PASS delta/clamp/pause-resume/no-auto (${scope})`);
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // C. Relative iPad drag + touch offset at Normal (1024 x 768, campaign field)
  // ---------------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, {
      width: 1024,
      height: 768,
      lang: 'en',
      userAgent: IPAD_UA,
      hasTouch: true,
      isMobile: false,
    });
    try {
      await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 8_000 });
      await page.evaluate(() => window.__neonDodge.debugGod());
      await wait(300);
      const before = await page.evaluate(() => window.__neonDodge.debugState());
      eq(before.dragScale, 1, 'C: iPad Normal scale 1.0');
      ok(before.fixedField, 'C: campaign uses relative letterboxed field');
      const info = await page.evaluate(() => {
        const canvas = document.getElementById('game');
        const cr = canvas.getBoundingClientRect();
        const dbg = window.__neonDodge.debugState();
        const f = dbg.fieldRect;
        const startFrac = 0.62;
        const x0 = cr.left + f.x + f.w * startFrac;
        const y = cr.top + f.y + f.h * 0.5;
        const fire = (type, x, y2) => {
          const ev = new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y2,
            pointerId: 51,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
          });
          canvas.dispatchEvent(ev);
        };
        fire('pointerdown', x0, y);
        const startTarget = window.__neonDodge.debugState().targetX;
        fire('pointermove', x0 + 48, y);
        const movedTarget = window.__neonDodge.debugState().targetX;
        fire('pointermove', x0, y);
        const anchorTarget = window.__neonDodge.debugState().targetX;
        fire('pointerup', x0, y);
        return {
          startTarget,
          movedTarget,
          anchorTarget,
          field: f,
          canvasRect: { left: cr.left, top: cr.top, width: cr.width, height: cr.height },
          playerY: window.__neonDodge.debugState().playerY,
        };
      });
      const worldStart = 620;
      const worldDelta = (48 / info.field.w) * 1000;
      near(info.startTarget, worldStart, 1.0, 'C: iPad touch offset maps touch start point unscaled');
      near(info.movedTarget, worldStart + worldDelta, 1.2, 'C: iPad relative drag delta at Normal');
      near(info.anchorTarget, worldStart, 1.0, 'C: iPad drag returns to start anchor');
      near(info.playerY, before.playerY, 0.01, 'C: iPad drag does not change player y');
      eq(errors.length, 0, `C: no page errors (${errors.join('; ')})`);
      console.log('  PASS relative iPad drag and touch offset at Normal (1024)');
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // D. EN and zh at 343 and 1024 px + Large text
  // ---------------------------------------------------------------------------
  for (const lang of ['en', 'zh']) {
    for (const [width, height] of [
      [343, 740],
      [1024, 768],
    ]) {
      const scope = `D-${width}-${lang}`;
      const { context, page, errors } = await openApp(browser, { width, height, lang });
      try {
        await openSettings(page);
        let info = await controlsInfo(page);
        const text = COPY[lang];
        eq(info.title, text.group, `${scope}: group title`);
        eq(info.label, text.label, `${scope}: label`);
        eq(info.desc, text.desc, `${scope}: note`);
        eq(JSON.stringify(info.options), JSON.stringify(text.options), `${scope}: options`);
        eq(JSON.stringify(info.sr), JSON.stringify(text.sr), `${scope}: SR labels`);
        eq(JSON.stringify(info.pressed), JSON.stringify(['false', 'true', 'false']), `${scope}: default Normal`);
        for (const h of info.heights) ok(h >= 44, `${scope}: option target >= 44 px (got ${h})`);
        ok(info.card && info.card.x >= -1 && info.card.r <= info.vw + 1, `${scope}: settings card fits viewport`);
        ok(info.body.sw <= info.body.cw + 1, `${scope}: settings body no horizontal scroll`);
        eq(info.clipped.length, 0, `${scope}: no clipped Controls items (${JSON.stringify(info.clipped)})`);
        eq(info.reds.length, 0, `${scope}: no red in Controls UI (${JSON.stringify(info.reds)})`);

        // zh option selection updates pressed state and keeps SR copy.
        await page.locator('#set-drag-fast').click();
        await page.waitForFunction(() => localStorage.getItem('nd.set.dragScale') === '1.25', null, { timeout: 4_000 });
        info = await controlsInfo(page);
        eq(JSON.stringify(info.pressed), JSON.stringify(['false', 'false', 'true']), `${scope}: Fast selected`);
        eq(JSON.stringify(info.sr), JSON.stringify(text.sr), `${scope}: SR labels after selection`);

        // Large text: wrap, fit 343/1024, no clipping or red.
        await page.evaluate(() => {
          const raw = localStorage.getItem('neonDodge.save');
          const save = raw ? JSON.parse(raw) : {};
          save.textSize = 'l';
          save.textSizeAt = Date.now();
          localStorage.setItem('neonDodge.save', JSON.stringify(save));
          localStorage.setItem('nd.set.textSize', 'l');
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForMenu(page);
        await openSettings(page);
        info = await controlsInfo(page);
        eq(info.htmlTextSize, 'l', `${scope} Large: text size applied`);
        for (const h of info.heights) ok(h >= 44, `${scope} Large: option target >= 44 px (got ${h})`);
        for (const b of info.buttons) {
          ok(b && b.w > 30, `${scope} Large: option has width (${b && b.w})`);
          ok(b && b.x >= -1 && b.r <= width + 1, `${scope} Large: option inside viewport (${b && `${b.x}-${b.r}`})`);
        }
        ok(info.card && info.card.x >= -1 && info.card.r <= width + 1, `${scope} Large: settings card fits`);
        ok(info.body.sw <= info.body.cw + 1, `${scope} Large: body no horizontal scroll`);
        eq(info.clipped.length, 0, `${scope} Large: no clipped Controls items (${JSON.stringify(info.clipped)})`);
        eq(info.reds.length, 0, `${scope} Large: no red (${JSON.stringify(info.reds)})`);
        eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
        console.log(`  PASS copy/layout/large-text/no-red (${scope})`);
      } finally {
        await context.close();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // E. One-thumb layout with each drag scale value
  // ---------------------------------------------------------------------------
  for (const scale of [0.8, 1, 1.25]) {
    const scope = `E-${scale}`;
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 720,
      lang: 'en',
      oneThumb: true,
      key: String(scale),
    });
    try {
      eq(await page.evaluate(() => document.getElementById('app').dataset.oneThumb), 'true', `${scope}: one-thumb enabled`);
      const playRect = await page.evaluate(`(() => { const R = ${RECT}; return R('#btn-home-play'); })()`);
      ok(playRect && playRect.y >= 720 * 0.6 - 2 && playRect.b <= 720, `${scope}: one-thumb Play stays lower screen`);
      await openSettings(page);
      const info = await controlsInfo(page);
      eq(info.dbgScale, scale, `${scope}: scale loaded with one-thumb`);
      eq(info.clipped.length, 0, `${scope}: Controls fit with one-thumb`);
      await closeSettings(page);
      await startInfinite(page);
      const drag = await dragDelta(page, { startFrac: 0.5, deltaPx: 40 });
      const expected = ((40 / drag.rect.width) * drag.worldW) * scale;
      near(drag.delta, expected, 0.7, `${scope}: one-thumb drag uses ${scale}`);
      eq(await page.evaluate(() => document.getElementById('app').dataset.oneThumb), 'true', `${scope}: one-thumb stays on`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`  PASS one-thumb with drag scale ${scale}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await wait(250);
}

console.log(`PASS K custom drag tuning browser checks passed: ${checks}`);
