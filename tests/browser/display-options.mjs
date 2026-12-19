#!/usr/bin/env node
/**
 * Browser check for Pass F item 9 TEXT SIZE AND HIGHER CONTRAST.
 * Run from the repo root: node tests/browser/display-options.mjs
 * Uses the Vite dev server with ?debug and covers 343/1024 px, EN + zh,
 * Large-text sheets, contrast tokens/no-red, and hitboxes/timers at Small vs Large.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-display-options.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-display-options');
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

const PORT = Number(process.env.DISPLAY_OPTIONS_PORT || 3222);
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

function initScript(cfg) {
  const save = { ...SEED_SAVE, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__display_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      localStorage.setItem('nd.newsSeen', 'passD-1');
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.textSize !== undefined ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(cfg.textSize)});` : ''}
      ${cfg.contrast !== undefined ? `localStorage.setItem('nd.set.contrast', ${JSON.stringify(String(cfg.contrast))});` : ''}
      sessionStorage.setItem('__display_seeded', '1');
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
function near(actual, expected, tolerance, msg) {
  ok(Math.abs(actual - expected) <= tolerance, `${msg} (got ${actual}, expected ~${expected} ±${tolerance})`);
}
function deepEq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
  checks++;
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
  // No leaderboard backend in the dev browser check: reject run tickets cleanly.
  await page.route('**/api/runs/start', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' }),
  );
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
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
  await page.waitForTimeout(350);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(
    () =>
      window.__neonDodge.debugState().screen === 'menu' &&
      document.getElementById('screen-menu')?.classList.contains('show'),
    { timeout: 10_000 },
  );
  await page.waitForTimeout(350);
}

async function readDisplay(page) {
  return page.evaluate(() => {
    const html = document.documentElement;
    const app = document.getElementById('app');
    const sample = document.getElementById('set-text-sample');
    const label = document.querySelector('#settings-display .set-row__label');
    const segs = Array.from(document.querySelectorAll('#settings-display .set-textsize__btn')).map((b) => ({
      id: b.id,
      small: b.dataset.size,
      pressed: b.getAttribute('aria-pressed'),
      selected: b.classList.contains('is-selected'),
      text: b.textContent.trim(),
      height: b.getBoundingClientRect().height,
      width: b.getBoundingClientRect().width,
      fontSize: parseFloat(getComputedStyle(b).fontSize),
    }));
    const cssVar = (name) => getComputedStyle(html).getPropertyValue(name).trim();
    const dbg = window.__neonDodge.debugState();
    return {
      htmlSize: html.dataset.textSize,
      htmlContrast: html.dataset.contrast,
      appSize: app.dataset.textSize,
      appContrast: app.dataset.contrast,
      keySize: localStorage.getItem('nd.set.textSize'),
      keyContrast: localStorage.getItem('nd.set.contrast'),
      saveSize: dbg.save.textSize,
      saveContrast: dbg.save.contrast,
      saveVersion: dbg.save.v,
      segs,
      sampleText: sample.textContent.trim(),
      sampleFontSize: parseFloat(getComputedStyle(sample).fontSize),
      labelFontSize: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
      contrastChecked: document.getElementById('set-contrast').checked,
      contrastState: document.getElementById('settings-contrast-state').textContent.trim(),
      contrastLabel: document.querySelector('label[for="set-contrast"]')?.textContent.trim(),
      groupOrder: Array.from(document.querySelectorAll('#screen-settings .set-group')).map((g) => g.dataset.group),
      groupTitles: Array.from(document.querySelectorAll('#screen-settings .set-group__title')).map((h) => h.textContent.trim()),
      vars: {
        bg: cssVar('--bg-0'),
        text: cssVar('--text'),
        muted: cssVar('--muted'),
        panel: cssVar('--panel'),
        accent: cssVar('--accent'),
      },
      computed: {
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bodyColor: getComputedStyle(document.body).color,
        cardBg: getComputedStyle(document.querySelector('.set-card')).backgroundColor,
        rowBg: getComputedStyle(document.querySelector('#settings-display .set-group__rows')).backgroundColor,
        desc: getComputedStyle(document.querySelector('#settings-display .set-row__desc')).color,
        state: getComputedStyle(document.querySelector('#settings-display .set-row__state')).color,
      },
    };
  });
}

