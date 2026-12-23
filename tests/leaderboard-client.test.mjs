import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let mod;
let tempDir;
const realFetch = globalThis.fetch;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-leaderboard-'));
  const outfile = path.join(tempDir, 'leaderboard.mjs');
  await build({
    entryPoints: [path.resolve('src/game/leaderboard.ts')],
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
  globalThis.fetch = realFetch;
  await rm(tempDir, { recursive: true, force: true });
});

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

let storage;
beforeEach(() => {
  storage = memoryStorage();
  globalThis.window = {
    localStorage: storage,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
    writable: true,
  });
  globalThis.fetch = realFetch;
});

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const seedLocal = (rows) => storage.setItem('neonDodge.leaderboard', JSON.stringify(rows));

test('client validation: Chinese names, hyphen, limits and messages', () => {
  assert.equal(mod.normalizeUsername(' 小笼包-01 '), '小笼包-01');
  assert.equal(mod.normalizeUsername('玩家_7'), '玩家_7');
  assert.equal(mod.normalizeUsername('bad name'), null);
  assert.equal(mod.normalizeUsername('bad!'), null);
  assert.equal(mod.normalizeUsername('x'.repeat(13)), null);
  assert.equal(mod.usernameError('小笼包'), '');
  assert.equal(mod.usernameError(''), 'Type a name first.');
  assert.equal(mod.usernameError('bad name'), 'Letters, numbers, Chinese, _ or - only.');
  assert.equal(mod.clampScore(1_234_567), 1_000_000);
  assert.equal(mod.clampScore(-5), 0);
});

test('GET board maps /api/scores rows, own rank and total', async () => {
  const calls = [];
  const when1 = 1700000000000;
  const when2 = 1700000001000;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET' });
    return jsonResponse({
      rows: [
        { rank: 1, name: '陈小明', score: 9000, mode: 'infinite', when: when1 },
        { rank: 2, name: 'TESTER', score: 5000, mode: 'campaign', when: when2 },
      ],
      total: 25,
      extra: 'never exposed',
    });
  };
  const service = new mod.LeaderboardService('');
  const snap = await service.board('all', 'tester');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/scores?period=all&name=tester');
  assert.equal(calls[0].method, 'GET');
  assert.equal(snap.source, 'remote');
  assert.equal(snap.filter, 'all');
  assert.equal(snap.poolSize, 25);
  assert.equal(snap.rows.length, 2);
  assert.equal(snap.rows[0].username, '陈小明');
  assert.equal(snap.rows[0].rank, 1);
  assert.equal(snap.rows[0].mode, 'infinite');
  assert.equal(snap.rows[0].createdAt, when1);
  assert.equal(snap.rows[1].username, 'TESTER');
  assert.equal(snap.rows[1].mode, 'campaign');
  assert.equal(snap.me.name, 'TESTER');
  assert.equal(snap.me.rank, 2);
  assert.equal(snap.me.score, 5000);
  assert.deepEqual(snap.me.next, { rank: 1, gap: 4000 });
  assert.equal(service.hasRemote, true);

  const today = await service.board('today', 'TESTER');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, '/api/scores?period=today&name=TESTER');
  assert.equal(today.filter, 'today');
  assert.equal(today.source, 'remote');
});

