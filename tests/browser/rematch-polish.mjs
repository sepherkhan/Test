#!/usr/bin/env node
/**
 * Browser check for PASS H item 5 FRIEND REMATCH POLISH at 343 px and 1024 px, EN + zh.
 * Run from the repo root: node tests/browser/rematch-polish.mjs
 * Starts a local Vite dev server (?debug) and mocks room and quick API calls.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-rematch-polish.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-rematch-polish');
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

const PORT = Number(process.env.REMATCH_POLISH_PORT || 3222);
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

const TEXT = {
  en: {
    note: 'Room ended',
    newRoom: 'New room',
    copy: 'Copy code',
    copied: 'Code copied',
    inviteDraft: 'Invite BOB to your room.',
    inviteWait: 'Invite BOB to your room. Room code: WXYZ',
  },
  zh: {
    note: '房间已结束',
    newRoom: '新建房间',
    copy: '复制房间代码',
    copied: '已复制房间代码',
    inviteDraft: '邀请 BOB 加入你的房间。',
    inviteWait: '邀请 BOB 加入你的房间。房间代码：WXYZ',
  },
};

function initScript(cfg) {
  const save = { ...SEED };
  return `(() => { try {
    if (!sessionStorage.getItem('__rp_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      ${cfg.rooms ? `localStorage.setItem('nd.rec.rooms', ${JSON.stringify(JSON.stringify(cfg.rooms))});` : "localStorage.removeItem('nd.rec.rooms');"}
      localStorage.setItem('nd.newsSeen', 'passD-1');
      sessionStorage.setItem('__rp_seeded', '1');
    }
    window.__copied = null;
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (${cfg.denyClipboard ? 'true' : 'false'}) throw new Error('denied');
            window.__copied = String(text);
          },
        },
      });
    } catch (e) {}
  } catch (e) {} })();`;
}

function makeRoom(role, code, { status = 'open', match = null, roundNo = 1 } = {}) {
  const now = Date.now();
  const owner = { name: 'ALICE', host: true, you: role === 'owner', side: 'a' };
  const guest = { name: 'BOB', host: false, you: role === 'guest', side: 'b', bot: false };
  return {
    code,
    status,
    seed: 1234,
    roundNo,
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
    botInfo: { available: true, ready: false, joined: Boolean(guest), afterMs: 0, waitMs: 0 },
    waitingMs: 0,
    waitingSince: now - 1000,
    createdAt: now - 5000,
    updatedAt: now,
    expiresAt: now + 1_800_000,
    startAt: match ? match.startAt : null,
    matchId: match ? match.matchId : null,
    match,
    powerUps: null,
    powerupTimes: null,
    serverNow: now,
  };
}

function makeMatch({ matchId = 'm_1', status = 'finished', rematchClosed = false, code = 'WXYZ', roundNo = 1 } = {}) {
  const now = Date.now();
  const finished = status === 'finished';
  const player = (side, name, score) => ({
    side,
    name,
    score,
    tMs: finished ? 1000 : 0,
    final: finished ? 1 : 0,
    finished: finished ? 1 : 0,
    ready: true,
    rematch: false,
  });
  return {
    matchId,
    parentId: null,
    seed: 1234,
    target: 0,
    status,
    startAt: now - 10_000,
    endsAt: now - 1000,
    deadlineAt: now + 15_000,
    finishedAt: finished ? now - 500 : null,
    you: player('a', 'ALICE', finished ? 11 : 0),
    opponent: player('b', 'BOB', finished ? 10 : 0),
    winner: finished ? 'a' : null,
    reason: finished ? 'finished' : null,
    rematchClosed,
    room: true,
    noCountdown: true,
    roomCode: code,
    roomOwnerSide: 'a',
    roundNo,
    rematchCountdown: false,
    roomBot: false,
    botTier: null,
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
function deepEq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
  checks++;
}

async function openApp(browser, cfg) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? 760;
  const isMobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, isMobile, hasTouch: isMobile, deviceScaleFactor: 1 });
  const state = {
    posts: { create: 0, join: 0, start: 0, leave: 0 },
    polls: [],
    createCode: cfg.createCode || 'WXYZ',
  };
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ serverTime: Date.now(), ...body }) });
    let body = {};
    try {
      body = JSON.parse(req.postData() || '{}');
    } catch {}
    if (u.pathname === '/api/rooms/poll' && req.method() === 'GET') {
      const code = u.searchParams.get('code') || '';
      state.polls.push(code);
      if (code === 'ABCD') return json(200, { ok: true, room: makeRoom('guest', code) });
      if (code === 'EFGH' || code === 'JKMN') return json(200, { ok: true, room: null, closed: true, ended: true });
      if (code === state.createCode) {
        if (state.posts.start > 0) {
          const match = makeMatch({ status: 'racing', code, rematchClosed: false });
          return json(200, { ok: true, room: makeRoom('owner', code, { status: 'racing', match }) });
        }
        return json(200, { ok: true, room: makeRoom('owner', code) });
      }
      return json(200, { ok: true, room: null, closed: true, ended: true });
    }
    if (u.pathname === '/api/rooms/create' && req.method() === 'POST') {
      state.posts.create++;
      return json(200, { ok: true, room: makeRoom('owner', state.createCode) });
    }
    if (u.pathname === '/api/rooms/join' && req.method() === 'POST') {
      state.posts.join++;
      const code = String(body.code || 'ABCD');
      return json(200, { ok: true, room: makeRoom('guest', code) });
    }
    if (u.pathname === '/api/rooms/start' && req.method() === 'POST') {
      state.posts.start++;
      const match = makeMatch({ status: 'racing', code: state.createCode, rematchClosed: false });
      return json(200, { ok: true, room: makeRoom('owner', state.createCode, { status: 'racing', match }) });
    }
    if (u.pathname === '/api/rooms/leave' && req.method() === 'POST') {
      state.posts.leave++;
      return json(200, { ok: true, room: null, left: true, closed: true });
    }
    if (u.pathname === '/api/quick/poll' && req.method() === 'GET') {
      return json(200, {
        ok: true,
        searching: false,
        match: makeMatch({ matchId: 'm_1', status: 'finished', rematchClosed: true, code: state.createCode }),
      });
    }
    if ((u.pathname === '/api/quick/result' || u.pathname === '/api/quick/progress') && req.method() === 'POST') {
      return json(200, {
        ok: true,
        searching: false,
        match: makeMatch({ matchId: 'm_1', status: 'finished', rematchClosed: true, code: state.createCode }),
      });
    }
    if (u.pathname.startsWith('/api/duel/power/')) return json(404, { ok: false, error: 'not_found' });
    if (u.pathname.startsWith('/api/quick/')) return json(200, { ok: true, match: null, searching: false });
    return json(404, { ok: false, error: 'not_found' });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
  return { context, page, state, errors };
}

async function openLobby(page) {
  await page.locator('#btn-duel').click();
  await page.waitForFunction(
    () =>
      window.__neonDodge.debugState().screen === 'duel-lobby' &&
      !document.getElementById('duel-lobby').hidden &&
      !document.getElementById('duel-lobby-start').hidden,
    { timeout: 10_000 },
  );
}

async function waitRows(page, count) {
  await page.waitForFunction(
    (n) => {
      const rows = [...document.querySelectorAll('.duel-recent__row')];
      return (
        rows.length === n &&
        rows.every((row) => {
          const btn = row.querySelector('.duel-recent__action');
          return btn && !btn.disabled && btn.dataset.recentAction !== 'checking';
        })
      );
    },
    count,
    { timeout: 10_000 },
  );
}

async function rowSnapshot(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.duel-recent__row')].map((row) => {
      const btn = row.querySelector('.duel-recent__action');
      const fb = row.querySelector('.duel-recent__fallback');
      const r = btn ? btn.getBoundingClientRect() : { width: 0, height: 0 };
      const rr = row.getBoundingClientRect();
      const codeEl = row.querySelector('.duel-recent__code');
      return {
        code: row.dataset.recentCode || '',
        buttons: row.querySelectorAll('button').length,
        action: btn?.dataset.recentAction || '',
        text: (btn?.textContent || '').trim(),
        disabled: Boolean(btn?.disabled),
        w: Math.round(r.width),
        h: Math.round(r.height),
        rowH: Math.round(rr.height),
        rowW: Math.round(rr.width),
        fallbackVisible: Boolean(fb && !fb.hidden),
        fallbackValue: fb?.value || '',
        fallbackReadOnly: Boolean(fb?.readOnly),
        codeVisible: Boolean(codeEl && getComputedStyle(codeEl).display !== 'none'),
      };
    }),
  );
}

async function clickRowAction(page, code) {
  await page.locator(`.duel-recent__row[data-recent-code="${code}"] .duel-recent__action`).click();
}

async function waitResultRoomEnded(page) {
  await page.waitForFunction(
    () => {
      const result = document.getElementById('duel-result');
      const status = document.getElementById('duel-result-rematch-status');
      return (
        !!result &&
        !result.hidden &&
        !!status &&
        !status.hidden &&
        (status.textContent || '').trim().length > 0 &&
        window.__neonDodge.debugState().quick?.view === 'result'
      );
    },
    { timeout: 15_000 },
  );
}

async function resultSnapshot(page) {
  return page.evaluate(() => {
    const rematch = document.getElementById('btn-duel-result-rematch');
    const back = document.getElementById('btn-duel-result-back');
    const status = document.getElementById('duel-result-rematch-status');
    const actions = document.getElementById('duel-result-actions');
    const sr = status.getBoundingClientRect();
    const br = back.getBoundingClientRect();
    const ar = actions.getBoundingClientRect();
    const cs = getComputedStyle(status);
    const parse = (c) => (c.match(/\d+(\.\d+)?/g) || []).map(Number);
    const colors = [cs.color, cs.backgroundColor, cs.borderColor].map(parse);
    const red = colors.some(([r, g, b]) => r !== undefined && g !== undefined && b !== undefined && r > g + 60 && r > b + 60);
    return {
      rematchHidden: rematch.hidden,
      rematchDisplay: getComputedStyle(rematch).display,
      rematchDisabled: rematch.disabled,
      note: (status.textContent || '').trim(),
      noteState: status.dataset.state || '',
      statusTop: sr.top,
      backBottom: br.bottom,
      actionsBottom: ar.bottom,
      statusBottom: sr.bottom,
      animationName: cs.animationName,
      transitionDuration: cs.transitionDuration,
      transform: cs.transform,
      red,
    };
  });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
let failure = null;
try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const t = TEXT[lang];
      const rooms = [
        { code: 'ABCD', name: '' },
        { code: 'EFGH', name: 'BOB' },
      ];
      const { context, page, state, errors } = await openApp(browser, { width: vp.width, height: vp.height, lang, rooms });
      try {
        await openLobby(page);
        await waitRows(page, 2);
        const rows = await rowSnapshot(page);
        deepEq(rows.map((r) => r.code), ['ABCD', 'EFGH'], `${scope}: recent rooms order is preserved`);
        eq(rows[0].action, 'copy', `${scope}: valid past code gets Copy code`);
        eq(rows[0].text, t.copy, `${scope}: Copy code label`);
        eq(rows[1].action, 'new', `${scope}: expired code gets New room`);
        eq(rows[1].text, t.newRoom, `${scope}: New room label`);
        for (const [i, r] of rows.entries()) {
          eq(r.buttons, 1, `${scope}: row ${i} has one action button`);
          ok(r.w >= 48 && r.h >= 48, `${scope}: row ${i} action >= 48 px (${r.w}x${r.h})`);
          ok(r.rowH >= 48, `${scope}: row ${i} height >= 48 px (${r.rowH})`);
          ok(r.codeVisible && !r.fallbackVisible, `${scope}: row ${i} shows code text normally`);
        }
        eq(state.posts.create, 0, `${scope}: lookup never auto-creates`);
        eq(state.posts.join, 0, `${scope}: lookup never auto-joins`);
        ok(state.polls.includes('ABCD') && state.polls.includes('EFGH'), `${scope}: lookup used GET /api/rooms/poll`);

        // (2) valid past code: Copy copies it, no join / create.
        await clickRowAction(page, 'ABCD');
        await page.waitForFunction(() => window.__copied === 'ABCD', { timeout: 4000 });
        await page.waitForFunction(
          (expected) => {
            const el = document.getElementById('duel-recent-copied');
            return el && !el.hidden && (el.textContent || '').trim() === expected;
          },
          t.copied,
          { timeout: 4000 },
        );
        eq(await page.evaluate(() => window.__copied), 'ABCD', `${scope}: copied exact valid code`);
        eq(await page.locator('#duel-recent-copied').textContent(), t.copied, `${scope}: copy toast`);
        eq(state.posts.create, 0, `${scope}: Copy code does not create`);
        eq(state.posts.join, 0, `${scope}: Copy code does not join`);

        // (3) expired code: New room opens Create Room, same mode, name in invite text. No POST yet.
        await clickRowAction(page, 'EFGH');
        await page.waitForFunction(() => !document.getElementById('duel-lobby-invite').hidden, { timeout: 4000 });
        eq(
          await page.evaluate(() => window.__neonDodge.debugState().screen),
          'duel-lobby',
          `${scope}: New room stays in Duel lobby (same mode)`,
        );
        ok(await page.locator('#duel-lobby-start').isVisible(), `${scope}: New room shows Create Room start view`);
        ok(!(await page.locator('#duel-lobby-waiting').isVisible()), `${scope}: New room does not enter waiting yet`);
        eq(await page.locator('#duel-invite-text').inputValue(), t.inviteDraft, `${scope}: invite draft contains past opponent name`);
        ok((await page.locator('#duel-invite-text').getAttribute('readonly')) !== null, `${scope}: invite text is read-only`);
        eq(state.posts.create, 0, `${scope}: New room never creates without a tap`);
        eq(state.posts.join, 0, `${scope}: New room never joins without a tap`);
        ok(await page.locator('#btn-duel-create').isVisible(), `${scope}: normal Create room button stays in place`);

        await page.locator('#btn-duel-create').click();
        await page.waitForFunction(
          () => !document.getElementById('duel-lobby-waiting').hidden && window.__neonDodge.debugState().screen === 'duel-lobby',
          { timeout: 8000 },
        );
        await page.waitForFunction(() => !document.getElementById('duel-wait-invite').hidden, { timeout: 4000 });
        eq(await page.locator('#duel-wait-invite-text').inputValue(), t.inviteWait, `${scope}: waiting invite has past name and code`);
        eq(state.posts.create, 1, `${scope}: one create request after tapping Create room`);
        eq(state.posts.join, 0, `${scope}: create flow never joins`);
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.rec.rooms') || '[]'));
        const savedNew = saved.find((entry) => entry && entry.code === 'WXYZ');
        ok(savedNew && savedNew.name === 'BOB', `${scope}: saved entry keeps the opponent name without a new key (${JSON.stringify(saved)})`);

        // Back to start, then room gone result flow.
        await page.locator('#btn-duel-lobby-leave').click();
        await page.waitForFunction(() => !document.getElementById('duel-lobby-start').hidden, { timeout: 6000 });
        await page.waitForTimeout(150);
        await page.locator('#btn-duel-create').click();
        await page.waitForFunction(() => !document.getElementById('duel-lobby-waiting').hidden, { timeout: 8000 });
        ok(await page.locator('#btn-duel-lobby-start').isVisible(), `${scope}: Start button present in waiting view`);
        ok(await page.locator('#btn-duel-lobby-leave').isVisible(), `${scope}: Leave button present in waiting view`);
        await page.locator('#btn-duel-lobby-start').click();
        await waitResultRoomEnded(page);
        // Reduce Motion and Calm Play: note stays plain and static.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.evaluate(() => {
          const app = document.getElementById('app');
          if (app) app.dataset.calm = 'true';
        });
        await page.waitForTimeout(150);
        const res = await resultSnapshot(page);
        eq(res.note, t.note, `${scope}: calm Room ended note`);
        eq(res.noteState, 'closed', `${scope}: note state closed`);
        eq(res.rematchHidden, true, `${scope}: Rematch button hidden`);
        eq(res.rematchDisplay, 'none', `${scope}: Rematch not rendered`);
        eq(res.rematchDisabled, true, `${scope}: Rematch disabled`);
        ok(res.statusTop >= res.backBottom - 1, `${scope}: note sits under the button row (${res.statusTop} >= ${res.backBottom})`);
        ok(res.statusBottom <= res.actionsBottom + 1, `${scope}: note inside result actions below buttons`);
        eq(res.animationName, 'none', `${scope}: Reduce Motion note has no animation`);
        eq(res.transitionDuration, '0s', `${scope}: Reduce Motion note has no transition`);
        eq(res.red, false, `${scope}: note is not red`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // Edge: no saved name -> plain Create Room flow with no invite text.
  {
    const { context, page, state, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      rooms: ['JKMN'],
    });
    try {
      await openLobby(page);
      await waitRows(page, 1);
      const rows = await rowSnapshot(page);
      eq(rows[0].code, 'JKMN', 'edge no-name: legacy string entry still loads');
      eq(rows[0].action, 'new', 'edge no-name: expired legacy code gets New room');
      eq(rows[0].text, 'New room', 'edge no-name: New room label');
      await clickRowAction(page, 'JKMN');
      await page.waitForFunction(() => !document.getElementById('duel-lobby-start').hidden, { timeout: 4000 });
      eq(await page.locator('#duel-lobby-invite').isVisible(), false, 'edge no-name: invite block stays hidden');
      eq(await page.locator('#duel-invite-text').inputValue(), '', 'edge no-name: invite text empty');
      eq(state.posts.create, 0, 'edge no-name: no auto create');
      await page.locator('#btn-duel-create').click();
      await page.waitForFunction(() => !document.getElementById('duel-lobby-waiting').hidden, { timeout: 8000 });
      eq(state.posts.create, 1, 'edge no-name: normal Create room still works');
      eq(await page.locator('#duel-wait-invite').isVisible(), false, 'edge no-name: waiting invite hidden');
      eq(await page.locator('#duel-wait-invite-text').inputValue(), '', 'edge no-name: waiting invite empty');
      ok(errors.length === 0, `edge no-name: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // Edge: clipboard denied -> selectable code field, no toast, no join/create.
  {
    const { context, page, state, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      rooms: [{ code: 'ABCD', name: 'ALICE' }],
      denyClipboard: true,
    });
    try {
      await openLobby(page);
      await waitRows(page, 1);
      const before = await rowSnapshot(page);
      eq(before[0].action, 'copy', 'edge clipboard denied: valid code gets Copy code');
      eq(before[0].text, 'Copy code', 'edge clipboard denied: Copy code label');
      await clickRowAction(page, 'ABCD');
      await page.waitForFunction(
        () => {
          const row = document.querySelector('.duel-recent__row[data-recent-code="ABCD"]');
          const fb = row?.querySelector('.duel-recent__fallback');
          return Boolean(fb && !fb.hidden && fb.value === 'ABCD');
        },
        { timeout: 4000 },
      );
      const after = await rowSnapshot(page);
      eq(after[0].fallbackVisible, true, 'edge clipboard denied: selectable fallback field visible');
      eq(after[0].fallbackValue, 'ABCD', 'edge clipboard denied: fallback holds exact code');
      eq(after[0].fallbackReadOnly, true, 'edge clipboard denied: fallback is read-only selectable');
      eq(after[0].codeVisible, false, 'edge clipboard denied: static code label hidden while fallback shows');
      eq(await page.locator('#duel-recent-copied').isVisible(), false, 'edge clipboard denied: no copied toast');
      eq(await page.evaluate(() => window.__copied), null, 'edge clipboard denied: clipboard not written');
      eq(state.posts.create, 0, 'edge clipboard denied: no create');
      eq(state.posts.join, 0, 'edge clipboard denied: no join');
      ok(
        await page.evaluate(() => Boolean(document.activeElement?.classList.contains('duel-recent__fallback'))),
        'edge clipboard denied: fallback focused',
      );
      eq(after[0].buttons, 1, 'edge clipboard denied: still one action button per row');
      ok(after[0].rowH >= 48 && after[0].h >= 48, 'edge clipboard denied: row and button >= 48 px');
      ok(errors.length === 0, `edge clipboard denied: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }
} catch (err) {
  failure = err;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
if (failure) {
  console.error('FAIL rematch-polish browser check:', failure);
  process.exit(1);
}
console.log(`PASS rematch-polish browser check (${checks} checks)`);