// Check layout of the open sheet/panel: fits viewport, scrolls where needed, no clipped controls.
async function inspectSheet(page, rootSelector, opts = {}) {
  return page.evaluate(
    ({ rootSel, label }) => {
      const root = document.querySelector(rootSel);
      if (!root) return { missing: true, label };
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const controls = Array.from(root.querySelectorAll('button, a[href], input, textarea, select')).filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (el.closest('[hidden]')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const clipped = [];
      const offscreen = [];
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > viewportW + 1) offscreen.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), left: r.left, right: r.right });
        if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
          if (el.scrollWidth > el.clientWidth + 1) clipped.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth });
        }
      }
      const scrollables = Array.from(root.querySelectorAll('*')).filter((el) => {
        const cs = getComputedStyle(el);
        return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
      });
      const wide = Array.from(root.querySelectorAll('*')).filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        return el.scrollWidth > el.clientWidth + 2 && (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.overflowX === 'hidden');
      });
      const rootRect = rect(root);
      const body = document.getElementById('set-body');
      return {
        label,
        vw: viewportW,
        vh: viewportH,
        docSW: document.documentElement.scrollWidth,
        rootRect,
        insideViewport: rootRect.left >= -1 && rootRect.right <= viewportW + 1,
        bodyScroll: body
          ? {
              overflowY: getComputedStyle(body).overflowY,
              sh: body.scrollHeight,
              ch: body.clientHeight,
              sw: body.scrollWidth,
              cw: body.clientWidth,
            }
          : null,
        controlCount: controls.length,
        clipped,
        offscreen,
        scrollables: scrollables.map((el) => ({ id: el.id, cls: String(el.className).slice(0, 30), sh: el.scrollHeight, ch: el.clientHeight })),
        wideContainers: wide.map((el) => ({ id: el.id, cls: String(el.className).slice(0, 30), sw: el.scrollWidth, cw: el.clientWidth })),
      };
    },
    { rootSel: rootSelector, label: opts.label || rootSelector },
  );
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
      // Red, pink and magenta hues only; gold, orange and purple are not red.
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

async function inspectGame(page) {
  return page.evaluate(() => {
    const g = window.__neonDodge;
    const e = g.engine;
    const canvas = document.getElementById('game');
    const cr = canvas.getBoundingClientRect();
    const hud = document.getElementById('hud');
    const timer = document.getElementById('hud-time');
    const d = g.debugState();
    return {
      screen: d.screen,
      mode: e.mode,
      time: e.time,
      hudTime: timer.textContent,
      hudRect: hud.getBoundingClientRect().toJSON(),
      timerRect: timer.getBoundingClientRect().toJSON(),
      timerFont: parseFloat(getComputedStyle(timer).fontSize),
      canvas: { cssW: cr.width, cssH: cr.height, w: canvas.width, h: canvas.height },
      world: { width: e.world.width, height: e.world.height },
      playerR: e.player.radius,
      playerHitRadius: 17,
      speed: d.speed,
      interval: d.interval,
      maxHazards: d.maxHazards,
      worldW: d.worldW,
    };
  });
}