test('GET failures, bad payloads and timeouts fall back silently to the local board', async () => {
  const now = Date.now();
  seedLocal([
    { id: 'l1', username: 'LOCAL', score: 4200, level: 3, createdAt: now - 1000 },
    { id: 'l2', username: '小笼包', score: 3100, level: 2, createdAt: now - 500 },
  ]);

  globalThis.fetch = async () => jsonResponse({ rows: 'nope', total: 1 });
  let snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(snap.source, 'local');
  assert.equal(snap.poolSize, 2);
  assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL', '小笼包']);
  assert.equal(snap.me.rank, 1);

  globalThis.fetch = async () => jsonResponse({ ok: false }, 500);
  snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(snap.source, 'local');

  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(snap.source, 'local');

  // Timeout path: the abort controller fires and the fetch rejects.
  globalThis.window.setTimeout = (fn) => {
    fn();
    return 1;
  };
  globalThis.fetch = (url, init = {}) =>
    new Promise((_, reject) => {
      if (init.signal?.aborted) reject(new Error('aborted'));
      else init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(snap.source, 'local');

  // Offline skips fetch entirely.
  let fetched = 0;
  globalThis.fetch = async () => {
    fetched++;
    return jsonResponse({ rows: [], total: 0 });
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
    writable: true,
  });
  snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(snap.source, 'local');
  assert.equal(fetched, 0);
});

test('POST submits {name, score, mode, durationMs} and uses the returned rank/next/top 20', async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    return jsonResponse({
      ok: true,
      rank: 2,
      best: 6500,
      rows: [
        { rank: 1, name: 'ACE', score: 9000, mode: 'infinite', when: 1700000000000 },
        { rank: 2, name: '小笼包_1', score: 6000, mode: 'infinite', when: 1700000001000 },
      ],
      total: 3,
    });
  };
  const service = new mod.LeaderboardService('');
  const outcome = await service.submit({ username: ' 小笼包_1 ', score: 6000, level: 4, durationMs: 90_000 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/scores');
  assert.equal(calls[0].method, 'POST');
  assert.match(calls[0].headers['Content-Type'], /application\/json/);
  assert.deepEqual(JSON.parse(calls[0].body), {
    name: '小笼包_1',
    score: 6000,
    mode: 'infinite',
    durationMs: 90_000,
  });
  assert.equal(JSON.parse(calls[0].body).level, undefined);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.source, 'remote');
  assert.equal(outcome.rank, 2);
  assert.equal(outcome.best, 6500);
  assert.deepEqual(outcome.next, { rank: 1, gap: 3000 });
  assert.equal(outcome.entry.username, '小笼包_1');
  assert.equal(outcome.entry.mode, 'infinite');
  // A local mirror is still kept for the offline fallback.
  const local = JSON.parse(storage.getItem('neonDodge.leaderboard'));
  assert.equal(local.length, 1);
  assert.equal(local[0].username, '小笼包_1');
});

test('POST rejection falls back to local silently; invalid name sends nothing', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ ok: false, error: 'rate_limited' }, 429);
  };
  const service = new mod.LeaderboardService('');
  const outcome = await service.submit({ username: 'LOCAL', score: 2500, level: 2 });
  assert.equal(calls, 1);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.source, 'local');
  assert.equal(outcome.rank, undefined);
  const local = JSON.parse(storage.getItem('neonDodge.leaderboard'));
  assert.equal(local.length, 1);
  assert.equal(local[0].username, 'LOCAL');

  const bad = await service.submit({ username: 'bad name!', score: 1000, level: 1 });
  assert.deepEqual(bad, { ok: false, reason: 'invalid' });
  assert.equal(calls, 1);
});

test('client submit guards: duplicate payload and 20 s rate limit', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ ok: true, rank: 1, best: 1000, rows: [], total: 1 });
  };
  const service = new mod.LeaderboardService('');
  const createdAt = Date.now();
  const first = await service.submit({ username: 'TESTER', score: 1000, level: 1, createdAt });
  assert.equal(first.ok, true);
  assert.equal(calls, 1);

  const again = await service.submit({ username: 'TESTER', score: 1000, level: 1, createdAt });
  assert.deepEqual(again, { ok: false, reason: 'duplicate' });
  assert.equal(calls, 1);

  const rapid = await service.submit({ username: 'TESTER', score: 2000, level: 2, createdAt: createdAt + 1 });
  assert.deepEqual(rapid, { ok: false, reason: 'rate' });
  assert.equal(calls, 1);

  service.resetRateLimit();
  const afterReset = await service.submit({ username: 'TESTER', score: 2000, level: 2, createdAt: createdAt + 2 });
  assert.equal(afterReset.ok, true);
  assert.equal(calls, 2);
});

