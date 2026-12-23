import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import worker from '../hosting/worker.js';
import {
  LEADERBOARD_HIDE_RULE,
  RATE_LIMIT_LIMITS,
  RATE_LIMIT_WINDOW_MS,
  SCORES_CACHE_TTL_SECONDS,
} from '../hosting/worker-internals.js';
import {
  LEADERBOARD_MAX_DURATION_MS,
  LEADERBOARD_MAX_SCORE_PER_SEC,
  LEADERBOARD_SCORE_BUFFER,
  NAME_MAX,
  RUN_CAP,
  SCORE_MAX,
  WEEK_EPOCH_MS,
  WEEK_MS,
  isBlockedName,
  maxLeaderboardScoreAt,
  normalizeUsername,
  usernameError,
  validateDuration,
  validateMode,
  validateScore,
  validateSubmission,
  weekWindow,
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
  constructor(db = new DatabaseSync(':memory:')) {
    this.db = db;
  }

  prepare(sql) {
    return new FakeStatement(this.db, sql);
  }

  async batch(statements) {
    const out = [];
    this.db.exec('BEGIN');
    try {
      for (const statement of statements) {
        const info = this.db.prepare(statement.sql).run(...statement.params);
        out.push({
          success: true,
          meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
        });
      }
      this.db.exec('COMMIT');
      return out;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

const env = {
  DB: new FakeD1(),
  assetsCalls: [],
  ASSETS: {
    async fetch(request) {
      env.assetsCalls.push(request.url);
      const path = new URL(request.url).pathname;
      // Model Cloudflare assets: clean URL serves the matching legal page, SPA fallback returns the shell.
      const legalPages = {
        '/support': '<!doctype html><title>NEON DODGE — Support</title><h1>NEON DODGE Support</h1>',
        '/privacy': '<!doctype html><title>NEON DODGE — Privacy Policy</title><h1>NEON DODGE Privacy Policy</h1>',
        '/terms': '<!doctype html><title>NEON DODGE — Terms of Service</title><h1>NEON DODGE Terms of Service</h1>',
      };
      if (legalPages[path]) {
        return new Response(legalPages[path], {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      if (path.endsWith('.html') && legalPages[path.replace(/\.html$/, '')]) {
        return new Response(null, { status: 307, headers: { location: path.replace(/\.html$/, '') } });
      }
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
const postReport = (body, ip = '203.0.113.1') =>
  worker.fetch(
    req('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(body),
    }),
    env,
  );
const utc8DayKey = (ms) => new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const jsonBody = async (response) => response.json();
const countRows = (where = '') =>
  Number(env.DB.db.prepare(`SELECT COUNT(*) AS n FROM scores ${where}`).get().n);
const insertRow = ({ name, score, mode = 'infinite', createdAt, day, verified = 1 }) =>
  env.DB.db
    .prepare('INSERT INTO scores (name, score, mode, created_at, day, verified) VALUES (?, ?, ?, ?, ?, ?)')
    .run(name, score, mode, createdAt, day, verified);

const postRunStart = (ip = '203.0.113.9', body = null) =>
  worker.fetch(
    req('/api/runs/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: body === null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  );

const startRun = async (ip = '203.0.113.9', ageMs = 0) => {
  const res = await postRunStart(ip, { name: 'TICKET' });
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  if (ageMs > 0) {
    env.DB.db.prepare('UPDATE runs SET started_at = started_at - ? WHERE id = ?').run(ageMs, body.runId);
  }
  return body;
};

before(async () => {
  // First request creates the schema on the fake D1.
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  for (const table of [
    'runs',
    'scores',
    'rate_limits',
    'reports',
    'report_rate_limits',
    'leaderboard_reports',
    'leaderboard_hidden_names',
    'rate_limit_counters',
  ]) {
    env.DB.db.exec(`DELETE FROM ${table}`);
  }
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
  assert.deepEqual(validateSubmission({ name: ' 小笼包_1 ', score: 123, mode: 'infinite', durationMs: 10_000 }), {
    ok: true,
    value: { name: '小笼包_1', score: 123, mode: 'infinite', durationMs: 10_000, steady: false },
  });
  assert.deepEqual(validateSubmission({ name: 'x', score: 1.5, mode: 'infinite' }), {
    ok: false,
    field: 'score',
  });
});

test('leaderboard anti-cheat rules: score is capped by duration played', () => {
  assert.equal(LEADERBOARD_MAX_SCORE_PER_SEC, 900);
  assert.equal(LEADERBOARD_SCORE_BUFFER, 500);
  assert.equal(LEADERBOARD_MAX_DURATION_MS, 6 * 60 * 60 * 1000);
  assert.equal(RUN_CAP, LEADERBOARD_MAX_DURATION_MS);
  assert.equal(maxLeaderboardScoreAt(0), 500);
  assert.equal(maxLeaderboardScoreAt(60_000), 900 * 60 + 500);
  assert.equal(maxLeaderboardScoreAt(300_000), 900 * 300 + 500);
  assert.equal(maxLeaderboardScoreAt(LEADERBOARD_MAX_DURATION_MS), SCORE_MAX);
  assert.equal(validateDuration(0), 0);
  assert.equal(validateDuration(120_000), 120_000);
  assert.equal(validateDuration(-1), null);
  assert.equal(validateDuration(1.5), null);
  assert.equal(validateDuration('1000'), null);
  assert.equal(validateDuration(LEADERBOARD_MAX_DURATION_MS + 1), null);
  assert.equal(validateDuration(undefined), null);

  // Honest runs pass.
  assert.equal(validateSubmission({ name: 'ACE', score: 60_000, mode: 'infinite', durationMs: 300_000 }).ok, true);
  assert.equal(validateSubmission({ name: 'ACE', score: 0, mode: 'infinite', durationMs: 0 }).ok, true);

  // 1,000,000 in 5 s is impossible.
  assert.deepEqual(validateSubmission({ name: 'ZED', score: 1_000_000, mode: 'infinite', durationMs: 5_000 }), {
    ok: false,
    field: 'score',
    code: 'score_too_high',
  });
  // Missing or malformed duration is rejected.
  assert.deepEqual(validateSubmission({ name: 'ZED', score: 100, mode: 'infinite' }), {
    ok: false,
    field: 'duration',
  });
  assert.deepEqual(validateSubmission({ name: 'ZED', score: 100, mode: 'infinite', durationMs: '1000' }), {
    ok: false,
    field: 'duration',
  });
});

test('GET /api/scores: empty board and strict JSON headers', async () => {
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await jsonBody(res), { rows: [], total: 0 });

  const week = await worker.fetch(req('/api/scores?period=week'), env);
  assert.equal(week.status, 200);
  assert.deepEqual(await jsonBody(week), { rows: [], total: 0 });

  const bad = await worker.fetch(req('/api/scores?period=month'), env);
  assert.equal(bad.status, 400);
  assert.deepEqual(await jsonBody(bad), { ok: false, error: 'invalid_period' });
});

test('POST /api/scores: validates and inserts a Chinese name, returns only allowed fields', async () => {
  const run = await startRun('203.0.113.10', 120_000);
  const before = Date.now();
  const res = await worker.fetch(
    postBody(
      { name: '  小笼包_01  ', score: 6000, mode: 'infinite', durationMs: 120_000, runId: run.runId, seed: run.seed, simVersion: 1, extra: 'ignored' },
      '203.0.113.10',
    ),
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
  assert.deepEqual(Object.keys(body.rows[0]).sort(), ['mode', 'name', 'rank', 'score', 'steady', 'when']);
  assert.deepEqual(body.rows[0], {
    rank: 1,
    name: '小笼包_01',
    score: 6000,
    mode: 'infinite',
    when: body.rows[0].when,
    steady: false,
  });
  assert.equal(typeof body.rows[0].when, 'number');
  assert.ok(body.rows[0].when >= before && body.rows[0].when <= Date.now());

  const stored = env.DB.db.prepare('SELECT * FROM scores').get();
  assert.equal(stored.name, '小笼包_01');
  assert.equal(stored.score, 6000);
  assert.equal(stored.mode, 'infinite');
  assert.equal(stored.verified, 1);
  assert.equal(stored.run_id, run.runId);
  assert.equal(stored.day, new Date(stored.created_at).toISOString().slice(0, 10));
  assert.match(stored.day, /^\d{4}-\d{2}-\d{2}$/);
  const used = env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId);
  assert.equal(used.used, 1);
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
    assert.deepEqual(Object.keys(row).sort(), ['mode', 'name', 'rank', 'score', 'steady', 'when']);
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
    [{ name: '', score: 10, mode: 'infinite' }, 'invalid_name', 'empty'],
    [{ name: '   ', score: 10, mode: 'infinite' }, 'invalid_name', 'empty'],
    [{ name: 'too_long_12345', score: 10, mode: 'infinite' }, 'invalid_name', 'too_long'],
    [{ name: 'bad name', score: 10, mode: 'infinite' }, 'invalid_name', 'bad_char'],
    [{ name: '<script>', score: 10, mode: 'infinite' }, 'invalid_name', 'bad_char'],
    [{ name: 'fuck', score: 10, mode: 'infinite' }, 'invalid_name', 'blocked'],
    [{ name: 123, score: 10, mode: 'infinite' }, 'invalid_name', 'empty'],
    [{ name: 'GOOD', score: 1.5, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: -1, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: 1_000_001, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: '10', mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: null, mode: 'infinite' }, 'invalid_score'],
    [{ name: 'GOOD', score: 10, mode: 'bogus' }, 'invalid_mode'],
    [{ name: 'GOOD', score: 10 }, 'invalid_mode'],
  ];
  let ip = 1;
  for (const [body, error, code] of cases) {
    const res = await worker.fetch(postBody(body, `198.51.100.${ip++}`), env);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await jsonBody(res), code ? { ok: false, error, code } : { ok: false, error });
  }
  const badJson = await worker.fetch(postBody('{not json', '198.51.100.200'), env);
  assert.equal(badJson.status, 400);
  assert.deepEqual(await jsonBody(badJson), { ok: false, error: 'bad_json' });
  const arr = await worker.fetch(postBody([1, 2], '198.51.100.201'), env);
  assert.equal(arr.status, 400);
  assert.deepEqual(await jsonBody(arr), { ok: false, error: 'invalid_body' });
  assert.equal(countRows(), 0);
});

test('POST rate limit: every submit counts in the D1 fixed-window counter and rejects above the limit', async () => {
  const realNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;
  try {
    const ip = '192.0.2.55';
    const post = (name, score, from = ip) =>
      worker.fetch(postBody({ name, score, mode: 'infinite', durationMs: 10_000 }, from), env);

    // Two submits 1 s apart are both counted and allowed: the D1 limit is 20 per 60 s window.
    assert.equal((await post('RATE1', 10)).status, 200);
    now += 1_000;
    assert.equal((await post('RATE2', 20)).status, 200);
    let row = env.DB.db
      .prepare('SELECT window_start, count FROM rate_limit_counters WHERE key = ?')
      .get(`score:${ip}`);
    assert.equal(Number(row.count), 2);
    assert.equal(Number(row.window_start), Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS);

    // Fill the window: the count reaches the limit and is still allowed.
    for (let i = 2; i < RATE_LIMIT_LIMITS.score; i++) {
      assert.equal((await post(`RATE${i}`, 10 + i)).status, 200, `score ${i + 1}`);
    }
    const limited = await post('RATEOVER', 100);
    assert.equal(limited.status, 429);
    assert.deepEqual(await jsonBody(limited), { ok: false, error: 'rate_limited' });
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    row = env.DB.db.prepare('SELECT count FROM rate_limit_counters WHERE key = ?').get(`score:${ip}`);
    assert.equal(Number(row.count), RATE_LIMIT_LIMITS.score + 1);

    const otherIp = await post('RATE3', 30, '192.0.2.56');
    assert.equal(otherIp.status, 200);

    // Invalid requests do not consume the rate bucket.
    const invalid = await worker.fetch(
      postBody({ name: 'BAD NAME', score: 10, mode: 'infinite', durationMs: 10_000 }, '192.0.2.57'),
      env,
    );
    assert.equal(invalid.status, 400);
    assert.equal((await post('VALID', 10, '192.0.2.57')).status, 200);
    const invalidRow = env.DB.db
      .prepare('SELECT count FROM rate_limit_counters WHERE key = ?')
      .get('score:192.0.2.57');
    assert.equal(Number(invalidRow.count), 1);
  } finally {
    Date.now = realNow;
  }
});

test('POST anti-cheat: impossible scores are rejected with score_too_high, honest scores pass', async () => {
  // Bot: 1,000,000 after 5 s.
  const bot = await worker.fetch(
    postBody({ name: 'ZED', score: 1_000_000, mode: 'infinite', durationMs: 5_000 }, '198.51.100.40'),
    env,
  );
  assert.equal(bot.status, 400);
  assert.deepEqual(await jsonBody(bot), { ok: false, error: 'score_too_high' });
  assert.equal(countRows(), 0);

  // Missing and malformed duration.
  const missing = await worker.fetch(postBody({ name: 'ZED', score: 500, mode: 'infinite' }, '198.51.100.41'), env);
  assert.equal(missing.status, 400);
  assert.deepEqual(await jsonBody(missing), { ok: false, error: 'invalid_duration' });
  const negative = await worker.fetch(
    postBody({ name: 'ZED', score: 500, mode: 'infinite', durationMs: -5 }, '198.51.100.42'),
    env,
  );
  assert.equal(negative.status, 400);
  assert.deepEqual(await jsonBody(negative), { ok: false, error: 'invalid_duration' });
  assert.equal(countRows(), 0);

  // Honest 5 minute run: 60,000 pts is under the 450,500 cap.
  const honestRun = await startRun('198.51.100.43', 300_000);
  const honest = await worker.fetch(
    postBody(
      { name: 'HONEST', score: 60_000, mode: 'infinite', durationMs: 300_000, runId: honestRun.runId, seed: honestRun.seed, simVersion: 1 },
      '198.51.100.43',
    ),
    env,
  );
  assert.equal(honest.status, 200);
  const body = await jsonBody(honest);
  assert.equal(body.ok, true);
  assert.equal(body.rank, 1);
  assert.equal(countRows(), 1);

  // A score just over the cap for its duration is rejected.
  const over = await worker.fetch(
    postBody({ name: 'OVER', score: 900 * 10 + 501, mode: 'infinite', durationMs: 10_000 }, '198.51.100.44'),
    env,
  );
  assert.equal(over.status, 400);
  assert.deepEqual(await jsonBody(over), { ok: false, error: 'score_too_high' });
  assert.equal(countRows(), 1);
});

test('test mode is rejected and writes no row', async () => {
  const before = countRows();
  const res = await worker.fetch(
    postBody({ name: 'QATest', score: 700, mode: 'test', durationMs: 60_000 }, '203.0.113.77'),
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
  const run = await startRun('203.0.113.88', 60_000);
  const res = await worker.fetch(
    postBody(
      { name: 'ace', score: 5000, mode: 'infinite', durationMs: 60_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '203.0.113.88',
    ),
    env,
  );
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

test('support, privacy and terms pages load at clean and .html URLs, not the SPA shell', async () => {
  const pages = [
    ['/support', /NEON DODGE Support/],
    ['/privacy', /NEON DODGE Privacy Policy/],
    ['/terms', /NEON DODGE Terms of Service/],
  ];
  for (const [clean, marker] of pages) {
    env.assetsCalls.length = 0;
    for (const path of [clean, `${clean}.html`]) {
      const res = await worker.fetch(req(path), env);
      assert.equal(res.status, 200, path);
      const body = await res.text();
      assert.match(body, marker, path);
      assert.ok(!body.includes('asset:/'), `${path} is not the SPA shell`);
      assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate', path);
    }
    assert.ok(
      env.assetsCalls.length === 2 && env.assetsCalls.every((u) => new URL(u).pathname === clean),
      `both ${clean} URLs request the static ${clean} page asset`,
    );
  }
});

test('CORS: default allowlist, same-origin, Capacitor, localhost and CORS_ORIGINS override', async () => {
  const preflight = (origin, envOverride = env) =>
    worker.fetch(
      req('/api/quick/join', {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      }),
      envOverride,
    );

  // Unknown origins get no CORS allow header by default (no wildcard).
  for (const origin of ['https://wrapper.example', 'https://evil.example', 'http://localhost.evil.example']) {
    const res = await preflight(origin);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
    assert.match(res.headers.get('access-control-allow-headers'), /content-type/i);
  }

  const allowedOrigins = [
    'https://neon-dodge-2xp8rz.freebuff.site',
    'capacitor://localhost',
    'http://localhost',
    'http://localhost:5173',
    'http://127.0.0.1',
    'http://127.0.0.1:4173',
    'https://neon-dodge.test', // same-origin as the request URL
  ];
  for (const origin of allowedOrigins) {
    const capPreflight = await preflight(origin);
    assert.equal(capPreflight.status, 204);
    assert.equal(capPreflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(capPreflight.headers.get('vary'), 'Origin');
    assert.match(capPreflight.headers.get('access-control-allow-methods'), /POST/);
    const getRes = await worker.fetch(req('/api/scores?period=all', { headers: { origin } }), env);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get('access-control-allow-origin'), origin);
  }

  // No Origin header is allowed and gets no CORS header.
  const noOrigin = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(noOrigin.status, 200);
  assert.equal(noOrigin.headers.get('access-control-allow-origin'), null);

  // A POST from a disallowed origin is still answered, without a CORS allow header.
  const post = await worker.fetch(
    req('/api/report', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        'cf-connecting-ip': '203.0.113.120',
      },
      body: JSON.stringify({ name: 'RUDE', source: 'leaderboard' }),
    }),
    env,
  );
  assert.equal(post.status, 200);
  assert.equal(post.headers.get('access-control-allow-origin'), null);

  // Optional allow list via CORS_ORIGINS, including explicit Capacitor origins.
  const capEnv = { ...env, CORS_ORIGINS: 'capacitor://localhost, http://localhost' };
  for (const origin of ['capacitor://localhost', 'http://localhost']) {
    const capRes = await worker.fetch(
      req('/api/quick/poll?playerId=' + 'a'.repeat(32), { headers: { origin } }),
      capEnv,
    );
    assert.equal(capRes.headers.get('access-control-allow-origin'), origin);
  }

  const allowEnv = { ...env, CORS_ORIGINS: 'https://app.example, https://admin.example' };
  const allowed = await worker.fetch(
    req('/api/scores?period=all', { headers: { origin: 'https://app.example' } }),
    allowEnv,
  );
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://app.example');
  assert.equal(allowed.headers.get('vary'), 'Origin');
  const blocked = await worker.fetch(
    req('/api/scores?period=all', { headers: { origin: 'https://evil.example' } }),
    allowEnv,
  );
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  const wildcardEnv = { ...env, CORS_ORIGINS: '*' };
  const wildcard = await worker.fetch(
    req('/api/scores?period=all', { headers: { origin: 'https://anything.example' } }),
    wildcardEnv,
  );
  assert.equal(wildcard.headers.get('access-control-allow-origin'), '*');
});

test('legacy POST /api/report stores only name, mode and day in leaderboard_reports', async () => {
  const report = (body, ip = '203.0.113.140') =>
    req('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(body),
    });
  const realNow = Date.now;
  const fixed = Date.UTC(2026, 11, 16, 12, 0, 0);
  Date.now = () => fixed;
  try {
    const ok = await worker.fetch(report({ name: '  RUDE-1  ', reason: 'bad name', source: 'quick' }), env);
    assert.equal(ok.status, 200);
    assert.deepEqual(await jsonBody(ok), { ok: true });
    const row = env.DB.db.prepare('SELECT name, day, count FROM leaderboard_reports').get();
    assert.deepEqual({ ...row }, { name: 'RUDE-1', day: '2026-12-16', count: 1 });
    const columns = env.DB.db.prepare('PRAGMA table_info(leaderboard_reports)').all().map((c) => c.name);
    assert.deepEqual(columns.sort(), ['count', 'day', 'name']);
    assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM reports').get().n), 0);

    const otherIp = await worker.fetch(report({ name: 'OTHER2', source: 'other' }, '203.0.113.141'), env);
    assert.equal(otherIp.status, 200);
    const second = env.DB.db.prepare("SELECT name, day, count FROM leaderboard_reports WHERE name = 'OTHER2'").get();
    assert.deepEqual({ ...second }, { name: 'OTHER2', day: '2026-12-16', count: 1 });

    // Every report from one IP counts in the D1 fixed-window bucket; above the limit nothing is stored.
    for (let i = 0; i < RATE_LIMIT_LIMITS.report; i++) {
      const allowed = await worker.fetch(report({ name: 'FLOOD', source: 'leaderboard' }, '203.0.113.143'), env);
      assert.equal(allowed.status, 200, `report ${i + 1}`);
    }
    const tooFast = await worker.fetch(report({ name: 'RATEBLOCKED', source: 'leaderboard' }, '203.0.113.143'), env);
    assert.equal(tooFast.status, 429);
    assert.deepEqual(await jsonBody(tooFast), { ok: false, error: 'rate_limited' });
    assert.ok(Number(tooFast.headers.get('retry-after')) >= 1);
    assert.equal(
      Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'RATEBLOCKED'").get().n),
      0,
    );

    const badName = await worker.fetch(report({ name: '   ' }, '203.0.113.142'), env);
    assert.equal(badName.status, 400);
    assert.deepEqual(await jsonBody(badName), { ok: false, error: 'invalid_name' });

    const method = await worker.fetch(req('/api/report'), env);
    assert.equal(method.status, 405);
    assert.deepEqual(await jsonBody(method), { ok: false, error: 'method_not_allowed' });

    assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_reports').get().n), 3);
    assert.equal(
      Number(env.DB.db.prepare("SELECT count FROM leaderboard_reports WHERE name = 'FLOOD'").get().count),
      RATE_LIMIT_LIMITS.report,
    );
    assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM reports').get().n), 0);
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
});

test('leaderboard auto-hide: 5 report days hide a name from every board; 4 days do not; restore shows scores again', async () => {
  assert.equal(LEADERBOARD_HIDE_RULE.minReportDays, 5);
  assert.equal(LEADERBOARD_HIDE_RULE.windowDays, 90);
  const realNow = Date.now;
  const base = Date.UTC(2026, 11, 10, 12, 0, 0);
  const now = realNow();
  const today = new Date(now).toISOString().slice(0, 10);
  const win = weekWindow(now);
  assert.ok(win);
  insertRow({ name: 'BADNAME', score: 9000, mode: 'infinite', createdAt: win.start + 1000, day: today });
  insertRow({ name: 'BADNAME', score: 8000, mode: 'campaign', createdAt: win.start + 2000, day: today });
  insertRow({ name: 'GOOD', score: 100, mode: 'infinite', createdAt: win.start + 3000, day: today });

  try {
    for (let i = 0; i < 4; i++) {
      const t = base + i * 86_400_000;
      Date.now = () => t;
      env.DB.db.exec('DELETE FROM rate_limit_counters');
      const res = await postReport({ name: 'BADNAME', mode: 'infinite', day: utc8DayKey(t) }, `203.0.113.${210 + i}`);
      assert.equal(res.status, 200);
    }
    Date.now = realNow;
    assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_hidden_names').get().n), 0);
    const four = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=BADNAME'), env));
    assert.ok(four.rows.some((r) => r.name === 'BADNAME'));
    assert.equal(four.hidden, undefined);

    const t5 = base + 4 * 86_400_000;
    Date.now = () => t5;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
    const fifth = await postReport({ name: 'BADNAME', mode: 'infinite', day: utc8DayKey(t5) }, '203.0.113.214');
    assert.equal(fifth.status, 200);
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }

  const hiddenRow = env.DB.db.prepare("SELECT name, hidden FROM leaderboard_hidden_names WHERE name = 'badname'").get();
  assert.equal(hiddenRow.hidden, 1);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM scores WHERE name = 'BADNAME'").get().n), 2);

  for (const period of ['all', 'today', 'steady', 'week']) {
    const res = await jsonBody(await worker.fetch(req(`/api/scores?period=${period}&name=BADNAME`), env));
    assert.ok(!res.rows.some((r) => r.name === 'BADNAME'), `${period} hides the hidden name`);
    assert.equal(res.hidden, true, `${period} tells the client the own name is hidden`);
    assert.equal(res.me ?? null, null, `${period} returns no own row for a hidden name`);
  }
  const plainAll = await jsonBody(await worker.fetch(req('/api/scores?period=all'), env));
  assert.ok(!plainAll.rows.some((r) => r.name === 'BADNAME'));
  assert.equal(plainAll.hidden, undefined);

  env.DB.db.prepare("UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'badname'").run();
  const restored = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=BADNAME'), env));
  assert.equal(restored.hidden, undefined);
  assert.ok(restored.rows.some((r) => r.name === 'BADNAME'));
  assert.equal(restored.total, 3);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM scores WHERE name = 'BADNAME'").get().n), 2);
});

test('hidden table: a hidden name is absent from every list while the viewer own row still shows', async () => {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const win = weekWindow(now);
  assert.ok(win);
  const inWeek = now - 1000 >= win.start ? now - 1000 : now;
  insertRow({ name: 'BADHIDDEN', score: 9000, mode: 'infinite', createdAt: inWeek, day: today });
  insertRow({ name: 'VIEWER', score: 500, mode: 'infinite', createdAt: inWeek, day: today });
  env.DB.db.prepare('UPDATE scores SET steady = 1 WHERE name IN (?, ?)').run('BADHIDDEN', 'VIEWER');
  env.DB.db
    .prepare('INSERT INTO leaderboard_hidden_names (name, hidden, hidden_at) VALUES (?, 1, ?)')
    .run('badhidden', now);

  for (const period of ['week', 'today', 'all', 'steady']) {
    const res = await jsonBody(await worker.fetch(req(`/api/scores?period=${period}&name=VIEWER`), env));
    assert.ok(!res.rows.some((r) => r.name === 'BADHIDDEN'), `${period} hides the hidden name`);
    assert.ok(res.rows.some((r) => r.name === 'VIEWER'), `${period} keeps the viewer own row`);
    assert.equal(res.total, 1, `${period} counts only visible rows`);
    if (period === 'week') {
      assert.equal(res.me?.name, 'VIEWER');
      assert.equal(res.me?.rank, 1);
      assert.equal(res.me?.score, 500);
    }
  }
  const plain = await jsonBody(await worker.fetch(req('/api/scores?period=all'), env));
  assert.ok(!plain.rows.some((r) => r.name === 'BADHIDDEN'));
  assert.ok(plain.rows.some((r) => r.name === 'VIEWER'));
});

test('leaderboard auto-hide: 5 reports on one day do not hide a name', async () => {
  const realNow = Date.now;
  const base = Date.UTC(2026, 11, 10, 12, 0, 0);
  const now = realNow();
  const today = new Date(now).toISOString().slice(0, 10);
  insertRow({ name: 'SAMEDAY', score: 50, mode: 'infinite', createdAt: now, day: today });
  try {
    Date.now = () => base;
    for (let i = 0; i < 5; i++) {
      env.DB.db.exec('DELETE FROM rate_limit_counters');
      const res = await postReport({ name: 'SAMEDAY', mode: 'infinite', day: utc8DayKey(base) }, `203.0.113.${220 + i}`);
      assert.equal(res.status, 200);
    }
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
  const row = env.DB.db.prepare("SELECT count FROM leaderboard_reports WHERE lower(name) = 'sameday'").get();
  assert.equal(Number(row.count), 5);
  assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_hidden_names').get().n), 0);
  const board = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=SAMEDAY'), env));
  assert.ok(board.rows.some((r) => r.name === 'SAMEDAY'));
  assert.equal(board.hidden, undefined);
});

test('leaderboard auto-hide: 5 case variants on one day do not hide; 5 distinct days do', async () => {
  const realNow = Date.now;
  const base = Date.UTC(2026, 11, 10, 12, 0, 0);
  const now = realNow();
  const today = new Date(now).toISOString().slice(0, 10);
  insertRow({ name: 'VARIANT', score: 40, mode: 'infinite', createdAt: now, day: today });
  const variants = ['variant', 'Variant', 'vARiant', 'vaRiant', 'vAriant'];
  try {
    Date.now = () => base;
    for (let i = 0; i < variants.length; i++) {
      env.DB.db.exec('DELETE FROM rate_limit_counters');
      const res = await postReport(
        { name: variants[i], mode: 'infinite', day: utc8DayKey(base) },
        `203.0.113.${240 + i}`,
      );
      assert.equal(res.status, 200);
    }
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
  assert.equal(
    Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE lower(name) = 'variant'").get().n),
    5,
  );
  assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_hidden_names').get().n), 0);
  const before = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=VARIANT'), env));
  assert.ok(before.rows.some((r) => r.name === 'VARIANT'));
  assert.equal(before.hidden, undefined);

  try {
    for (let i = 1; i < 5; i++) {
      const t = base + i * 86_400_000;
      Date.now = () => t;
      env.DB.db.exec('DELETE FROM rate_limit_counters');
      const res = await postReport(
        { name: 'VARIANT', mode: 'infinite', day: utc8DayKey(t) },
        `203.0.113.${245 + i}`,
      );
      assert.equal(res.status, 200);
    }
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
  const hiddenRow = env.DB.db.prepare("SELECT name, hidden FROM leaderboard_hidden_names WHERE name = 'variant'").get();
  assert.equal(hiddenRow.hidden, 1);
  const after = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=VARIANT'), env));
  assert.ok(!after.rows.some((r) => r.name === 'VARIANT'));
  assert.equal(after.hidden, true);
});

test('leaderboard auto-hide: reports without a verified board row never hide a name', async () => {
  const realNow = Date.now;
  const base = Date.UTC(2026, 11, 10, 12, 0, 0);
  const now = realNow();
  const today = new Date(now).toISOString().slice(0, 10);
  insertRow({ name: 'UNVERIFIED', score: 10, mode: 'infinite', createdAt: now, day: today, verified: 0 });
  try {
    for (let i = 0; i < 5; i++) {
      const t = base + i * 86_400_000;
      Date.now = () => t;
      env.DB.db.exec('DELETE FROM rate_limit_counters');
      const res = await postReport(
        { name: 'UNVERIFIED', mode: 'infinite', day: utc8DayKey(t) },
        `203.0.113.${250 + i}`,
      );
      assert.equal(res.status, 200);
    }
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
  assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_hidden_names').get().n), 0);
  const board = await jsonBody(await worker.fetch(req('/api/scores?period=all&name=UNVERIFIED'), env));
  assert.ok(!board.rows.some((r) => r.name === 'UNVERIFIED'));
  assert.equal(board.hidden, undefined);
});

test('legacy report rows keep 90 days in leaderboard_reports and are purged after', async () => {
  const realNow = Date.now;
  const base = Date.UTC(2026, 11, 10, 12, 0, 0);
  try {
    Date.now = () => base;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
    const res = await postReport({ name: 'KEEP90', reason: 'x', source: 'other' }, '203.0.113.230');
    assert.equal(res.status, 200);
    const row = env.DB.db.prepare("SELECT name, day, count FROM leaderboard_reports WHERE name = 'KEEP90'").get();
    assert.deepEqual({ ...row }, { name: 'KEEP90', day: utc8DayKey(base), count: 1 });

    Date.now = () => base + 89 * 86_400_000;
    let summary = await worker.scheduled({}, env);
    assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'KEEP90'").get().n), 1);
    assert.equal(summary.leaderboardReportsDeleted, 0);

    Date.now = () => base + 91 * 86_400_000;
    summary = await worker.scheduled({}, env);
    assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'KEEP90'").get().n), 0);
    assert.equal(summary.leaderboardReportsDeleted, 1);
  } finally {
    Date.now = realNow;
    env.DB.db.exec('DELETE FROM rate_limit_counters');
  }
});

test('POST /api/runs/start creates a run ticket, returns id and seed, and rate-limits like scores', async () => {
  const before = Date.now();
  const res = await postRunStart('198.51.100.140');
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  assert.equal(body.ok, true);
  assert.match(body.runId, /^run_[0-9a-f]{32}$/);
  assert.equal(body.id, body.runId);
  assert.ok(Number.isInteger(body.seed) && body.seed >= 0 && body.seed <= 65535);
  assert.equal(body.simVersion, 1);
  const row = env.DB.db.prepare('SELECT * FROM runs WHERE id = ?').get(body.runId);
  assert.equal(row.name, null);
  assert.ok(row.started_at >= before && row.started_at <= Date.now());
  assert.equal(row.seed, body.seed);
  assert.equal(row.sim_version, 1);
  assert.equal(row.used, 0);

  // Every start counts in D1; the next one in the same window is allowed up to the limit.
  const second = await postRunStart('198.51.100.140');
  assert.equal(second.status, 200);
  const counter = env.DB.db.prepare('SELECT count FROM rate_limit_counters WHERE key = ?').get('run:198.51.100.140');
  assert.equal(Number(counter.count), 2);

  const other = await postRunStart('198.51.100.141', { name: 'RUNNER' });
  assert.equal(other.status, 200);
  const otherBody = await jsonBody(other);
  const otherRow = env.DB.db.prepare('SELECT * FROM runs WHERE id = ?').get(otherBody.runId);
  assert.equal(otherRow.name, 'RUNNER');

  const method = await worker.fetch(req('/api/runs/start'), env);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'POST');
  const bad = await postRunStart('198.51.100.142', '{bad');
  assert.equal(bad.status, 400);
  assert.deepEqual(await jsonBody(bad), { ok: false, error: 'bad_json' });
  const noDb = await worker.fetch(req('/api/runs/start', { method: 'POST' }), { ASSETS: env.ASSETS });
  assert.equal(noDb.status, 503);
  assert.deepEqual(await jsonBody(noDb), { ok: false, error: 'storage_unavailable' });
});

test('run tickets reject unknown_run, run_used, too_fast, score_too_high and over RUN_CAP', async () => {
  // unknown_run
  const unknown = await worker.fetch(
    postBody(
      { name: 'TICK', score: 100, mode: 'infinite', durationMs: 10_000, runId: 'run_missing' },
      '198.51.100.101',
    ),
    env,
  );
  assert.equal(unknown.status, 400);
  assert.deepEqual(await jsonBody(unknown), { ok: false, error: 'unknown_run' });
  assert.equal(countRows(), 0);

  // too_fast: elapsed time is shorter than durationMs - 5000.
  const run = await startRun('198.51.100.102');
  const fast = await worker.fetch(
    postBody(
      { name: 'TICK', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '198.51.100.102',
    ),
    env,
  );
  assert.equal(fast.status, 400);
  assert.deepEqual(await jsonBody(fast), { ok: false, error: 'too_fast' });
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId).used, 0);
  assert.equal(countRows(), 0);

  // After enough real time, the same ticket scores once.
  env.DB.db.prepare('UPDATE runs SET started_at = started_at - ? WHERE id = ?').run(10_000, run.runId);
  const accepted = await worker.fetch(
    postBody(
      { name: 'TICK', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '198.51.100.102',
    ),
    env,
  );
  assert.equal(accepted.status, 200);
  assert.equal((await jsonBody(accepted)).ok, true);
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId).used, 1);
  assert.equal(countRows(), 1);

  // run_used: one score per run, ever.
  const again = await worker.fetch(
    postBody(
      { name: 'TICK2', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '198.51.100.103',
    ),
    env,
  );
  assert.equal(again.status, 409);
  assert.deepEqual(await jsonBody(again), { ok: false, error: 'run_used' });
  assert.equal(countRows(), 1);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) AS n FROM scores WHERE run_id = ?').get(run.runId).n, 1);

  // score_too_high against the plausible maximum for the duration.
  const highRun = await startRun('198.51.100.104', 10_000);
  const cap = maxLeaderboardScoreAt(10_000);
  const tooHigh = await worker.fetch(
    postBody(
      { name: 'HIGH', score: cap + 1, mode: 'infinite', durationMs: 10_000, runId: highRun.runId, seed: highRun.seed, simVersion: 1 },
      '198.51.100.104',
    ),
    env,
  );
  assert.equal(tooHigh.status, 400);
  assert.deepEqual(await jsonBody(tooHigh), { ok: false, error: 'score_too_high' });
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(highRun.runId).used, 0);
  assert.equal(countRows(), 1);

  // durationMs above RUN_CAP is rejected with the existing duration error.
  const long = await worker.fetch(
    postBody({ name: 'LONG', score: 100, mode: 'infinite', durationMs: RUN_CAP + 1 }, '198.51.100.105'),
    env,
  );
  assert.equal(long.status, 400);
  assert.deepEqual(await jsonBody(long), { ok: false, error: 'invalid_duration' });
  assert.equal(countRows(), 1);
});

test('run tickets reject missing or mismatched seed and sim_version (400) without consuming the ticket', async () => {
  const run = await startRun('198.51.100.160', 10_000);
  const cases = [
    { name: 'NOSEED', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, simVersion: 1 },
    { name: 'NOSIM', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed },
    { name: 'BADSEED', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed + 1, simVersion: 1 },
    { name: 'BADSIM', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed, simVersion: 2 },
    { name: 'STRSEED', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: String(run.seed), simVersion: 1 },
  ];
  let index = 0;
  for (const body of cases) {
    const res = await worker.fetch(postBody(body, `198.51.100.${161 + index++}`), env);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await jsonBody(res), { ok: false, error: 'run_mismatch' });
  }
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId).used, 0);
  assert.equal(countRows(), 0);

  // snake_case sim_version is accepted and the ticket still scores once.
  const ok = await worker.fetch(
    postBody(
      { name: 'SNAKE', score: 100, mode: 'infinite', durationMs: 10_000, runId: run.runId, seed: run.seed, sim_version: 1 },
      '198.51.100.170',
    ),
    env,
  );
  assert.equal(ok.status, 200);
  assert.equal(countRows(), 1);
});

test('verified happy path: run ticket score enters the top 20 with the same response shape', async () => {
  const run = await startRun('198.51.100.110', 90_000);
  const res = await worker.fetch(
    postBody(
      { name: 'VERIFIED', score: 5000, mode: 'infinite', durationMs: 90_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '198.51.100.110',
    ),
    env,
  );
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  assert.deepEqual(Object.keys(body).sort(), ['best', 'ok', 'rank', 'rows', 'total']);
  assert.equal(body.ok, true);
  assert.equal(body.rank, 1);
  assert.equal(body.best, 5000);
  assert.equal(body.total, 1);
  assert.equal(body.rows.length, 1);
  assert.equal(body.rows[0].name, 'VERIFIED');
  assert.equal(body.rows[0].score, 5000);
  assert.deepEqual(Object.keys(body.rows[0]).sort(), ['mode', 'name', 'rank', 'score', 'steady', 'when']);
  const stored = env.DB.db.prepare('SELECT * FROM scores').get();
  assert.equal(stored.verified, 1);
  assert.equal(stored.run_id, run.runId);
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId).used, 1);

  // An unverified old-client row stays out of the top 20 even with a higher score.
  const today = new Date().toISOString().slice(0, 10);
  insertRow({ name: 'LEGACYBAD', score: 99_999, createdAt: 1000, day: today, verified: 0 });
  const board = await jsonBody(await worker.fetch(req('/api/scores?period=all'), env));
  assert.equal(board.total, 1);
  assert.deepEqual(board.rows.map((r) => r.name), ['VERIFIED']);
  const todayBoard = await jsonBody(await worker.fetch(req('/api/scores?period=today'), env));
  assert.equal(todayBoard.total, 1);
  assert.deepEqual(todayBoard.rows.map((r) => r.name), ['VERIFIED']);
});

test('double submit with the same run id can only score once', async () => {
  const run = await startRun('198.51.100.120', 60_000);
  const [a, b] = await Promise.all([
    worker.fetch(
      postBody({ name: 'D1', score: 1000, mode: 'infinite', durationMs: 60_000, runId: run.runId, seed: run.seed, simVersion: 1 }, '198.51.100.121'),
      env,
    ),
    worker.fetch(
      postBody({ name: 'D2', score: 1000, mode: 'infinite', durationMs: 60_000, runId: run.runId, seed: run.seed, simVersion: 1 }, '198.51.100.122'),
      env,
    ),
  ]);
  const statuses = [a.status, b.status].sort((x, y) => x - y);
  assert.deepEqual(statuses, [200, 409]);
  const bodies = [await jsonBody(a), await jsonBody(b)];
  assert.equal(bodies.filter((body) => body.ok === true).length, 1);
  assert.equal(bodies.filter((body) => body.error === 'run_used').length, 1);
  assert.equal(countRows(), 1);
  assert.equal(env.DB.db.prepare('SELECT used FROM runs WHERE id = ?').get(run.runId).used, 1);
});

test('unverified path: cached client without run id is accepted but kept out of the top 20', async () => {
  const before = Date.now();
  const res = await worker.fetch(
    postBody({ name: 'OLDCLIENT', score: 6000, mode: 'infinite', durationMs: 120_000 }, '198.51.100.130'),
    env,
  );
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  assert.deepEqual(Object.keys(body).sort(), ['best', 'ok', 'rank', 'rows', 'total']);
  assert.equal(body.ok, true);
  assert.equal(body.rank, 0);
  assert.equal(body.best, 6000);
  assert.deepEqual(body.rows, []);
  assert.equal(body.total, 0);
  const stored = env.DB.db.prepare('SELECT * FROM scores').get();
  assert.equal(stored.name, 'OLDCLIENT');
  assert.equal(stored.verified, 0);
  assert.equal(stored.run_id, null);
  assert.ok(stored.created_at >= before && stored.created_at <= Date.now());

  const all = await jsonBody(await worker.fetch(req('/api/scores?period=all'), env));
  assert.deepEqual(all, { rows: [], total: 0 });
  const today = await jsonBody(await worker.fetch(req('/api/scores?period=today'), env));
  assert.deepEqual(today, { rows: [], total: 0 });

  // A verified score still shows normally; the unverified row stays hidden.
  const run = await startRun('198.51.100.131', 120_000);
  const verified = await worker.fetch(
    postBody(
      { name: 'NEWCLIENT', score: 5000, mode: 'infinite', durationMs: 120_000, runId: run.runId, seed: run.seed, simVersion: 1 },
      '198.51.100.131',
    ),
    env,
  );
  assert.equal(verified.status, 200);
  const ok = await jsonBody(verified);
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 1);
  assert.deepEqual(ok.rows.map((r) => r.name), ['NEWCLIENT']);
  assert.equal(countRows(), 2);
});

test('migration 0004 removes QATMP junk rows, keeps legacy real rows and creates runs', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(resolve(process.cwd(), 'migrations/0001_scores.sql'), 'utf8'));
  const insert = db.prepare('INSERT INTO scores (name, score, mode, created_at, day) VALUES (?, ?, ?, ?, ?)');
  insert.run('QATMP-OLD1', 123456, 'infinite', 1000, '2026-12-16');
  insert.run('QATMPR-OLD2', 123456, 'infinite', 2000, '2026-12-16');
  insert.run('Adong', 5231, 'infinite', 3000, '2026-12-16');
  const before = Number(db.prepare('SELECT COUNT(*) AS n FROM scores').get().n);
  const qBefore = Number(db.prepare("SELECT COUNT(*) AS n FROM scores WHERE name LIKE 'QATMP%'").get().n);
  assert.equal(qBefore, 2);

  db.exec(readFileSync(resolve(process.cwd(), 'migrations/0004_run_tickets.sql'), 'utf8'));

  const qAfter = Number(db.prepare("SELECT COUNT(*) AS n FROM scores WHERE name LIKE 'QATMP%'").get().n);
  assert.equal(qBefore - qAfter, 2);
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM scores').get().n), before - 2);
  const rows = db.prepare('SELECT name, verified, run_id FROM scores').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Adong');
  assert.equal(rows[0].verified, 1);
  assert.equal(rows[0].run_id, null);
  const runsCols = db.prepare('PRAGMA table_info(runs)').all().map((r) => r.name);
  assert.deepEqual(runsCols, ['id', 'name', 'started_at', 'seed', 'sim_version', 'used']);
  const usedCol = db.prepare('PRAGMA table_info(runs)').all().find((r) => r.name === 'used');
  assert.equal(String(usedCol.dflt_value), '0');
  const scoreCols = db.prepare('PRAGMA table_info(scores)').all().map((r) => r.name);
  assert.ok(scoreCols.includes('verified') && scoreCols.includes('run_id'));
});

test('Worker ensureSchema upgrades an old local D1 schema and removes QATMP rows', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(resolve(process.cwd(), 'migrations/0001_scores.sql'), 'utf8'));
  const insert = db.prepare('INSERT INTO scores (name, score, mode, created_at, day) VALUES (?, ?, ?, ?, ?)');
  insert.run('QATMP-LEGACY', 123456, 'infinite', 1000, '2026-12-16');
  insert.run('OLDREAL', 4321, 'infinite', 2000, '2026-12-16');
  const legacyEnv = { DB: new FakeD1(db), ASSETS: env.ASSETS };
  const legacyWorker = (await import('../hosting/worker.js?legacy-migration=1')).default;
  const res = await legacyWorker.fetch(req('/api/scores?period=all'), legacyEnv);
  assert.equal(res.status, 200);
  const board = await jsonBody(res);
  assert.equal(board.total, 1);
  assert.deepEqual(board.rows.map((r) => r.name), ['OLDREAL']);
  const start = await legacyWorker.fetch(
    req('/api/runs/start', { method: 'POST', headers: { 'cf-connecting-ip': '198.51.100.150' } }),
    legacyEnv,
  );
  assert.equal(start.status, 200);
  const run = await jsonBody(start);
  assert.match(run.runId, /^run_/);
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(run.runId);
  assert.equal(row.used, 0);
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM scores WHERE name LIKE 'QATMP%'").get().n), 0);
});

