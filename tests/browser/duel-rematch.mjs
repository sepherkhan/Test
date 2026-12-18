#!/usr/bin/env node
/**
 * Browser check for Pass E DUEL REMATCH at 343 px and 1024 px, EN + zh-Hans.
 * Run after `npm run build`: node tests/browser/duel-rematch.mjs
 * Starts the local Vite dev server (?debug) and mocks all /api/** requests.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-duel-rematch.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-duel-rematch');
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

// Dev server exposes ?debug (window.__neonDodge); production builds do not.
const PORT = Number(process.env.REMOTE_PORT || 3199);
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
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

const initScript = (lang) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LiveQA717');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SEED)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const TEXT = {
  en: { button: 'REMATCH', starting: 'STARTING…', waiting: 'WAITING FOR START', closed: 'ROOM CLOSED', note: 'Room ended' },
  zh: { button: '再来一局', starting: '即将开始…', waiting: '等待开始', closed: '房间已关闭', note: '房间已结束' },
};

function player(side, { score = 0, tMs = 0, final = 0, finished = 0, name = side === 'a' ? 'ALICE' : 'BOB' } = {}) {
  return { side, name, score, tMs, final, finished, ready: true, rematch: false };
}

function makeMatch({
  matchId = 'm_1',
  side = 'a',
  status = 'racing',
  startAt,
  endsAt,
  roundNo = 1,
  rematchCountdown = false,
  rematchClosed = false,
  room = true,
  roomBot = false,
} = {}) {
  const now = Date.now();
  const s = startAt ?? now;
  const e = endsAt ?? s + 180_000;
  const finished = status === 'finished';
  const youSide = side;
  const oppSide = side === 'a' ? 'b' : 'a';
  const winner = finished ? 'a' : null;
  const youScore = finished ? (youSide === 'a' ? 11 : 10) : 0;
  const oppScore = finished ? (youSide === 'a' ? 10 : 11) : 0;
  return {
    matchId,
    parentId: matchId === 'm_2' ? 'm_1' : null,
    seed: 1234,
    target: 0,
    status,
    startAt: s,
    endsAt: e,
    deadlineAt: e + 15_000,
    finishedAt: finished ? now - 1000 : null,
    you: player(youSide, { score: youScore, tMs: finished ? 1000 : 0, final: finished ? 1 : 0, finished: finished ? 1 : 0 }),
    opponent: player(oppSide, { score: oppScore, tMs: finished ? 1000 : 0, final: finished ? 1 : 0, finished: finished ? 1 : 0 }),
    winner,
    reason: finished ? 'finished' : null,
    rematchClosed,
    ...(room ? { room: true, noCountdown: true, roomCode: 'ABCD', roomOwnerSide: 'a' } : {}),
    ...(room ? { roundNo, rematchCountdown, roomBot, botTier: null } : {}),
  };
}

function makeRoom(role, { status = 'open', match = null, roundNo = 1 } = {}) {
  const now = Date.now();
  const owner = { name: 'ALICE', host: true, you: role === 'owner', side: 'a' };
  const guest = { name: 'BOB', host: false, you: role === 'guest', side: 'b', bot: false };
  return {
    code: 'ABCD',
    status,
    seed: 1234,
    roundNo,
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
    expiresAt: now + 1_800_000,
    startAt: match ? match.startAt : null,
    matchId: match ? match.matchId : null,
    match,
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

async function openApp(browser, { width, height, lang, api }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang));
  const json = (route, status, body) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/api/**', async (route) => {
    const u = new URL(route.request().url());
    const req = route.request();
    const out = await api({ u, req, role: api.role, state: api.state });
    if (process.env.DEBUG_API) console.error('API', req.method(), u.pathname + u.search, out?.status ?? 200, JSON.stringify(out?.body ?? {}).slice(0, 180));
    if (out) return json(route, out.status ?? 200, out.body);
    return json(route, 404, { ok: false, error: 'not_found', serverTime: Date.now() });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page };
}

async function openFriendRoomViaUi(page, role) {
  await page.locator('#btn-duel').click();
  await page.waitForFunction(() => document.getElementById('duel-lobby') && !document.getElementById('duel-lobby').hidden, {
    timeout: 6_000,
  });
  if (role === 'owner') {
    await page.locator('#btn-duel-create').click();
  } else {
    await page.locator('#duel-lobby-code-input').evaluate((el) => {
      el.value = 'ABCD';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => !document.getElementById('btn-duel-join')?.disabled, { timeout: 4_000 });
    await page.locator('#btn-duel-join').click();
  }
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'quick' && window.__neonDodge.debugState().quick.matchId === 'm_1',
    { timeout: 10_000 },
  );
}

async function waitResultCard(page) {
  try {
    await page.waitForFunction(
      () => {
        const d = window.__neonDodge.debugState();
        return !document.getElementById('duel-result')?.hidden && d.quick.result?.mode === 'result';
      },
      { timeout: 14_000 },
    );
  } catch (err) {
    const info = await page.evaluate(() => {
      const q = window.__neonDodge?.debugState?.().quick;
      return {
        quick: q ? { view: q.view, matchId: q.matchId, status: q.status, roomCode: q.roomCode, poller: q.poller, result: q.result } : null,
        hidden: document.getElementById('duel-result')?.hidden,
        app: document.getElementById('app')?.dataset.state,
      };
    });
    console.error('waitResultCard failed:', JSON.stringify(info));
    throw err;
  }
  await page.waitForTimeout(120);
}

async function resultStyle(page) {
  return page.evaluate(() => {
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const card = document.getElementById('duel-result-card');
    const btn = document.getElementById('btn-duel-result-rematch');
    const status = document.getElementById('duel-result-rematch-status');
    const back = document.getElementById('btn-duel-result-back');
    const cs = getComputedStyle(btn);
    const ss = getComputedStyle(status);
    const cardRect = card.getBoundingClientRect();
    const red = [];
    for (const el of [card, ...card.querySelectorAll('*')]) {
      const c = getComputedStyle(el);
      for (const v of [c.color, c.backgroundColor, c.borderColor]) {
        const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m && Number(m[1]) > 180 && Number(m[2]) < 100 && Number(m[3]) < 100) red.push(v);
      }
    }
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      card: R(card),
      btn: R(btn),
      back: R(back),
      btnText: btn.textContent,
      btnHidden: btn.hidden,
      btnDisabled: btn.disabled,
      btnState: btn.dataset.state,
      statusHidden: status.hidden,
      statusText: status.textContent,
      statusState: status.dataset.state,
      statusTransition: ss.transitionDuration,
      statusAnimation: ss.animationName,
      border: cs.borderTopColor,
      borderWidth: cs.borderTopWidth,
      radius: cs.borderTopLeftRadius,
      fontSize: cs.fontSize,
      transitionDuration: cs.transitionDuration,
      btnInsideCard: R(btn).x >= cardRect.left - 0.5 && R(btn).right <= cardRect.right + 0.5,
      backInsideCard: R(back).x >= cardRect.left - 0.5 && R(back).right <= cardRect.right + 0.5,
      noOverlap: R(btn).right <= R(back).x + 0.5,
      red,
      debug: window.__neonDodge.debugState().quick,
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

      // ---- Owner flow: REMATCH -> STARTING… -> new round live countdown -> ROOM CLOSED ----
      {
        const state = {
          pollMode: 'old_finished',
          rematchCalled: 0,
          rematchBody: null,
          rematchStartAt: 0,
          oldStartAt: Date.now() - 5000,
          quickPolls: 0,
        };
        const role = 'owner';
        const api = {
          async handle({ u, req, role, state: s }) {
            if (u.pathname === '/api/rooms/create' && req.method() === 'POST') {
              return { body: { ok: true, room: makeRoom(role), serverTime: Date.now() } };
            }
            if (u.pathname === '/api/rooms/poll') {
              const match = makeMatch({ matchId: 'm_1', side: 'a', status: 'racing', startAt: s.oldStartAt, endsAt: s.oldStartAt + 180_000 });
              return { body: { ok: true, room: makeRoom(role, { status: 'racing', match }), serverTime: Date.now() } };
            }
            if (u.pathname === '/api/quick/poll') {
              s.quickPolls++;
              if (s.pollMode === 'old_finished') {
                return {
                  body: {
                    ok: true,
                    searching: false,
                    match: makeMatch({ matchId: 'm_1', side: 'a', status: 'finished', startAt: s.oldStartAt, rematchClosed: false }),
                    serverTime: Date.now(),
                  },
                };
              }
              if (s.pollMode === 'new_racing') {
                const startAt = s.rematchStartAt || Date.now() + 3000;
                return {
                  body: {
                    ok: true,
                    searching: false,
                    match: makeMatch({
                      matchId: 'm_2',
                      side: 'a',
                      status: 'racing',
                      startAt,
                      endsAt: startAt + 180_000,
                      roundNo: 2,
                      rematchCountdown: true,
                    }),
                    serverTime: Date.now(),
                  },
                };
              }
              return {
                body: {
                  ok: true,
                  searching: false,
                  match: makeMatch({
                    matchId: 'm_2',
                    side: 'a',
                    status: 'finished',
                    startAt: s.rematchStartAt,
                    rematchClosed: true,
                    roundNo: 2,
                  }),
                  serverTime: Date.now(),
                },
              };
            }
            if (u.pathname === '/api/duel/rematch' && req.method() === 'POST') {
              s.rematchCalled++;
              s.rematchBody = JSON.parse(req.postData() || '{}');
              s.rematchStartAt = Date.now() + 3300;
              await wait(350);
              s.pollMode = 'new_racing';
              return {
                body: {
                  ok: true,
                  roomCode: 'ABCD',
                  roundNo: 2,
                  startAt: s.rematchStartAt,
                  serverTime: Date.now(),
                },
              };
            }
            if (u.pathname === '/api/quick/result' || u.pathname === '/api/quick/progress') {
              if (s.pollMode === 'old_finished') {
                return {
                  body: {
                    ok: true,
                    searching: false,
                    match: makeMatch({ matchId: 'm_1', side: 'a', status: 'finished', startAt: s.oldStartAt, rematchClosed: false }),
                    serverTime: Date.now(),
                  },
                };
              }
              const startAt = s.rematchStartAt || Date.now() + 3000;
              if (s.pollMode === 'new_racing') {
                return {
                  body: {
                    ok: true,
                    searching: false,
                    match: makeMatch({ matchId: 'm_2', side: 'a', status: 'racing', startAt, endsAt: startAt + 180_000, roundNo: 2, rematchCountdown: true }),
                    serverTime: Date.now(),
                  },
                };
              }
              return {
                body: {
                  ok: true,
                  searching: false,
                  match: makeMatch({ matchId: 'm_2', side: 'a', status: 'finished', startAt, roundNo: 2, rematchClosed: true }),
                  serverTime: Date.now(),
                },
              };
            }
            if (u.pathname.startsWith('/api/duel/power/')) {
              return { status: 404, body: { ok: false, error: 'not_found', serverTime: Date.now() } };
            }
            if (u.pathname.startsWith('/api/quick/')) {
              return { body: { ok: true, match: null, searching: false, serverTime: Date.now() } };
            }
            return { body: { ok: true, serverTime: Date.now() } };
          },
        };
        const routeApi = Object.assign(
          (args) => api.handle({ ...args, role, state }),
          { role, state },
        );
        const { context, page } = await openApp(browser, { width: vp.width, height: vp.height, lang, api: routeApi });
        try {
          await openFriendRoomViaUi(page, 'owner');
          await waitResultCard(page);
          const before = await resultStyle(page);
          ok(before.docSW <= vp.width + 1, `${scope}: no horizontal overflow`);
          ok(before.card.w <= vp.width, `${scope}: result card fits width (${before.card.w})`);
          ok(before.btnHidden === false, `${scope}: owner sees REMATCH`);
          ok(before.btnText === t.button, `${scope}: owner button label ${t.button} (${before.btnText})`);
          ok(before.btnDisabled === false && before.btnState === 'ready', `${scope}: owner REMATCH enabled`);
          ok(Math.abs(before.btn.w - 160) <= 0.6 && Math.abs(before.btn.h - 48) <= 0.6, `${scope}: REMATCH 160x48 (${before.btn.w}x${before.btn.h})`);
          ok(before.borderWidth === '2px' && before.border === 'rgb(46, 230, 214)', `${scope}: ACCENT 2px border (${before.borderWidth} ${before.border})`);
          ok(before.radius === '12px' && before.fontSize === '16px', `${scope}: radius 12 / label 16 (${before.radius} ${before.fontSize})`);
          ok(before.transitionDuration.includes('0.11s'), `${scope}: press release 110 ms (${before.transitionDuration})`);
          ok(before.btnInsideCard && before.backInsideCard && before.noOverlap, `${scope}: REMATCH + Back fit one line inside card`);
          ok(before.back.w >= 48 && before.back.h >= 48, `${scope}: Back button >= 48 px (${before.back.w}x${before.back.h})`);
          ok(before.statusHidden === true, `${scope}: owner has no WAITING status`);
          ok(before.red.length === 0, `${scope}: no red in result card (${before.red.join(',')})`);
          ok(before.debug.roomCode === 'ABCD' && before.debug.roundNo === 1, `${scope}: room result carries 4-char room code`);

          await page.locator('#btn-duel-result-rematch').click();
          await page.waitForFunction(
            (txt) => {
              const b = document.getElementById('btn-duel-result-rematch');
              return b && b.disabled === true && b.textContent === txt;
            },
            t.starting,
            { timeout: 2000 },
          );
          const starting = await resultStyle(page);
          ok(starting.btnDisabled === true && starting.btnState === 'starting', `${scope}: tap disables and shows ${t.starting}`);
          ok(starting.statusHidden === true && starting.statusTransition.includes('0s'), `${scope}: STARTING is static text`);
          ok(state.rematchCalled === 1, `${scope}: exactly one rematch POST so far (${state.rematchCalled})`);
          await page.evaluate(() => document.getElementById('btn-duel-result-rematch')?.click());
          await page.waitForTimeout(80);
          ok(state.rematchCalled === 1, `${scope}: repeat tap does nothing (${state.rematchCalled})`);
          ok(state.rematchBody && state.rematchBody.roomCode === 'ABCD', `${scope}: POST body has same room code`);
          ok(/^[0-9a-f]{32}$/.test(state.rematchBody?.seatToken || ''), `${scope}: POST body has seatToken`);

          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.view === 'racing' && q.matchId === 'm_2' && q.roundNo === 2;
            },
            { timeout: 6000 },
          );
          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.countdownActive === true && typeof q.countdown === 'string' && ['3', '2', '1'].includes(q.countdown);
            },
            { timeout: 2500 },
          );
          const cd = await page.evaluate(() => {
            const q = window.__neonDodge.debugState().quick;
            return {
              label: q.countdown,
              active: q.countdownActive,
              inputEnabled: q.inputEnabled,
              view: q.view,
              roundNo: q.roundNo,
              roomCode: q.roomCode,
              countdownColor: getComputedStyle(document.getElementById('quick-countdown')).color,
            };
          });
          ok(cd.view === 'racing' && cd.roundNo === 2 && cd.roomCode === 'ABCD', `${scope}: new round keeps same room code`);
          ok(cd.active && ['3', '2', '1'].includes(cd.label), `${scope}: live countdown from new startAt (${cd.label})`);
          ok(cd.inputEnabled === false, `${scope}: input gated during countdown`);

          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.countdown === null && q.countdownActive === false && q.inputEnabled === true;
            },
            { timeout: 6000 },
          );
          const live = await page.evaluate(() => {
            const q = window.__neonDodge.debugState().quick;
            return { view: q.view, matchId: q.matchId, roundNo: q.roundNo, inputEnabled: q.inputEnabled, powerMatchId: q.duelPower.matchId };
          });
          ok(live.view === 'racing' && live.matchId === 'm_2' && live.roundNo === 2, `${scope}: countdown hands off to round 2 race`);
          ok(live.inputEnabled === true, `${scope}: input enabled at new startAt`);
          ok(live.powerMatchId === 'm_2', `${scope}: power-up session restarted for round 2`);

          state.pollMode = 'new_finished_closed';
          await waitResultCard(page);
          const closed = await resultStyle(page);
          ok(closed.btnHidden === true && closed.btnDisabled === true, `${scope}: closed owner button hidden and disabled`);
          ok(
            closed.statusHidden === false && closed.statusText.trim() === t.note && closed.statusState === 'closed',
            `${scope}: closed shows calm ${t.note} note (${closed.statusText})`,
          );
          ok(closed.red.length === 0, `${scope}: closed card has no red`);
        } finally {
          await context.close();
        }
      }

      // ---- Guest flow: no button, WAITING; next poll picks up round 2 countdown ----
      {
        const state = { pollMode: 'old_finished', guestStartAt: 0, quickPolls: 0, oldStartAt: Date.now() - 5000 };
        const api = (args) => {
          const { u, req } = args;
          if (u.pathname === '/api/rooms/join' && req.method() === 'POST') {
            return { body: { ok: true, room: makeRoom('guest'), serverTime: Date.now() } };
          }
          if (u.pathname === '/api/rooms/poll') {
            const match = makeMatch({ matchId: 'm_1', side: 'b', status: 'racing', startAt: state.oldStartAt, endsAt: state.oldStartAt + 180_000 });
            return { body: { ok: true, room: makeRoom('guest', { status: 'racing', match }), serverTime: Date.now() } };
          }
          if (u.pathname === '/api/quick/poll') {
            state.quickPolls++;
            if (state.pollMode === 'old_finished') {
              return {
                body: {
                  ok: true,
                  searching: false,
                  match: makeMatch({ matchId: 'm_1', side: 'b', status: 'finished', startAt: state.oldStartAt }),
                  serverTime: Date.now(),
                },
              };
            }
            const startAt = state.guestStartAt || Date.now() + 3000;
            return {
              body: {
                ok: true,
                searching: false,
                match: makeMatch({
                  matchId: 'm_2',
                  side: 'b',
                  status: 'racing',
                  startAt,
                  endsAt: startAt + 180_000,
                  roundNo: 2,
                  rematchCountdown: true,
                }),
                serverTime: Date.now(),
              },
            };
          }
          if (u.pathname === '/api/quick/result' || u.pathname === '/api/quick/progress') {
            if (state.pollMode === 'old_finished') {
              return {
                body: {
                  ok: true,
                  searching: false,
                  match: makeMatch({ matchId: 'm_1', side: 'b', status: 'finished', startAt: state.oldStartAt }),
                  serverTime: Date.now(),
                },
              };
            }
            const startAt = state.guestStartAt || Date.now() + 3000;
            return {
              body: {
                ok: true,
                searching: false,
                match: makeMatch({ matchId: 'm_2', side: 'b', status: 'racing', startAt, endsAt: startAt + 180_000, roundNo: 2, rematchCountdown: true }),
                serverTime: Date.now(),
              },
            };
          }
          if (u.pathname.startsWith('/api/duel/power/')) {
            return { status: 404, body: { ok: false, error: 'not_found', serverTime: Date.now() } };
          }
          if (u.pathname.startsWith('/api/quick/')) {
            return { body: { ok: true, match: null, searching: false, serverTime: Date.now() } };
          }
          return { body: { ok: true, serverTime: Date.now() } };
        };
        const routeApi = Object.assign(api, { role: 'guest', state });
        const { context, page } = await openApp(browser, { width: vp.width, height: vp.height, lang, api: routeApi });
        try {
          await openFriendRoomViaUi(page, 'guest');
          await waitResultCard(page);
          const g = await resultStyle(page);
          ok(g.btnHidden === true && g.btnDisabled === true, `${scope}: guest has no REMATCH button`);
          ok(g.back.w >= 48 && g.back.h >= 48, `${scope}: guest Back button >= 48 px (${g.back.w}x${g.back.h})`);
          ok(g.statusHidden === false && g.statusText === t.waiting, `${scope}: guest sees ${t.waiting} (${g.statusText})`);
          ok(g.statusState === 'waiting', `${scope}: WAITING is static (${g.statusState})`);
          ok(g.statusTransition.includes('0s') && g.statusAnimation === 'none', `${scope}: WAITING has no motion`);
          ok(g.red.length === 0, `${scope}: guest card has no red`);
          ok(g.statusText !== t.starting && !g.statusText.includes('STARTING'), `${scope}: guest never shows STARTING`);

          state.guestStartAt = Date.now() + 3300;
          state.pollMode = 'new_racing';
          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.view === 'racing' && q.matchId === 'm_2' && q.roundNo === 2;
            },
            { timeout: 8000 },
          );
          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.countdownActive === true && typeof q.countdown === 'string' && ['3', '2', '1'].includes(q.countdown);
            },
            { timeout: 2500 },
          );
          const cd = await page.evaluate(() => {
            const q = window.__neonDodge.debugState().quick;
            return { label: q.countdown, inputEnabled: q.inputEnabled, roundNo: q.roundNo };
          });
          ok(['3', '2', '1'].includes(cd.label) && cd.inputEnabled === false, `${scope}: guest live countdown gated (${cd.label})`);
          await page.waitForFunction(
            () => {
              const q = window.__neonDodge.debugState().quick;
              return q.countdown === null && q.inputEnabled === true;
            },
            { timeout: 6000 },
          );
          ok(true, `${scope}: guest enters round 2 after countdown`);
        } finally {
          await context.close();
        }
      }

      // ---- Quick Match: REMATCH hidden ----
      {
        const finishedQuick = makeMatch({ matchId: 'm_q', side: 'a', status: 'finished', startAt: Date.now() - 10_000, room: false });
        const api = (args) => {
          const { u, req } = args;
          if (u.pathname === '/api/quick/join' && req.method() === 'POST') {
            return { body: { ok: true, searching: false, match: finishedQuick, serverTime: Date.now() } };
          }
          if (u.pathname === '/api/scores' || u.pathname.startsWith('/api/scores')) {
            return { body: { ok: true, rows: [], total: 0 } };
          }
          return { body: { ok: true, serverTime: Date.now(), searching: false, match: null } };
        };
        const routeApi = Object.assign(api, { role: 'none', state: {} });
        const { context, page } = await openApp(browser, { width: vp.width, height: vp.height, lang, api: routeApi });
        try {
          await page.locator('#btn-quick').click();
          await waitResultCard(page);
          const q = await resultStyle(page);
          ok(q.btnHidden === true && q.btnDisabled === true, `${scope}: Quick Match hides REMATCH`);
          ok(q.back.w >= 48 && q.back.h >= 48, `${scope}: Quick Back button >= 48 px (${q.back.w}x${q.back.h})`);
          ok(q.statusHidden === true, `${scope}: Quick Match has no WAITING/STARTING status`);
          ok(q.debug.roomCode === '' && q.debug.roundNo === null, `${scope}: Quick Match has no friend room identity`);
          ok(q.red.length === 0, `${scope}: Quick result card has no red`);
        } finally {
          await context.close();
        }
      }
    }
  }

  console.log(`duel-rematch browser checks passed: ${checks}`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