test('run ticket: start is called once, id stays in memory and is sent with one score only', async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers, body: init.body });
    if (url === '/api/runs/start') {
      return jsonResponse({ ok: true, runId: 'run_0123456789abcdef0123456789abcdef', id: 'run_0123456789abcdef0123456789abcdef', seed: 42, simVersion: 1 });
    }
    return jsonResponse({
      ok: true,
      rank: 2,
      best: 6500,
      rows: [
        { rank: 1, name: 'ACE', score: 9000, mode: 'infinite', when: 1700000000000 },
        { rank: 2, name: 'TESTER', score: 6000, mode: 'infinite', when: 1700000001000 },
      ],
      total: 2,
    });
  };
  const service = new mod.LeaderboardService('');
  const ticket = await service.startRunTicket();
  assert.equal(ticket, 'run_0123456789abcdef0123456789abcdef');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/runs/start');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].body, '{}');
  assert.deepEqual(storage.dump(), {});

  const taken = service.takeRunTicket();
  assert.equal(taken, ticket);
  assert.equal(service.takeRunTicket(), undefined);

  const outcome = await service.submit({ username: 'TESTER', score: 6000, level: 2, durationMs: 60_000, runId: taken });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.source, 'remote');
  assert.equal(outcome.rank, 2);
  assert.equal(outcome.best, 6500);
  assert.deepEqual(outcome.next, { rank: 1, gap: 3000 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, '/api/scores');
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].body), {
    name: 'TESTER',
    score: 6000,
    mode: 'infinite',
    durationMs: 60_000,
    runId: 'run_0123456789abcdef0123456789abcdef',
    seed: 42,
    simVersion: 1,
  });

  // The same run id is never sent a second time.
  service.resetRateLimit();
  const second = await service.submit({
    username: 'TESTER',
    score: 7000,
    level: 3,
    createdAt: Date.now() + 10,
    durationMs: 60_000,
    runId: ticket,
  });
  assert.equal(second.ok, true);
  assert.equal(calls.length, 3);
  assert.equal(JSON.parse(calls[2].body).runId, undefined);
  assert.equal(JSON.stringify(storage.dump()).includes('run_0123456789abcdef0123456789abcdef'), false);
});

test('run ticket: failed, slow or offline start never blocks submission and never retries', async () => {
  let startCalls = 0;
  const posts = [];
  globalThis.fetch = async (url, init = {}) => {
    if (url === '/api/runs/start') {
      startCalls++;
      return jsonResponse({ ok: false, error: 'rate_limited' }, 429);
    }
    posts.push(JSON.parse(init.body || '{}'));
    return jsonResponse({ ok: true, rank: 1, best: 1000, rows: [], total: 1 });
  };
  const service = new mod.LeaderboardService('');
  assert.equal(await service.startRunTicket(), null);
  assert.equal(startCalls, 1);
  assert.equal(service.takeRunTicket(), undefined);
  const outcome = await service.submit({ username: 'TESTER', score: 1000, level: 1, durationMs: 10_000 });
  assert.equal(outcome.ok, true);
  assert.equal(startCalls, 1);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].runId, undefined);

  // Start request is slow: the score still posts without waiting for it.
  let finishStart;
  startCalls = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (url === '/api/runs/start') {
      startCalls++;
      return new Promise((resolve) => {
        finishStart = () => resolve(jsonResponse({ ok: true, runId: 'run_late', seed: 1, simVersion: 1 }));
      });
    }
    posts.push(JSON.parse(init.body || '{}'));
    return jsonResponse({ ok: true, rank: 1, best: 1000, rows: [], total: 1 });
  };
  const slowService = new mod.LeaderboardService('');
  const pending = slowService.startRunTicket();
  assert.equal(startCalls, 1);
  assert.equal(slowService.takeRunTicket(), undefined);
  slowService.resetRateLimit();
  const slowOutcome = await slowService.submit({ username: 'TESTER', score: 1000, level: 1, durationMs: 10_000 });
  assert.equal(slowOutcome.ok, true);
  assert.equal(posts.length, 2);
  assert.equal(posts[1].runId, undefined);
  finishStart();
  await pending;
  assert.equal(slowService.takeRunTicket(), undefined);
  assert.equal(startCalls, 1);

  // Offline never calls the start endpoint.
  startCalls = 0;
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
    writable: true,
  });
  const offline = new mod.LeaderboardService('');
  assert.equal(await offline.startRunTicket(), null);
  assert.equal(startCalls, 0);
});

test('board fallback filters local Today rows and ranks own local row', async () => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0).getTime();
  const yesterday = today - 24 * 60 * 60 * 1000;
  seedLocal([
    { id: 'a', username: 'OLD', score: 9900, level: 4, createdAt: yesterday },
    { id: 'b', username: 'ME', score: 5000, level: 3, createdAt: today },
  ]);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  const snap = await new mod.LeaderboardService('').board('today', 'ME');
  assert.equal(snap.source, 'local');
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].username, 'ME');
  assert.equal(snap.me.rank, 1);
});