test('UGC names: old invalid rows read as Player and submit errors include a code', async () => {
  await ensureSchemaTestReady();
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  insertRow({ name: 'fuck', score: 100, createdAt: now - 3000, day });
  insertRow({ name: 'Old-Name', score: 90, createdAt: now - 2000, day });
  insertRow({ name: 'ALICE', score: 80, createdAt: now - 1000, day });

  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
  const body = await jsonBody(res);
  assert.equal(body.total, 3);
  assert.deepEqual(body.rows.map((r) => r.name), ['Player', 'Player', 'ALICE']);
  assert.ok(!JSON.stringify(body).includes('fuck'));
  assert.ok(!JSON.stringify(body).includes('Old-Name'));

  const blocked = await worker.fetch(
    postBody({ name: 'f_u_c_k', score: 10, mode: 'infinite', durationMs: 10_000 }, '198.51.100.210'),
    env,
  );
  assert.equal(blocked.status, 400);
  assert.deepEqual(await jsonBody(blocked), { ok: false, error: 'invalid_name', code: 'blocked' });
});

test('leaderboard report validates mode and UTC+8 day, counts, and rate-limits before writing', async () => {
  const UTC8 = 8 * 60 * 60 * 1000;
  const dayKey = (ms) => new Date(ms + UTC8).toISOString().slice(0, 10);
  const now = Date.now();
  const today = dayKey(now);
  const yesterday = dayKey(now - 24 * 60 * 60 * 1000);
  const oldDay = dayKey(now - 2 * 24 * 60 * 60 * 1000);
  const report = (body, path = '/api/report', ip = '203.0.113.150') =>
    worker.fetch(
      req(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify(body),
      }),
      env,
    );

  const first = await report({ name: 'ACE', mode: 'infinite', day: today }, '/api/report', '203.0.113.150');
  assert.equal(first.status, 200);
  assert.deepEqual(await jsonBody(first), { ok: true });
  const second = await report({ name: 'ACE', mode: 'infinite', day: today }, '/api/report', '203.0.113.151');
  assert.equal(second.status, 200);
  assert.deepEqual(await jsonBody(second), { ok: true });
  const alias = await report({ name: 'BOB', mode: 'campaign', day: yesterday }, '/api/leaderboard/report', '203.0.113.152');
  assert.equal(alias.status, 200);
  assert.deepEqual(await jsonBody(alias), { ok: true });

  // One IP gets RATE_LIMIT_LIMITS.report reports per window; the next report is rejected inside its handler and writes nothing.
  for (let i = 1; i < RATE_LIMIT_LIMITS.report; i++) {
    const filler = await report({ name: 'FILLER', mode: 'infinite', day: today }, '/api/leaderboard/report', '203.0.113.150');
    assert.equal(filler.status, 200, `filler ${i}`);
  }
  const limited = await report({ name: 'RATE', mode: 'duel', day: today }, '/api/leaderboard/report', '203.0.113.150');
  assert.equal(limited.status, 429);
  assert.deepEqual(await jsonBody(limited), { ok: false, error: 'rate_limited' });
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'RATE'").get().n), 0);

  const row = env.DB.db.prepare("SELECT name, day, count FROM leaderboard_reports WHERE name = 'ACE'").get();
  assert.deepEqual({ ...row }, { name: 'ACE', day: today, count: 2 });
  const columns = env.DB.db.prepare('PRAGMA table_info(leaderboard_reports)').all().map((c) => c.name);
  assert.deepEqual(columns.sort(), ['count', 'day', 'name']);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reports WHERE name = 'ACE'").get().n), 0);

  // Only real modes and today/yesterday in UTC+8 are accepted.
  const badMode = await report({ name: 'BAD1', mode: 'quick', day: today }, '/api/report', '203.0.113.153');
  assert.equal(badMode.status, 400);
  assert.deepEqual(await jsonBody(badMode), { ok: false, error: 'invalid_mode' });
  const missingMode = await report({ name: 'BAD2', day: today }, '/api/leaderboard/report', '203.0.113.154');
  assert.equal(missingMode.status, 400);
  assert.deepEqual(await jsonBody(missingMode), { ok: false, error: 'invalid_mode' });
  const old = await report({ name: 'BAD3', mode: 'infinite', day: oldDay }, '/api/report', '203.0.113.155');
  assert.equal(old.status, 400);
  assert.deepEqual(await jsonBody(old), { ok: false, error: 'invalid_day' });
  const badDate = await report({ name: 'BAD4', mode: 'infinite', day: '2026-02-31' }, '/api/leaderboard/report', '203.0.113.156');
  assert.equal(badDate.status, 400);
  assert.deepEqual(await jsonBody(badDate), { ok: false, error: 'invalid_day' });
  const missingDay = await report({ name: 'BAD5', mode: 'infinite' }, '/api/report', '203.0.113.157');
  assert.equal(missingDay.status, 400);
  assert.deepEqual(await jsonBody(missingDay), { ok: false, error: 'invalid_day' });
  const bad = await report({ name: '', mode: 'infinite', day: today }, '/api/report', '203.0.113.158');
  assert.equal(bad.status, 400);
  assert.deepEqual(await jsonBody(bad), { ok: false, error: 'invalid_name', code: 'empty' });
  assert.equal(Number(env.DB.db.prepare('SELECT COUNT(*) AS n FROM leaderboard_reports').get().n), 3);
  assert.equal(
    Number(env.DB.db.prepare("SELECT count FROM leaderboard_reports WHERE name = 'FILLER'").get().count),
    RATE_LIMIT_LIMITS.report - 1,
  );
});

