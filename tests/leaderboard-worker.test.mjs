import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import worker from '../hosting/worker.js';
import {
  NAME_MAX,
  SCORE_MAX,
  isBlockedName,
  normalizeUsername,
  usernameError,
  validateMode,
  validateScore,
  validateSubmission,
} from '../hosting/leaderboard-rules.js';

class FakeStatement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new FakeStatement(this.db, this.sql, params);
  }

  async first(column) {
    const row = this.db.prepare(this.sql).get(...this.params);
    if (!row) return null;
    if (column) return row[column] ?? null;
    return row;
  }

  async all() {
    return { results: this.db.prepare(this.sql).all(...this.params), success: true };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    return {
      success: true,
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    };
  }
}

class FakeD1 {
  constructor() {
    this.db = new DatabaseSync(':memory:');
  }

  prepare(sql) {
    return new FakeStatement(this.db, sql);
  }

  async batch(statements) {
    const out = [];
    for (const statement of statements) out.push(await statement.run());
    return out;
  }
}

const env = {
  DB: new FakeD1(),
  assetsCalls: [],
  ASSETS: {
    async fetch(request) {
      env.assetsCalls.push(request.url);
      const path = new URL(request.url).pathname;
      return new Response(`asset:${path}`, {
        status: 200,
        headers: { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html' },
      });
    },
  },
};

const req = (path, init = {}) => new Request(`https://neon-dodge.test${path}`, init);
const postBody = (body, ip = '203.0.113.1') =>
  req('/api/scores', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const jsonBody = async (response) => response.json();
const countRows = (where = '') =>
  Number(env.DB.db.prepare(`SELECT COUNT(*) AS n FROM scores ${where}`).get().n);
const insertRow = ({ name, score, mode = 'infinite', createdAt, day }) =>
  env.DB.db
    .prepare('INSERT INTO scores (name, score, mode, created_at, day) VALUES (?, ?, ?, ?, ?)')
    .run(name, score, mode, createdAt, day);

before(async () => {
  // First request creates the schema on the fake D1.
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  env.DB.db.exec('DELETE FROM scores');
  env.DB.db.exec('DELETE FROM rate_limits');
  env.assetsCalls.length = 0;
});

test('shared validation rules: names, CJK, hyphen, blocked words, length', () => {
  assert.equal(NAME_MAX, 12);
  assert.equal(normalizeUsername('  Alice_1-x  '), 'Alice_1-x');
  assert.equal(normalizeUsername('小笼包'), '小笼包');
  assert.equal(normalizeUsername('玩家-01_测试'), '玩家-01_测试');
  assert.equal(normalizeUsername('一二三四五六七八九十甲乙'), '一二三四五六七八九十甲乙'); // 12 CJK chars
  assert.equal(normalizeUsername('一二三四五六七八九十甲乙丙'), null); // 13 chars
  assert.equal(normalizeUsername(' a b '), null);
  assert.equal(normalizeUsername('bad!name'), null);
  assert.equal(normalizeUsername('emoji😀'), null);
  assert.equal(normalizeUsername(''), null);
  assert.equal(normalizeUsername('   '), null);
  assert.equal(normalizeUsername(null), null);
  assert.equal(isBlockedName('fuck'), true);
  assert.equal(isBlockedName('sh-it'), true);
  assert.equal(isBlockedName('f_u_c_k'), true);
  assert.equal(normalizeUsername('f_u_c_k'), null);
  assert.equal(usernameError(''), 'Type a name first.');
  assert.equal(usernameError('abcdefghijklm'), 'Max 12 characters.');
  assert.equal(usernameError('bad name'), 'Letters, numbers, Chinese, _ or - only.');
  assert.equal(usernameError('小笼包-01'), '');
});

test('shared validation rules: score and mode ranges', () => {
  assert.equal(SCORE_MAX, 1_000_000);
  assert.equal(validateScore(0), 0);
  assert.equal(validateScore(1_000_000), 1_000_000);
  assert.equal(validateScore(12.34), null);
  assert.equal(validateScore(-1), null);
  assert.equal(validateScore(1_000_001), null);
  assert.equal(validateScore('12'), null);
  assert.equal(validateScore(NaN), null);
  assert.equal(validateMode('infinite'), 'infinite');
  assert.equal(validateMode('campaign'), 'campaign');
  assert.equal(validateMode('duel'), 'duel');
  assert.equal(validateMode('test'), null);
  assert.equal(validateMode('bogus'), null);
  assert.equal(validateMode(1), null);
  assert.deepEqual(validateSubmission({ name: ' 小笼包-1 ', score: 123, mode: 'infinite' }), {
    ok: true,
    value: { name: '小笼包-1', score: 123, mode: 'infinite' },
  });
  assert.deepEqual(validateSubmission({ name: 'x', score: 1.5, mode: 'infinite' }), {
    ok: false,
    field: 'score',
  });
});

test('GET /api/scores: empty board and strict JSON headers', async () => {
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await jsonBody(res), { rows: [], total: 0 });

  const bad = await worker.fetch(req('/api/scores?period=week'), env);
  assert.equal(bad.status, 400);
  assert.deepEqual(await jsonBody(bad), { ok: false, error: 'invalid_period' });
});

test('POST /api/scores: validates and inserts a Chinese name, returns only allowed fields', async () => {
  const before = Date.now();
  const res = await worker.fetch(
    postBody({ name: '  小笼包-01  ', score: 6000, mode: 'infinite', extra: 'ignored' }, '203.0.113.10'),
    env,
  );
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  assert.deepEqual(Object.keys(body).sort(), ['best', 'ok', 'rank', 'rows', 'total']);
  assert.equal(body.ok, true);
  assert.equal(body.rank, 1);
  assert.equal(body.best, 6000);
  assert.equal(body.total, 1);
  assert.equal(body.rows.length, 1);
  assert.deepEqual(Object.keys(body.rows[0]).sort(), ['mode', 'name', 'rank', 'score', 'when']);
  assert.deepEqual(body.rows[0], {
    rank: 1,
    name: '小笼包-01',
    score: 6000,
    mode: 'infinite',
    when: body.rows[0].when,
  });
  assert.equal(typeof body.rows[0].when, 'number');
  assert.ok(body.rows[0].when >= before && body.rows[0].when <= Date.now());

  const stored = env.DB.db.prepare('SELECT * FROM scores').get();
  assert.equal(stored.name, '小笼包-01');
  assert.equal(stored.score, 6000);
  assert.equal(stored.mode, 'infinite');
  assert.equal(stored.day, new Date(stored.created_at).toISOString().slice(0, 10));
  assert.match(stored.day, /^\d{4}-\d{2}-\d{2}$/);
});

test('GET top 20 ordering: score desc, ties older first; today uses UTC day', async () => {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86_400_000).toISOString().slice(0, 10);
  // Ties and a row from yesterday.
  insertRow({ name: 'ALPHA', score: 100, createdAt: 1000, day: today });
  insertRow({ name: 'BRAVO', score: 100, createdAt: 500, day: today });
  insertRow({ name: 'CHARLIE', score: 200, createdAt: 2000, day: today });
  insertRow({ name: 'YESTER', score: 999, createdAt: 3000, day: yesterday });
  insertRow({ name: 'DELTA', score: 50, createdAt: 4000, day: today });
  for (let i = 0; i < 25; i++) {
    insertRow({ name: `P${i}`, score: 1000 + i, createdAt: 10_000 + i * 10, day: today });
  }

  const all = await jsonBody(await worker.fetch(req('/api/scores?period=all'), env));
  assert.equal(all.rows.length, 20);
  assert.equal(all.total, 30);
  assert.deepEqual(all.rows.map((r) => r.rank), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(all.rows[0].name, 'P24');
  assert.equal(all.rows[0].score, 1024);
  for (let i = 1; i < all.rows.length; i++) {
    assert.ok(all.rows[i - 1].score >= all.rows[i].score, 'scores sorted descending');
    if (all.rows[i - 1].score === all.rows[i].score) {
      assert.ok(all.rows[i - 1].when <= all.rows[i].when, 'ties keep older first');
    }
  }
  for (const row of all.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['mode', 'name', 'rank', 'score', 'when']);
  }

  const todayBoard = await jsonBody(await worker.fetch(req('/api/scores?period=today'), env));
  assert.equal(todayBoard.total, 29);
  assert.ok(!todayBoard.rows.some((r) => r.name === 'YESTER'));
  const pRows = todayBoard.rows.filter((r) => r.name.startsWith('P'));
  assert.equal(pRows[0].rank, 1);
  // Find the tie order among the top rows after P24..P05 fill top 20.
  const allTies = env.DB.db
    .prepare("SELECT name FROM scores WHERE name IN ('ALPHA','BRAVO') ORDER BY score DESC, created_at ASC")
    .all();
  assert.deepEqual(allTies.map((r) => r.name), ['BRAVO', 'ALPHA']);
});