test('board GET sends the player name on every tab and keeps the hidden flag', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return jsonResponse({ rows: [], total: 0, hidden: true });
  };
  const service = new mod.LeaderboardService('');
  const all = await service.board('all', 'ME');
  assert.equal(calls[0], '/api/scores?period=all&name=ME');
  assert.equal(all.hidden, true);
  const steady = await service.board('steady', 'ME');
  assert.equal(calls[1], '/api/scores?period=steady&name=ME');
  assert.equal(steady.hidden, true);
  const clear = await new mod.LeaderboardService('').board('today', 'ME');
  assert.equal(clear.hidden, true);
});

test('hidden own name is filtered from the local and offline board too', async () => {
  const now = Date.now();
  seedLocal([
    { id: 'bad', username: 'BADNAME', score: 9000, level: 1, createdAt: now },
    { id: 'ok', username: 'GOOD', score: 100, level: 1, createdAt: now },
  ]);
  globalThis.fetch = async () =>
    jsonResponse({
      rows: [{ rank: 1, name: 'GOOD', score: 100, mode: 'infinite', when: now }],
      total: 1,
      hidden: true,
    });
  const service = new mod.LeaderboardService('');
  const remote = await service.board('all', 'badname');
  assert.equal(remote.hidden, true);
  assert.equal(service.isNameHidden('BADNAME'), true);

  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  const fallback = await service.board('all', 'BADNAME');
  assert.equal(fallback.source, 'local');
  assert.equal(fallback.hidden, true);
  assert.equal(fallback.me, null);
  assert.ok(!fallback.rows.some((r) => r.username === 'BADNAME'));
  assert.ok(fallback.rows.some((r) => r.username === 'GOOD'));

  // A successful remote answer without the hidden flag restores local rows too.
  globalThis.fetch = async () => jsonResponse({ rows: [], total: 0 });
  await service.board('all', 'BADNAME');
  assert.equal(service.isNameHidden('BADNAME'), false);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  const restored = await service.board('all', 'BADNAME');
  assert.ok(restored.rows.some((r) => r.username === 'BADNAME'));
  assert.equal(restored.hidden, undefined);
});

test('hidden flag in a submit response marks the own local mirror row hidden', async () => {
  seedLocal([{ id: 'old', username: 'BADNAME', score: 9000, level: 1, createdAt: Date.now() }]);
  globalThis.fetch = async () =>
    jsonResponse({ ok: true, rank: 1, best: 9000, rows: [], total: 0, hidden: true });
  const service = new mod.LeaderboardService('');
  const outcome = await service.submit({ username: 'BADNAME', score: 9000, level: 1 });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.hidden, true);
  assert.equal(service.isNameHidden('BADNAME'), true);
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
    writable: true,
  });
  const snap = await service.board('all', 'BADNAME');
  assert.equal(snap.source, 'local');
  assert.equal(snap.hidden, true);
  assert.ok(!snap.rows.some((r) => r.username === 'BADNAME'));
});

test('weekly board is the default filter and GET calls period=week with the player name', async () => {
  assert.equal(mod.DEFAULT_BOARD_FILTER, 'week');
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET' });
    return jsonResponse({
      rows: [
        { rank: 1, name: 'ACE', score: 9000, mode: 'infinite', when: 1700000000000 },
        { rank: 2, name: 'BETA', score: 5000, mode: 'campaign', when: 1700000001000 },
      ],
      total: 42,
      me: { rank: 25, name: 'TESTER', score: 1234, mode: 'campaign', when: 1700000002000 },
    });
  };
  const service = new mod.LeaderboardService('');
  const snap = await service.board('week', 'tester');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/scores?period=week&name=tester');
  assert.equal(calls[0].method, 'GET');
  assert.equal(snap.source, 'remote');
  assert.equal(snap.filter, 'week');
  assert.equal(snap.poolSize, 42);
  assert.equal(snap.rows.length, 2);
  assert.equal(snap.me.name, 'TESTER');
  assert.equal(snap.me.rank, 25);
  assert.equal(snap.me.score, 1234);
  assert.equal(snap.me.mode, 'campaign');
  assert.equal(snap.me.createdAt, 1700000002000);

  const cjk = await service.board('week', '小笼包');
  assert.equal(calls[1].url, '/api/scores?period=week&name=%E5%B0%8F%E7%AC%BC%E5%8C%85');
  assert.equal(cjk.me.rank, 25);

  // The server's me:null means no weekly run yet; do not invent a rank.
  globalThis.fetch = async () => jsonResponse({ rows: [], total: 0, me: null });
  const none = await new mod.LeaderboardService('').board('week', 'NEW');
  assert.equal(none.me, null);
  assert.equal(none.rows.length, 0);
});

