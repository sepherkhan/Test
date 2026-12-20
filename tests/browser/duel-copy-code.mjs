#!/usr/bin/env node
/**
 * Browser check for Pass G item 2 DUEL COPY CODE at 343 px and 1024 px, EN + zh-Hans.
 * Run from the repo root: node tests/browser/duel-copy-code.mjs
 * Starts a local Vite dev server (?debug) and mocks all /api/** requests.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-duel-copy.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-duel-copy');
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

const PORT = Number(process.env.DUEL_COPY_PORT || 3224);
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
  dailyHub: {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
  },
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
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmNoBg: false,
  calmSteady: false,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

const initScript = (lang, overrides, clipboardMode) => {
  const seed = { ...SEED, ...overrides };
  return `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'CopyQA717');
  const s = ${JSON.stringify(seed)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  window.__clipboardMode = ${JSON.stringify(clipboardMode)};
  window.__copiedText = null;
  const stub = {
    writeText: async (text) => {
      if (window.__clipboardMode === 'deny') throw new DOMException('denied', 'NotAllowedError');
      window.__copiedText = text;
      return undefined;
    },
    readText: async () => window.__copiedText || '',
  };
  try {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => stub });
  } catch (e) {
    try { Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => stub }); } catch (e2) {}
  }
} catch (e) {} })();`;
};

const TEXT = {
  en: { button: 'Copy code', toast: 'Code copied' },
  zh: { button: '复制房间代码', toast: '已复制房间代码' },
};

function makeRoom({ code = 'ABCD', role = 'owner', status = 'open', expiresAt = null } = {}) {
  const now = Date.now();
  const owner = { name: 'ALICE', host: true, you: role === 'owner', side: 'a' };
  const guest = { name: 'BOB', host: false, you: role === 'guest', side: 'b', bot: false };
  return {
    code,
    status,
    seed: 1234,
    roundNo: 1,
    seatToken: null,
    owner,
    guest,
    hostName: 'ALICE',
    guestName: 'BOB',
    opponent: { kind: 'player', side: 'b', name: 'BOB', bot: false },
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
    expiresAt: expiresAt ?? now + 1_800_000,
    startAt: null,
    matchId: null,
    match: null,
    powerUps: null,
    powerupTimes: null,
    serverNow: now,
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

function nearRect(a, b, tol = 0.6) {
  if (!a || !b) return false;
  return ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);
}

async function openApp(browser, { width, height, lang, state, overrides = {}, clipboard = 'ok' }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, overrides, clipboard));
  const json = (route, status, body) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    state.requests.push({ method: req.method(), path: u.pathname });
    if (u.pathname === '/api/rooms/create' && req.method() === 'POST') {
      return json(route, 200, {
        ok: true,
        room: makeRoom({ code: state.roomCode, role: 'owner', expiresAt: state.expiresAt ?? null }),
        serverTime: Date.now(),
      });
    }
    if (u.pathname === '/api/rooms/poll') {
      return json(route, 200, {
        ok: true,
        room: makeRoom({ code: state.roomCode, role: 'owner', expiresAt: state.expiresAt ?? null }),
        serverTime: Date.now(),
      });
    }
    if (u.pathname === '/api/rooms/start' && req.method() === 'POST') {
      state.startCalls++;
      return json(route, 200, {
        ok: true,
        room: makeRoom({ code: state.roomCode, role: 'owner', status: 'racing', expiresAt: state.expiresAt ?? null }),
        serverTime: Date.now(),
      });
    }
    if (u.pathname.startsWith('/api/duel/power/')) {
      return json(route, 404, { ok: false, error: 'not_found', serverTime: Date.now() });
    }
    if (u.pathname.startsWith('/api/')) {
      return json(route, 200, { ok: true, rows: [], total: 0, searching: false, match: null, serverTime: Date.now() });
    }
    return json(route, 404, { ok: false, error: 'not_found', serverTime: Date.now() });
  });
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(String(err)));
  page.setDefaultTimeout(12_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function enterLobby(page) {
  await page.locator('#btn-duel').click();
  await page.waitForFunction(
    () => {
      const lobby = document.getElementById('duel-lobby');
      const start = document.getElementById('duel-lobby-start');
      return lobby && !lobby.hidden && start && !start.hidden;
    },
    { timeout: 8_000 },
  );
}

async function createRoomViaUi(page) {
  await page.locator('#btn-duel-create').click();
  await page.waitForFunction(
    () => {
      const waiting = document.getElementById('duel-lobby-waiting');
      if (!waiting || waiting.hidden) return false;
      const cells = Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'));
      return cells.length === 4 && cells.every((c) => (c.textContent || '').trim().length === 1);
    },
    { timeout: 10_000 },
  );
  await wait(120);
}

async function readLobby(page) {
  return page.evaluate(() => {
    const rectOf = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const copy = document.getElementById('btn-duel-copy');
    const fallback = document.getElementById('duel-lobby-copy-fallback');
    const copied = document.getElementById('duel-lobby-copied');
    const waiting = document.getElementById('duel-lobby-waiting');
    const slot = document.getElementById('duel-lobby-copy-slot');
    const start = document.getElementById('btn-duel-lobby-start');
    const red = [];
    if (waiting) {
      for (const el of [waiting, ...waiting.querySelectorAll('*')]) {
        const c = getComputedStyle(el);
        const values = [
          c.color,
          c.backgroundColor,
          c.borderTopColor,
          c.borderRightColor,
          c.borderBottomColor,
          c.borderLeftColor,
          c.outlineColor,
        ];
        for (const v of values) {
          const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (!m) continue;
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          if (r > 180 && g < 100 && b < 100) red.push(`${el.id || el.className}:${v}`);
        }
      }
    }
    const cs = copied ? getComputedStyle(copied) : null;
    const codeRect = rectOf('#duel-lobby-code-display');
    const copyRect = rectOf('#btn-duel-copy');
    const startRect = rectOf('#btn-duel-lobby-start');
    const copiedRect = rectOf('#duel-lobby-copied');
    const overlap = (a, b) =>
      Boolean(a && b && a.w > 0 && b.w > 0 && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y);
    let startHit = null;
    if (start && startRect && startRect.w > 0) {
      const hit = document.elementFromPoint(startRect.x + startRect.w / 2, startRect.y + startRect.h / 2);
      startHit = hit === start || Boolean(hit && start.contains(hit));
    }
    const dbg = window.__neonDodge.debugState().lobby;
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      rects: {
        content: rectOf('.duel-lobby__content'),
        waiting: rectOf('#duel-lobby-waiting'),
        code: codeRect,
        copy: copyRect,
        copied: copiedRect,
        fallback: rectOf('#duel-lobby-copy-fallback'),
        start: startRect,
        leave: rectOf('#btn-duel-lobby-leave'),
      },
      copyHidden: copy ? copy.hidden : null,
      copyVisibility: copy ? getComputedStyle(copy).visibility : null,
      copyDisabled: copy ? copy.disabled : null,
      copyText: copy ? (copy.textContent || '').trim() : '',
      fallbackHidden: fallback ? fallback.hidden : null,
      fallbackDisplay: fallback ? getComputedStyle(fallback).display : null,
      fallbackValue: fallback ? fallback.value : null,
      fallbackReadOnly: fallback ? fallback.readOnly : null,
      fallbackTag: fallback ? fallback.tagName : null,
      fallbackSelectionStart: fallback ? fallback.selectionStart : null,
      fallbackSelectionEnd: fallback ? fallback.selectionEnd : null,
      activeId: document.activeElement ? document.activeElement.id : '',
      slotClass: slot ? slot.className : '',
      copiedText: copied ? (copied.textContent || '') : '',
      copiedOn: copied ? copied.classList.contains('is-on') : null,
      copiedOpacity: cs ? cs.opacity : null,
      copiedTransition: cs ? cs.transitionDuration : null,
      copiedAnimation: cs ? cs.animationName : null,
      red,
      waitingText: waiting ? waiting.innerText || '' : '',
      startHit,
      copiedOverStart: overlap(copiedRect, startRect),
      waitingTextHasCode: waiting ? (waiting.innerText || '').includes('ABCD') : false,
      debug: {
        active: dbg.active,
        code: dbg.code,
        roomStatus: dbg.room ? dbg.room.status : null,
        view: dbg.ui.view,
        uiCopyVisible: dbg.ui.copyVisible,
        copyDisabled: dbg.ui.copyDisabled,
        copyFallbackVisible: dbg.ui.copyFallbackVisible,
        copyFallbackCode: dbg.ui.copyFallbackCode,
      },
    };
  });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 720 },
    { name: '1024', width: 1024, height: 768 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const t = TEXT[lang];
      const state = { requests: [], roomCode: 'ABCD', expiresAt: null, startCalls: 0 };
      const { context, page, errors } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        state,
        clipboard: 'ok',
      });
      try {
        await enterLobby(page);
        await page.waitForFunction(
          (label) => (document.getElementById('btn-duel-copy')?.textContent || '').trim() === label,
          t.button,
          { timeout: 5_000 },
        );

        // Edge: no room yet = Copy button and fallback hidden.
        const noRoom = await readLobby(page);
        ok(noRoom.copyHidden === true, `${scope}: Copy code hidden before a room exists`);
        ok(noRoom.fallbackHidden === true, `${scope}: fallback field hidden before a room exists`);
        ok(noRoom.debug.uiCopyVisible === false, `${scope}: debug reports Copy code hidden with no room`);

        await createRoomViaUi(page);
        const before = await readLobby(page);
        ok(before.copyHidden === false, `${scope}: Copy code shown with the room code`);
        ok(before.copyDisabled === false, `${scope}: Copy code is enabled`);
        ok(before.copyText === t.button, `${scope}: Copy code label ${t.button} (${before.copyText})`);
        ok(before.rects.copy.w >= 48 && before.rects.copy.h >= 48, `${scope}: Copy code >= 48x48 (${before.rects.copy.w}x${before.rects.copy.h})`);
        ok(before.rects.copy.y >= before.rects.code.bottom - 0.5, `${scope}: Copy code sits under the room code`);
        ok(before.rects.copy.y - before.rects.code.bottom <= 40, `${scope}: Copy code sits next to the room code`);
        ok(
          before.rects.copy.x >= before.rects.waiting.x - 0.5 && before.rects.copy.right <= before.rects.waiting.right + 0.5,
          `${scope}: Copy code fits inside the waiting panel`,
        );
        ok(before.docSW <= vp.width + 1, `${scope}: no horizontal overflow (${before.docSW} <= ${vp.width})`);
        ok(before.red.length === 0, `${scope}: no red in the waiting room (${before.red.join(',')})`);
        ok(before.fallbackHidden === true, `${scope}: fallback field hidden before tap`);
        ok(before.debug.roomStatus === 'open' && before.debug.code === 'ABCD', `${scope}: room state is open with code ABCD`);

        // Test 1: tap copies the exact uppercase code, shows toast, sends no request and keeps layout.
        await page.evaluate(() => {
          window.__clipboardMode = 'ok';
          window.__copiedText = null;
        });
        const reqMark = state.requests.length;
        await page.locator('#btn-duel-copy').click();
        await page.waitForFunction(
          (txt) => document.getElementById('duel-lobby-copied')?.textContent === txt,
          t.toast,
          { timeout: 3_000 },
        );
        const after = await readLobby(page);
        const copiedText = await page.evaluate(() => window.__copiedText);
        ok(copiedText === 'ABCD', `${scope}: copied exact uppercase code (${copiedText})`);
        ok(/^[A-Z0-9]{4}$/.test(copiedText), `${scope}: copied code is 4 uppercase characters`);
        ok(after.copiedText === t.toast, `${scope}: toast shows ${t.toast} (${after.copiedText})`);
        ok(after.copiedOn === true, `${scope}: toast is visible`);
        const newRequests = state.requests.slice(reqMark);
        const nonPoll = newRequests.filter((r) => r.path !== '/api/rooms/poll');
        ok(nonPoll.length === 0, `${scope}: copy sends no request (${nonPoll.map((r) => `${r.method} ${r.path}`).join(',')})`);
        ok(
          after.debug.code === before.debug.code &&
            after.debug.roomStatus === 'open' &&
            after.debug.view === 'waiting' &&
            after.debug.uiCopyVisible === true,
          `${scope}: copy does not change room state`,
        );
        ok(nearRect(after.rects.code, before.rects.code), `${scope}: room code does not move on copy`);
        ok(nearRect(after.rects.start, before.rects.start), `${scope}: Start does not move on toast`);
        ok(nearRect(after.rects.leave, before.rects.leave), `${scope}: Leave does not move on toast`);
        ok(after.copiedOverStart === false, `${scope}: toast does not overlap Start`);
        ok(after.startHit === true, `${scope}: toast never blocks Start`);
        ok(after.red.length === 0, `${scope}: no red with toast (${after.red.join(',')})`);

        // Short toast clears by itself.
        await page.waitForFunction(() => document.getElementById('duel-lobby-copied')?.textContent === '', {
          timeout: 3_000,
        });

        // Edge: expired code still copies and makes no claim that it is valid.
        state.expiresAt = Date.now() - 60_000;
        await wait(700);
        await page.evaluate(() => {
          window.__clipboardMode = 'ok';
          window.__copiedText = null;
        });
        await page.locator('#btn-duel-copy').click();
        await page.waitForFunction(
          (txt) => document.getElementById('duel-lobby-copied')?.textContent === txt,
          t.toast,
          { timeout: 3_000 },
        );
        const expired = await readLobby(page);
        const expiredCopied = await page.evaluate(() => window.__copiedText);
        ok(expiredCopied === 'ABCD', `${scope}: expired code copy still copies ABCD (${expiredCopied})`);
        ok(expired.copyDisabled === false && expired.copyHidden === false, `${scope}: expired code keeps Copy code usable`);
        ok(expired.copiedText === t.toast, `${scope}: expired copy toast is just ${t.toast} (${expired.copiedText})`);
        ok(!/valid|expired|有效|过期/i.test(expired.copiedText), `${scope}: expired toast makes no validity claim`);
        ok(!/valid|expired|有效|过期/i.test(expired.waitingText), `${scope}: expired room screen makes no validity claim`);

        // Test 2: clipboard denied shows a selectable text field and no toast.
        await page.evaluate(() => {
          window.__clipboardMode = 'deny';
          window.__copiedText = null;
        });
        await page.locator('#btn-duel-copy').click();
        await page.waitForFunction(
          () => {
            const f = document.getElementById('duel-lobby-copy-fallback');
            return Boolean(f && !f.hidden);
          },
          { timeout: 3_000 },
        );
        const fallback = await readLobby(page);
        ok(fallback.fallbackHidden === false && fallback.fallbackDisplay !== 'none', `${scope}: fallback field shows when clipboard denied`);
        ok(fallback.fallbackValue === 'ABCD', `${scope}: fallback field holds the uppercase code (${fallback.fallbackValue})`);
        ok(fallback.fallbackReadOnly === true && fallback.fallbackTag === 'INPUT', `${scope}: fallback is a readonly selectable input`);
        ok(
          fallback.fallbackSelectionStart === 0 && fallback.fallbackSelectionEnd === 4,
          `${scope}: fallback code is selected for manual copy (${fallback.fallbackSelectionStart}-${fallback.fallbackSelectionEnd})`,
        );
        ok(fallback.slotClass.includes('is-fallback'), `${scope}: fallback replaces the Copy code slot`);
        ok(fallback.copiedText === '' && fallback.copiedOn === false, `${scope}: no toast when clipboard fails`);
        ok(fallback.rects.fallback.w >= 48 && fallback.rects.fallback.h >= 48, `${scope}: fallback field >= 48x48 (${fallback.rects.fallback.w}x${fallback.rects.fallback.h})`);
        ok(nearRect(fallback.rects.fallback, before.rects.copy), `${scope}: fallback occupies the Copy code slot`);
        ok(nearRect(fallback.rects.code, before.rects.code), `${scope}: room code does not move on fallback`);
        ok(nearRect(fallback.rects.start, before.rects.start), `${scope}: Start does not move on fallback`);
        ok(nearRect(fallback.rects.leave, before.rects.leave), `${scope}: Leave does not move on fallback`);
        ok(fallback.startHit === true, `${scope}: fallback never blocks Start`);
        ok(fallback.red.length === 0, `${scope}: no red in fallback (${fallback.red.join(',')})`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join('; ')})`);
        console.log(`PASS ${scope}: copy, expired, denied fallback`);
      } finally {
        await context.close();
      }
    }
  }

  // Test 3: tapping Start while the toast is visible still starts the room.
  {
    const scope = '343-en-start-during-toast';
    const state = { requests: [], roomCode: 'WXYZ', expiresAt: null, startCalls: 0 };
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 720,
      lang: 'en',
      state,
      clipboard: 'ok',
    });
    try {
      await enterLobby(page);
      await createRoomViaUi(page);
      await page.locator('#btn-duel-copy').click();
      await page.waitForFunction(
        (txt) => document.getElementById('duel-lobby-copied')?.textContent === txt,
        TEXT.en.toast,
        { timeout: 3_000 },
      );
      const live = await readLobby(page);
      ok(live.copiedText === TEXT.en.toast && live.copiedOn === true, `${scope}: toast visible before Start tap`);
      ok(live.startHit === true && live.copiedOverStart === false, `${scope}: toast leaves Start clear`);
      await page.locator('#btn-duel-lobby-start').click();
      for (let i = 0; i < 40 && state.startCalls === 0; i++) await wait(50);
      ok(state.startCalls === 1, `${scope}: Start still works while the toast is visible (${state.startCalls})`);
      ok(errors.length === 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`PASS ${scope}`);
    } finally {
      await context.close();
    }
  }

  // Reduce Motion: no toast animation.
  {
    const scope = '343-en-reduce-motion';
    const state = { requests: [], roomCode: 'RMK7', expiresAt: null, startCalls: 0 };
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 720,
      lang: 'en',
      state,
      overrides: { reduceMotion: true },
      clipboard: 'ok',
    });
    try {
      await enterLobby(page);
      await createRoomViaUi(page);
      await page.locator('#btn-duel-copy').click();
      await page.waitForFunction(
        (txt) => document.getElementById('duel-lobby-copied')?.textContent === txt,
        TEXT.en.toast,
        { timeout: 3_000 },
      );
      const rm = await page.evaluate(() => {
        const app = document.getElementById('app');
        const copied = document.getElementById('duel-lobby-copied');
        const cs = copied ? getComputedStyle(copied) : null;
        return {
          reduce: app?.dataset.reduceMotion,
          transition: cs ? cs.transitionDuration : '',
          animation: cs ? cs.animationName : '',
          opacity: cs ? cs.opacity : '',
        };
      });
      const snap = await readLobby(page);
      ok(rm.reduce === 'true', `${scope}: Reduce Motion setting active (${rm.reduce})`);
      ok(rm.transition === '0s', `${scope}: toast has no transition (${rm.transition})`);
      ok(rm.animation === 'none', `${scope}: toast has no animation (${rm.animation})`);
      ok(snap.copiedText === TEXT.en.toast && snap.red.length === 0, `${scope}: toast still shows without animation`);
      ok(errors.length === 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`PASS ${scope}`);
    } finally {
      await context.close();
    }
  }

  // Calm Play unchanged: lobby and Copy code still work without red.
  {
    const scope = '343-en-calm';
    const state = { requests: [], roomCode: 'CPM2', expiresAt: null, startCalls: 0 };
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 720,
      lang: 'en',
      state,
      overrides: { calmPlay: true },
      clipboard: 'ok',
    });
    try {
      await enterLobby(page);
      await createRoomViaUi(page);
      const before = await readLobby(page);
      await page.locator('#btn-duel-copy').click();
      await page.waitForFunction(
        (txt) => document.getElementById('duel-lobby-copied')?.textContent === txt,
        TEXT.en.toast,
        { timeout: 3_000 },
      );
      const calm = await page.evaluate(() => ({
        calm: document.getElementById('app')?.dataset.calm,
        copied: window.__copiedText,
      }));
      const after = await readLobby(page);
      ok(calm.calm === 'true', `${scope}: Calm Play still active (${calm.calm})`);
      ok(calm.copied === 'CPM2', `${scope}: Copy code works in Calm Play (${calm.copied})`);
      ok(after.copiedText === TEXT.en.toast && after.red.length === 0, `${scope}: toast shows in Calm Play with no red`);
      ok(nearRect(after.rects.start, before.rects.start), `${scope}: Start does not move in Calm Play`);
      ok(errors.length === 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`PASS ${scope}`);
    } finally {
      await context.close();
    }
  }

  console.log(`duel-copy-code browser checks passed: ${checks}`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
