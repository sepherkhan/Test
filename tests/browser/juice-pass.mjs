#!/usr/bin/env node
/**
 * Q1 juice pass browser check at 343 px.
 * Spawns a local Vite dev server (for the ?debug handle), checks level clear,
 * canvas FX, calm/Reduce Motion gating and frame pacing.
 * Run: node tests/browser/juice-pass.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = 4317;
const BASE = `http://127.0.0.1:${PORT}`;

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-juice-pass.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-juice-pass');
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(conf, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`);
      env.FONTCONFIG_FILE = conf;
    } catch {}
  }
  return env;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const NOW = Date.now();
const BASE_SAVE = {
  v: 1, best: 0, sparks: 300, sparksAt: NOW, owned: ['ship-starhopper'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW,
  reduceMotion: false, reduceMotionAt: NOW, haptics: false, hapticsAt: NOW, premiumPity: 0, premiumPityAt: NOW,
  onboarded: true, onboardedAt: NOW, badges: [], badgeMigration: 1, updatedAt: NOW,
};

function initScript(save) {
  return `(() => { try {
    localStorage.setItem('neonDodge.save', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  } catch (e) {} })();`;
}

async function waitDevServer() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + '/');
      if (res.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error('Vite dev server did not start on ' + BASE);
}

async function measureFps(page, durationMs = 1000) {
  return page.evaluate((ms) => new Promise((resolve) => {
    const stamps = [];
    const t0 = performance.now();
    function tick(t) {
      stamps.push(t);
      if (t - t0 < ms) requestAnimationFrame(tick);
      else {
        const deltas = [];
        for (let i = 1; i < stamps.length; i++) deltas.push(stamps[i] - stamps[i - 1]);
        const elapsed = (stamps[stamps.length - 1] - stamps[0]) / 1000;
        const sorted = deltas.slice().sort((a, b) => a - b);
        const mean = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;
        const worst = sorted[sorted.length - 1] || 0;
        const longFrames = deltas.filter((d) => d > 33.4).length;
        resolve({
          frames: stamps.length,
          fps: +(stamps.length / elapsed).toFixed(1),
          meanFrameMs: +mean.toFixed(2),
          p95FrameMs: +p95.toFixed(2),
          worstFrameMs: +worst.toFixed(2),
          longFrames,
        });
      }
    }
    requestAnimationFrame(tick);
  }), durationMs);
}

async function openGame(browser, mode) {
  const save = { ...BASE_SAVE };
  if (mode === 'calm') {
    Object.assign(save, { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true });
  } else if (mode === 'reduce') {
    save.reduceMotion = true;
  }
  const context = await browser.newContext({
    viewport: { width: 343, height: 640 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(save));
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' }),
  );
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__neonDodge, { timeout: 10000 });
  return { context, page, errors };
}

const chromium = await loadPlaywright();
const vite = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'ignore',
  detached: false,
});
let browser;
try {
  await waitDevServer();
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

  // 1) Normal play at 343 px: real level start -> clear -> canvas FX + frame pacing.
  {
    const { context, page, errors } = await openGame(browser, 'normal');
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 6000 });
    await sleep(250);
    const playFps = await measureFps(page, 900);
    const before = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      const c = document.getElementById('game');
      return { screen: d.screen, activeLevel: d.activeLevel, canvasW: c.width, canvasH: c.height, docSW: document.documentElement.scrollWidth };
    });
    ok(before.screen === 'playing' && before.activeLevel === 1, '343px: campaign L1 starts playing');
    ok(before.canvasW > 0 && before.canvasH > 0 && before.docSW <= 344, '343px: canvas active and no horizontal overflow');

    // Capture the juice snapshot as soon as the clear state lands. A later
    // achievement claim can add an "achievement" confetti burst 50 ms after
    // the clear, which would overwrite lastConfetti under slow parallel load.
    await page.evaluate(() => {
      window.__clearJuice = null;
      const app = document.getElementById('app');
      const capture = () => {
        if (app && app.dataset.state === 'clear' && !window.__clearJuice) {
          window.__clearJuice = window.__neonDodge.debugState().juice;
        }
      };
      new MutationObserver(capture).observe(app, { attributes: true, attributeFilter: ['data-state'] });
    });
    await page.evaluate(() => window.__neonDodge.debugWin(250));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'clear', { timeout: 6000 });
    const cleared = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      const card = document.querySelector('#screen-clear .card');
      const cardRect = card?.getBoundingClientRect();
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      let painted = 0;
      if (ctx) {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 24) painted++;
      }
      return {
        screen: d.screen,
        state: document.getElementById('app')?.dataset.state,
        confetti: d.juice.confetti,
        confettiMax: d.juice.confettiMax,
        flash: d.juice.flash,
        flashRgb: d.juice.flashRgb,
        lastConfetti: d.juice.lastConfetti,
        clearJuice: window.__clearJuice,
        cardVisible: !!card && cardRect.width > 0 && cardRect.height > 0 && cardRect.left >= -1 && cardRect.right <= 344 && cardRect.top >= -1 && cardRect.bottom <= 641,
        levelText: document.getElementById('clear-level')?.textContent || '',
        docSW: document.documentElement.scrollWidth,
        painted,
      };
    });
    ok(cleared.screen === 'clear' && cleared.state === 'clear', '343px: level clear card still opens');
    ok(cleared.cardVisible, '343px: clear card fits inside the viewport');
    ok(/LEVEL 1/.test(cleared.levelText), '343px: clear card shows LEVEL 1');
    ok(cleared.confetti > 0 && cleared.confetti <= cleared.confettiMax && cleared.confettiMax === 60, '343px: level clear spawns capped canvas confetti');
    const clearEvent = cleared.lastConfetti?.kind === 'clear' ? cleared.lastConfetti : cleared.clearJuice?.lastConfetti;
    ok(clearEvent?.kind === 'clear', '343px: clear confetti event logged');
    ok(cleared.flash > 0 && cleared.flashRgb === '255,211,77', '343px: playfield edge flash active on clear in amber');
    ok(cleared.painted > 1000, '343px: canvas is painted behind the clear card');
    ok(cleared.docSW <= 344, '343px: no horizontal overflow on clear');
    const clearFps = await measureFps(page, 900);
    ok(clearFps.fps >= 40, `343px: clear screen FPS looks fine (got ${clearFps.fps})`);
    ok(playFps.fps >= 40, `343px: play FPS looks fine (got ${playFps.fps})`);

    // New best canvas confetti: the live score passes the best while the orb is
    // dying, so the burst starts up to 0.9 s before the fail card opens and can
    // expire first (confetti life is 0.62-0.95 s). Capture it when it fires.
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 6000 });
    await page.evaluate(() => {
      window.__newBestFx = { seen: false, maxConfetti: 0, lastConfetti: null };
      const tick = () => {
        const j = window.__neonDodge.debugState().juice;
        if (j.lastConfetti?.kind === 'newBest') {
          window.__newBestFx.seen = true;
          window.__newBestFx.maxConfetti = Math.max(window.__newBestFx.maxConfetti, j.confetti);
          window.__newBestFx.lastConfetti = j.lastConfetti;
        }
        if (document.getElementById('app')?.dataset.state !== 'fail') requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.evaluate(() => window.__neonDodge.debugKill(9999));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'fail', { timeout: 5000 });
    const failFx = await page.evaluate(() => {
      const c = window.__newBestFx;
      return { captured: c };
    });
    ok(
      failFx.captured.seen && failFx.captured.maxConfetti > 0 && failFx.captured.maxConfetti <= 60,
      `343px: new best spawns capped canvas confetti (captured ${failFx.captured.maxConfetti})`,
    );
    ok(failFx.captured.lastConfetti?.kind === 'newBest', '343px: new best confetti event logged');
    ok(errors.length === 0, `343px normal: no page/console errors (${errors.join('; ')})`);
    console.log(JSON.stringify({ mode: 'normal', playFps, clearFps, clear: { confetti: cleared.confetti, flash: +cleared.flash.toFixed(2), docSW: cleared.docSW } }));
    await context.close();
  }

  // 2) Calm Play and Reduce Motion skip hit-stop, shake, flash and confetti while clear still works.
  for (const mode of ['calm', 'reduce']) {
    const { context, page, errors } = await openGame(browser, mode);
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 6000 });
    await sleep(150);
    await page.evaluate(() => window.__neonDodge.debugWin(250));
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'clear', { timeout: 6000 });
    const st = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return {
        screen: d.screen,
        confetti: d.juice.confetti,
        flash: d.juice.flash,
        lastConfetti: d.juice.lastConfetti,
        lastFreeze: d.juice.lastFreeze,
        lastHitStop: d.juice.lastHitStop,
        shake: d.juice.shake,
        shakeScale: d.shakeScale,
      };
    });
    ok(st.screen === 'clear', `${mode}: level clear still works`);
    ok(st.confetti === 0 && st.lastConfetti === null, `${mode}: canvas confetti skipped`);
    ok(st.flash === 0 && st.shake === 0 && st.shakeScale === 0, `${mode}: flash/shake skipped`);
    ok(st.lastFreeze === null && st.lastHitStop === null, `${mode}: hit-stop skipped`);
    ok(errors.length === 0, `${mode}: no page/console errors (${errors.join('; ')})`);
    console.log(JSON.stringify({ mode, clear: true, confetti: st.confetti, flash: st.flash, shakeScale: st.shakeScale }));
    await context.close();
  }

  console.log(`\nJUICE PASS BROWSER TEST (343 px): PASS (${checks} assertions)`);
} finally {
  try { await browser?.close(); } catch {}
  try { vite.kill('SIGTERM'); } catch {}
  await sleep(150);
}