test('cron purges leaderboard_reports older than 90 days and keeps recent ones', async () => {
  const UTC8 = 8 * 60 * 60 * 1000;
  const dayKey = (ms) => new Date(ms + UTC8).toISOString().slice(0, 10);
  const now = Date.now();
  const insert = env.DB.db.prepare('INSERT INTO leaderboard_reports (name, day, count) VALUES (?, ?, ?)');
  insert.run('OLD', dayKey(now - 91 * 24 * 60 * 60 * 1000), 1);
  insert.run('EDGE', dayKey(now - 89 * 24 * 60 * 60 * 1000), 1);
  const summary = await worker.scheduled({}, env);
  assert.equal(summary.leaderboardReportsDeleted, 1);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'OLD'").get().n), 0);
  assert.equal(Number(env.DB.db.prepare("SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'EDGE'").get().n), 1);
});

async function ensureSchemaTestReady() {
  // The leaderboard schema is created by the first worker request and by reports.
  await worker.fetch(req('/api/scores?period=all'), env);
}

test('weekly board windows start Monday 00:00 UTC+8 from 2026-01-05', () => {
  assert.equal(new Date(WEEK_EPOCH_MS).toISOString(), '2026-01-04T16:00:00.000Z');
  assert.equal(WEEK_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(weekWindow(WEEK_EPOCH_MS - 1), null);
  assert.equal(weekWindow(NaN), null);
  assert.equal(weekWindow(undefined), null);
  assert.deepEqual(weekWindow(WEEK_EPOCH_MS), {
    start: WEEK_EPOCH_MS,
    end: WEEK_EPOCH_MS + WEEK_MS,
  });
  // Sunday 23:59:59.999 UTC+8 is still in the first week.
  const sundayEnd = Date.parse('2026-01-11T23:59:59.999+08:00');
  assert.equal(weekWindow(sundayEnd).start, WEEK_EPOCH_MS);
  // Monday 00:00 UTC+8 starts the next week.
  assert.equal(weekWindow(Date.parse('2026-01-12T00:00:00+08:00')).start, Date.parse('2026-01-12T00:00:00+08:00'));
  // Wednesday 2026-12-16 in UTC+8 belongs to the week starting Monday 2026-12-14.
  assert.equal(
    weekWindow(Date.parse('2026-12-16T00:00:00+08:00')).start,
    Date.parse('2026-12-14T00:00:00+08:00'),
  );
});

test('GET period=week: one verified best row per player, real total, window edges and own rank row', async () => {
  const win = weekWindow(Date.now());
  assert.ok(win);
  const day = new Date(win.start).toISOString().slice(0, 10);
  // ACE's best row is 9000; the lower rows and lowercase duplicate must not list again.
  insertRow({ name: 'ACE', score: 5000, createdAt: win.start + 1000, day });
  insertRow({ name: 'ACE', score: 9000, createdAt: win.start + 2000, day });
  insertRow({ name: 'ACE', score: 3000, createdAt: win.start + 3000, day });
  insertRow({ name: 'ace', score: 100, createdAt: win.start + 4000, day });
  insertRow({ name: 'BETA', score: 8000, createdAt: win.start + 500, day });
  insertRow({ name: 'MODE', score: 8000, mode: 'campaign', createdAt: win.start + 100, day });
  // Never list rows outside the week or unverified rows.
  insertRow({ name: 'GAMMA', score: 7000, createdAt: win.start + 600, day, verified: 0 });
  insertRow({ name: 'LASTWEEK', score: 99999, createdAt: win.start - 1, day });
  insertRow({ name: 'NEXTWEEK', score: 99999, createdAt: win.end, day });

  const plain = await jsonBody(await worker.fetch(req('/api/scores?period=week'), env));
  assert.deepEqual(Object.keys(plain).sort(), ['rows', 'total']);
  assert.equal(plain.total, 3);
  assert.deepEqual(plain.rows.map((r) => r.name), ['ACE', 'MODE', 'BETA']);
  assert.deepEqual(plain.rows.map((r) => r.rank), [1, 2, 3]);
  assert.deepEqual(plain.rows.map((r) => r.score), [9000, 8000, 8000]);
  assert.equal(plain.rows[0].when, win.start + 2000);
  assert.equal(plain.rows[0].mode, 'infinite');
  assert.equal(plain.rows[1].mode, 'campaign');
  for (const row of plain.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['mode', 'name', 'rank', 'score', 'when']);
  }
  assert.ok(!plain.rows.some((r) => ['GAMMA', 'LASTWEEK', 'NEXTWEEK', 'ace'].includes(r.name)));

  const mine = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=ace'), env));
  assert.equal(mine.total, 3);
  assert.equal(mine.rows.length, 3);
  assert.deepEqual(mine.me, {
    rank: 1,
    name: 'ACE',
    score: 9000,
    mode: 'infinite',
    when: win.start + 2000,
  });

  const beta = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=beta'), env));
  assert.equal(beta.me.rank, 3);
  assert.equal(beta.me.score, 8000);

  const ghost = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=GHOST'), env));
  assert.equal(ghost.me, null);
  assert.equal(ghost.total, 3);

  const badName = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=bad!name'), env));
  assert.equal(badName.me, null);
  assert.equal(badName.total, 3);
});

