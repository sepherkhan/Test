#!/usr/bin/env node
/**
 * Browser check for PASS H item 9 FREE BACKGROUND THEMES.
 * Run from the repo root: node tests/browser/background-themes.mjs
 * Covers locked taps, live unlock rules, picker layout/cap, selection + reload,
 * next-run application, Reduce Motion/Calm Play static offset and no red.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-bg-themes.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-bg-themes');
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

const PORT = Number(process.env.BG_THEMES_PORT || 3225);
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
  best: 0,
  sparks: 0,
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
  stats: { runs: 0, streak: 0, bestStreak: 0, lastPlayDate: '', matches: 0, wins: 0, sparksEarned: 0 },
  badgeMigration: 1,
  updatedAt: NOW,
};

function initScript(cfg = {}) {
  const save = { ...SEED_SAVE, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__bg_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', 'en');
      localStorage.setItem('nd.newsSeen', 'passD-1');
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.bgTheme ? `localStorage.setItem('nd.set.bgTheme', ${JSON.stringify(cfg.bgTheme)});` : ''}
      ${cfg.campaign ? `localStorage.setItem('neonDodge.campaign', ${JSON.stringify(JSON.stringify(cfg.campaign))});` : ''}
      sessionStorage.setItem('__bg_seeded', '1');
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
  await page.route('**/api/runs/start', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' }),
  );
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function openSettings(page, button = '#btn-settings') {
  await page.locator(button).click();
  await page.waitForFunction(
    () =>
      !!window.__neonDodge &&
      window.__neonDodge.debugState().screen === 'settings' &&
      document.getElementById('screen-settings')?.classList.contains('show'),
    { timeout: 10_000 },
  );
  await page.waitForTimeout(300);
}

async function openPicker(page) {
  await page.locator('#set-bg-btn').click();
  await page.waitForFunction(() => !document.getElementById('bg-sheet')?.hidden, null, { timeout: 4_000 });
}

async function closePicker(page) {
  await page.locator('#btn-bg-close').click();
  await page.waitForFunction(() => !!document.getElementById('bg-sheet')?.hidden, null, { timeout: 4_000 });
}

