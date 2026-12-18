#!/usr/bin/env node
/**
 * Browser check for Pass F item 6 RECENT ROOM CODES at 343 px and 1024 px, EN + zh.
 * Run from the repo root: node tests/browser/recent-rooms.mjs
 * Starts a local Vite dev server (?debug) and mocks room API calls.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-recent-rooms.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-recent-rooms');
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

const PORT = Number(process.env.RECENT_PORT || 3216);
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
const SEED = {
  v: 1,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

const VALID_CODES = ['ABCD', 'EFGH', 'JKMN', 'PQRS', 'TUVW', 'XY23'];

function initScript(cfg) {
  const save = { ...SEED, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__recent_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.rooms ? `localStorage.setItem('nd.rec.rooms', ${JSON.stringify(JSON.stringify(cfg.rooms))});` : "localStorage.removeItem('nd.rec.rooms');"}
      localStorage.setItem('nd.newsSeen', 'passD-1');
      sessionStorage.setItem('__recent_seeded', '1');
    }
    window.__copied = null;
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text) => { window.__copied = String(text); } },
      });
    } catch (e) {}
  } catch (e) {} })();`;
}

function makeRoom(role, code) {
  const now = Date.now();
  const owner = { name: 'ALICE', host: true, you: role === 'owner', side: 'a' };
  const guest = role === 'guest' ? { name: 'BOB', host: false, you: true, side: 'b', bot: false } : null;
  return {
    code,
    status: 'open',
    seed: 1234,
    roundNo: 1,
    seatToken: null,
    owner,
    guest,
    hostName: 'ALICE',
    guestName: guest ? 'BOB' : null,
    opponent: guest ? { kind: 'player', side: 'b', name: 'BOB', bot: false } : null,
    you: {
      side: role === 'owner' ? 'a' : 'b',
      isOwner: role === 'owner',
      isGuest: role === 'guest',
      name: role === 'owner' ? 'ALICE' : 'BOB',
    },
    bot: false,
    botTier: 'none',
    botInfo: { available: true, ready: false, joined: true, afterMs: 0, waitMs: 0 },
    waitingMs: 0,
    waitingSince: now - 1000,
    createdAt: now - 5000,
    updatedAt: now,
    expiresAt: now + 1_800_000,
    startAt: null,
    matchId: null,
    match: null,
    powerUps: null,
    powerupTimes: null,
    serverNow: now,
  };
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
  const state = {
    createFail: Boolean(cfg.createFail),
    createCode: cfg.createCode || 'WXYZ',
    joinFailCodes: new Set(cfg.joinFailCodes || []),
    roomCalls: [],
    lastRole: 'guest',
    lastCode: 'ABCD',
  };
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ serverTime: Date.now(), ...body }) });
    if (u.pathname.startsWith('/api/rooms/')) state.roomCalls.push({ path: u.pathname, method: req.method() });
    let body = {};
    try {
      body = JSON.parse(req.postData() || '{}');
    } catch {}
    if (u.pathname === '/api/rooms/create' && req.method() === 'POST') {
      if (state.createFail) return json(200, { ok: false, error: 'network' });
      state.lastRole = 'owner';
      state.lastCode = state.createCode;
      return json(200, { ok: true, room: makeRoom('owner', state.createCode) });
    }
    if (u.pathname === '/api/rooms/join' && req.method() === 'POST') {
      const code = String(body.code || '');
      if (state.joinFailCodes.has(code)) return json(200, { ok: false, error: 'not_found' });
      state.lastRole = 'guest';
      state.lastCode = code;
      return json(200, { ok: true, room: makeRoom('guest', code) });
    }
    if (u.pathname === '/api/rooms/poll') {
      const code = u.searchParams.get('code') || state.lastCode;
      return json(200, { ok: true, room: makeRoom(state.lastRole, code) });
    }
    if (u.pathname === '/api/rooms/leave' && req.method() === 'POST') {
      return json(200, { ok: true, room: null, left: true, closed: true });
    }
    if (u.pathname === '/api/rooms/bot' || u.pathname === '/api/rooms/tier' || u.pathname === '/api/rooms/start') {
      return json(200, { ok: true, room: makeRoom(state.lastRole, state.lastCode) });
    }
    return json(404, { ok: false, error: 'not_found' });
  });
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors, state };
}

async function openDuel(page) {
  await page.locator('#btn-duel').click();
  await page.waitForFunction(
    () =>
      !!window.__neonDodge &&
      window.__neonDodge.debugState().screen === 'duel-lobby' &&
      !document.getElementById('duel-lobby').hidden &&
      !document.getElementById('duel-lobby-start').hidden,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(350);
}

async function backToStart(page) {
  await page.waitForFunction(() => !document.getElementById('duel-lobby-waiting').hidden, { timeout: 10_000 });
  await page.locator('#btn-duel-lobby-leave').click();
  await page.waitForFunction(
    () =>
      !document.getElementById('duel-lobby-start').hidden &&
      document.getElementById('duel-lobby-waiting').hidden &&
      window.__neonDodge.debugState().screen === 'duel-lobby',
    { timeout: 10_000 },
  );
  await page.waitForTimeout(120);
}

async function typeCode(page, code) {
  await page.locator('#duel-lobby-code-input').evaluate((el, value) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, code);
}

async function waitStoredRooms(page, expected) {
  for (let i = 0; i < 80; i++) {
    const raw = await page.evaluate(() => localStorage.getItem('nd.rec.rooms'));
    let got = null;
    try {
      got = raw === null ? null : JSON.parse(raw);
    } catch {}
    if (expected === null ? raw === null : JSON.stringify(got) === JSON.stringify(expected)) return got;
    await page.waitForTimeout(75);
  }
  const raw = await page.evaluate(() => localStorage.getItem('nd.rec.rooms'));
  throw new Error(`stored rooms timeout: expected ${JSON.stringify(expected)}, got ${raw}`);
}

async function inspect(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const box = document.getElementById('duel-recent-rooms');
    const title = document.getElementById('duel-recent-title');
    const list = document.getElementById('duel-recent-list');
    const rows = Array.from(document.querySelectorAll('#duel-recent-list .duel-recent__row'));
    const dbg = window.__neonDodge.debugState();
    const codeInput = document.getElementById('duel-lobby-code-input');
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      hidden: box.hidden,
      box: rect(box),
      title: { text: title.textContent.trim(), rect: rect(title) },
      listRect: rect(list),
      codeBoxes: rect(document.getElementById('duel-code-boxes')),
      joinBtn: rect(document.getElementById('btn-duel-join')),
      tier: rect(document.getElementById('duel-lobby-tier')),
      legend: rect(document.getElementById('duel-lobby-legend')),
      contentAnim: getComputedStyle(document.querySelector('.duel-lobby__content')).animationName,
      rows: rows.map((r) => {
        const join = r.querySelector('.duel-recent__join');
        const copy = r.querySelector('.duel-recent__copy');
        return {
          code: join ? join.textContent.trim() : '',
          rowRect: rect(r),
          joinRect: rect(join),
          copyRect: rect(copy),
          copyLabel: copy ? copy.getAttribute('aria-label') : '',
          hasSvg: Boolean(copy && copy.querySelector('svg')),
          joinTransition: getComputedStyle(join).transitionDuration,
          copyTransition: getComputedStyle(copy).transitionDuration,
        };
      }),
      debug: {
        code: dbg.lobby.ui.code,
        boxes: dbg.lobby.ui.boxes,
        recentVisible: dbg.lobby.ui.recentVisible,
        recentRooms: dbg.lobby.ui.recentRooms,
      },
      inputValue: codeInput.value,
      copiedText: document.getElementById('duel-recent-copied').textContent,
      copiedHidden: document.getElementById('duel-recent-copied').hidden,
      key: localStorage.getItem('nd.rec.rooms'),
      clipboard: window.__copied,
      startVisible: !document.getElementById('duel-lobby-start').hidden,
      waitingVisible: !document.getElementById('duel-lobby-waiting').hidden,
      errorText: document.getElementById('duel-lobby-error').textContent,
    };
  });
}

async function reloadMenu(page) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
}

const TEXT = {
  en: { title: 'Recent rooms', copied: 'Code copied', copyLabel: 'Copy code' },
  zh: { title: '最近房间', copied: '已复制房间码', copyLabel: '复制房间码' },
};

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ];

  // Layout + labels + row order + copy icon at 343/1024, EN/zh.
  const SEEDED = ['JKMN', 'EFGH', 'ABCD', 'PQRS', 'TUVW'];
  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const tx = TEXT[lang];
      const { context, page, errors, state } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        rooms: SEEDED,
      });
      try {
        await openDuel(page);
        let s = await inspect(page);
        eq(state.roomCalls.length, 0, `${scope}: recent list is local only (no room API calls)`);
        eq(s.hidden, false, `${scope}: recent block visible with saved rooms`);
        eq(s.title.text, tx.title, `${scope}: header text`);
        deepEq(s.rows.map((r) => r.code), SEEDED, `${scope}: newest first, no duplicates`);
        eq(s.rows.length, 5, `${scope}: max 5 rows`);
        ok(s.docSW <= s.vw, `${scope}: no horizontal overflow (${s.docSW} <= ${s.vw})`);
        near(s.title.rect.height, 48, 0.6, `${scope}: header 48 px high`);
        ok(s.box.top >= s.codeBoxes.bottom - 0.5, `${scope}: block below room code field (${s.box.top} vs ${s.codeBoxes.bottom})`);
        ok(s.box.bottom <= s.joinBtn.top + 0.5, `${scope}: block above join/match action (${s.box.bottom} vs ${s.joinBtn.top})`);
        ok(s.box.bottom <= s.legend.top + 0.5, `${scope}: block above match options (${s.box.bottom} vs ${s.legend.top})`);
        for (const row of s.rows) {
          near(row.rowRect.height, 48, 0.6, `${scope}: row 48 px high`);
          near(row.rowRect.width, s.listRect.width, 0.8, `${scope}: row fills block width`);
          near(row.joinRect.height, 48, 0.6, `${scope}: join target 48 px high`);
          near(row.copyRect.width, 48, 0.6, `${scope}: copy button 48 px wide`);
          near(row.copyRect.height, 48, 0.6, `${scope}: copy button 48 px high`);
          near(row.copyRect.left - row.joinRect.right, 8, 0.6, `${scope}: 8 px gap before copy button`);
          near(row.copyRect.right, row.rowRect.right, 0.8, `${scope}: copy button on the right`);
          ok(row.rowRect.left >= 0 && row.rowRect.right <= s.vw + 0.5, `${scope}: row inside viewport`);
          ok(row.hasSvg, `${scope}: copy button has an icon`);
          eq(row.copyLabel, tx.copyLabel, `${scope}: copy button label`);
        }
        eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
        console.log(`  PASS ${scope} layout`);
      } finally {
        await context.close();
      }
    }
  }

  // Empty list hides the block at both sizes and languages.
  for (const [name, width, height, lang] of [
    ['343-en', 343, 760, 'en'],
    ['1024-zh', 1024, 768, 'zh'],
  ]) {
    const { context, page, errors, state } = await openApp(browser, { width, height, lang });
    try {
      await openDuel(page);
      const s = await inspect(page);
      eq(s.hidden, true, `empty-${name}: block hidden when no recent rooms`);
      eq(s.rows.length, 0, `empty-${name}: no rows`);
      eq(s.key, null, `empty-${name}: no storage key`);
      eq(state.roomCalls.length, 0, `empty-${name}: no room API calls on open`);
      eq(errors.length, 0, `empty-${name}: no errors (${errors.join('; ')})`);
      console.log(`  PASS empty-${name}`);
    } finally {
      await context.close();
    }
  }

  // Full behaviour at 343 en: failed create, create save, bad code reject, 6 joins keep 5,
  // list join fills the field, repeat moves to top, copy icon, reload persistence.
  {
    const { context, page, errors, state } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      createFail: true,
    });
    try {
      await openDuel(page);
      let s = await inspect(page);
      eq(s.hidden, true, 'behaviour: empty list hides block');
      // Failed create saves nothing.
      await page.locator('#btn-duel-create').click();
      await page.waitForFunction(() => document.getElementById('duel-lobby-error').textContent.trim().length > 0, {
        timeout: 8_000,
      });
      await page.waitForFunction(() => !document.getElementById('btn-duel-create').disabled, { timeout: 8_000 });
      s = await inspect(page);
      eq(s.key, null, 'behaviour: failed create does not save a code');
      eq(s.hidden, true, 'behaviour: failed create keeps block hidden');

      // Successful create saves the returned real code.
      state.createFail = false;
      state.createCode = 'WXYZ';
      await page.locator('#btn-duel-create').click();
      await waitStoredRooms(page, ['WXYZ']);
      await backToStart(page);
      s = await inspect(page);
      eq(s.hidden, false, 'behaviour: block shows after first saved code');
      deepEq(s.rows.map((r) => r.code), ['WXYZ'], 'behaviour: created code saved');
      eq(s.title.text, 'Recent rooms', 'behaviour: header text');

      // Wrong characters are rejected and disabled; nothing is saved.
      await typeCode(page, 'AB0D');
      s = await inspect(page);
      eq(s.inputValue, 'ABD', 'behaviour: invalid character dropped by input');
      eq(s.debug.code, 'ABD', 'behaviour: bad code is not join-ready');
      eq(await page.evaluate(() => document.getElementById('btn-duel-join').disabled), true, 'behaviour: invalid join disabled');
      await waitStoredRooms(page, ['WXYZ']);
      // Enter on a bad code shows the short-code error and saves nothing.
      await page.locator('#duel-lobby-code-input').press('Enter');
      await page.waitForTimeout(100);
      s = await inspect(page);
      ok(s.errorText.length > 0, 'behaviour: bad code shows error');
      eq(s.key, JSON.stringify(['WXYZ']), 'behaviour: bad code is not saved');

      // Valid-looking code that the server rejects is not saved.
      state.joinFailCodes.add('ZZZZ');
      await typeCode(page, 'ZZZZ');
      await page.waitForFunction(() => !document.getElementById('btn-duel-join').disabled, { timeout: 4_000 });
      await page.locator('#btn-duel-join').click();
      await page.waitForFunction(() => document.getElementById('duel-lobby-error').textContent.includes('No room'), {
        timeout: 8_000,
      });
      eq(await page.evaluate(() => localStorage.getItem('nd.rec.rooms')), JSON.stringify(['WXYZ']), 'behaviour: failed join is not saved');

      // 6 successful joins keep only 5; newest first.
      for (const code of VALID_CODES) {
        await typeCode(page, code);
        await page.waitForFunction(() => !document.getElementById('btn-duel-join').disabled, { timeout: 4_000 });
        await page.locator('#btn-duel-join').click();
        await page.waitForFunction(
          (c) => {
            const raw = localStorage.getItem('nd.rec.rooms');
            if (!raw) return false;
            try {
              return JSON.parse(raw)[0] === c;
            } catch {
              return false;
            }
          },
          code,
          { timeout: 8_000 },
        );
        await backToStart(page);
      }
      const expectedFive = ['XY23', 'TUVW', 'PQRS', 'JKMN', 'EFGH'];
      await waitStoredRooms(page, expectedFive);
      s = await inspect(page);
      deepEq(s.rows.map((r) => r.code), expectedFive, 'behaviour: 6 joins keep only 5, newest first');
      eq(s.rows.length, 5, 'behaviour: list shows max 5');
      ok(!s.rows.some((r) => r.code === 'ABCD'), 'behaviour: oldest code dropped');
      eq(s.key, JSON.stringify(expectedFive), 'behaviour: storage keeps max 5');

      // Tap a recent row: fills the code field, joins, and moves the code to the top.
      eq(s.inputValue, '', 'behaviour: code field empty before list tap');
      const tapCode = 'JKMN';
      await page.locator(`#duel-recent-list button[data-recent-join="${tapCode}"]`).click();
      await page.waitForFunction(
        (c) => {
          const d = window.__neonDodge.debugState();
          return d.lobby.room?.code === c || d.lobby.ui.code === c;
        },
        tapCode,
        { timeout: 8_000 },
      );
      s = await inspect(page);
      eq(s.inputValue, tapCode, 'behaviour: tapping a recent row fills the code field');
      eq(s.debug.code, tapCode, 'behaviour: list tap uses the code');
      deepEq(s.debug.boxes, ['J', 'K', 'M', 'N'], 'behaviour: code boxes show the tapped code');
      await waitStoredRooms(page, ['JKMN', 'XY23', 'TUVW', 'PQRS', 'EFGH']);
      await backToStart(page);
      s = await inspect(page);
      deepEq(s.rows.map((r) => r.code), ['JKMN', 'XY23', 'TUVW', 'PQRS', 'EFGH'], 'behaviour: repeat code moves to top, no duplicate');
      eq(s.inputValue, '', 'behaviour: code field resets at start');

      // Copy icon copies the code and does not join or fill the field.
      const callsBeforeCopy = state.roomCalls.length;
      await page.locator('#duel-recent-list button[data-recent-copy="JKMN"]').click();
      await page.waitForFunction(() => window.__copied === 'JKMN', null, { timeout: 4_000 });
      s = await inspect(page);
      eq(s.clipboard, 'JKMN', 'behaviour: copy icon copies the row code');
      eq(s.copiedText, 'Code copied', 'behaviour: EN copied status');
      eq(s.copiedHidden, false, 'behaviour: copied status visible');
      eq(s.inputValue, '', 'behaviour: copy does not fill the code field');
      eq(state.roomCalls.length, callsBeforeCopy, 'behaviour: copy does not call the room API');
      eq(errors.length, 0, `behaviour: no page/console errors (${errors.join('; ')})`);

      // Values survive reload; block still shows newest first.
      await reloadMenu(page);
      await openDuel(page);
      s = await inspect(page);
      deepEq(s.rows.map((r) => r.code), ['JKMN', 'XY23', 'TUVW', 'PQRS', 'EFGH'], 'behaviour: list survives reload');
      eq(s.hidden, false, 'behaviour: block visible after reload');
      eq(s.key, JSON.stringify(['JKMN', 'XY23', 'TUVW', 'PQRS', 'EFGH']), 'behaviour: storage survives reload');
      console.log('  PASS behaviour 343-en (create/join/save/reject/6 joins/tap/copy/reload)');
    } finally {
      await context.close();
    }
  }

  // Tampered storage: invalid entries and duplicates are filtered; real codes capped at 5.
  {
    const raw = ['ABCD', 'BAD', 'AB0D', 'ABCD', 'EFGH', 'JKMN', 'PQRS', 'TUVW', 'XY23'];
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'en' });
    try {
      await page.evaluate((r) => localStorage.setItem('nd.rec.rooms', JSON.stringify(r)), raw);
      await reloadMenu(page);
      await openDuel(page);
      const s = await inspect(page);
      deepEq(s.rows.map((r) => r.code), ['ABCD', 'EFGH', 'JKMN', 'PQRS', 'TUVW'], 'tampered storage: invalid and duplicate codes hidden, max 5');
      eq(errors.length, 0, `tampered storage: no errors (${errors.join('; ')})`);
      console.log('  PASS tampered storage filtering');
    } finally {
      await context.close();
    }
  }

  // zh copy status.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'zh', rooms: ['JKMN', 'EFGH'] });
    try {
      await openDuel(page);
      let s = await inspect(page);
      eq(s.title.text, '最近房间', 'zh: header text');
      await page.locator('#duel-recent-list button[data-recent-copy="JKMN"]').click();
      await page.waitForFunction(() => window.__copied === 'JKMN', null, { timeout: 4_000 });
      s = await inspect(page);
      eq(s.copiedText, '已复制房间码', 'zh: copied status exact');
      eq(s.clipboard, 'JKMN', 'zh: copy code exact');
      eq(errors.length, 0, `zh: no errors (${errors.join('; ')})`);
      console.log('  PASS zh copy status');
    } finally {
      await context.close();
    }
  }

  // Calm Play + Reduce Motion stay intact and the recent list still works.
  for (const combo of [
    { name: 'calm-rm-343-en', width: 343, height: 760, lang: 'en' },
    { name: 'calm-rm-1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const { context, page, errors } = await openApp(browser, {
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
      rooms: ['JKMN', 'EFGH', 'ABCD'],
      savePatch: { calmPlay: true, calmSteady: true, reduceMotion: true },
      reducedMotion: 'reduce',
    });
    try {
      await openDuel(page);
      let s = await inspect(page);
      eq(s.appCalm, 'true', `${combo.name}: Calm Play on`);
      eq(s.appReduce, 'true', `${combo.name}: Reduce Motion on`);
      eq(s.hidden, false, `${combo.name}: recent block visible`);
      eq(s.rows.length, 3, `${combo.name}: rows shown`);
      ok(s.docSW <= s.vw, `${combo.name}: no overflow (${s.docSW} <= ${s.vw})`);
      eq(s.contentAnim, 'none', `${combo.name}: no enter animation in Reduce Motion`);
      for (const row of s.rows) {
        eq(row.joinTransition, '0s', `${combo.name}: join row static`);
        eq(row.copyTransition, '0s', `${combo.name}: copy button static`);
        near(row.copyRect.width, 48, 0.6, `${combo.name}: copy 48 px`);
        near(row.copyRect.height, 48, 0.6, `${combo.name}: copy 48 px high`);
        near(row.rowRect.height, 48, 0.6, `${combo.name}: row 48 px high`);
      }
      // Join from list works in Calm/RM and still fills the code field.
      await page.locator('#duel-recent-list button[data-recent-join="EFGH"]').click();
      await page.waitForFunction(() => window.__copied !== undefined && window.__neonDodge.debugState().lobby.ui.code === 'EFGH', null, {
        timeout: 8_000,
      });
      await waitStoredRooms(page, ['EFGH', 'JKMN', 'ABCD']);
      s = await inspect(page);
      eq(s.inputValue, 'EFGH', `${combo.name}: list join fills the code field`);
      // Copy still works in Calm/RM.
      await backToStart(page);
      await page.locator('#duel-recent-list button[data-recent-copy="EFGH"]').click();
      await page.waitForFunction(() => window.__copied === 'EFGH', null, { timeout: 4_000 });
      s = await inspect(page);
      eq(s.clipboard, 'EFGH', `${combo.name}: copy works`);
      ok(s.copiedText === TEXT[combo.lang].copied, `${combo.name}: copied text locale (${s.copiedText})`);
      eq(errors.length, 0, `${combo.name}: no errors (${errors.join('; ')})`);
      console.log(`  PASS ${combo.name}`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nRECENT ROOM CODES BROWSER CHECK (343/1024, EN/zh, empty/migration/reject/6 joins/tap/copy/Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