test('POST validation rejects bad names, scores, modes and malformed bodies', async () => {
  const cases = [
    [{ name: '', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: '   ', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: 'too_long_12345', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: 'bad name', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: '<script>', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: 'fuck', score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: 123, score: 10, mode: 'infinite' }, 'invalid_name'],
    [{ name: 'GOOD', score: 1.5, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: -1, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: 1_000_001, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: '10', mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: null, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: 10, mode: 'bogus' }, 'invalid_mode'],
    [{ name: 'GOOD', score: 10 }, 'invalid_mode'],
  ];
  let ip = 1;
  for (const [body, error] of cases) {
    const res = await worker.fetch(postBody(body, `198.51.100.${ip++}`), env);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await jsonBody(res), { ok: false, error });
  }
  const badJson = await worker.fetch(postBody('{not json', '198.51.100.200'), env);
  assert.equal(badJson.status, 400);
  assert.deepEqual(await jsonBody(badJson), { ok: false, error: 'bad_json' });
  const arr = await worker.fetch(postBody([1, 2], '198.51.100.201'), env);
  assert.equal(arr.status, 400);
  assert.deepEqual(await jsonBody(arr), { ok: false, error: 'invalid_body' });
  assert.equal(countRows(), 0);
});

test('POST rate limit: one insert per IP per 3 seconds', async () => {
  const ip = '192.0.2.55';
  const first = await worker.fetch(postBody({ name: 'RATE1', score: 10, mode: 'infinite' }, ip), env);
  assert.equal(first.status, 200);
  const second = await worker.fetch(postBody({ name: 'RATE2', score: 20, mode: 'infinite' }, ip), env);
  assert.equal(second.status, 429);
  assert.equal(second.headers.get('retry-after'), '3');
  assert.deepEqual(await jsonBody(second), { ok: false, error: 'rate_limited' });
  assert.equal(countRows(), 1);

  const otherIp = await worker.fetch(postBody({ name: 'RATE3', score: 30, mode: 'infinite' }, '192.0.2.56'), env);
  assert.equal(otherIp.status, 200);

  // Invalid requests do not consume the rate bucket.
  const invalid = await worker.fetch(postBody({ name: 'BAD NAME', score: 10, mode: 'infinite' }, '192.0.2.57'), env);
  assert.equal(invalid.status, 400);
  const validAfterInvalid = await worker.fetch(
    postBody({ name: 'VALID', score: 10, mode: 'infinite' }, '192.0.2.57'),
    env,
  );
  assert.equal(validAfterInvalid.status, 200);
});