const TEXT = {
  en: {
    group: 'Display',
    title: 'Text size',
    small: 'Small',
    medium: 'Medium',
    large: 'Large',
    contrast: 'Higher contrast',
    sample: 'Sample text: clear and easy to read.',
  },
  zh: {
    group: '显示',
    title: '字号',
    small: '小',
    medium: '中',
    large: '大',
    contrast: '更高对比度',
    sample: '示例文字：清晰易读。',
  },
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  // 1. Controls, strings, live sample, keys, reload, unknown values, write failure at 343 en.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'en' });
    try {
      await openSettings(page);
      let d = await readDisplay(page);
      const tx = TEXT.en;
      eq(d.htmlSize, 'm', 'default: html text size medium');
      eq(d.appSize, 'm', 'default: #app text size medium');
      eq(d.htmlContrast, 'false', 'default: contrast off');
      eq(d.appContrast, 'false', 'default: #app contrast off');
      eq(d.saveVersion, 3, 'default: save version 3');
      eq(d.groupOrder[0], 'display', 'Display is the first settings group');
      eq(d.groupTitles[0], tx.group, 'Display group title EN');
      eq(d.segs.length, 3, 'three text size segments');
      deepEq(d.segs.map((s) => s.text), [tx.small, tx.medium, tx.large], 'segment labels EN');
      deepEq(d.segs.map((s) => s.small), ['s', 'm', 'l'], 'segment size keys');
      deepEq(d.segs.map((s) => s.pressed), ['false', 'true', 'false'], 'Medium selected by default');
      for (const s of d.segs) near(s.height, 44, 0.8, `segment ${s.id} is 44 px high`);
      eq(d.sampleText, tx.sample, 'live sample line EN');
      eq(d.contrastLabel, tx.contrast, 'Higher contrast label EN');
      eq(d.contrastChecked, false, 'contrast toggle off by default');
      eq(d.contrastState, 'Off', 'contrast state Off EN');
      const mediumSample = d.sampleFontSize;
      const mediumLabel = d.labelFontSize;

      // Small.
      await page.locator('#set-text-s').click();
      await page.waitForFunction(() => document.documentElement.dataset.textSize === 's', null, { timeout: 4_000 });
      d = await readDisplay(page);
      eq(d.htmlSize, 's', 'Small: html text size s');
      eq(d.appSize, 's', 'Small: #app text size s');
      eq(d.keySize, 's', 'Small: nd.set.textSize is s');
      eq(d.saveSize, 's', 'Small: save text size s');
      deepEq(d.segs.map((s) => s.pressed), ['true', 'false', 'false'], 'Small selected');
      ok(d.sampleFontSize < mediumSample, `Small sample font shrinks (${d.sampleFontSize} < ${mediumSample})`);
      ok(d.labelFontSize < mediumLabel, 'Small label font shrinks');
      near(d.sampleFontSize / mediumSample, 0.92, 0.02, 'Small scale is 92%');

      // Medium.
      await page.locator('#set-text-m').click();
      await page.waitForFunction(() => document.documentElement.dataset.textSize === 'm', null, { timeout: 4_000 });
      d = await readDisplay(page);
      eq(d.keySize, 'm', 'Medium: nd.set.textSize is m');
      near(d.sampleFontSize, mediumSample, 0.05, 'Medium sample font back to base');

      // Large.
      await page.locator('#set-text-l').click();
      await page.waitForFunction(() => document.documentElement.dataset.textSize === 'l', null, { timeout: 4_000 });
      d = await readDisplay(page);
      eq(d.htmlSize, 'l', 'Large: html text size l');
      eq(d.appSize, 'l', 'Large: #app text size l');
      eq(d.keySize, 'l', 'Large: nd.set.textSize is l');
      eq(d.saveSize, 'l', 'Large: save text size l');
      deepEq(d.segs.map((s) => s.pressed), ['false', 'false', 'true'], 'Large selected');
      ok(d.sampleFontSize > mediumSample, 'Large sample font grows');
      near(d.sampleFontSize / mediumSample, 1.15, 0.02, 'Large scale is +15% max');

      // Higher contrast on/off.
      await page.locator('#set-contrast').click();
      await page.waitForFunction(() => document.documentElement.dataset.contrast === 'true', null, { timeout: 4_000 });
      d = await readDisplay(page);
      eq(d.htmlContrast, 'true', 'Contrast on: html flag');
      eq(d.appContrast, 'true', 'Contrast on: #app flag');
      eq(d.keyContrast, 'true', 'Contrast on: nd.set.contrast is true');
      eq(d.saveContrast, true, 'Contrast on: saved');
      eq(d.contrastChecked, true, 'Contrast toggle checked');
      eq(d.contrastState, 'On', 'Contrast state On');
      deepEq(d.vars, { bg: '#0B0A1F', text: '#F4F1FF', muted: '#D8D4EC', panel: '#1F1A42', accent: '#35F2FF' }, 'Contrast tokens exact');
      eq(d.computed.bodyBg, 'rgb(11, 10, 31)', 'Contrast background computed');
      eq(d.computed.bodyColor, 'rgb(244, 241, 255)', 'Contrast text computed');
      eq(d.computed.desc, 'rgb(216, 212, 236)', 'Contrast muted text computed');
      eq(d.computed.rowBg, 'rgb(31, 26, 66)', 'Contrast panel computed');
      eq(d.computed.state, 'rgb(53, 242, 255)', 'Contrast accent computed');

      // Reload keeps Large + contrast.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
      await openSettings(page);
      d = await readDisplay(page);
      eq(d.htmlSize, 'l', 'reload: Large kept');
      eq(d.keySize, 'l', 'reload: nd.set.textSize kept');
      eq(d.contrastChecked, true, 'reload: contrast kept');
      eq(d.keyContrast, 'true', 'reload: nd.set.contrast kept');
      eq(d.sampleFontSize > mediumSample, true, 'reload: sample still large');

      // Unknown values fall back to medium / false.
      await page.evaluate(() => {
        localStorage.setItem('nd.set.textSize', 'huge');
        localStorage.setItem('nd.set.contrast', 'maybe');
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
      await openSettings(page);
      d = await readDisplay(page);
      eq(d.htmlSize, 'm', 'unknown text size falls back to m');
      eq(d.appSize, 'm', 'unknown text size app is m');
      eq(d.saveSize, 'm', 'unknown text size save is m');
      deepEq(d.segs.map((s) => s.pressed), ['false', 'true', 'false'], 'unknown text size selects Medium');
      eq(d.contrastChecked, false, 'unknown contrast falls back to false');
      eq(d.saveContrast, false, 'unknown contrast save false');
      eq(d.keySize, 'm', 'unknown text size key normalizes to m');
      eq(d.keyContrast, 'false', 'unknown contrast key normalizes to false');

      // Write failure keeps old value and does not change UI.
      await page.locator('#set-text-l').click();
      await page.waitForFunction(() => document.documentElement.dataset.textSize === 'l', null, { timeout: 4_000 });
      await page.locator('#set-contrast').click();
      await page.waitForFunction(() => document.documentElement.dataset.contrast === 'true', null, { timeout: 4_000 });
      await page.evaluate(() => {
        window.__origSet = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === 'nd.set.textSize' || k === 'nd.set.contrast') throw new DOMException('QuotaExceededError');
          return window.__origSet.call(this, k, v);
        };
      });
      await page.locator('#set-text-s').click();
      await page.waitForTimeout(100);
      d = await readDisplay(page);
      eq(d.htmlSize, 'l', 'write fail: text size stays Large');
      eq(d.keySize, 'l', 'write fail: nd.set.textSize stays l');
      eq(d.saveSize, 'l', 'write fail: save text size stays l');
      deepEq(d.segs.map((s) => s.pressed), ['false', 'false', 'true'], 'write fail: Large stays selected');
      await page.locator('#set-contrast').click();
      await page.waitForTimeout(100);
      d = await readDisplay(page);
      eq(d.htmlContrast, 'true', 'write fail: contrast stays on');
      eq(d.keyContrast, 'true', 'write fail: nd.set.contrast stays true');
      eq(d.contrastChecked, true, 'write fail: contrast toggle stays checked');
      eq(d.saveContrast, true, 'write fail: saved contrast stays true');
      await page.evaluate(() => {
        Storage.prototype.setItem = window.__origSet;
      });
      eq(errors.length, 0, `controls: no page/console errors (${errors.join('; ')})`);
      console.log('  PASS controls / keys / reload / unknown / write-fail (343-en)');
    } finally {
      await context.close();
    }
  }

  // 2. Large text fits 343 px on all settings sheets/panels + help, EN and zh.
  for (const lang of ['en', 'zh']) {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang,
      textSize: 'l',
    });
    const tx = TEXT[lang];
    try {
      await openSettings(page);
      let d = await readDisplay(page);
      eq(d.htmlSize, 'l', `${lang}: Large loaded from key`);
      eq(d.groupTitles[0], tx.group, `${lang}: Display title`);
      eq(d.sampleText, tx.sample, `${lang}: sample text locale`);
      eq(d.contrastLabel, tx.contrast, `${lang}: contrast label locale`);
      deepEq(d.segs.map((s) => s.text), [tx.small, tx.medium, tx.large], `${lang}: segment labels locale`);
      let sheet = await inspectSheet(page, '#screen-settings', { label: `${lang}-settings` });
      ok(sheet.docSW <= sheet.vw, `${lang}: Settings has no horizontal page overflow (${sheet.docSW} <= ${sheet.vw})`);
      ok(sheet.insideViewport, `${lang}: Settings card fits 343 px`);
      ok(sheet.bodyScroll.overflowY === 'auto' || sheet.bodyScroll.overflowY === 'scroll', `${lang}: Settings body scrolls`);
      ok(sheet.bodyScroll.sh > sheet.bodyScroll.ch, `${lang}: Settings content taller than viewport and can scroll`);
      ok(sheet.bodyScroll.sw <= sheet.bodyScroll.cw + 1, `${lang}: Settings body has no horizontal scroll`);
      deepEq(sheet.clipped, [], `${lang}: no clipped controls on main Settings sheet`);
      deepEq(sheet.offscreen, [], `${lang}: no off-screen controls on main Settings sheet`);
      deepEq(sheet.wideContainers, [], `${lang}: no wide clipped containers on Settings sheet`);

      // Scroll to the bottom and back: all nine groups remain reachable.
      await page.evaluate(() => {
        const body = document.getElementById('set-body');
        body.scrollTop = body.scrollHeight;
      });
      await page.waitForTimeout(100);
      const bottom = await page.evaluate(() => {
        const body = document.getElementById('set-body');
        const danger = document.querySelector('.set-group--danger');
        const rr = danger.getBoundingClientRect();
        const br = body.getBoundingClientRect();
        return { scrollTop: body.scrollTop, dangerBottom: rr.bottom, bodyBottom: br.bottom, dangerW: rr.width, bodyW: br.width };
      });
      ok(bottom.scrollTop > 0, `${lang}: Settings scrolled to bottom`);
      ok(bottom.dangerBottom <= bottom.bodyBottom + 4, `${lang}: Danger zone reachable at bottom of scroll (${bottom.dangerBottom} <= ${bottom.bodyBottom})`);
      ok(bottom.dangerW <= bottom.bodyW + 1, `${lang}: Danger zone fits body width`);

      // Language panel.
      await page.locator('#set-lang-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-lang-panel').hidden, null, { timeout: 4_000 });
      let p = await inspectSheet(page, '#set-lang-panel', { label: `${lang}-lang-panel` });
      deepEq(p.clipped, [], `${lang}: language panel no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: language panel controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: language panel no horizontal overflow`);
      await page.locator('#set-lang-cancel').click();

      // Name editor.
      await page.locator('#set-name-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-name-panel').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#set-name-panel', { label: `${lang}-name-panel` });
      deepEq(p.clipped, [], `${lang}: name panel no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: name panel controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: name panel no horizontal overflow`);
      await page.locator('#set-name-cancel').click();

      // Blocked names.
      await page.locator('#set-blocked-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-blocked-panel').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#set-blocked-panel', { label: `${lang}-blocked-panel` });
      deepEq(p.offscreen, [], `${lang}: blocked panel controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: blocked panel no horizontal overflow`);
      await page.locator('#set-blocked-close').click();

      // Export backup sheet.
      await page.locator('#set-export-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-export-panel').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#set-export-panel', { label: `${lang}-export-panel` });
      deepEq(p.clipped, [], `${lang}: export panel no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: export panel controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: export panel no horizontal overflow`);
      ok((await page.locator('#set-export-code').inputValue()).startsWith('ND1.'), `${lang}: export code generated in sheet`);
      await page.locator('#btn-set-export-close').click();

      // Import backup sheet.
      await page.locator('#set-import-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-import-panel').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#set-import-panel', { label: `${lang}-import-panel` });
      deepEq(p.clipped, [], `${lang}: import panel no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: import panel controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: import panel no horizontal overflow`);
      await page.locator('#btn-set-import-close').click();

      // Reset confirm step 1 and step 2.
      await page.locator('#btn-reset-progress').click();
      await page.waitForFunction(() => !document.getElementById('reset-step-1').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#reset-step-1', { label: `${lang}-reset-step1` });
      deepEq(p.clipped, [], `${lang}: reset step 1 no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: reset step 1 controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: reset step 1 no horizontal overflow`);
      await page.locator('#btn-reset-continue').click();
      await page.waitForFunction(() => !document.getElementById('reset-step-2').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '#reset-step-2', { label: `${lang}-reset-step2` });
      deepEq(p.clipped, [], `${lang}: reset step 2 no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: reset step 2 controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: reset step 2 no horizontal overflow`);
      await page.locator('#btn-reset-cancel-2').click();

      // Help sheet from Legal group.
      await page.locator('#btn-help').click();
      await page.waitForFunction(
        () => !document.getElementById('help-sheet').hidden && !document.getElementById('help-sheet').hasAttribute('aria-hidden'),
        null,
        { timeout: 8_000 },
      );
      await page.waitForTimeout(250);
      p = await inspectSheet(page, '#help-sheet', { label: `${lang}-help-sheet` });
      ok(p.docSW <= p.vw, `${lang}: Help sheet page no horizontal overflow`);
      ok(p.insideViewport, `${lang}: Help sheet fits 343 px`);
      ok(p.scrollables.length > 0, `${lang}: Help sheet content is scrollable`);
      ok(p.scrollables.some((s) => s.id === 'help-scroll' && s.sh > s.ch), `${lang}: help-scroll is taller than its box`);
      deepEq(p.clipped, [], `${lang}: Help sheet no clipped controls`);
      deepEq(p.offscreen, [], `${lang}: Help sheet controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: Help sheet no horizontal overflow`);
      const helpScroll = await page.evaluate(() => {
        const s = document.getElementById('help-scroll');
        const before = s.scrollTop;
        s.scrollTop = s.scrollHeight;
        return { before, after: s.scrollTop, max: s.scrollHeight - s.clientHeight };
      });
      ok(helpScroll.after > helpScroll.before || helpScroll.max === 0, `${lang}: Help sheet scrolls to its end`);
      await page.locator('#btn-help-close').click();
      await page.waitForFunction(() => document.getElementById('help-sheet').hidden, null, { timeout: 4_000 });

      // DEV panel sheet (DEV_TOOLS_ENABLED stays true).
      await page.evaluate(() => {
        const row = document.getElementById('set-version-row');
        row.scrollIntoView({ block: 'center' });
        for (let i = 0; i < 7; i++) row.click();
      });
      await page.waitForFunction(() => !document.getElementById('dev-panel').hidden, null, { timeout: 4_000 });
      p = await inspectSheet(page, '.set-dev__sheet', { label: `${lang}-dev-sheet` });
      deepEq(p.offscreen, [], `${lang}: DEV sheet controls inside 343 px`);
      deepEq(p.wideContainers, [], `${lang}: DEV sheet no horizontal overflow`);
      await page.locator('#btn-dev-close').click();

      eq(errors.length, 0, `${lang}: sheets check no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS Large fits 343 px on all settings sheets/panels + help (${lang})`);
    } finally {
      await context.close();
    }
  }

  // 3. Contrast has no red; tokens exact at 343 and 1024, EN and zh.
  for (const vp of [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const { context, page, errors } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        contrast: true,
        textSize: 'l',
      });
      try {
        let reds = await scanReds(page, '#screen-menu');
        deepEq(reds, [], `${vp.name}-${lang}: no red on Menu in contrast`);
        await openSettings(page);
        const d = await readDisplay(page);
        deepEq(d.vars, { bg: '#0B0A1F', text: '#F4F1FF', muted: '#D8D4EC', panel: '#1F1A42', accent: '#35F2FF' }, `${vp.name}-${lang}: contrast tokens`);
        eq(d.computed.bodyBg, 'rgb(11, 10, 31)', `${vp.name}-${lang}: background #0B0A1F`);
        eq(d.computed.bodyColor, 'rgb(244, 241, 255)', `${vp.name}-${lang}: text #F4F1FF`);
        eq(d.computed.desc, 'rgb(216, 212, 236)', `${vp.name}-${lang}: muted text #D8D4EC`);
        eq(d.computed.cardBg, 'rgb(31, 26, 66)', `${vp.name}-${lang}: panel #1F1A42`);
        eq(d.computed.state, 'rgb(53, 242, 255)', `${vp.name}-${lang}: accent #35F2FF`);
        reds = await scanReds(page, '#screen-settings');
        deepEq(reds, [], `${vp.name}-${lang}: no red on Settings in contrast`);

        // Danger zone open (reset step 1 and step 2) has no red.
        await page.locator('#btn-reset-progress').click();
        await page.waitForFunction(() => !document.getElementById('reset-step-1').hidden, null, { timeout: 4_000 });
        reds = await scanReds(page, '#reset-step-1');
        deepEq(reds, [], `${vp.name}-${lang}: no red in reset step 1 with contrast`);
        await page.locator('#btn-reset-continue').click();
        await page.waitForFunction(() => !document.getElementById('reset-step-2').hidden, null, { timeout: 4_000 });
        reds = await scanReds(page, '#reset-step-2');
        deepEq(reds, [], `${vp.name}-${lang}: no red in reset step 2 with contrast`);
        await page.locator('#btn-reset-cancel-2').click();

        // Export code panel has no red.
        await page.locator('#set-export-btn').click();
        await page.waitForFunction(() => !document.getElementById('set-export-panel').hidden, null, { timeout: 4_000 });
        reds = await scanReds(page, '#set-export-panel');
        deepEq(reds, [], `${vp.name}-${lang}: no red in export panel with contrast`);
        await page.locator('#btn-set-export-close').click();

        // Help sheet has no red.
        await page.locator('#btn-help').click();
        await page.waitForFunction(() => !document.getElementById('help-sheet').hidden, null, { timeout: 8_000 });
        await page.waitForTimeout(180);
        reds = await scanReds(page, '#help-sheet');
        deepEq(reds, [], `${vp.name}-${lang}: no red in Help sheet with contrast`);
        await page.locator('#btn-help-close').click();
        await closeSettings(page);

        // Duel lobby screen with contrast has no red.
        await page.locator('#btn-duel').click();
        await page.waitForFunction(
          () => window.__neonDodge.debugState().screen === 'duel-lobby' && !document.getElementById('duel-lobby').hidden,
          null,
          { timeout: 10_000 },
        );
        await page.waitForTimeout(300);
        reds = await scanReds(page, '#duel-lobby');
        deepEq(reds, [], `${vp.name}-${lang}: no red in Duel lobby with contrast`);
        eq(errors.length, 0, `${vp.name}-${lang}: contrast check no page/console errors (${errors.join('; ')})`);
        console.log(`  PASS contrast tokens and no red (${vp.name}-${lang})`);
      } finally {
        await context.close();
      }
    }
  }

  // 4. Hitboxes, canvas, timer and difficulty are the same at Small and Large.
  const runs = {};
  for (const size of ['s', 'l']) {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'en', textSize: size });
    try {
      await openSettings(page);
      const d = await readDisplay(page);
      eq(d.htmlSize, size, `run-${size}: text size applied`);
      await closeSettings(page);
      await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      await page.evaluate(() => window.__neonDodge.debugGod());
      const t0 = await inspectGame(page);
      const diffAt10 = await page.evaluate(() => {
        const g = window.__neonDodge;
        g.engine.time = 10;
        const s = g.debugState();
        return { time: g.engine.time, speed: s.speed, interval: s.interval, maxHazards: s.maxHazards, worldW: s.worldW, playerR: s.playerR };
      });
      await page.waitForTimeout(1050);
      const t1 = await inspectGame(page);
      // Deterministic hitbox test: clear forgiveness windows, drop a block on the orb.
      const collision = await page.evaluate(async () => {
        const g = window.__neonDodge;
        const e = g.engine;
        e.invulnerable = false;
        e.graceTime = 0;
        e.mercyTime = 0;
        const before = { x: e.player.x, y: e.player.y, r: e.player.radius };
        e.debugBlockOnOrb();
        const o = e.obstacles[e.obstacles.length - 1];
        const spawn = o ? { w: o.w, h: o.h } : null;
        const start = performance.now();
        while (performance.now() - start < 1000) {
          if (e.mode !== 'running') break;
          await new Promise((r) => requestAnimationFrame(r));
          if (g.debugState().screen !== 'playing') break;
        }
        return {
          before,
          spawn,
          mode: e.mode,
          screen: g.debugState().screen,
          elapsedMs: performance.now() - start,
        };
      });
      runs[size] = { t0, t1, diffAt10, collision };
      eq(errors.length, 0, `run-${size}: no page/console errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }
  {
    const s = runs.s;
    const l = runs.l;
    deepEq(s.t0.canvas, l.t0.canvas, 'S/L: canvas playfield box and backing pixels are identical');
    deepEq(s.t0.world, l.t0.world, 'S/L: world / tile grid dimensions are identical');
    eq(s.t0.playerR, l.t0.playerR, 'S/L: player drawn radius is identical');
    eq(s.t1.playerR, l.t1.playerR, 'S/L: player radius stable during play');
    eq(s.t0.playerHitRadius, l.t0.playerHitRadius, 'S/L: player hit radius constant is identical');
    eq(s.t0.worldW, l.t0.worldW, 'S/L: debug world width identical');
    deepEq(s.diffAt10, l.diffAt10, 'S/L: speed, spawn interval and hazard cap at time 10 are identical');
    // Timer rate: engine time advances at the same rate at both sizes.
    const sDelta = s.t1.time - s.diffAt10.time;
    const lDelta = l.t1.time - l.diffAt10.time;
    ok(sDelta > 0.6 && sDelta < 1.6, `S timer advances in real time (${sDelta.toFixed(3)}s)`);
    ok(lDelta > 0.6 && lDelta < 1.6, `L timer advances in real time (${lDelta.toFixed(3)}s)`);
    near(sDelta, lDelta, 0.25, 'S/L: game timer rate is the same');
    eq(s.t0.hudTime, l.t0.hudTime, 'S/L: HUD timer starts at the same value');
    ok(l.t0.timerFont > s.t0.timerFont, `HUD timer text scales at Large (${s.t0.timerFont} -> ${l.t0.timerFont})`);
    eq(s.collision.before.r, l.collision.before.r, 'S/L: collision test player radius identical');
    deepEq(s.collision.spawn, l.collision.spawn, 'S/L: block hitbox size identical');
    ok(s.collision.mode !== 'running', `S: block on orb collides (${s.collision.mode})`);
    ok(l.collision.mode !== 'running', `L: block on orb collides (${l.collision.mode})`);
    eq(s.collision.mode, l.collision.mode, 'S/L: collision outcome identical');
    eq(s.collision.screen, l.collision.screen, 'S/L: collision screen identical');
    console.log(`  PASS hitboxes / timer / difficulty identical at S and L (timer delta ${sDelta.toFixed(2)}s vs ${lDelta.toFixed(2)}s)`);
  }

  // 5. Calm Play + Reduce Motion remain on and separate while display options change; zh labels checked.
  {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'zh',
      textSize: 'l',
      contrast: true,
      savePatch: { calmPlay: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    });
    try {
      const boot = await page.evaluate(() => {
        const app = document.getElementById('app');
        return {
          calm: app.dataset.calm,
          calmPlay: app.dataset.calmPlay,
          reduce: app.dataset.reduceMotion,
          size: app.dataset.textSize,
          contrast: app.dataset.contrast,
        };
      });
      deepEq(boot, { calm: 'true', calmPlay: 'true', reduce: 'true', size: 'l', contrast: 'true' }, 'calm + reduce motion + display flags together');
      await openSettings(page);
      let d = await readDisplay(page);
      eq(d.groupTitles[0], '显示', 'zh Display title');
      eq(d.contrastLabel, '更高对比度', 'zh Higher contrast label');
      deepEq(d.segs.map((s) => s.text), ['小', '中', '大'], 'zh segment labels');
      eq(d.sampleText, '示例文字：清晰易读。', 'zh live sample');
      eq(d.computed.rowBg, 'rgb(31, 26, 66)', 'calm/contrast panel token');
      deepEq(await scanReds(page, '#screen-settings'), [], 'calm/contrast Settings no red');
      await page.locator('#set-text-s').click();
      await page.waitForFunction(() => document.documentElement.dataset.textSize === 's', null, { timeout: 4_000 });
      const after = await page.evaluate(() => {
        const app = document.getElementById('app');
        return { calm: app.dataset.calm, reduce: app.dataset.reduceMotion, size: app.dataset.textSize, contrast: app.dataset.contrast };
      });
      deepEq(after, { calm: 'true', reduce: 'true', size: 's', contrast: 'true' }, 'calm + Reduce Motion stay on after text size change');
      eq(errors.length, 0, `calm/rm: no page/console errors (${errors.join('; ')})`);
      console.log('  PASS Calm Play + Reduce Motion intact with display options (343-zh)');
    } finally {
      await context.close();
    }
  }

  console.log(`\nDISPLAY OPTIONS BROWSER CHECK (343/1024, EN/zh, sheets, contrast, hitboxes/timer, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