test('local weekly fallback keeps only this week, best row per player, and a real own rank', async () => {
  const win = mod.weekWindow(Date.now());
  assert.ok(win);
  const rows = [];
  for (let i = 0; i < 21; i++) {
    rows.push({ id: `p${i}`, username: `P${i}`, score: 2000 + i, level: 1, createdAt: win.start + 1000 + i });
  }
  rows.push({ id: 'me1', username: 'ME', score: 100, level: 2, createdAt: win.start + 500 });
  rows.push({ id: 'me2', username: 'me', score: 500, level: 3, createdAt: win.start + 600 });
  rows.push({ id: 'old', username: 'OLD', score: 99999, level: 4, createdAt: win.start - 1 });
  rows.push({ id: 'next', username: 'NEXT', score: 99999, level: 4, createdAt: win.end });
  seedLocal(rows);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  const snap = await new mod.LeaderboardService('').board('week', 'ME');
  assert.equal(snap.source, 'local');
  assert.equal(snap.filter, 'week');
  assert.equal(snap.poolSize, 22);
  assert.equal(snap.rows.length, 20);
  assert.ok(!snap.rows.some((r) => r.username === 'OLD' || r.username === 'NEXT'));
  assert.equal(snap.rows.filter((r) => r.username.toLowerCase() === 'me').length, 0);
  assert.equal(snap.me.name, 'me');
  assert.equal(snap.me.rank, 22);
  assert.equal(snap.me.score, 500);
  assert.equal(snap.me.createdAt, win.start + 600);
});

test('state good: a good remote response loads rows and the own row', async () => {
  const now = Date.now();
  globalThis.fetch = async () =>
    jsonResponse({
      rows: [
        { rank: 1, name: 'ACE', score: 9000, mode: 'infinite', when: now },
        { rank: 2, name: 'ME', score: 500, mode: 'infinite', when: now },
      ],
      total: 2,
    });
  const snap = await new mod.LeaderboardService('').board('all', 'me');
  assert.equal(snap.source, 'remote');
  assert.equal(snap.failed, undefined);
  assert.deepEqual(snap.rows.map((r) => r.username), ['ACE', 'ME']);
  assert.equal(snap.me.name, 'ME');
  assert.equal(snap.me.rank, 2);
});

test('state slow: a pending request aborts at the timeout and falls back to local', async () => {
  seedLocal([{ id: 'l1', username: 'LOCAL', score: 10, level: 1, createdAt: Date.now() }]);
  const timers = [];
  globalThis.window.setTimeout = (fn, ms) => {
    timers.push({ fn, ms });
    return timers.length;
  };
  globalThis.window.clearTimeout = () => {};
  let aborted = false;
  globalThis.fetch = (url, init = {}) =>
    new Promise((resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        aborted = true;
        reject(new Error('aborted'));
      });
    });
  const pending = new mod.LeaderboardService('').board('all', 'LOCAL');
  await Promise.resolve();
  assert.equal(aborted, false);
  assert.ok(timers.some((t) => t.ms === mod.BOARD.timeoutMs));
  for (const timer of timers) timer.fn();
  const snap = await pending;
  assert.equal(aborted, true);
  assert.equal(snap.source, 'local');
  assert.equal(snap.failed, true);
  assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL']);
});

test('state server error: a 500 falls back to local once with the failed flag', async () => {
  seedLocal([{ id: 'l1', username: 'LOCAL', score: 10, level: 1, createdAt: Date.now() }]);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ ok: false }, 500);
  };
  const snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(calls, 1);
  assert.equal(snap.source, 'local');
  assert.equal(snap.failed, true);
  assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL']);
});

test('state offline: a thrown fetch falls back to local; offline skips the request', async () => {
  seedLocal([{ id: 'l1', username: 'LOCAL', score: 10, level: 1, createdAt: Date.now() }]);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('network down');
  };
  let snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(calls, 1);
  assert.equal(snap.source, 'local');
  assert.equal(snap.failed, true);
  assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL']);

  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
    writable: true,
  });
  calls = 0;
  snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
  assert.equal(calls, 0);
  assert.equal(snap.source, 'local');
  assert.equal(snap.failed, true);
  assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL']);
});

