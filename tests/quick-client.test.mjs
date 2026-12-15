import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let mod;
let tempDir;
let storage;

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    dump: () => Object.fromEntries(map),
  };
}

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-quick-'));
  const outfile = path.join(tempDir, 'quick.mjs');
  await build({
    stdin: {
      contents: `
        export * from './src/game/quickRun.ts';
        export * from './src/ui/quickState.ts';
        export * from './src/net/quickClient.ts';
        export * from './hosting/leaderboard-rules.js';
      `,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  mod = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

beforeEach(() => {
  storage = memoryStorage();
  globalThis.window = {
    localStorage: storage,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
});

function player(side, overrides = {}) {
  return {
    side,
    name: side === 'a' ? 'YOU' : 'RIVAL',
    score: 0,
    tMs: 0,
    final: 0,
    finished: 0,
    ready: false,
    rematch: false,
    ...overrides,
  };
}

function match(overrides = {}) {
  return {
    matchId: 'm-1',
    seed: 1234,
    target: 12212,
    status: 'ready',
    startAt: null,
    endsAt: null,
    deadlineAt: null,
    you: player('a'),
    opponent: player('b'),
    winner: null,
    reason: null,
    rematchClosed: false,
    ...overrides,
  };
}

const res = (body) => ({ ok: true, match: null, serverTime: 1000, ...body });

test('quick rules parse playerId and matchId, rate cap has slack over measured scoring', () => {
  assert.equal(mod.MAX_SCORE_PER_SEC, 80);
  assert.equal(mod.QUICK_SCORE_BUFFER, 100);
  assert.equal(mod.maxScoreAt(0), 100);
  assert.equal(mod.maxScoreAt(300000), 24100);
  assert.equal(mod.maxScoreAt(300000), Math.floor(80 * 300) + 100);
  assert.ok(mod.maxScoreAt(300000) >= mod.quickScoreForTime(300000));
  assert.equal(mod.normalizePlayerId('a'.repeat(32)), 'a'.repeat(32));
  assert.equal(mod.normalizePlayerId('A'.repeat(32)), 'a'.repeat(32));
  assert.equal(mod.normalizePlayerId('a'.repeat(31)), null);
  assert.equal(mod.normalizePlayerId('g'.repeat(32)), null);
  assert.equal(mod.normalizeMatchId('m_0123456789abcdef'), 'm_0123456789abcdef');
  assert.equal(mod.normalizeMatchId('bad id'), null);
  assert.equal(mod.normalizeMatchId(''), null);
});

test('quickRun is deterministic, capped at 300 s, and follows the measured score rate', () => {
  const idle = { axis: 0, dragTargetX: null, snap: false, speedScale: 1 };
  const a = mod.createQuickRun(424242);
  const b = mod.createQuickRun(424242);
  assert.equal(mod.quickRunTMs(a), 0);
  assert.equal(mod.quickRunScore(a), 0);
  let guard = 0;
  while (!a.finished && guard < 30000) {
    mod.stepQuickRun(a, idle);
    mod.stepQuickRun(b, idle);
    guard++;
  }
  assert.equal(a.finished, true);
  assert.equal(b.finished, true);
  assert.ok(a.reason === 'dead' || a.reason === 'max');
  assert.equal(a.reason, b.reason);
  const tMs = mod.quickRunTMs(a);
  assert.ok(tMs > 0 && tMs <= 300000);
  assert.equal(tMs, mod.quickRunTMs(b));
  assert.equal(mod.quickRunScore(a), mod.quickScoreForTime(tMs));
  assert.equal(mod.quickRunScore(a), mod.quickRunScore(b));
  assert.ok(mod.quickRunScore(a) <= mod.maxScoreAt(tMs));
  assert.equal(mod.quickScoreRateAt(0), 12);
  assert.ok(mod.quickScoreRateAt(300000) > mod.quickScoreRateAt(0));
  assert.equal(mod.quickScoreForTime(300000), 12212);
  assert.ok(mod.quickScoreForTime(300000) <= mod.maxScoreAt(300000));
  assert.ok(mod.quickScoreForTime(15000) <= mod.maxScoreAt(15000));
});

test('reducer routes searching, ready, racing, result, rematch and bot states', () => {
  let st = mod.initialQuickState;
  st = mod.quickReducer(st, { type: 'start_search', now: 5000 });
  assert.equal(st.view, 'searching');
  assert.equal(st.timedOut, false);
  assert.equal(mod.quickReducer(st, { type: 'tick', now: 24999 }).timedOut, false);
  st = mod.quickReducer(st, { type: 'tick', now: 25001 });
  assert.equal(st.timedOut, true);
  assert.equal(st.view, 'searching');

  st = mod.quickReducer(st, { type: 'response', now: 26000, response: res({ searching: true, requeued: true, reason: 'rival_left' }) });
  assert.equal(st.view, 'searching');
  assert.equal(st.lookingAgain, true);
  assert.equal(st.timedOut, false);

  st = mod.quickReducer(st, { type: 'response', now: 27000, response: res({ match: match() }) });
  assert.equal(st.view, 'ready');
  assert.equal(st.match.matchId, 'm-1');

  st = mod.quickReducer(st, { type: 'response', now: 28000, response: res({ match: match({ status: 'racing', startAt: 30000, endsAt: 330000 }) }) });
  assert.equal(st.view, 'ready');

  st = mod.quickReducer(st, { type: 'response', now: 30001, response: res({ match: match({ status: 'racing', startAt: 30000, endsAt: 330000 }) }) });
  assert.equal(st.view, 'racing');

  st = mod.quickReducer(st, { type: 'local_progress', score: 123, tMs: 2000 });
  assert.equal(st.localScore, 123);
  st = mod.quickReducer(st, { type: 'response', now: 31000, response: res({ match: match({ status: 'racing', startAt: 30000, endsAt: 330000, you: player('a', { score: 120, tMs: 2000 }), opponent: player('b', { score: 80, tMs: 2000 }) }) }) });
  assert.equal(st.view, 'racing');
  assert.equal(st.localScore, 123);

  st = mod.quickReducer(st, { type: 'local_finished', score: 500, tMs: 9000 });
  assert.equal(st.view, 'waiting_rival');
  assert.equal(st.submitted, true);
  assert.equal(st.localScore, 500);

  st = mod.quickReducer(st, {
    type: 'response',
    now: 45000,
    response: res({ match: match({ status: 'finished', winner: 'b', you: player('a', { score: 500, tMs: 9000, final: 1, finished: 1 }), opponent: player('b', { score: 800, tMs: 12000, final: 1, finished: 1 }) }) }),
  });
  assert.equal(st.view, 'result');
  assert.equal(st.outcome, 'lose');
  assert.equal(st.rematchClosed, false);

  st = mod.quickReducer(st, { type: 'rematch_wait', match: { ...st.match, you: { ...st.match.you, rematch: true } } });
  assert.equal(st.view, 'rematch_wait');

  st = mod.quickReducer(st, {
    type: 'response',
    now: 50000,
    response: res({ match: match({ matchId: 'm-2', status: 'ready', seed: 99 }) }),
  });
  assert.equal(st.view, 'ready');
  assert.equal(st.match.matchId, 'm-2');
  assert.equal(st.localScore, 0);

  st = mod.quickReducer(st, {
    type: 'response',
    now: 60000,
    response: res({ match: match({ status: 'finished', winner: 'a', rematchClosed: true }) }),
  });
  assert.equal(st.view, 'result');
  assert.equal(st.outcome, 'win');
  assert.equal(st.rematchClosed, true);

  st = mod.quickReducer(st, { type: 'bot_start', now: 70000, seed: 12, botFinalScore: 800 });
  assert.equal(st.view, 'bot_race');
  assert.equal(st.bot.startedAt, 70000);
  st = mod.quickReducer(st, { type: 'bot_progress', score: 900, tMs: 15000, botScore: 700 });
  assert.equal(st.localScore, 900);
  assert.equal(st.bot.botScore, 700);
  st = mod.quickReducer(st, { type: 'bot_finish', score: 900, tMs: 16000, botScore: 800 });
  assert.equal(st.view, 'result');
  assert.equal(st.outcome, 'win');
  assert.equal(st.bot.botFinalScore, 800);

  st = mod.quickReducer(mod.initialQuickState, { type: 'response', now: 1, response: res({ match: match({ status: 'abandoned' }) }) });
  assert.equal(st.view, 'searching');
  assert.equal(st.timedOut, true);
});

test('reducer outcome, bars and rematch helper', () => {
  const base = match({ status: 'finished' });
  assert.equal(mod.quickOutcomeFor({ ...base, winner: 'a', you: player('a') }), 'win');
  assert.equal(mod.quickOutcomeFor({ ...base, winner: 'b', you: player('b') }), 'win');
  assert.equal(mod.quickOutcomeFor({ ...base, winner: 'a', you: player('b') }), 'lose');
  assert.equal(mod.quickOutcomeFor({ ...base, winner: 'draw', you: player('a') }), 'draw');
  assert.equal(mod.quickOutcomeFor({ ...base, winner: null, you: player('a') }), null);
  assert.equal(mod.quickBarScale(0, 0), 1000);
  assert.equal(mod.quickBarScale(999, 0), 1000);
  assert.equal(mod.quickBarScale(1001, 0), 2000);
  assert.equal(mod.quickBarScale(0, 12212), 13000);
  assert.equal(mod.quickBarFraction(500, 1000), 0.5);
  assert.equal(mod.quickBarFraction(5000, 1000), 1);
  assert.equal(mod.quickBarFraction(-5, 1000), 0);
  assert.equal(mod.quickBarFraction(10, 0), 0);
});

test('playerId is random 32-hex and persists in localStorage', () => {
  const id = mod.getQuickPlayerId(storage);
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(storage.getItem(mod.QUICK_PLAYER_KEY), id);
  assert.equal(mod.getQuickPlayerId(storage), id);
  storage.setItem(mod.QUICK_PLAYER_KEY, 'not-valid');
  const replaced = mod.getQuickPlayerId(storage);
  assert.match(replaced, /^[0-9a-f]{32}$/);
  assert.notEqual(replaced, 'not-valid');
  assert.equal(mod.getQuickPlayerId(null), mod.getQuickPlayerId(null));
});

test('QuickClock uses the median offset', () => {
  let now = 1000;
  const clock = new mod.QuickClock(5, () => now);
  clock.note(1500, 1000, 1000);
  assert.equal(clock.offsetMs, 500);
  clock.note(1700, 1000, 1200);
  clock.note(1900, 1000, 1400);
  clock.note(2100, 1000, 1600);
  clock.note(2300, 1000, 1800);
  clock.note(9000, 1000, 1000);
  assert.equal(clock.offsetMs, 800);
  assert.equal(clock.estNow(), 1800);
  assert.equal(clock.debugInfo().samples, 5);
});

test('QuickClient payloads and errors for every route', async () => {
  storage.setItem(mod.QUICK_PLAYER_KEY, 'ab'.repeat(16));
  const calls = [];
  let serverTime = 50000;
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || 'GET', body, headers: init.headers });
    serverTime += 10;
    return jsonResponse({ ok: true, match: match(), serverTime });
  };
  const client = new mod.QuickClient({
    baseUrl: 'https://example.test',
    fetchImpl: (url, init) => globalThis.fetch(url, init),
    storage,
    now: () => 40000,
  });
  await client.join('ACE');
  assert.deepEqual(calls[0], {
    url: 'https://example.test/api/quick/join',
    method: 'POST',
    body: { playerId: 'ab'.repeat(16), name: 'ACE' },
    headers: { 'content-type': 'application/json' },
  });
  await client.poll();
  assert.equal(calls[1].url, 'https://example.test/api/quick/poll?playerId=' + 'ab'.repeat(16));
  assert.equal(calls[1].method, 'GET');
  await client.poll('m-1');
  assert.equal(calls[2].url, 'https://example.test/api/quick/poll?playerId=' + 'ab'.repeat(16) + '&matchId=m-1');
  await client.cancel();
  assert.deepEqual(calls[3].body, { playerId: 'ab'.repeat(16) });
  assert.equal(calls[3].url, 'https://example.test/api/quick/cancel');
  await client.ready('m-1');
  assert.equal(calls[4].url, 'https://example.test/api/quick/ready');
  assert.deepEqual(calls[4].body, { playerId: 'ab'.repeat(16), matchId: 'm-1' });
  await client.progress('m-1', 123.9, 1999.8);
  assert.equal(calls[5].url, 'https://example.test/api/quick/progress');
  assert.deepEqual(calls[5].body, { playerId: 'ab'.repeat(16), matchId: 'm-1', score: 123, tMs: 1999 });
  await client.result('m-1', 456.7, 29999.9);
  assert.equal(calls[6].url, 'https://example.test/api/quick/result');
  assert.deepEqual(calls[6].body, { playerId: 'ab'.repeat(16), matchId: 'm-1', score: 456, tMs: 29999 });
  await client.rematch('m-1');
  assert.equal(calls[7].url, 'https://example.test/api/quick/rematch');
  assert.deepEqual(calls[7].body, { playerId: 'ab'.repeat(16), matchId: 'm-1' });
  await client.leave('m-1');
  assert.equal(calls[8].url, 'https://example.test/api/quick/leave');
  assert.deepEqual(calls[8].body, { playerId: 'ab'.repeat(16), matchId: 'm-1' });
  await client.leave();
  assert.deepEqual(calls[9].body, { playerId: 'ab'.repeat(16) });
  assert.ok(client.clock.debugInfo().samples >= 1);

  globalThis.fetch = async () => jsonResponse({ ok: false, error: 'already_submitted', serverTime: 123 }, 409);
  await assert.rejects(
    () => client.result('m-1', 1, 1),
    (err) => err instanceof mod.QuickApiError && err.status === 409 && err.code === 'already_submitted',
  );
  globalThis.fetch = async () => jsonResponse({ ok: false, error: 'too_fast', serverTime: 124 }, 429);
  await assert.rejects(
    () => client.progress('m-1', 1, 1),
    (err) => err instanceof mod.QuickApiError && err.status === 429 && err.code === 'too_fast',
  );
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  await assert.rejects(
    () => client.poll(),
    (err) => err instanceof mod.QuickApiError && err.status === 0 && err.code === 'network',
  );
});

test('QuickPoller cadence, single-flight, backoff and mode switch', async () => {
  const calls = [];
  let inFlight = 0;
  let maxInFlight = 0;
  let fail = false;
  const fetchImpl = async (url) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    calls.push(url);
    await sleep(6);
    inFlight--;
    if (fail) return jsonResponse({ ok: false, error: 'server_error', serverTime: 10 }, 500);
    return jsonResponse({ ok: true, match: null, searching: true, serverTime: 10 });
  };
  const client = new mod.QuickClient({ fetchImpl, storage, now: () => 1 });
  let results = 0;
  let errors = 0;
  const poller = new mod.QuickPoller({
    client,
    onResult: () => results++,
    onError: () => errors++,
    baseSearchMs: 12,
    baseMatchMs: 6,
    maxBackoffMs: 48,
  });
  assert.equal(poller.baseIntervalMs(), 0);
  poller.configure('searching', null, true);
  assert.equal(poller.baseIntervalMs(), 12);
  assert.equal(poller.currentIntervalMs(), 12);
  await sleep(75);
  assert.ok(calls.length >= 3, `expected repeated searches, got ${calls.length}`);
  assert.equal(maxInFlight, 1);
  assert.ok(results >= 2);
  assert.ok(calls.every((u) => !u.includes('matchId=')));

  const before = calls.length;
  poller.configure('match', 'm-9', false);
  assert.equal(poller.baseIntervalMs(), 6);
  await sleep(45);
  assert.ok(calls.length > before);
  assert.ok(calls.slice(before).every((u) => u.includes('matchId=m-9')));
  assert.equal(maxInFlight, 1);

  fail = true;
  poller.configure('searching', null, true);
  await sleep(140);
  const info = poller.debugInfo();
  assert.ok(errors >= 2);
  assert.ok(info.errors >= 1);
  assert.ok(info.intervalMs <= 48);
  assert.equal(maxInFlight, 1);

  fail = false;
  poller.configure('match', 'm-10', false);
  assert.equal(poller.debugInfo().errors, 0);
  await sleep(20);
  poller.stop();
  assert.equal(poller.debugInfo().mode, 'off');
  assert.equal(poller.baseIntervalMs(), 0);
  assert.equal(poller.currentIntervalMs(), 0);
  const stoppedAt = calls.length;
  await sleep(30);
  assert.equal(calls.length, stoppedAt);
});
