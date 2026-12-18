#!/usr/bin/env node
/**
 * Browser check for Pass F item 2 SOUND AND MUSIC SLIDERS at 343 px and 1024 px, EN + zh.
 * Run from the repo root: node tests/browser/sound-sliders.mjs
 * Starts a local Vite dev server (?debug) and checks migration, first-tap audio,
 * instant saves, Mute keeping slider values, reload persistence, layout, Calm + Reduce Motion.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-sound-sliders.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-sound-sliders');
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

const PORT = Number(process.env.SSOUND_PORT || 3212);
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
  v: 2,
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
  if (cfg.savePatch) {
    for (const key of Object.keys(cfg.savePatch)) {
      if (cfg.savePatch[key] === undefined) delete save[key];
    }
  }
  return `(() => { try {
    if (!sessionStorage.getItem('__sound_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.oldVolume !== undefined ? `localStorage.setItem('nd.volume', ${JSON.stringify(String(cfg.oldVolume))});` : ''}
      ${cfg.newKeys ? Object.entries(cfg.newKeys).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(String(v))});`).join('\n      ') : ''}
      localStorage.setItem('nd.newsSeen', 'passD-1');
      sessionStorage.setItem('__sound_seeded', '1');
    }
    window.__acCount = 0;
    for (const prop of ['AudioContext', 'webkitAudioContext']) {
      const Real = window[prop];
      if (typeof Real === 'function') {
        try {
          window[prop] = new Proxy(Real, {
            construct(target, args) {
              window.__acCount++;
              return Reflect.construct(target, args);
            },
          });
        } catch (e) {}
      }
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
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await waitMenu(page);
  return { context, page, errors };
}

async function waitMenu(page) {
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
}

async function openSettings(page) {
  await page.locator('#btn-settings').click();
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'settings' && !!document.getElementById('screen-settings'),
    { timeout: 10_000 },
  );
  // Let the settings card enter animation finish before measuring sizes.
  await page.waitForTimeout(400);
}

async function inspect(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const sfx = document.getElementById('set-vol-sfx');
    const music = document.getElementById('set-vol-music');
    const mute = document.getElementById('set-mute');
    const dbg = window.__neonDodge.debugState();
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      acCount: window.__acCount || 0,
      sfx: { value: sfx.value, min: sfx.min, max: sfx.max, rect: rect(sfx), disabled: sfx.disabled },
      music: { value: music.value, min: music.min, max: music.max, rect: rect(music), disabled: music.disabled },
      sfxOut: document.getElementById('set-vol-sfx-value').textContent,
      musicOut: document.getElementById('set-vol-music-value').textContent,
      mute: {
        pressed: mute.getAttribute('aria-pressed'),
        text: mute.textContent?.trim(),
        tag: mute.tagName,
        rect: rect(mute),
      },
      sfxLabel: document.querySelector('label[for="set-vol-sfx"]')?.textContent?.trim(),
      musicLabel: document.querySelector('label[for="set-vol-music"]')?.textContent?.trim(),
      calmPlay: document.getElementById('set-calm-play').checked,
      calmSofter: document.getElementById('set-calm-softer').checked,
      calmSteady: document.getElementById('set-calm-steady').checked,
      rmNoteHidden: document.getElementById('settings-rm-note').hidden,
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      audio: dbg.audio,
      save: {
        volSfx: dbg.save.volSfx,
        volMusic: dbg.save.volMusic,
        muted: dbg.save.muted,
        calmPlay: dbg.save.calmPlay,
        v: dbg.save.v,
      },
      keys: {
        volSfx: localStorage.getItem('nd.set.volSfx'),
        volMusic: localStorage.getItem('nd.set.volMusic'),
        muted: localStorage.getItem('nd.set.muted'),
        oldVolume: localStorage.getItem('nd.volume'),
      },
    };
  });
}

async function reload(page) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
  await waitMenu(page);
}

async function setSlider(page, id, value, eventType) {
  await page.evaluate(
    ({ id, value, eventType }) => {
      const el = document.getElementById(id);
      el.value = String(value);
      el.dispatchEvent(new Event(eventType, { bubbles: true }));
    },
    { id, value, eventType },
  );
}

async function waitKeys(page, expected) {
  const entries = expected;
  for (let i = 0; i < 60; i++) {
    const matched = await page.evaluate(
      (exp) => exp.every(([key, value]) => (localStorage.getItem(key) ?? null) === value),
      entries,
    );
    if (matched) return;
    await page.waitForTimeout(100);
  }
  const actual = await page.evaluate(
    (exp) => Object.fromEntries(exp.map(([key]) => [key, localStorage.getItem(key)])),
    entries,
  );
  throw new Error(`waitKeys timeout: expected ${JSON.stringify(entries)}, got ${JSON.stringify(actual)}`);
}

const TEXT = {
  en: { sfx: 'Sound effects', music: 'Music', mute: 'Mute' },
  zh: { sfx: '音效', music: '音乐', mute: '静音' },
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const tx = TEXT[lang];
      const other = TEXT[lang === 'en' ? 'zh' : 'en'];
      const { context, page, errors } = await openApp(browser, { width: vp.width, height: vp.height, lang });
      try {
        // No audio before the first tap: no AudioContext exists after load.
        const acBefore = await page.evaluate(() => window.__acCount || 0);
        eq(acBefore, 0, `${scope}: no AudioContext before first tap`);

        await openSettings(page);
        let s = await inspect(page);
        ok(s.acCount >= 1, `${scope}: first tap unlocks audio (${s.acCount})`);
        eq(s.sfxLabel, tx.sfx, `${scope}: Sound effects label`);
        eq(s.musicLabel, tx.music, `${scope}: Music label`);
        eq(s.mute.text, tx.mute, `${scope}: Mute label`);
        ok(
          s.sfxLabel !== other.sfx && s.musicLabel !== other.music && s.mute.text !== other.mute,
          `${scope}: other locale hidden`,
        );
        eq(s.mute.tag, 'BUTTON', `${scope}: Mute is a button`);
        eq(s.mute.pressed, 'false', `${scope}: default unmuted`);
        eq(s.sfx.min, '0', `${scope}: SFX slider min 0`);
        eq(s.sfx.max, '100', `${scope}: SFX slider max 100`);
        eq(s.music.min, '0', `${scope}: Music slider min 0`);
        eq(s.music.max, '100', `${scope}: Music slider max 100`);
        eq(s.sfx.value, '70', `${scope}: default SFX 70`);
        eq(s.music.value, '70', `${scope}: default Music 70`);
        eq(s.sfxOut, '70', `${scope}: default SFX output 70`);
        eq(s.musicOut, '70', `${scope}: default Music output 70`);
        eq(s.keys.volSfx, '70', `${scope}: nd.set.volSfx default`);
        eq(s.keys.volMusic, '70', `${scope}: nd.set.volMusic default`);
        eq(s.keys.muted, 'false', `${scope}: nd.set.muted default`);
        eq(s.save.v, 3, `${scope}: save version 3`);

        // Layout at 343 and 1024 px: inside the viewport, no horizontal overflow.
        ok(s.docSW <= s.vw, `${scope}: no horizontal overflow (${s.docSW} <= ${s.vw})`);
        for (const [name, r] of [
          ['sfx slider', s.sfx.rect],
          ['music slider', s.music.rect],
          ['mute button', s.mute.rect],
        ]) {
          ok(r.width > 0 && r.height > 0, `${scope}: ${name} visible`);
          ok(r.left >= 0 && r.right <= s.vw + 0.5, `${scope}: ${name} inside viewport (${r.left}..${r.right} / ${s.vw})`);
        }
        ok(s.sfx.rect.height >= 28, `${scope}: SFX slider tall enough to tap (${s.sfx.rect.height})`);
        ok(s.music.rect.height >= 28, `${scope}: Music slider tall enough to tap (${s.music.rect.height})`);
        ok(s.mute.rect.height >= 44, `${scope}: Mute button tall enough to tap (${s.mute.rect.height})`);
        ok(s.mute.rect.width >= 80, `${scope}: Mute button wide enough (${s.mute.rect.width})`);

        // Changing each slider saves at once (input for SFX, change for Music).
        await setSlider(page, 'set-vol-sfx', 35, 'input');
        await waitKeys(page, [['nd.set.volSfx', '35']]);
        s = await inspect(page);
        eq(s.sfxOut, '35', `${scope}: SFX output follows slider`);
        eq(s.save.volSfx, 35, `${scope}: SFX saved at once`);
        eq(s.save.volMusic, 70, `${scope}: Music unchanged by SFX`);
        eq(s.keys.volMusic, '70', `${scope}: Music key unchanged`);
        eq(s.audio.sfxVolume, 35, `${scope}: live SFX audio volume 35`);
        eq(s.audio.musicVolume, 70, `${scope}: live music audio volume 70`);

        await setSlider(page, 'set-vol-music', 82, 'change');
        await waitKeys(page, [['nd.set.volMusic', '82']]);
        s = await inspect(page);
        eq(s.musicOut, '82', `${scope}: Music output follows slider`);
        eq(s.save.volMusic, 82, `${scope}: Music saved at once`);
        eq(s.save.volSfx, 35, `${scope}: SFX unchanged by Music`);
        eq(s.audio.musicVolume, 82, `${scope}: live music audio volume 82`);

        // Mute sets output to 0 and keeps both slider values.
        await page.locator('#set-mute').click();
        await waitKeys(page, [['nd.set.muted', 'true']]);
        s = await inspect(page);
        eq(s.mute.pressed, 'true', `${scope}: Mute pressed state`);
        eq(s.save.muted, true, `${scope}: Mute saved at once`);
        eq(s.sfx.value, '35', `${scope}: Mute keeps SFX slider value`);
        eq(s.music.value, '82', `${scope}: Mute keeps Music slider value`);
        eq(s.sfxOut, '35', `${scope}: Mute keeps SFX output`);
        eq(s.musicOut, '82', `${scope}: Mute keeps Music output`);
        eq(s.keys.volSfx, '35', `${scope}: Mute keeps nd.set.volSfx`);
        eq(s.keys.volMusic, '82', `${scope}: Mute keeps nd.set.volMusic`);
        eq(s.audio.muted, true, `${scope}: audio engine muted`);
        eq(s.audio.soundEnabled, false, `${scope}: muted audio output off`);
        eq(s.audio.sfxVolume, 35, `${scope}: muted audio keeps SFX volume`);
        eq(s.audio.musicVolume, 82, `${scope}: muted audio keeps music volume`);

        // Values and muted state survive reload; no audio before the next first tap.
        await reload(page);
        const acAfterReload = await page.evaluate(() => window.__acCount || 0);
        eq(acAfterReload, 0, `${scope}: no AudioContext after reload before tap`);
        s = await inspect(page);
        eq(s.keys.volSfx, '35', `${scope}: SFX key survives reload`);
        eq(s.keys.volMusic, '82', `${scope}: Music key survives reload`);
        eq(s.keys.muted, 'true', `${scope}: muted key survives reload`);
        await openSettings(page);
        s = await inspect(page);
        eq(s.sfx.value, '35', `${scope}: SFX slider survives reload`);
        eq(s.music.value, '82', `${scope}: Music slider survives reload`);
        eq(s.sfxOut, '35', `${scope}: SFX output survives reload`);
        eq(s.musicOut, '82', `${scope}: Music output survives reload`);
        eq(s.mute.pressed, 'true', `${scope}: muted state survives reload`);
        eq(s.save.volSfx, 35, `${scope}: saved SFX survives reload`);
        eq(s.save.volMusic, 82, `${scope}: saved Music survives reload`);
        eq(s.save.muted, true, `${scope}: saved muted survives reload`);
        eq(s.audio.muted, true, `${scope}: audio muted after reload`);
        eq(s.audio.sfxVolume, 35, `${scope}: audio SFX volume after reload`);
        eq(s.audio.musicVolume, 82, `${scope}: audio music volume after reload`);
        ok(s.docSW <= s.vw, `${scope}: layout still fits after reload (${s.docSW} <= ${s.vw})`);

        // Unmute keeps values, output returns, and unmuted survives reload.
        await page.locator('#set-mute').click();
        await waitKeys(page, [['nd.set.muted', 'false']]);
        s = await inspect(page);
        eq(s.mute.pressed, 'false', `${scope}: Unmute pressed state`);
        eq(s.audio.muted, false, `${scope}: audio engine unmuted`);
        eq(s.audio.soundEnabled, true, `${scope}: unmuted audio output on`);
        eq(s.sfx.value, '35', `${scope}: Unmute keeps SFX value`);
        eq(s.music.value, '82', `${scope}: Unmute keeps Music value`);
        await reload(page);
        await openSettings(page);
        s = await inspect(page);
        eq(s.mute.pressed, 'false', `${scope}: unmuted state survives reload`);
        eq(s.sfx.value, '35', `${scope}: SFX survives second reload`);
        eq(s.music.value, '82', `${scope}: Music survives second reload`);
        eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
        console.log(`  PASS ${scope}`);
      } finally {
        await context.close();
      }
    }
  }

  // Migration checks: old nd.volume key -> both new keys once; missing -> 70; out of range clamp.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'en', oldVolume: 55 });
    try {
      await waitKeys(page, [['nd.set.volSfx', '55'], ['nd.set.volMusic', '55'], ['nd.set.muted', 'false']]);
      let s = await inspect(page);
      eq(s.save.volSfx, 55, 'migrate old nd.volume: save volSfx');
      eq(s.save.volMusic, 55, 'migrate old nd.volume: save volMusic');
      eq(s.save.muted, false, 'migrate old nd.volume: unmuted');
      eq(s.keys.muted, 'false', 'migrate old nd.volume: muted key written');
      await openSettings(page);
      s = await inspect(page);
      eq(s.sfx.value, '55', 'migrate old nd.volume: SFX slider 55');
      eq(s.music.value, '55', 'migrate old nd.volume: Music slider 55');
      eq(s.mute.pressed, 'false', 'migrate old nd.volume: Mute off');

      // Changing the old key later does not copy again: new keys win.
      await page.evaluate(() => localStorage.setItem('nd.volume', '10'));
      await reload(page);
      s = await inspect(page);
      eq(s.keys.volSfx, '55', 'migration runs once: SFX key stays 55');
      eq(s.keys.volMusic, '55', 'migration runs once: Music key stays 55');
      eq(s.save.volSfx, 55, 'migration runs once: save SFX stays 55');
      eq(s.save.volMusic, 55, 'migration runs once: save Music stays 55');
      await openSettings(page);
      s = await inspect(page);
      eq(s.sfx.value, '55', 'migration runs once: SFX slider stays 55');
      eq(s.music.value, '55', 'migration runs once: Music slider stays 55');
      eq(errors.length, 0, `migrate old nd.volume: no errors (${errors.join('; ')})`);
      console.log('  PASS migrate old nd.volume once');
    } finally {
      await context.close();
    }
  }

  {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      savePatch: { volume: undefined, volumeAt: undefined, mute: undefined, muteAt: undefined },
    });
    try {
      await waitKeys(page, [['nd.set.volSfx', '70'], ['nd.set.volMusic', '70'], ['nd.set.muted', 'false']]);
      const s = await inspect(page);
      eq(s.save.volSfx, 70, 'missing old volume: SFX 70');
      eq(s.save.volMusic, 70, 'missing old volume: Music 70');
      await openSettings(page);
      const ui = await inspect(page);
      eq(ui.sfx.value, '70', 'missing old volume: SFX slider 70');
      eq(ui.music.value, '70', 'missing old volume: Music slider 70');
      eq(ui.mute.pressed, 'false', 'missing old volume: Mute off');
      eq(errors.length, 0, `missing old volume: no errors (${errors.join('; ')})`);
      console.log('  PASS missing old value = 70/70');
    } finally {
      await context.close();
    }
  }

  for (const [name, oldVolume, expected] of [
    ['clamp high', 150, '100'],
    ['clamp low', -5, '0'],
  ]) {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      oldVolume,
    });
    try {
      await waitKeys(page, [['nd.set.volSfx', expected], ['nd.set.volMusic', expected], ['nd.set.muted', 'false']]);
      await openSettings(page);
      const s = await inspect(page);
      eq(s.sfx.value, expected, `${name}: SFX slider clamped ${expected}`);
      eq(s.music.value, expected, `${name}: Music slider clamped ${expected}`);
      eq(errors.length, 0, `${name}: no errors (${errors.join('; ')})`);
      console.log(`  PASS ${name} (${oldVolume} -> ${expected})`);
    } finally {
      await context.close();
    }
  }

  {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'zh',
      oldVolume: 60,
      newKeys: { 'nd.set.muted': 'true' },
    });
    try {
      await waitKeys(page, [['nd.set.volSfx', '60'], ['nd.set.volMusic', '60'], ['nd.set.muted', 'true']]);
      await openSettings(page);
      let s = await inspect(page);
      eq(s.mute.pressed, 'true', 'muted persists: pressed');
      eq(s.save.muted, true, 'muted persists: saved');
      eq(s.sfx.value, '60', 'muted persists: SFX 60');
      eq(s.music.value, '60', 'muted persists: Music 60');
      await reload(page);
      s = await inspect(page);
      eq(s.keys.muted, 'true', 'muted persists across reload: key');
      eq(s.save.muted, true, 'muted persists across reload: save');
      await openSettings(page);
      s = await inspect(page);
      eq(s.mute.pressed, 'true', 'muted persists across reload: pressed');
      eq(s.sfx.value, '60', 'muted persists across reload: SFX 60');
      eq(s.music.value, '60', 'muted persists across reload: Music 60');
      eq(errors.length, 0, `muted persists: no errors (${errors.join('; ')})`);
      console.log('  PASS muted state persists');
    } finally {
      await context.close();
    }
  }

  // Legacy v2 save object volume/mute (no nd.volume plain key).
  {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      savePatch: { volume: 42, mute: true },
    });
    try {
      await waitKeys(page, [['nd.set.volSfx', '42'], ['nd.set.volMusic', '42'], ['nd.set.muted', 'true']]);
      await openSettings(page);
      const s = await inspect(page);
      eq(s.sfx.value, '42', 'legacy save volume: SFX 42');
      eq(s.music.value, '42', 'legacy save volume: Music 42');
      eq(s.mute.pressed, 'true', 'legacy save mute: pressed');
      eq(errors.length, 0, `legacy save volume: no errors (${errors.join('; ')})`);
      console.log('  PASS legacy save volume/mute migration');
    } finally {
      await context.close();
    }
  }

  // Calm Play + Reduce Motion stay intact and sound sliders still work/persist.
  for (const combo of [
    { name: 'calm-rm-343-en', width: 343, height: 760, lang: 'en' },
    { name: 'calm-rm-1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const { context, page, errors } = await openApp(browser, {
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
      savePatch: { calmPlay: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    });
    try {
      let s = await inspect(page);
      eq(s.appCalm, 'true', `${combo.name}: Calm Play dataset on`);
      eq(s.appReduce, 'true', `${combo.name}: Reduce Motion dataset on`);
      await openSettings(page);
      s = await inspect(page);
      eq(s.calmPlay, true, `${combo.name}: Calm Play stays checked`);
      eq(s.calmSteady, true, `${combo.name}: Calm Steady stays checked`);
      eq(s.rmNoteHidden, false, `${combo.name}: Reduce Motion note shown`);

      await setSlider(page, 'set-vol-sfx', 40, 'input');
      await setSlider(page, 'set-vol-music', 60, 'change');
      await page.locator('#set-mute').click();
      await waitKeys(page, [['nd.set.volSfx', '40'], ['nd.set.volMusic', '60'], ['nd.set.muted', 'true']]);
      s = await inspect(page);
      eq(s.audio.calm, true, `${combo.name}: audio calm flag stays on`);
      eq(s.audio.reducedMotion, true, `${combo.name}: audio reducedMotion flag stays on`);
      eq(s.mute.pressed, 'true', `${combo.name}: Mute works in Calm/RM`);
      eq(s.sfx.value, '40', `${combo.name}: SFX 40 in Calm/RM`);
      eq(s.music.value, '60', `${combo.name}: Music 60 in Calm/RM`);

      await reload(page);
      s = await inspect(page);
      eq(s.appCalm, 'true', `${combo.name}: Calm Play on after reload`);
      eq(s.appReduce, 'true', `${combo.name}: Reduce Motion on after reload`);
      await openSettings(page);
      s = await inspect(page);
      eq(s.calmPlay, true, `${combo.name}: Calm Play checked after reload`);
      eq(s.rmNoteHidden, false, `${combo.name}: RM note shown after reload`);
      eq(s.sfx.value, '40', `${combo.name}: SFX survives reload in Calm/RM`);
      eq(s.music.value, '60', `${combo.name}: Music survives reload in Calm/RM`);
      eq(s.mute.pressed, 'true', `${combo.name}: Mute survives reload in Calm/RM`);
      ok(s.docSW <= s.vw, `${combo.name}: no horizontal overflow (${s.docSW} <= ${s.vw})`);

      // Toggling Calm Play still works and never resets the sound values.
      await page.locator('#set-calm-play').click();
      await page.waitForFunction(() => localStorage.getItem('neonDodge.save')?.includes('"calmPlay":false'), null, {
        timeout: 5_000,
      });
      s = await inspect(page);
      eq(s.appCalm, 'false', `${combo.name}: Calm Play off toggle works`);
      eq(s.keys.volSfx, '40', `${combo.name}: Calm toggle keeps SFX`);
      eq(s.keys.volMusic, '60', `${combo.name}: Calm toggle keeps Music`);
      eq(s.keys.muted, 'true', `${combo.name}: Calm toggle keeps Mute`);
      await page.locator('#set-calm-play').click();
      await page.waitForFunction(() => localStorage.getItem('neonDodge.save')?.includes('"calmPlay":true'), null, {
        timeout: 5_000,
      });
      s = await inspect(page);
      eq(s.appCalm, 'true', `${combo.name}: Calm Play back on`);
      eq(s.appReduce, 'true', `${combo.name}: Reduce Motion still on`);
      eq(errors.length, 0, `${combo.name}: no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS ${combo.name}`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nSOUND SLIDERS BROWSER CHECK (343/1024, EN/zh, migration, mute, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