test('state rate limited: a 429 GET falls back once; a 429 POST is saved locally', async () => {
  seedLocal([{ id: 'l1', username: 'LOCAL', score: 10, level: 1, createdAt: Date.now() }]);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ ok: false, error: 'rate_limited' }, 429);
  };
  const service = new mod.LeaderboardService('');
  const snap = await service.board('all', 'LOCAL');
  assert.equal(calls, 1);
  assert.equal(snap.source, 'local');
  assert.equal(snap.failed, true);

  const outcome = await service.submit({ username: 'LOCAL', score: 2500, level: 2 });
  assert.equal(calls, 2);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.source, 'local');
  assert.equal(outcome.rank, undefined);
  const again = await service.submit({ username: 'LOCAL', score: 2600, level: 2 });
  assert.deepEqual(again, { ok: false, reason: 'rate' });
  assert.equal(calls, 2);
  const local = JSON.parse(storage.getItem('neonDodge.leaderboard'));
  assert.equal(local.length, 2);
  assert.ok(local.some((r) => r.username === 'LOCAL' && r.score === 2500));
});

test('state hidden name: hidden names never appear in remote rows or me on any tab', async () => {
  const now = Date.now();
  const hiddenResponse = () =>
    jsonResponse({
      rows: [
        { rank: 1, name: 'BADNAME', score: 9000, mode: 'infinite', when: now },
        { rank: 2, name: 'GOOD', score: 100, mode: 'infinite', when: now },
      ],
      total: 2,
      me: { rank: 1, name: 'BADNAME', score: 9000, mode: 'infinite', when: now },
      hidden: true,
    });
  for (const filter of ['week', 'today', 'all', 'steady']) {
    globalThis.fetch = async () => hiddenResponse();
    const service = new mod.LeaderboardService('');
    const snap = await service.board(filter, 'badname');
    assert.equal(snap.hidden, true, filter);
    assert.equal(snap.me, null, filter);
    assert.ok(!snap.rows.some((r) => r.username === 'BADNAME'), filter);
    assert.ok(snap.rows.some((r) => r.username === 'GOOD'), filter);
  }

  seedLocal([
    { id: 'bad', username: 'BADNAME', score: 9000, level: 1, createdAt: now, steady: true },
    { id: 'ok', username: 'GOOD', score: 100, level: 1, createdAt: now, steady: true },
  ]);
  globalThis.fetch = async () => hiddenResponse();
  const service = new mod.LeaderboardService('');
  await service.board('all', 'badname');
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
    writable: true,
  });
  for (const filter of ['week', 'today', 'all', 'steady']) {
    const snap = await service.board(filter, 'badname');
    assert.equal(snap.hidden, true, filter);
    assert.equal(snap.me, null, filter);
    assert.ok(!snap.rows.some((r) => r.username === 'BADNAME'), filter);
  }
});

test('state bad shape: a bad payload falls back to local; bad rows are dropped, never shown', async () => {
  seedLocal([{ id: 'l1', username: 'LOCAL', score: 10, level: 1, createdAt: Date.now() }]);
  const badPayloads = [{ rows: 'nope', total: 1 }, [], null, { total: 2 }];
  for (const payload of badPayloads) {
    globalThis.fetch = async () => jsonResponse(payload);
    const snap = await new mod.LeaderboardService('').board('all', 'LOCAL');
    assert.equal(snap.source, 'local');
    assert.equal(snap.failed, true);
    assert.deepEqual(snap.rows.map((r) => r.username), ['LOCAL']);
  }

  globalThis.fetch = async () =>
    jsonResponse({
      rows: [
        { rank: 1, name: 'GOOD', score: 100, mode: 'infinite', when: 1 },
        { rank: 2, name: 'BAD SCORE', score: '9000', mode: 'infinite', when: 1 },
        { rank: 3, name: 'BAD MODE', score: 9000, mode: 'bogus', when: 1 },
        { rank: 4, name: 'TOO HIGH', score: 99999999, mode: 'infinite', when: 1 },
      ],
      total: 4,
    });
  const snap = await new mod.LeaderboardService('').board('all', 'GOOD');
  assert.equal(snap.source, 'remote');
  assert.equal(snap.failed, undefined);
  assert.deepEqual(snap.rows.map((r) => r.username), ['GOOD']);
  assert.equal(snap.me.name, 'GOOD');
});