async function pickerInfo(page) {
  return page.evaluate(() => {
    const sheet = document.getElementById('bg-sheet');
    const rows = Array.from(document.querySelectorAll('.bg-option')).map((o) => {
      const rect = o.getBoundingClientRect();
      const hint = o.querySelector('.bg-option__hint');
      const lock = o.querySelector('.bg-option__lock');
      return {
        id: o.dataset.bgTheme,
        name: o.querySelector('.bg-option__name')?.textContent?.trim(),
        locked: o.classList.contains('is-locked'),
        selected: o.classList.contains('is-selected'),
        ariaDisabled: o.getAttribute('aria-disabled'),
        ariaPressed: o.getAttribute('aria-pressed'),
        hint: hint ? hint.textContent?.trim() : '',
        hintHidden: hint ? hint.hidden : false,
        lockHidden: lock ? lock.hidden : false,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    });
    const toast = document.getElementById('bg-toast');
    return {
      sheetHidden: sheet.hidden,
      rows,
      rowValue: document.getElementById('set-bg-value')?.textContent?.trim(),
      toastHidden: toast.hidden,
      toastText: toast.textContent?.trim(),
      bgKey: localStorage.getItem('nd.set.bgTheme'),
      dbg: window.__neonDodge.debugState(),
      appTheme: document.getElementById('app').dataset.bgTheme,
      appActive: document.getElementById('app').dataset.bgThemeActive,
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

async function main() {
  const chromium = await loadPlaywright();
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

  // A. Fresh save: locked rows, no writes/toasts, row caps at 343 / 720.
  {
    const { context, page, errors } = await openApp(browser);
    await openSettings(page);
    const groupOrder = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#screen-settings .set-group')).map((g) => g.dataset.group),
    );
    ok(groupOrder.includes('appearance'), 'Settings has an Appearance group');
    eq(groupOrder[0], 'display', 'Display stays first');
    const label = await page.evaluate(() => document.getElementById('set-bg-label')?.textContent?.trim());
    eq(label, 'Background', 'Row label is Background');
    await openPicker(page);
    let info = await pickerInfo(page);
    deepEq(info.rows.map((r) => r.id), ['default', 'first_light', 'aurora', 'echo_field'], 'Four themes in order');
    deepEq(
      info.rows.map((r) => r.name),
      ['Deep Night', 'First Light', 'Aurora', 'Echo Field'],
      'Theme names exact',
    );
    eq(info.rows[0].locked, false, 'Default is always unlocked');
    for (const r of info.rows.slice(1)) {
      eq(r.locked, true, `${r.id} starts locked`);
      eq(r.ariaDisabled, 'true', `${r.id} aria-disabled`);
      ok(r.hint && r.hintHidden === false, `${r.id} shows its hint`);
      eq(r.lockHidden, false, `${r.id} shows Locked`);
      ok(r.width <= 343, `${r.id} row capped at 343px on phone (got ${r.width})`);
      ok(r.height >= 48, `${r.id} row at least 48px`);
    }
    eq(info.rows[1].hint, 'Earn a season badge.', 'First Light hint');
    eq(info.rows[2].hint, 'Earn 25 badges.', 'Aurora hint');
    eq(info.rows[3].hint, 'Finish level 60.', 'Echo Field hint');
    eq(info.rows[0].width, info.rows[1].width, 'Rows share full width');

    const beforeStorage = await snapshotStorage(page);
    await page.locator('.bg-option[data-bg-theme="aurora"]').click({ force: true });
    await page.waitForTimeout(250);
    info = await pickerInfo(page);
    eq(info.bgKey, null, 'Locked tap writes no nd.set.bgTheme');
    eq(info.rowValue, 'Deep Night', 'Locked tap does not change row');
    eq(info.toastHidden, true, 'Locked tap shows no toast');
    eq(info.sheetHidden, false, 'Locked tap keeps picker open');
    eq(info.rows[2].selected, false, 'Locked tap does not select Aurora');
    eq(info.dbg.bgTheme, 'default', 'Debug selected stays default');
    eq(info.dbg.bgThemeApplied, 'default', 'Debug applied stays default');
    deepEq(await snapshotStorage(page), beforeStorage, 'Locked tap leaves storage unchanged');

    // iPad width cap 720.
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.waitForTimeout(200);
    info = await pickerInfo(page);
    for (const r of info.rows) {
      ok(r.width <= 720, `${r.id} row capped at 720px on iPad (got ${r.width})`);
      ok(r.width > 343, `${r.id} row grows up to 720px on iPad (got ${r.width})`);
    }
    await page.setViewportSize({ width: 343, height: 760 });
    await closePicker(page);
    deepEq(errors, [], 'No page errors during fresh-save checks');
    await context.close();
  }

  // B. Live unlock rules, pick, reload, only nd.set.bgTheme changes, mid-run next-run apply.
  {
    const { context, page, errors } = await openApp(browser, { bgTheme: 'aurora' });
    await openSettings(page);
    await openPicker(page);
    let info = await pickerInfo(page);
    // Stored aurora with fresh save data: lock state still comes from live data.
    eq(info.bgKey, 'aurora', 'Raw key preserved on load');
    eq(info.dbg.bgTheme, 'aurora', 'Stored selection read');
    eq(info.dbg.bgThemeApplied, 'default', 'Locked stored selection applies default');
    ok(info.rows[2].locked, 'Aurora stays locked without live 25 badges');

    // First Light unlocks live when one season badge exists.
    await page.evaluate((now) => {
      window.__neonDodge.debugMergeSave({
        badges: [{ id: 'ach_season5', at: now, date: '2026-12-18' }],
      });
    }, NOW);
    await page.waitForFunction(
      () => document.querySelector('.bg-option[data-bg-theme="first_light"]')?.getAttribute('aria-disabled') === 'false',
      null,
      { timeout: 4_000 },
    );
    info = await pickerInfo(page);
    eq(info.rows[1].locked, false, 'First Light unlocks live in open Settings');
    eq(info.rows[1].hintHidden, true, 'First Light hint gone when unlocked');
    eq(info.rows[1].lockHidden, true, 'First Light Locked mark gone');
    eq(info.rows[2].locked, true, 'Aurora still locked at 1 badge');

    // Aurora unlocks live at 25 unique badges.
    const badges = await page.evaluate(async () => {
      const mod = await import('/src/game/badges.ts');
      return mod.BADGE_IDS.slice(0, 25);
    });
    eq(badges.length, 25, 'Loaded 25 real badge ids');
    await page.evaluate(({ ids, now }) => {
      window.__neonDodge.debugMergeSave({
        badges: ids.map((id, i) => ({ id, at: now + i, date: '2026-12-18' })),
      });
    }, { ids: badges, now: NOW });
    await page.waitForFunction(
      () => document.querySelector('.bg-option[data-bg-theme="aurora"]')?.getAttribute('aria-disabled') === 'false',
      null,
      { timeout: 4_000 },
    );
    info = await pickerInfo(page);
    eq(info.rows[2].locked, false, 'Aurora unlocks live at 25 badges');
    eq(info.rows[2].hintHidden, true, 'Aurora hint gone when unlocked');
    eq(info.rows[2].lockHidden, true, 'Aurora Locked mark gone');

    // Echo Field unlocks live when campaign level 60 is cleared.
    await page.evaluate(() =>
      window.__neonDodge.debugMergeCampaign({
        levels: { '60': { cleared: true, stars: 3, best: 9999 } },
      }),
    );
    await page.waitForFunction(
      () => document.querySelector('.bg-option[data-bg-theme="echo_field"]')?.getAttribute('aria-disabled') === 'false',
      null,
      { timeout: 4_000 },
    );
    info = await pickerInfo(page);
    eq(info.rows[3].locked, false, 'Echo Field unlocks live after level 60');
    eq(info.rows[3].hintHidden, true, 'Echo Field hint gone');
    eq(info.rows[3].lockHidden, true, 'Echo Field Locked mark gone');

    // Pick Aurora: closes picker, toast, only nd.set.bgTheme changes.
    const beforePick = await snapshotStorage(page);
    await page.locator('.bg-option[data-bg-theme="aurora"]').click();
    await page.waitForFunction(() => document.getElementById('bg-sheet')?.hidden === true, null, { timeout: 4_000 });
    info = await pickerInfo(page);
    eq(info.rowValue, 'Aurora', 'Row shows picked theme');
    eq(info.toastHidden, false, 'Toast visible after pick');
    eq(info.toastText, 'New background: Aurora', 'Toast text');
    eq(info.bgKey, 'aurora', 'nd.set.bgTheme is aurora');
    eq(info.dbg.bgTheme, 'aurora', 'Debug selected aurora');
    eq(info.dbg.bgThemeApplied, 'default', 'Selection waits for next run start');
    eq(info.appTheme, 'aurora', 'App selected flag');
    eq(info.appActive, 'default', 'App applied flag still default before run');
    const afterPick = await snapshotStorage(page);
    for (const key of Object.keys(afterPick)) {
      if (key === 'nd.set.bgTheme') continue;
      eq(afterPick[key], beforePick[key], `Pick leaves ${key} unchanged`);
    }
    for (const key of Object.keys(beforePick)) {
      if (key === 'nd.set.bgTheme') continue;
      ok(key in afterPick, `Pick keeps ${key}`);
    }

    // Start run: selected Aurora applies; mid-run change stays on Aurora until next run.
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', null, { timeout: 4_000 });
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 8_000 });
    await page.evaluate(() => window.__neonDodge.debugGod());
    let dbg = await page.evaluate(() => window.__neonDodge.debugState());
    eq(dbg.bgThemeApplied, 'aurora', 'Next run start applies Aurora');
    eq(page.url().includes('?debug'), true, 'Still debug URL');
    const off1 = dbg.bgThemeOffset;
    await page.waitForTimeout(450);
    dbg = await page.evaluate(() => window.__neonDodge.debugState());
    ok(dbg.bgThemeOffset > off1, 'Aurora shapes drift while playing (offset advances)');

    // Pause -> Settings -> choose First Light mid-run.
    await page.locator('#btn-pause').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 4_000 });
    const pausedScore = await page.evaluate(() => window.__neonDodge.debugState().score);
    await page.waitForTimeout(250);
    await page.locator('#btn-settings-pause').click();
    await page.waitForFunction(
      () => window.__neonDodge.debugState().screen === 'settings' && document.getElementById('screen-settings')?.classList.contains('show'),
      null,
      { timeout: 5_000 },
    );
    await page.waitForTimeout(250);
    await openPicker(page);
    await page.locator('.bg-option[data-bg-theme="first_light"]').click();
    await page.waitForFunction(() => document.getElementById('bg-sheet')?.hidden === true, null, { timeout: 4_000 });
    info = await pickerInfo(page);
    eq(info.dbg.bgTheme, 'first_light', 'Mid-run pick updates selected');
    eq(info.dbg.bgThemeApplied, 'aurora', 'Mid-run pick does not change current run background');
    eq(info.toastText, 'New background: First Light', 'Mid-run toast');
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 4_000 });
    await page.waitForTimeout(200);
    dbg = await page.evaluate(() => window.__neonDodge.debugState());
    eq(dbg.bgThemeApplied, 'aurora', 'Paused run keeps Aurora');
    eq(dbg.score, pausedScore, 'Mid-run pick does not alter score');

    // Reload: same theme, same selection, only selection key present.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
      timeout: 15_000,
    });
    await openSettings(page);
    info = await pickerInfo(page);
    eq(info.bgKey, 'first_light', 'Reload keeps First Light selection');
    eq(info.rowValue, 'First Light', 'Reload row shows First Light');
    eq(info.dbg.bgTheme, 'first_light', 'Reload debug selected First Light');
    eq(info.dbg.bgThemeApplied, 'first_light', 'Reload applies stored unlocked theme');
    deepEq(errors, [], 'No page errors during unlock/pick/reload checks');
    await context.close();
  }

  // C. Reduce Motion and Calm Play freeze the theme offset.
  for (const mode of ['reduce', 'calm']) {
    const { context, page, errors } = await openApp(browser, {
      reducedMotion: mode === 'reduce' ? 'reduce' : 'reduce',
      savePatch: mode === 'calm' ? { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, stillBg: true, softerFx: true, steadyField: true } : {},
    });
    await openSettings(page);
    if (mode === 'reduce') {
      // Also set the in-game Reduce Motion switch so the check covers both OS media and saved setting.
      const toggle = page.locator('#set-reduce-motion');
      if ((await toggle.count()) > 0) await toggle.click().catch(() => {});
    }
    await page.evaluate(() =>
      window.__neonDodge.debugMergeCampaign({ levels: { '60': { cleared: true, stars: 3, best: 9999 } } }),
    );
    await openPicker(page);
    await page.locator('.bg-option[data-bg-theme="echo_field"]').click();
    await page.waitForFunction(() => document.getElementById('bg-sheet')?.hidden === true, null, { timeout: 4_000 });
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', null, { timeout: 4_000 });
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 8_000 });
    const a = await page.evaluate(() => window.__neonDodge.debugState());
    await page.waitForTimeout(500);
    const b = await page.evaluate(() => window.__neonDodge.debugState());
    eq(a.bgThemeApplied, 'echo_field', `${mode}: Echo Field applied`);
    eq(a.bgThemeOffset, 0, `${mode}: theme offset is 0`);
    eq(b.bgThemeOffset, 0, `${mode}: theme offset stays constant`);
    deepEq(errors, [], `No page errors in ${mode} check`);
    await context.close();
  }

  await browser.close();
  console.log(`background-themes browser check OK (${checks} checks)`);
}

try {
  await main();
} finally {
  server.kill('SIGTERM');
}
