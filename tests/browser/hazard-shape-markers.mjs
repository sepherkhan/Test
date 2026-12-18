#!/usr/bin/env node
/**
 * PASS J item 2 HAZARD SHAPE MARKERS browser check.
 * 343x720 + 1024x768, EN + zh, Large text, contrast off/on, Calm Play + Reduce Motion,
 * offline, marker shapes/sizes/corners, no red ink, and a 60 Hz seeded trace check.
 * Run from the repo root after `npm run build`: node tests/browser/hazard-shape-markers.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-hazard-marks.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-hazard-marks');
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
    runs: 3,
    streak: 1,
    bestStreak: 1,
    lastPlayDate: '2026-12-18',
    matches: 0,
    wins: 0,
    sparksEarned: 5000,
  },
  badgeMigration: 1,
  updatedAt: NOW,
};

function initScript(cfg) {
  const save = {
    ...SEED_SAVE,
    lang: cfg.lang,
    langAt: NOW,
    calmPlay: Boolean(cfg.calmPlay),
    reduceMotion: Boolean(cfg.reduceMotion),
    textSize: 'l',
  };
  return `(() => { try {
    localStorage.clear();
    localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.set.textSize', 'l');
    localStorage.setItem('nd.set.contrast', 'false');
    ${cfg.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : ''}
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    sessionStorage.setItem('__hsm_seeded', '1');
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
  const width = cfg.width;
  const height = cfg.height;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion: cfg.reduceMotion ? 'reduce' : 'no-preference',
  });
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  if (cfg.reduceMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(
    () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
    { timeout: 15_000 },
  );
  await page.evaluate(() => {
    window.__neonDodge.debugStartLevel(1);
  });
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', { timeout: 10_000 });
  await page.waitForTimeout(120);
  return { context, page, errors };
}

/** Render a controlled list of hazards and analyze their marker pixels. */
const SAMPLE_JS = (payload) => {
  const { samples, calmClockDiff, offline, lowFx = false } = payload;
  const g = window.__neonDodge;
  const e = g.engine;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const d0 = g.debugState();
  const fr = d0.fieldRect;
  const scale = d0.fieldScale;
  const worldW = d0.worldW;
  const cxWorld = worldW / 2;
  const cyWorld = 430;
  const canvasRect = canvas.getBoundingClientRect();
  const ratioX = canvas.width / Math.max(1, canvasRect.width);
  const ratioY = canvas.height / Math.max(1, canvasRect.height);
  ctx.imageSmoothingEnabled = false;

  function setContrast(on) {
    g.debugMergeSave({ contrast: on });
  }

  function renderObstacle(kind, w, h, clock) {
    e.obstacles.length = 0;
    e.pickups.length = 0;
    g.renderer.setLowFx(Boolean(lowFx));
    g.debugAddObstacle(kind, cxWorld, cyWorld, w, h);
    g.debugFreeze(clock);
  }

  function cropFor(w, h) {
    const cssW = w * scale;
    const cssH = h * scale;
    const cssX = fr.x + cxWorld * scale;
    const cssY = fr.y + cyWorld * scale;
    const pad = 3;
    const x0 = Math.max(0, Math.floor((cssX - cssW / 2 - pad) * ratioX));
    const y0 = Math.max(0, Math.floor((cssY - cssH / 2 - pad) * ratioY));
    const x1 = Math.min(canvas.width, Math.ceil((cssX + cssW / 2 + pad) * ratioX));
    const y1 = Math.min(canvas.height, Math.ceil((cssY + cssH / 2 + pad) * ratioY));
    const img = ctx.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    return { w: img.width, h: img.height, data: img.data, cssW, cssH, pad, x0, y0 };
  }

  function diff(a, b) {
    let count = 0;
    let minX = a.w;
    let maxX = -1;
    let minY = a.h;
    let maxY = -1;
    let offInk = 0;
    let onInk = 0;
    let brightRed = 0;
    const redSamples = [];
    let neutralInk = 0;
    const mask = new Uint8Array(a.w * a.h);
    for (let y = 0; y < a.h; y++) {
      for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4;
        const dr = Math.abs(a.data[i] - b.data[i]);
        const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
        const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
        if (dr + dg + db > 24) {
          count++;
          mask[y * a.w + x] = 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          const ar = a.data[i];
          const ag = a.data[i + 1];
          const ab = a.data[i + 2];
          const br = b.data[i];
          const bg = b.data[i + 1];
          const bb = b.data[i + 2];
          // #0B0A1F (11,10,31) off ink; #000000 on ink.
          if (Math.hypot(ar - 11, ag - 10, ab - 31) < 45) offInk++;
          if (Math.hypot(br, bg, bb) < 38) onInk++;
          // Only count red if the marker change itself is strong: a red hazard fill
          // can show through a 1 px anti-aliased ink edge with a small dark shift.
          if (dr + dg + db > 120 && ((ar > 235 && ag < 55 && ab < 75) || (br > 235 && bg < 55 && bb < 75))) {
            brightRed++;
            if (redSamples.length < 3) redSamples.push({ x, y, off: [ar, ag, ab], on: [br, bg, bb] });
          }
          if (Math.abs(ar - ag) <= 22 && Math.abs(ag - ab) <= 26 && ar < 80) neutralInk++;
        }
      }
    }
    return {
      count,
      bbox: count > 0 ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null,
      offInk,
      onInk,
      brightRed,
      redSamples,
      neutralInk,
      mask,
      w: a.w,
      h: a.h,
    };
  }

  function signature(d) {
    if (!d.bbox) return 'empty';
    const grid = 8;
    let bits = '';
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        let hit = 0;
        const x0 = d.bbox.x + Math.floor((gx * d.bbox.w) / grid);
        const x1 = d.bbox.x + Math.ceil(((gx + 1) * d.bbox.w) / grid);
        const y0 = d.bbox.y + Math.floor((gy * d.bbox.h) / grid);
        const y1 = d.bbox.y + Math.ceil(((gy + 1) * d.bbox.h) / grid);
        for (let y = y0; y < y1 && !hit; y++) {
          for (let x = x0; x < x1 && !hit; x++) {
            if (d.mask[y * d.w + x]) hit = 1;
          }
        }
        bits += hit ? '1' : '0';
      }
    }
    return bits;
  }

  function cornerCells(d) {
    // Split the crop into a 3x3 grid; corner marks live in the four corner cells.
    const g = 3;
    const out = [];
    for (const cy of [0, 2]) {
      for (const cx of [0, 2]) {
        let hit = 0;
        const x0 = Math.floor((cx * d.w) / g);
        const x1 = Math.ceil(((cx + 1) * d.w) / g);
        const y0 = Math.floor((cy * d.h) / g);
        const y1 = Math.ceil(((cy + 1) * d.h) / g);
        for (let y = y0; y < y1 && !hit; y++) {
          for (let x = x0; x < x1 && !hit; x++) {
            if (d.mask[y * d.w + x]) hit = 1;
          }
        }
        out.push(hit);
      }
    }
    return out;
  }

  function cornerBbox(d, cellX, cellY) {
    const x0 = Math.floor((cellX * d.w) / 3);
    const x1 = Math.ceil(((cellX + 1) * d.w) / 3);
    const y0 = Math.floor((cellY * d.h) / 3);
    const y1 = Math.ceil(((cellY + 1) * d.h) / 3);
    let minX = x1;
    let maxX = -1;
    let minY = y1;
    let maxY = -1;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (!d.mask[y * d.w + x]) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return maxX >= minX ? { w: maxX - minX + 1, h: maxY - minY + 1 } : null;
  }

  function sample(kind, w, h) {
    setContrast(false);
    renderObstacle(kind, w, h, 0);
    const off = cropFor(w, h);
    setContrast(true);
    renderObstacle(kind, w, h, 0);
    const on = cropFor(w, h);
    setContrast(false);
    const d = diff(off, on);
    const expectedSize = Math.min(28, Math.max(8, Math.min(w * scale, h * scale) * 0.24));
    return {
      kind,
      w,
      h,
      expectedSize,
      count: d.count,
      bbox: d.bbox,
      offInk: d.offInk,
      onInk: d.onInk,
      brightRed: d.brightRed,
      redSamples: d.redSamples,
      neutralInk: d.neutralInk,
      sig: signature(d),
      corners: cornerCells(d),
      cornerTopLeft: cornerBbox(d, 0, 0),
      crop: { w: off.w, h: off.h },
    };
  }

  const out = { samples: [], staticChecks: [], offline };
  // Marker shapes: same dimensions, different mark rows.
  for (const s of samples) out.samples.push(sample(s.kind, s.w, s.h));

  // Calm/RM static check: render the same fixed hazard at clock 0 and clock 1.
  if (calmClockDiff) {
    const prev = g.debugState();
    g.debugMergeSave({ calmPlay: true, reduceMotion: true });
    e.setReducedMotion(true);
    e.setCalm(true, true);
    e.obstacles.length = 0;
    e.pickups.length = 0;
    setContrast(false);
    g.debugAddObstacle('block', cxWorld, cyWorld, 120, 80);
    g.debugFreeze(0);
    const a = cropFor(120, 80);
    g.debugFreeze(1);
    const b = cropFor(120, 80);
    let diffCount = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (
        Math.abs(a.data[i] - b.data[i]) +
          Math.abs(a.data[i + 1] - b.data[i + 1]) +
          Math.abs(a.data[i + 2] - b.data[i + 2]) >
        6
      ) {
        diffCount++;
      }
    }
    out.staticChecks.push({ diffCount, pixels: a.data.length / 4 });
    g.debugMergeSave({ calmPlay: prev.calmPlay, reduceMotion: prev.reducedMotion });
    e.setReducedMotion(Boolean(prev.reducedMotion));
    e.setCalm(Boolean(prev.calmPlay), Boolean(prev.softerFx));
  }
  return out;
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const MAIN_SAMPLES = [
    { kind: 'block', w: 220, h: 150 },
    { kind: 'pillar', w: 220, h: 150 },
    { kind: 'slab', w: 220, h: 150 },
    { kind: 'drifter', w: 220, h: 150 },
  ];
  const SIZE_SAMPLES = [
    { kind: 'drifter', w: 40, h: 28 },
    { kind: 'drifter', w: 500, h: 400 },
  ];
  const sigs = new Map();

  for (const vp of [
    { name: '343x720', width: 343, height: 720 },
    { name: '1024x768', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const { context, page, errors } = await openApp(browser, { ...vp, lang, textSize: 'l' });
      try {
        // Base state: Large text, locale, save version, no new keys, canvas hidden from a11y.
        const baseInfo = await page.evaluate(() => {
          const g = window.__neonDodge;
          const canvas = document.getElementById('game');
          const d = g.debugState();
          const keys = Object.keys(localStorage);
          return {
            screen: d.screen,
            lang: document.getElementById('app')?.dataset.lang,
            htmlLang: document.documentElement.lang,
            textSize: document.documentElement.dataset.textSize,
            appTextSize: document.getElementById('app')?.dataset.textSize,
            saveV: d.save.v,
            canvasAriaHidden: canvas.getAttribute('aria-hidden'),
            canvasRole: canvas.getAttribute('role'),
            canvasLabel: canvas.getAttribute('aria-label'),
            canvasDescribedBy: canvas.getAttribute('aria-describedby'),
            canvasTabIndex: canvas.getAttribute('tabindex'),
            markKeys: keys.filter((k) => /mark|shape|hazard/i.test(k)),
            docSW: document.documentElement.scrollWidth,
            innerW: window.innerWidth,
            fieldRect: d.fieldRect,
            fieldScale: d.fieldScale,
            worldW: d.worldW,
            deviceTools: typeof g.debugState === 'function',
          };
        });
        eq(baseInfo.screen, 'playing', `${scope}: run started for marker check`);
        eq(baseInfo.lang, lang, `${scope}: app language`);
        ok(baseInfo.htmlLang.startsWith(lang), `${scope}: html lang (${baseInfo.htmlLang})`);
        eq(baseInfo.textSize, 'l', `${scope}: Large text applied on html`);
        eq(baseInfo.appTextSize, 'l', `${scope}: Large text applied on #app`);
        eq(baseInfo.saveV, 3, `${scope}: SAVE_VERSION stays 3`);
        // The merged PASS H a11y work gives the canvas role=img with labels; PASS J
        // must not change those VoiceOver attributes (and must not add marks to the a11y tree).
        eq(baseInfo.canvasAriaHidden, null, `${scope}: PASS J did not hide or change the labelled canvas`);
        eq(baseInfo.canvasRole, 'img', `${scope}: canvas role stays img (PASS H)`);
        const expectedCanvasLabel = lang === 'zh' ? '游戏区域。用方向键或拖动来移动。' : 'Play area. Use arrow keys or drag to move.';
        eq(baseInfo.canvasLabel, expectedCanvasLabel, `${scope}: canvas aria-label unchanged`);
        eq(baseInfo.canvasDescribedBy, 'game-help', `${scope}: canvas aria-describedby unchanged`);
        eq(baseInfo.canvasTabIndex, '0', `${scope}: canvas tabindex unchanged`);
        eq(baseInfo.deviceTools, true, `${scope}: DEV_TOOLS_ENABLED is true (debug hooks exist)`);
        deepEq(baseInfo.markKeys, [], `${scope}: no mark/hazard localStorage key`);
        ok(baseInfo.docSW <= baseInfo.innerW + 1, `${scope}: no horizontal overflow with Large text (${baseInfo.docSW} > ${baseInfo.innerW})`);
        ok(baseInfo.fieldScale > 0 && baseInfo.fieldRect.w > 0, `${scope}: fixed field measured`);
        eq(errors.length, 0, `${scope}: no page/console errors before sampling (${errors.join('; ')})`);

        const main = await page.evaluate(SAMPLE_JS, {
          samples: MAIN_SAMPLES,
          calmClockDiff: false,
          offline: false,
        });

        // Test 1: every tested hazard type draws a mark; the 4 ordinary kinds differ by shape.
        const shapeSigs = new Set();
        for (const s of main.samples) {
          ok(s.count > 5, `${scope}: ${s.kind} draws marker pixels (${s.count})`);
          ok(s.offInk > 0, `${scope}: ${s.kind} has #0B0A1F cut-out pixels (${s.offInk})`);
          ok(s.onInk > 0, `${scope}: ${s.kind} has #000000 contrast pixels (${s.onInk})`);
          ok(s.brightRed === 0, `${scope}: ${s.kind} mark adds no bright red pixel (${s.brightRed}) ${JSON.stringify(s.redSamples)}`);
          ok(s.neutralInk > 0, `${scope}: ${s.kind} ink stays neutral (${s.neutralInk})`);
          ok(s.bbox && s.bbox.w > 0 && s.bbox.h > 0, `${scope}: ${s.kind} marker bbox exists`);
          shapeSigs.add(s.sig);
        }
        eq(shapeSigs.size, MAIN_SAMPLES.length, `${scope}: block, pillar, slab and drifter have distinct marker shapes`);
        // Ordinary sizes are small hazards; no corner marks on the 100x70 samples.
        for (const s of main.samples) deepEq(s.corners, [0, 0, 0, 0], `${scope}: ${s.kind} small hazard has centre mark only`);

        // Test 2: marker size = clamp(24% short side, 8, 28) CSS px; small and large cases.
        const sizes = await page.evaluate(SAMPLE_JS, {
          samples: SIZE_SAMPLES,
          calmClockDiff: false,
          offline: false,
        });
        const small = sizes.samples[0];
        const large = sizes.samples[1];
        for (const s of [small, large]) {
          ok(s.count > 5, `${scope}: drifter ${s.w}x${s.h} draws a mark`);
          ok(s.brightRed === 0, `${scope}: drifter ${s.w}x${s.h} mark has no bright red`);
        }
        // Small triangle width ~= expected 8 px, height ~= 12/14 * 8 px.
        near(small.expectedSize, 8, 0.001, `${scope}: small drifter expected mark box min 8`);
        near(small.bbox.w, small.expectedSize, 2.6, `${scope}: small mark width follows 8 px min box`);
        near(small.bbox.h, small.expectedSize * (12 / 14), 2.6, `${scope}: small triangle height follows 12/14 of box`);
        deepEq(small.corners, [0, 0, 0, 0], `${scope}: small hazard has no corner marks`);
        // Large hazard box clamps to 28 px at both viewports; 4 extra corner marks exist.
        near(large.expectedSize, 28, 0.001, `${scope}: large drifter expected mark box max 28`);
        deepEq(large.corners, [1, 1, 1, 1], `${scope}: large hazard has one extra mark near each free corner (${large.corners.join(',')})`);
        ok(large.cornerTopLeft, `${scope}: large hazard corner mark bbox exists`);
        near(large.cornerTopLeft.w, large.expectedSize, 4.0, `${scope}: large corner mark width follows 28 px cap (${large.cornerTopLeft.w})`);
        near(large.cornerTopLeft.h, large.expectedSize * (12 / 14), 4.0, `${scope}: large corner triangle height (${large.cornerTopLeft.h})`);

        // Test 3b: hazard marks still draw and follow contrast under low-end performance mode.
        const lowFx = await page.evaluate(SAMPLE_JS, {
          samples: MAIN_SAMPLES,
          calmClockDiff: false,
          offline: false,
          lowFx: true,
        });
        for (const s of lowFx.samples) {
          ok(s.count > 5, `${scope}: lowFx ${s.kind} still draws marker pixels (${s.count})`);
          ok(s.offInk > 0, `${scope}: lowFx ${s.kind} has dark cut-out pixels (${s.offInk})`);
          ok(s.onInk > 0, `${scope}: lowFx ${s.kind} has contrast ink pixels (${s.onInk})`);
          ok(s.brightRed === 0, `${scope}: lowFx ${s.kind} mark adds no bright red pixel (${s.brightRed})`);
        }

        // Test 4 (static markers under Calm Play + Reduce Motion): fixed hazard crop is identical at clock 0 and 1.
        const calm = await page.evaluate(SAMPLE_JS, {
          samples: [],
          calmClockDiff: true,
          offline: false,
        });
        eq(calm.staticChecks.length, 1, `${scope}: calm static check ran`);
        eq(calm.staticChecks[0].diffCount, 0, `${scope}: marker crop is identical frame to frame (${calm.staticChecks[0].diffCount} changed pixels)`);

        // Test 5 / trace: 60 Hz seeded trace and hit timing equal baseline d4e31b3; edge collision still registers.
        const trace = await page.evaluate(() => {
          const g = window.__neonDodge;
          const e = g.engine;
          const seed = 20261218;
          // Each trace starts from a fresh engine so no state (and no Calm Play
          // trail state) leaks between the normal, Calm/RM and edge checks.
          function freshEngine(calm, lowFx) {
            const eng = new e.constructor(calm ? { reducedMotion: true } : {});
            eng.setDailyChallengeSeed(seed);
            eng.setReducedMotion(Boolean(calm));
            eng.setCalm(Boolean(calm), Boolean(calm));
            if (calm) eng.setSofterEffects(true);
            eng.setLowFx(Boolean(lowFx));
            eng.reset({ width: 1000, height: 1000, bottomOffset: 150 }, null, false, 0);
            return eng;
          }
          function runTrace(frames, god, calm, lowFx = false) {
            const eng = freshEngine(calm, lowFx);
            if (god) eng.debugGod();
            let hash = 2166136261 >>> 0;
            const mix = (v) => {
              const n = Math.round(v * 1000) | 0;
              hash ^= n & 0xffff;
              hash = Math.imul(hash, 16777619) >>> 0;
              hash ^= (n >>> 16) & 0xffff;
              hash = Math.imul(hash, 16777619) >>> 0;
            };
            const control = { axis: 0, dragTargetX: null, snap: false };
            for (let f = 0; f < frames; f++) {
              if (eng.mode !== 'running') break;
              eng.update(1 / 60, control);
              eng.freezeTime = 0;
              if (god) {
                for (const o of eng.obstacles) {
                  mix(o.x);
                  mix(o.y);
                  mix(o.w);
                  mix(o.h);
                }
                if (f % 600 === 599) mix(eng.time);
              }
            }
            return { mode: eng.mode, time: eng.time, score: eng.score, hazards: eng.obstacles.length, hash };
          }
          const full = runTrace(3600, true, false);
          const fullCalm = runTrace(3600, true, true);
          const hit = runTrace(3600, false, false);
          const hitCalm = runTrace(3600, false, true);
          const fullLowFx = runTrace(3600, true, false, true);
          const fullCalmLowFx = runTrace(3600, true, true, true);
          const hitLowFx = runTrace(3600, false, false, true);
          const hitCalmLowFx = runTrace(3600, false, true, true);

          // Edge collision with markers on: circle bottom overlaps inset hazard top by 0.5.
          const edge = freshEngine(false);
          edge.obstacles.length = 0;
          edge.mercyTime = 0;
          edge.graceTime = 0;
          edge.spawnTimer = 999;
          const p = edge.player;
          const hitR = 17;
          const inset = 2.5;
          const w = 80;
          const h = 60;
          const oy = p.y + hitR - 0.5 + (h / 2 - inset);
          edge.obstacles.push({ id: 123, kind: 'block', x: p.x, y: oy, w, h, vx: 0, vy: 0, phase: 0 });
          edge.update(1 / 60, { axis: 0, dragTargetX: null, snap: false });
          const edgeHit = { mode: edge.mode, obstacles: edge.obstacles.length };

          // Also drop a block on the orb in the live run (debug hook, then frames run).
          return { full, fullCalm, hit, hitCalm, fullLowFx, fullCalmLowFx, hitLowFx, hitCalmLowFx, edgeHit };
        });
        for (const [label, r] of [
          ['normal trace', trace.full],
          ['calm/RM trace', trace.fullCalm],
          ['lowFx trace', trace.fullLowFx],
          ['lowFx + calm/RM trace', trace.fullCalmLowFx],
        ]) {
          eq(r.mode, 'running', `${scope}: ${label} survives 60 s with markers on`);
          near(r.time, 60, 0.001, `${scope}: ${label} runs 60 s at 60 Hz`);
          eq(r.hazards, 2, `${scope}: ${label} has the same 2 hazards on screen`);
          eq(r.hash, 2314094901, `${scope}: ${label} 60 Hz trace hash equals baseline d4e31b3`);
          near(r.score, 882, 0.05, `${scope}: ${label} score equals baseline`);
        }
        for (const [label, r] of [
          ['normal hit', trace.hit],
          ['calm/RM hit', trace.hitCalm],
          ['lowFx hit', trace.hitLowFx],
          ['lowFx + calm/RM hit', trace.hitCalmLowFx],
        ]) {
          eq(r.mode, 'dying', `${scope}: ${label} reaches the same hit`);
          near(r.time, 145 / 60, 0.001, `${scope}: ${label} timing equals baseline d4e31b3 (frame 145)`);
          near(r.score, 29, 0.05, `${scope}: ${label} hit score equals baseline`);
        }
        eq(trace.edgeHit.mode, 'dying', `${scope}: edge collision still registers with markers on`);
        ok(trace.edgeHit.obstacles === 1, `${scope}: edge hit keeps the hazard for the death frame`);

        // No new storage key appeared; save version still 3.
        const keysAfter = await page.evaluate(() => ({
          v: window.__neonDodge.debugState().save.v,
          keys: Object.keys(localStorage).filter((k) => /mark|shape|hazard/i.test(k)),
        }));
        eq(keysAfter.v, 3, `${scope}: save version stays 3 after checks`);
        deepEq(keysAfter.keys, [], `${scope}: checks write no marker key`);
        eq(errors.length, 0, `${scope}: no page/console errors after checks (${errors.join('; ')})`);
        console.log(`PASS ${scope}: shapes, colour/contrast, 8..28 px size, corners, Calm/RM static, 60 Hz trace, EN/zh, Large text`);
      } finally {
        await context.close();
      }
    }
  }

  // Dedicated offline + Calm Play + Reduce Motion static check at both viewports (343 EN, 1024 zh).
  for (const cfg of [
    { name: 'offline-343x720-en', width: 343, height: 720, lang: 'en', calmPlay: true, reduceMotion: true },
    { name: 'offline-1024x768-zh', width: 1024, height: 768, lang: 'zh', calmPlay: true, reduceMotion: true },
  ]) {
    const { context, page, errors } = await openApp(browser, cfg);
    try {
      await context.setOffline(true);
      const info = await page.evaluate(() => {
        const app = document.getElementById('app');
        const g = window.__neonDodge;
        const d = g.debugState();
        return {
          calmPlay: d.calmPlay,
          reducedMotion: d.reducedMotion,
          calm: app?.dataset.calm,
          reduce: app?.dataset.reduceMotion,
          textSize: document.documentElement.dataset.textSize,
          offline: !navigator.onLine,
        };
      });
      eq(info.calmPlay, true, `${cfg.name}: Calm Play stays on offline`);
      eq(info.reducedMotion, true, `${cfg.name}: Reduce Motion stays on offline`);
      eq(info.calm, 'true', `${cfg.name}: #app calm flag`);
      eq(info.reduce, 'true', `${cfg.name}: #app reduce flag`);
      eq(info.offline, true, `${cfg.name}: context is offline`);
      const res = await page.evaluate(SAMPLE_JS, {
        samples: [
          { kind: 'block', w: 100, h: 70 },
          { kind: 'drifter', w: 500, h: 400 },
        ],
        calmClockDiff: true,
        offline: true,
      });
      for (const s of res.samples) {
        ok(s.count > 5, `${cfg.name}: ${s.kind} marks still draw offline`);
        ok(s.offInk > 0 && s.onInk > 0, `${cfg.name}: ${s.kind} contrast inks draw offline`);
        ok(s.brightRed === 0, `${cfg.name}: ${s.kind} mark adds no red offline`);
      }
      deepEq(res.samples[1].corners, [1, 1, 1, 1], `${cfg.name}: large hazard corner marks offline in Calm/RM`);
      eq(res.staticChecks[0].diffCount, 0, `${cfg.name}: markers static frame to frame offline in Calm/RM`);
      eq(errors.length, 0, `${cfg.name}: no page/console errors offline (${errors.join('; ')})`);
      console.log(`PASS ${cfg.name}: offline Calm Play + Reduce Motion markers static`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nHAZARD SHAPE MARKERS BROWSER CHECK (343/1024, EN/zh, contrast, Calm/RM, offline, 60 Hz trace): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