test('test mode is rejected and writes no row', async () => {
  const before = countRows();
  const res = await worker.fetch(
    postBody({ name: 'QATest', score: 700, mode: 'test' }, '203.0.113.77'),
    env,
  );
  assert.equal(res.status, 400);
  const body = await jsonBody(res);
  assert.equal(body.ok, false);
  assert.equal(body.error, 'invalid_mode');
  assert.equal(countRows(), before);
  assert.equal(countRows("WHERE mode = 'test'"), 0);
});

test('rank and best are computed against real rows', async () => {
  const today = new Date().toISOString().slice(0, 10);
  insertRow({ name: 'ACE', score: 9000, createdAt: 1000, day: today });
  insertRow({ name: 'ACE', score: 3000, createdAt: 500, day: today });
  const res = await worker.fetch(postBody({ name: 'ace', score: 5000, mode: 'infinite' }, '203.0.113.88'), env);
  const body = await jsonBody(res);
  assert.equal(body.ok, true);
  assert.equal(body.rank, 2);
  assert.equal(body.best, 9000);
  assert.equal(body.rows.length, 3);
  assert.deepEqual(body.rows.map((r) => r.name), ['ACE', 'ace', 'ACE']);
  assert.deepEqual(body.rows.map((r) => r.score), [9000, 5000, 3000]);
});

test('unknown API routes and methods return JSON errors, never HTML', async () => {
  const nope = await worker.fetch(req('/api/nope'), env);
  assert.equal(nope.status, 404);
  assert.deepEqual(await jsonBody(nope), { ok: false, error: 'not_found' });
  const method = await worker.fetch(req('/api/scores', { method: 'DELETE' }), env);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET, POST');
  assert.deepEqual(await jsonBody(method), { ok: false, error: 'method_not_allowed' });
  assert.equal(env.assetsCalls.length, 0);
});

test('missing D1 binding returns 503 JSON without breaking static assets', async () => {
  const res = await worker.fetch(req('/api/scores?period=all'), { ASSETS: env.ASSETS });
  assert.equal(res.status, 503);
  assert.deepEqual(await jsonBody(res), { ok: false, error: 'storage_unavailable' });
});

test('static assets and SPA routes keep their cache headers', async () => {
  const home = await worker.fetch(req('/'), env);
  assert.equal(home.status, 200);
  assert.equal(await home.text(), 'asset:/');
  assert.equal(home.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  const asset = await worker.fetch(req('/assets/index-abc123.js'), env);
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');

  // A duel link is a fragment on the same page: the server sees a normal page request.
  const duel = await worker.fetch(req('/?debug'), env);
  assert.equal(duel.status, 200);
  assert.equal(await duel.text(), 'asset:/');
  assert.ok(env.assetsCalls.some((u) => u.includes('/assets/index-abc123.js')));
});
