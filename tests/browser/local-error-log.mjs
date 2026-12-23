#!/usr/bin/env node
/**
 * Browser check for PASS H item 7 LOCAL ERROR LOG.
 * Run from the repo root: node tests/browser/local-error-log.mjs
 * Covers 343/1024 px, EN + zh, Large text, Calm Play, Reduce Motion,
 * 25 errors -> last 20, Copy text with zero network calls, Clear confirm,
 * storage full, and an error during a run (play continues, no pause card).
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-local-error-log.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-local-error-log');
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

const PORT = Number(process.env.LOCAL_ERROR_LOG_PORT || 3226);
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
    if (!sessionStorage.getItem('__errlog_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      localStorage.setItem('nd.newsSeen', 'passD-1');
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.textSize ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(cfg.textSize)});` : ''}
      sessionStorage.setItem('__errlog_seeded', '1');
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
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  } catch {}
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
  const pageErrors = [];
  const consoleErrors = [];
  const requests = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('request', (req) => requests.push(`${req.method()} ${req.url()}`));
  page.on('response', (res) => {
    if (res.status() >= 400) pageErrors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  await page.route('**/api/runs/start', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' }),
  );
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  await page.waitForTimeout(350);
  return { context, page, pageErrors, consoleErrors, requests };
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

async function scrollErrorLog(page) {
  await page.evaluate(() => {
    document.getElementById('settings-error-log')?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(150);
}

const STRINGS = {
  en: {
    title: 'Error log',
    empty: 'No errors on this device.',
    copy: 'Copy',
    clear: 'Clear',
    confirm: 'Clear the error log?',
    note: 'Stored on this device only.',
  },
  zh: {
    title: '错误记录',
    empty: '此设备上没有错误记录。',
    copy: '复制',
    clear: '清除',
    confirm: '清除错误记录？',
    note: '仅保存在此设备上。',
  },
};

async function inspectErrorLog(page, cfg) {
  await scrollErrorLog(page);
  return page.evaluate(() => {
    const screen = document.getElementById('screen-settings');
    const section = document.getElementById('settings-error-log');
    const body = screen.querySelector('#set-body');
    const groups = Array.from(screen.querySelectorAll('.set-group'));
    const help = screen.querySelector('.settings-group--help');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const rows = Array.from(document.querySelectorAll('.errorlog-row')).map((row) => {
      const cs = getComputedStyle(row);
      return {
        ...rect(row),
        transition: cs.transitionDuration,
        animation: cs.animationName,
        text: row.textContent.trim(),
      };
    });
    const copy = document.getElementById('btn-error-log-copy');
    const clear = document.getElementById('btn-error-log-clear');
    const confirm = document.getElementById('error-log-confirm');
    const confirmButtons = Array.from(confirm.querySelectorAll('.errorlog-btn')).map((b) => ({
      text: b.textContent.trim(),
      ...rect(b),
      transition: getComputedStyle(b).transitionDuration,
      animation: getComputedStyle(b).animationName,
    }));
    const raw = localStorage.getItem('nd.err.log');
    let parsed = [];
    try {
      parsed = raw ? JSON.parse(raw) : [];
    } catch {}
    return {
      sectionRect: rect(section),
      sectionLast: body.lastElementChild === section,
      groupOrder: groups.map((g) => g.dataset.group),
      helpBefore: Boolean(help && section && help.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING),
      title: document.getElementById('set-g-errorlog')?.textContent.trim(),
      empty: document.getElementById('error-log-empty')?.textContent.trim(),
      emptyHidden: document.getElementById('error-log-empty').hidden,
      listHidden: document.getElementById('error-log-list').hidden,
      copyText: copy.textContent.trim(),
      clearText: clear.textContent.trim(),
      confirmText: document.getElementById('error-log-confirm-text')?.textContent.trim(),
      note: document.querySelector('.errorlog-note')?.textContent.trim(),
      confirmHidden: confirm.hidden,
      actionsHidden: document.getElementById('error-log-actions').hidden,
      copyRect: rect(copy),
      clearRect: rect(clear),
      confirmButtons,
      rows,
      raw,
      parsed,
      viewportW: window.innerWidth,
      docScrollW: document.documentElement.scrollWidth,
      htmlTextSize: document.documentElement.dataset.textSize,
      appCalm: document.getElementById('app').dataset.calm,
      appStillBg: document.getElementById('app').dataset.stillBg,
      reducedMedia: matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
  });
}

async function seedError(page, message, screenName) {
  await page.evaluate(
    ({ message }) => {
      window.dispatchEvent(new ErrorEvent('error', { message, error: new Error(message) }));
    },
    { message },
  );
}

async function main() {
  const chromium = await loadPlaywright();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    env: libEnv(),
  });

  // A. Full behaviour at 343 px EN: placement, run error, 25 -> 20, copy, clear, storage full.
  {
    const { context, page, pageErrors, requests } = await openApp(browser, { width: 343, height: 760, lang: 'en' });
    await openSettings(page);
    let info = await inspectErrorLog(page);
    eq(info.sectionLast, true, 'Error log is the last Settings section');
    eq(info.helpBefore, true, 'Error log is below Help');
    deepEq(
      info.groupOrder,
      ['display', 'appearance', 'language', 'sound', 'controls', 'calm', 'names', 'backup', 'legal', 'about', 'danger', 'errorlog'],
      'Existing Settings section order stays intact',
    );
    eq(info.title, STRINGS.en.title, 'EN section title');
    eq(info.empty, STRINGS.en.empty, 'EN empty text');
    eq(info.emptyHidden, false, 'Fresh log shows empty text');
    eq(info.listHidden, true, 'Fresh log hides list');
    eq(info.copyText, STRINGS.en.copy, 'EN Copy');
    eq(info.clearText, STRINGS.en.clear, 'EN Clear');
    eq(info.confirmText, STRINGS.en.confirm, 'EN confirm question');
    eq(info.note, STRINGS.en.note, 'EN note');
    eq(info.raw, null, 'No nd.err.log key before any error');

    // Error during a run: play continues, no pause card, no screen change; log records playing screen.
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', null, { timeout: 4_000 });
    await page.evaluate(() => {
      window.__neonDodge.debugSetUsername('Alice');
      window.__neonDodge.debugStartLevel(1);
    });
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 8_000 });
    await page.evaluate(() => window.__neonDodge.debugGod());
    await page.waitForTimeout(200);
    const beforeErr = await page.evaluate(() => ({
      screen: window.__neonDodge.debugState().screen,
      time: window.__neonDodge.debugState().time,
      mode: window.__neonDodge.debugState().mode,
      pauseShown: document.getElementById('screen-pause')?.classList.contains('show'),
    }));
    await page.evaluate(() => {
      window.dispatchEvent(
        new ErrorEvent('error', {
          message: 'raw',
          error: new Error('Player Alice hit room code K9Q2 {"sparks":999}'),
        }),
      );
    });
    await page.waitForTimeout(350);
    const afterErr = await page.evaluate(() => ({
      screen: window.__neonDodge.debugState().screen,
      time: window.__neonDodge.debugState().time,
      mode: window.__neonDodge.debugState().mode,
      pauseShown: document.getElementById('screen-pause')?.classList.contains('show'),
      appState: document.getElementById('app').dataset.state,
      log: JSON.parse(localStorage.getItem('nd.err.log') || '[]'),
    }));
    eq(afterErr.screen, 'playing', 'Run continues after an error event');
    eq(afterErr.mode, beforeErr.mode, 'Engine mode stays playing');
    eq(afterErr.pauseShown, false, 'No pause card opens');
    eq(afterErr.appState, 'playing', 'App state stays playing');
    ok(afterErr.time >= beforeErr.time, 'Run time is not reset');
    eq(afterErr.log.length, 1, 'One error stored during the run');
    eq(afterErr.log[0].screen, 'playing', 'Stored screen name is playing');
    ok(!afterErr.log[0].msg.includes('Alice'), 'Player name is not stored');
    ok(!afterErr.log[0].msg.includes('K9Q2'), 'Room code is not stored');
    ok(!afterErr.log[0].msg.includes('sparks'), 'Save contents are not stored');
    ok(afterErr.log[0].msg.length <= 120, 'Stored message max 120 chars');

    // Pause -> Settings to see the run error and test the rest.
    await page.locator('#btn-pause').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', null, { timeout: 4_000 });
    await page.locator('#btn-settings-pause').click();
    await page.waitForFunction(
      () => window.__neonDodge.debugState().screen === 'settings' && document.getElementById('screen-settings')?.classList.contains('show'),
      null,
      { timeout: 5_000 },
    );
    await page.waitForTimeout(250);
    info = await inspectErrorLog(page, {});
    eq(info.rows.length, 1, 'Settings shows the run error');
    eq(info.emptyHidden, true, 'Empty text hidden with one error');
    eq(info.listHidden, false, 'List shown with one error');

    // Clear first so the 25-error check starts empty.
    await page.locator('#btn-error-log-clear').click();
    eq((await inspectErrorLog(page, {})).confirmHidden, false, 'Clear opens confirm');
    await page.locator('#btn-error-log-clear-confirm').click();
    eq((await inspectErrorLog(page, {})).raw, '[]', 'Clear writes an empty array');

    // Raise 25 errors: only the last 20 stay, oldest dropped, zero network calls.
    requests.length = 0;
    await page.evaluate(() => {
      for (let i = 0; i < 25; i++) {
        window.dispatchEvent(new ErrorEvent('error', { message: `bulk-${i}`, error: new Error(`bulk-${i}`) }));
      }
    });
    await page.waitForTimeout(300);
    eq(requests.length, 0, 'Raising 25 errors makes zero network calls');
    info = await inspectErrorLog(page, {});
    eq(info.parsed.length, 20, '25 errors keep 20 entries');
    eq(info.parsed[0].msg, 'bulk-5', 'Oldest five errors are dropped');
    eq(info.parsed[19].msg, 'bulk-24', 'Newest error stays last');
    eq(info.rows.length, 20, 'List shows 20 rows');
    for (const row of info.parsed) {
      deepEq(Object.keys(row).sort(), ['msg', 'screen', 't'], 'Stored entry shape is t/screen/msg only');
      ok(typeof row.t === 'number' && row.t > 0, 'Entry time is a number');
      eq(row.screen, 'settings', 'Entry stores the current screen name');
      ok(row.msg.length <= 120, 'Entry msg max 120');
    }
    ok(info.copyRect.height >= 48 && info.clearRect.height >= 48, 'Copy/Clear buttons at least 48 px high');
    ok(info.copyRect.width >= 48 && info.clearRect.width >= 48, 'Copy/Clear buttons at least 48 px wide');
    ok(Math.abs(info.copyRect.top - info.clearRect.top) <= 1, 'Copy and Clear are on one row');
    ok(info.copyRect.left + info.copyRect.width <= info.clearRect.left + 1, 'Copy and Clear do not overlap');
    ok(info.docScrollW <= info.viewportW + 1, 'Phone 343 px has no horizontal overflow');
    for (const row of info.rows) {
      ok(row.height >= 48, `Row is at least 48 px high (got ${row.height})`);
      ok(row.width <= info.viewportW, 'Row fits the 343 px viewport');
    }

    // Copy: plain text lines, no network.
    await page.evaluate(() => {
      window.__copiedText = null;
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.__copiedText = text;
            },
            readText: async () => window.__copiedText || '',
          },
        });
      } catch {}
    });
    requests.length = 0;
    await page.locator('#btn-error-log-copy').click();
    await page.waitForFunction(() => typeof window.__copiedText === 'string', null, { timeout: 4_000 });
    await page.waitForTimeout(200);
    eq(requests.length, 0, 'Copy makes zero network calls');
    const copied = await page.evaluate(() => window.__copiedText);
    const lines = copied.split('\n');
    eq(lines.length, 20, 'Copy has one line per stored error');
    deepEq(
      lines.map((line) => line.split(' | ').length),
      Array.from({ length: 20 }, () => 3),
      'Every copy line is time | screen | message',
    );
    eq(lines[0].split(' | ')[1], 'settings', 'Copy line screen');
    eq(lines[0].split(' | ')[2], 'bulk-5', 'Copy first line message');
    eq(lines[19].split(' | ')[2], 'bulk-24', 'Copy last line message');
    ok(!Number.isNaN(Date.parse(lines[0].split(' | ')[0])), 'Copy time is a readable date string');

    // Clear asks first: cancel keeps 20; confirm empties.
    const storageBefore = await page.evaluate(() => localStorage.getItem('nd.err.log'));
    await page.locator('#btn-error-log-clear').click();
    info = await inspectErrorLog(page, {});
    eq(info.confirmHidden, false, 'Clear shows confirm');
    eq(info.actionsHidden, true, 'Main Copy/Clear row hidden while confirming');
    eq(info.parsed.length, 20, 'Clear first tap keeps all entries');
    eq(await page.evaluate(() => localStorage.getItem('nd.err.log')), storageBefore, 'Clear first tap writes nothing');
    ok(info.confirmButtons.every((b) => b.height >= 48 && b.width >= 48), 'Confirm buttons at least 48 px');
    ok(info.confirmButtons.every((b) => Math.abs(b.top - info.confirmButtons[0].top) <= 1), 'Confirm buttons on one row');
    await page.locator('#btn-error-log-clear-cancel').click();
    info = await inspectErrorLog(page, {});
    eq(info.confirmHidden, true, 'Cancel closes confirm');
    eq(info.actionsHidden, false, 'Cancel restores main actions');
    eq(info.parsed.length, 20, 'Cancel keeps entries');
    await page.locator('#btn-error-log-clear').click();
    await page.locator('#btn-error-log-clear-confirm').click();
    info = await inspectErrorLog(page, {});
    eq(info.raw, '[]', 'Confirm clears to []');
    eq(info.rows.length, 0, 'List is empty after confirm');
    eq(info.emptyHidden, false, 'Empty text returns after clear');
    eq(info.listHidden, true, 'List hides after clear');
    eq(info.confirmHidden, true, 'Confirm closes after clear');
    eq(info.actionsHidden, false, 'Actions return after clear');

    // Storage full: write fails quietly, old log remains, and a new error does not break the page.
    await seedError(page, 'kept-before-full');
    await page.waitForTimeout(120);
    const beforeFull = await page.evaluate(() => localStorage.getItem('nd.err.log'));
    await page.evaluate(() => {
      window.__errSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'nd.err.log') throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        return window.__errSet.call(this, key, value);
      };
    });
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'full-fail', error: new Error('full-fail') }));
    });
    await page.waitForTimeout(120);
    eq(await page.evaluate(() => localStorage.getItem('nd.err.log')), beforeFull, 'Storage full skips the write');
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'settings', 'Storage full does not crash or change screen');
    await page.evaluate(() => {
      Storage.prototype.setItem = window.__errSet;
    });
    await page.waitForTimeout(120);

    deepEq(pageErrors, [], 'No page errors in full behaviour flow');
    await context.close();
  }

  // B. Layout/copy/clear across 343 & 1024 px, EN + zh, Large text, Calm Play and Reduce Motion.
  const layoutConfigs = [
    { name: '343-en-large', width: 343, height: 760, lang: 'en', textSize: 'l', calm: false, reducedMotion: null },
    { name: '1024-en-calm', width: 1024, height: 900, lang: 'en', textSize: 'l', calm: true, reducedMotion: null },
    { name: '343-zh-large-rm', width: 343, height: 760, lang: 'zh', textSize: 'l', calm: false, reducedMotion: 'reduce' },
    { name: '1024-zh', width: 1024, height: 900, lang: 'zh', textSize: 'm', calm: false, reducedMotion: null },
  ];
  for (const cfg of layoutConfigs) {
    const strings = STRINGS[cfg.lang];
    const patch = {
      ...(cfg.textSize === 'l' ? { textSize: 'l', textSizeAt: NOW } : {}),
      ...(cfg.calm
        ? {
            calmPlay: true,
            calmPlayAt: NOW,
            calmSofter: true,
            calmNoBg: true,
            calmSteady: true,
            softerFx: true,
            stillBg: true,
            steadyField: true,
          }
        : {}),
    };
    const { context, page, pageErrors, requests } = await openApp(browser, {
      width: cfg.width,
      height: cfg.height,
      lang: cfg.lang,
      textSize: cfg.textSize,
      savePatch: patch,
      reducedMotion: cfg.reducedMotion,
    });
    await openSettings(page);
    // Two errors so row layout, confirm row and copy text are visible in this configuration.
    requests.length = 0;
    await seedError(page, 'layout error one');
    await seedError(page, 'layout error two');
    await page.waitForTimeout(180);
    eq(requests.length, 0, `${cfg.name}: errors send no network requests`);
    let info = await inspectErrorLog(page, cfg);
    eq(info.sectionLast, true, `${cfg.name}: Error log is last`);
    eq(info.helpBefore, true, `${cfg.name}: Error log is below Help`);
    eq(info.title, strings.title, `${cfg.name}: section title`);
    eq(info.copyText, strings.copy, `${cfg.name}: Copy label`);
    eq(info.clearText, strings.clear, `${cfg.name}: Clear label`);
    eq(info.confirmText, strings.confirm, `${cfg.name}: confirm label`);
    eq(info.note, strings.note, `${cfg.name}: note label`);
    eq(info.parsed.length, 2, `${cfg.name}: two errors stored`);
    eq(info.rows.length, 2, `${cfg.name}: two rows shown`);
    if (cfg.textSize === 'l') eq(info.htmlTextSize, 'l', `${cfg.name}: Large text applies`);
    if (cfg.calm) {
      eq(info.appCalm, 'true', `${cfg.name}: Calm Play flag on`);
      eq(info.appStillBg, 'true', `${cfg.name}: Calm Play still background`);
    }
    if (cfg.reducedMotion === 'reduce') {
      eq(info.reducedMedia, true, `${cfg.name}: Reduce Motion media applies`);
    }
    for (const row of info.rows) {
      ok(row.height >= 48, `${cfg.name}: row height >= 48 px (got ${row.height})`);
      ok(row.width <= cfg.width, `${cfg.name}: row fits viewport`);
      eq(row.transition, '0s', `${cfg.name}: no row fade transition`);
      eq(row.animation, 'none', `${cfg.name}: no row animation`);
    }
    ok(info.copyRect.height >= 48 && info.clearRect.height >= 48, `${cfg.name}: Copy/Clear height >= 48 px`);
    ok(info.copyRect.width >= 48 && info.clearRect.width >= 48, `${cfg.name}: Copy/Clear width >= 48 px`);
    ok(Math.abs(info.copyRect.top - info.clearRect.top) <= 1, `${cfg.name}: Copy and Clear on one row`);
    ok(info.copyRect.left + info.copyRect.width <= info.clearRect.left + 1, `${cfg.name}: buttons do not overlap`);
    ok(info.docScrollW <= info.viewportW + 1, `${cfg.name}: no horizontal page overflow`);
    ok(info.sectionRect.width <= Math.min(info.viewportW, cfg.width) + 1, `${cfg.name}: section fits viewport`);
    if (cfg.width === 1024) {
      ok(info.copyRect.width >= 90, `${cfg.name}: buttons use available iPad width`);
    }

    // Confirm row fits one line too.
    await page.locator('#btn-error-log-clear').click();
    info = await inspectErrorLog(page, cfg);
    eq(info.confirmHidden, false, `${cfg.name}: confirm visible`);
    ok(info.confirmButtons.length === 2, `${cfg.name}: two confirm buttons`);
    for (const b of info.confirmButtons) {
      ok(b.height >= 48 && b.width >= 48, `${cfg.name}: confirm button >= 48 px`);
      eq(b.transition, '0s', `${cfg.name}: confirm button no transition`);
      eq(b.animation, 'none', `${cfg.name}: confirm button no animation`);
    }
    ok(Math.abs(info.confirmButtons[0].top - info.confirmButtons[1].top) <= 1, `${cfg.name}: confirm buttons one row`);
    await page.locator('#btn-error-log-clear-cancel').click();

    // Copy in this language/viewport.
    await page.evaluate(() => {
      window.__copiedText = null;
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async (text) => { window.__copiedText = text; } },
        });
      } catch {}
    });
    requests.length = 0;
    await page.locator('#btn-error-log-copy').click();
    await page.waitForFunction(() => typeof window.__copiedText === 'string', null, { timeout: 4_000 });
    await page.waitForTimeout(150);
    eq(requests.length, 0, `${cfg.name}: Copy sends no network`);
    const copied = await page.evaluate(() => window.__copiedText);
    const lines = copied.split('\n');
    eq(lines.length, 2, `${cfg.name}: Copy has 2 lines`);
    eq(lines[0].split(' | ')[2], 'layout error one', `${cfg.name}: Copy message text`);
    ok(lines.every((line) => line.split(' | ').length === 3), `${cfg.name}: copy format time | screen | message`);
    deepEq(pageErrors, [], `${cfg.name}: no page errors`);
    await context.close();
  }

  await browser.close();
  console.log(`local-error-log browser check OK (${checks} checks)`);
}

try {
  await main();
} finally {
  server.kill('SIGTERM');
}