test('GET period=week lists at most 20 real rows, no filler, and returns a real rank row outside top 20', async () => {
  const win = weekWindow(Date.now());
  assert.ok(win);
  const day = new Date(win.start).toISOString().slice(0, 10);
  for (let i = 0; i < 21; i++) {
    insertRow({ name: `P${i}`, score: 100 + i, createdAt: win.start + 1000 + i, day });
  }
  insertRow({ name: 'LOW', score: 50, createdAt: win.start + 500, day });

  const board = await jsonBody(await worker.fetch(req('/api/scores?period=week'), env));
  assert.equal(board.total, 22);
  assert.equal(board.rows.length, 20);
  assert.deepEqual(board.rows.map((r) => r.rank), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok(!board.rows.some((r) => r.name === 'LOW'));
  assert.ok(!board.rows.some((r) => r.name === '' || r.score === 0));

  const low = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=LOW'), env));
  assert.equal(low.rows.length, 20);
  assert.equal(low.total, 22);
  assert.equal(low.me.rank, 22);
  assert.equal(low.me.name, 'LOW');
  assert.equal(low.me.score, 50);
  assert.equal(low.me.when, win.start + 500);
});

test('weekly board is empty before the first week and ignores unverified legacy scores', async () => {
  const realNow = Date.now;
  const early = Date.UTC(2026, 0, 4, 15, 59, 59, 999);
  Date.now = () => early;
  try {
    insertRow({ name: 'EARLY', score: 500, mode: 'infinite', createdAt: Date.UTC(2026, 0, 4, 15, 0, 0), day: '2026-01-04' });
    const board = await jsonBody(await worker.fetch(req('/api/scores?period=week&name=EARLY'), env));
    assert.deepEqual(board, { rows: [], total: 0, me: null });
    const plain = await jsonBody(await worker.fetch(req('/api/scores?period=week'), env));
    assert.deepEqual(plain, { rows: [], total: 0 });
  } finally {
    Date.now = realNow;
  }

  const win = weekWindow(Date.now());
  assert.ok(win);
  insertRow({ name: 'LEGACY', score: 9999, createdAt: win.start + 100, day: '2026-12-16', verified: 0 });
  const after = await jsonBody(await worker.fetch(req('/api/scores?period=week'), env));
  assert.deepEqual(after, { rows: [], total: 0 });
});

test('D1 rate limit counters increment across separate worker instances sharing one D1', async () => {
  const sharedDb = new FakeD1();
  const sharedEnv = { DB: sharedDb, ASSETS: env.ASSETS };
  const workerA = (await import('../hosting/worker.js?isolate=rate-a')).default;
  const workerB = (await import('../hosting/worker.js?isolate=rate-b')).default;
  const realNow = Date.now;
  const now = 1_700_000_000_000;
  Date.now = () => now;
  try {
    const ip = '198.51.100.201';
    const start = (instance) =>
      instance.fetch(
        req('/api/runs/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        }),
        sharedEnv,
      );
    const first = await start(workerA);
    assert.equal(first.status, 200);
    const second = await start(workerB);
    assert.equal(second.status, 200);
    const row = sharedDb.db
      .prepare('SELECT key, window_start, count FROM rate_limit_counters WHERE key = ?')
      .get(`run:${ip}`);
    assert.equal(row.key, `run:${ip}`);
    assert.equal(Number(row.count), 2);
    assert.equal(Number(row.window_start), Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS);
  } finally {
    Date.now = realNow;
  }
});

test('D1 rate limit rejects at limit + 1 and resets on the next fixed window', async () => {
  const realNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;
  try {
    const ip = '198.51.100.202';
    const start = () =>
      worker.fetch(
        req('/api/runs/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        }),
        env,
      );
    for (let i = 0; i < RATE_LIMIT_LIMITS.run; i++) {
      const res = await start();
      assert.equal(res.status, 200, `request ${i + 1}`);
    }
    const blocked = await start();
    assert.equal(blocked.status, 429);
    assert.deepEqual(await jsonBody(blocked), { ok: false, error: 'rate_limited' });
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    const row = env.DB.db.prepare('SELECT count FROM rate_limit_counters WHERE key = ?').get(`run:${ip}`);
    assert.equal(Number(row.count), RATE_LIMIT_LIMITS.run + 1);

    now += RATE_LIMIT_WINDOW_MS;
    const after = await start();
    assert.equal(after.status, 200);
    const resetRow = env.DB.db
      .prepare('SELECT window_start, count FROM rate_limit_counters WHERE key = ?')
      .get(`run:${ip}`);
    assert.equal(Number(resetRow.count), 1);
    assert.equal(Number(resetRow.window_start), Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS);
  } finally {
    Date.now = realNow;
  }
});

test('GET /api/scores edge cache hits within 30 s, misses on a different query, and skips errors and POST', async () => {
  class FakeCache {
    constructor() {
      this.entries = new Map();
      this.puts = 0;
      this.matches = 0;
    }
    async match(request) {
      this.matches++;
      const key = typeof request === 'string' ? request : request.url;
      const entry = this.entries.get(key);
      if (!entry) return undefined;
      if (Date.now() >= entry.expiresAt) {
        this.entries.delete(key);
        return undefined;
      }
      return entry.response.clone();
    }
    async put(request, response) {
      this.puts++;
      const key = typeof request === 'string' ? request : request.url;
      const cacheControl = response.headers.get('cache-control') || '';
      const match = /max-age=(\d+)/.exec(cacheControl);
      const ttlMs = match ? Number(match[1]) * 1000 : 0;
      this.entries.set(key, { response: response.clone(), expiresAt: Date.now() + ttlMs });
    }
  }

  const fakeCache = new FakeCache();
  const hadCaches = 'caches' in globalThis;
  const previousCaches = globalThis.caches;
  globalThis.caches = { default: fakeCache };
  const realNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;
  try {
    const first = await worker.fetch(req('/api/scores?period=all'), env);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await jsonBody(first), { rows: [], total: 0 });
    assert.equal(fakeCache.puts, 1);
    const allKey = 'https://neon-dodge.test/api/scores?period=all';
    assert.ok(fakeCache.entries.has(allKey));
    assert.match(fakeCache.entries.get(allKey).response.headers.get('cache-control'), /max-age=30/);

    const day = new Date(now).toISOString().slice(0, 10);
    insertRow({ name: 'CACHE', score: 500, mode: 'infinite', createdAt: now, day });
    now += 10_000;
    const hit = await worker.fetch(req('/api/scores?period=all'), env);
    assert.equal(hit.status, 200);
    assert.equal(hit.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await jsonBody(hit), { rows: [], total: 0 });
    assert.equal(fakeCache.puts, 1);
    assert.ok(fakeCache.matches >= 2);

    const today = await worker.fetch(req('/api/scores?period=today'), env);
    assert.equal(today.status, 200);
    const todayBody = await jsonBody(today);
    assert.equal(todayBody.total, 1);
    assert.equal(todayBody.rows[0].name, 'CACHE');
    assert.equal(fakeCache.puts, 2);
    assert.ok(fakeCache.entries.has('https://neon-dodge.test/api/scores?period=today'));

    const bad = await worker.fetch(req('/api/scores?period=month'), env);
    assert.equal(bad.status, 400);
    assert.equal(fakeCache.puts, 2);
    const post = await worker.fetch(
      postBody({ name: 'POST', score: 10, mode: 'infinite', durationMs: 10_000 }, '198.51.100.250'),
      env,
    );
    assert.equal(post.status, 200);
    assert.equal(fakeCache.puts, 2);

    now += SCORES_CACHE_TTL_SECONDS * 1000;
    const after = await worker.fetch(req('/api/scores?period=all'), env);
    assert.equal(after.status, 200);
    const afterBody = await jsonBody(after);
    assert.equal(afterBody.total, 1);
    assert.equal(afterBody.rows[0].name, 'CACHE');
    assert.equal(fakeCache.puts, 3);
  } finally {
    Date.now = realNow;
    if (hadCaches) globalThis.caches = previousCaches;
    else delete globalThis.caches;
  }
});
