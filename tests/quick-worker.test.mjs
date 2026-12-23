import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import worker from '../hosting/worker.js';
import { RATE_LIMIT_LIMITS } from '../hosting/worker-internals.js';
import {
  MAX_SCORE_PER_SEC,
  QUICK,
  duelBaseScoreForTime,
  maxScoreAt,
  normalizeMatchId,
  normalizePlayerId,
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
    this.db.exec('BEGIN');
    try {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
}

const env = {
  DB: new FakeD1(),
  assetsCalls: [],
  ASSETS: {
    async fetch(request) {
      env.assetsCalls.push(request.url);
      return new Response('asset', { status: 200 });
    },
  },
};

const clock = { now: 1_000_000 };
const realNow = Date.now;
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const C = 'c'.repeat(32);
const D = 'd'.repeat(32);

const url = (path) => `https://neon-dodge.test${path}`;
const req = (path, init = {}) => new Request(url(path), init);
const post = (path, body) =>
  req(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const getPoll = (playerId, matchId) =>
  req(`/api/quick/poll?playerId=${playerId}${matchId ? `&matchId=${matchId}` : ''}`);
const body = async (res) => res.json();
const count = (sql, ...params) => Number(env.DB.db.prepare(sql).get(...params).n);

const join = async (playerId, name = 'PLAYER') => {
  const res = await worker.fetch(post('/api/quick/join', { playerId, name }), env);
  assert.equal(res.status, 200);
  return body(res);
};
const poll = async (playerId, matchId) => {
  const res = await worker.fetch(getPoll(playerId, matchId), env);
  assert.equal(res.status, 200);
  return body(res);
};
const postRoute = async (route, payload) => {
  const res = await worker.fetch(post(`/api/quick/${route}`, payload), env);
  return { res, data: await body(res) };
};

async function paired(now = clock.now) {
  clock.now = now;
  const first = await join(A, 'ALICE');
  assert.equal(first.searching, true);
  const second = await join(B, 'BOB');
  assert.equal(second.searching, false);
  assert.ok(second.match);
  return second.match;
}

async function racing(now = clock.now) {
  const m = await paired(now);
  clock.now = now + 1000;
  let r = await postRoute('ready', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.status, 'ready');
  clock.now = now + 2000;
  r = await postRoute('ready', { playerId: B, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.status, 'racing');
  return r.data.match;
}

before(async () => {
  Date.now = () => clock.now;
  // First request creates the full schema (scores + quick tables) on the fake D1.
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  clock.now = 2_000_000;
  for (const table of [
    'queue',
    'matches',
    'results',
    'scores',
    'rate_limits',
    'rate_limit_counters',
    'leaderboard_reports',
    'leaderboard_hidden_names',
  ]) {
    env.DB.db.exec(`DELETE FROM ${table}`);
  }
});

test('quick match hides a moderated player name from match rows and keeps scores', async () => {
  env.DB.db.prepare("INSERT INTO leaderboard_hidden_names (name, hidden, hidden_at) VALUES ('alice', 1, ?)").run(clock.now);
  const m = await paired();
  assert.equal(m.you.name, 'BOB');
  assert.equal(m.opponent.name, '');
  const aPoll = await poll(A, m.matchId);
  assert.equal(aPoll.match.you.name, '');
  assert.equal(aPoll.match.opponent.name, 'BOB');
  assert.equal(aPoll.match.opponent.score, 0);
  env.DB.db.prepare("UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'alice'").run();
  const restored = await poll(B, m.matchId);
  assert.equal(restored.match.opponent.name, 'ALICE');
});

test('shared quick rules: measured rate limit, player/match ids and maxScoreAt', () => {
  assert.equal(MAX_SCORE_PER_SEC, 80);
  assert.ok(MAX_SCORE_PER_SEC > 72.9, 'limit has slack over the measured 72.9 pts/s peak');
  assert.equal(maxScoreAt(0), 100);
  assert.equal(maxScoreAt(1000), 180);
  assert.equal(maxScoreAt(300_000), 24_100);
  assert.equal(maxScoreAt(999_999), 24_100);
  assert.equal(QUICK.QUEUE_TTL_MS, 30_000);
  assert.equal(QUICK.READY_TIMEOUT_MS, 10_000);
  assert.equal(QUICK.COUNTDOWN_MS, 3_000);
  assert.equal(QUICK.MATCH_MS, 300_000);
  assert.equal(QUICK.GRACE_MS, 15_000);
  assert.equal(normalizePlayerId(A.toUpperCase()), A);
  assert.equal(normalizePlayerId('abc'), null);
  assert.equal(normalizePlayerId('g'.repeat(32)), null);
  assert.equal(normalizeMatchId('m_0123456789abcdef'), 'm_0123456789abcdef');
  assert.equal(normalizeMatchId('m_xyz'), null);
});

test('join: first player waits; polling slides the 30 s TTL with one write per 5 s', async () => {
  const first = await join(A, 'ALICE');
  assert.equal(first.ok, true);
  assert.equal(first.searching, true);
  assert.equal(first.match, null);
  assert.equal(typeof first.serverTime, 'number');
  assert.equal(first.serverTime, clock.now);
  assert.equal(count("SELECT COUNT(*) AS n FROM queue WHERE player_id = ? AND state = 'waiting'", A), 1);

  // Poll before 5 s does not write last_seen_at.
  const t0 = clock.now;
  clock.now += 4000;
  let p = await poll(A);
  assert.equal(p.searching, true);
  assert.equal(p.match, null);
  assert.equal(Number(env.DB.db.prepare('SELECT last_seen_at FROM queue WHERE player_id = ?').get(A).last_seen_at), t0);

  // Poll after 5 s slides TTL.
  clock.now += 2000;
  p = await poll(A);
  assert.equal(p.searching, true);
  const q = env.DB.db.prepare('SELECT last_seen_at, expires_at FROM queue WHERE player_id = ?').get(A);
  assert.equal(Number(q.last_seen_at), clock.now);
  assert.equal(Number(q.expires_at), clock.now + QUICK.QUEUE_TTL_MS);

  // Poll after expiry drops the row and reports idle.
  clock.now += QUICK.QUEUE_TTL_MS + 1;
  p = await poll(A);
  assert.equal(p.searching, false);
  assert.equal(p.match, null);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue'), 0);
});

test('join pairing: one atomic match, both sides see it, claimed join returns the same match', async () => {
  const m = await paired();
  assert.match(m.matchId, /^m_[0-9a-f]{16}$/);
  assert.ok(Number.isInteger(m.seed) && m.seed >= 0 && m.seed <= 65535);
  assert.equal(m.target, 0);
  assert.equal(m.status, 'ready');
  assert.equal(m.startAt, null);
  assert.equal(m.endsAt, null);
  assert.equal(m.deadlineAt, null);
  assert.equal(m.you.name, 'BOB');
  assert.equal(m.you.side, 'b');
  assert.equal(m.opponent.name, 'ALICE');
  assert.equal(m.opponent.side, 'a');
  assert.equal(m.you.ready, false);
  assert.equal(m.opponent.ready, false);
  assert.equal(m.winner, null);
  assert.equal(m.reason, null);
  assert.equal(m.rematchClosed, false);
  assert.equal(count("SELECT COUNT(*) AS n FROM matches WHERE status = 'ready'"), 1);

  const aPoll = await poll(A);
  assert.ok(aPoll.match);
  assert.equal(aPoll.match.matchId, m.matchId);
  assert.equal(aPoll.match.you.side, 'a');
  assert.equal(aPoll.match.you.name, 'ALICE');
  assert.equal(aPoll.match.opponent.name, 'BOB');

  // Joining again while claimed returns the same match, never a second pair.
  const again = await join(B, 'BOB');
  assert.equal(again.searching, false);
  assert.equal(again.match.matchId, m.matchId);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 1);

  // Only one waiting player cannot create a match.
  const c1 = await join(C, 'CARA');
  assert.equal(c1.searching, true);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 1);
  const d1 = await join(D, 'DAN');
  assert.equal(d1.searching, false);
  assert.notEqual(d1.match.matchId, m.matchId);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 2);
  assert.equal(count("SELECT COUNT(*) AS n FROM queue WHERE state = 'claimed'"), 4);
});

test('join pairing deletes expired waiting rows before matching', async () => {
  const old = clock.now - QUICK.QUEUE_TTL_MS - 1;
  env.DB.db
    .prepare("INSERT INTO queue (player_id, username, state, created_at, expires_at, last_seen_at) VALUES (?, 'OLD', 'waiting', ?, ?, ?)")
    .run(C, old, old + QUICK.QUEUE_TTL_MS, old);
  const res = await join(A, 'ALICE');
  assert.equal(res.searching, true);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE player_id = ?', C), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM queue WHERE player_id = ? AND state = 'waiting'", A), 1);
});

test('cancel: idle cancel removes the waiting row; cancel while claimed returns the match', async () => {
  await join(A, 'ALICE');
  let r = await postRoute('cancel', { playerId: A });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.cancelled, true);
  assert.equal(r.data.match, null);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue'), 0);

  const m = await paired();
  r = await postRoute('cancel', { playerId: A });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.cancelled, false);
  assert.ok(r.data.match);
  assert.equal(r.data.match.matchId, m.matchId);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE player_id = ?', A), 1);
});

test('ready: first stays ready, second starts a 3 s countdown with 300 s cap and 15 s grace', async () => {
  const m = await paired();
  clock.now += 1000;
  let r = await postRoute('ready', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.status, 'ready');
  assert.equal(r.data.match.you.ready, true);
  assert.equal(r.data.match.opponent.ready, false);
  assert.equal(r.data.match.startAt, null);

  clock.now += 1000;
  const readyAt = clock.now;
  r = await postRoute('ready', { playerId: B, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  const racing = r.data.match;
  assert.equal(racing.status, 'racing');
  assert.equal(racing.you.side, 'b');
  assert.equal(racing.you.ready, true);
  assert.equal(racing.opponent.ready, true);
  assert.equal(racing.startAt, readyAt + 3000);
  assert.equal(racing.endsAt, racing.startAt + 300_000);
  assert.equal(racing.deadlineAt, racing.endsAt + 15_000);

  // Idempotent ready after racing.
  r = await postRoute('ready', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.status, 'racing');
  assert.equal(r.data.match.startAt, racing.startAt);
});

test('ready timeout: at created_at + 10 s abandon and requeue the ready survivor', async () => {
  const m = await paired();
  clock.now += 1000;
  await postRoute('ready', { playerId: A, matchId: m.matchId });
  // Move to exactly created_at (2_000_000) + 10 s.
  clock.now = 2_000_000 + QUICK.READY_TIMEOUT_MS;
  let p = await poll(A, m.matchId);
  assert.equal(p.searching, true);
  assert.equal(p.match, null);
  assert.equal(p.requeued, true);
  assert.equal(p.reason, 'ready_timeout');
  let row = env.DB.db.prepare('SELECT status, reason FROM matches WHERE match_id = ?').get(m.matchId);
  assert.equal(row.status, 'abandoned');
  assert.equal(row.reason, 'ready_timeout');
  let q = env.DB.db.prepare('SELECT state, match_id, created_at, expires_at FROM queue WHERE player_id = ?').get(A);
  assert.equal(q.state, 'waiting');
  assert.equal(q.match_id, null);
  assert.equal(Number(q.expires_at), clock.now + QUICK.QUEUE_TTL_MS);

  // The non-ready side is not requeued and sees the abandoned match.
  p = await poll(B, m.matchId);
  assert.equal(p.searching, false);
  assert.equal(p.match.status, 'abandoned');
  q = env.DB.db.prepare('SELECT state FROM queue WHERE player_id = ?').get(B);
  assert.equal(q.state, 'claimed');
});

test('leave before start abandons and requeues the other side', async () => {
  const m = await paired();
  clock.now += 500;
  let r = await postRoute('leave', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.left, true);
  assert.equal(env.DB.db.prepare('SELECT status, reason FROM matches WHERE match_id = ?').get(m.matchId).status, 'abandoned');
  const bPoll = await poll(B, m.matchId);
  assert.equal(bPoll.searching, true);
  assert.equal(bPoll.requeued, true);
  assert.equal(bPoll.match, null);
  assert.equal(env.DB.db.prepare('SELECT state FROM queue WHERE player_id = ?').get(B).state, 'waiting');
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE player_id = ?', A), 0);
});

test('leave during the 3 s countdown also abandons and requeues the survivor', async () => {
  const m = await paired();
  clock.now += 1000;
  await postRoute('ready', { playerId: A, matchId: m.matchId });
  clock.now += 1000;
  const r = await postRoute('ready', { playerId: B, matchId: m.matchId });
  assert.equal(r.data.match.status, 'racing');
  clock.now += 1000; // still before startAt = readyAt + 3000
  const left = await postRoute('leave', { playerId: B, matchId: m.matchId });
  assert.equal(left.res.status, 200);
  assert.equal(env.DB.db.prepare('SELECT status FROM matches WHERE match_id = ?').get(m.matchId).status, 'abandoned');
  const p = await poll(A, m.matchId);
  assert.equal(p.searching, true);
  assert.equal(p.requeued, true);
});

test('progress rules: rate limit, time slack, monotonic values, 400 ms minimum and final immutability', async () => {
  const m = await racing();
  const start = m.startAt;
  clock.now = start + 2000; // elapsed 2000 ms
  let r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 200, tMs: 1500 });
  assert.equal(r.res.status, 200);
  // The server computes the accepted score from tMs, not the client value.
  assert.equal(r.data.match.you.score, duelBaseScoreForTime(1500));
  assert.equal(r.data.match.you.tMs, 1500);
  assert.equal(r.data.match.you.final, 0);
  assert.equal(r.data.match.you.finished, 0);

  // Within 400 ms -> 429 too_fast.
  clock.now += 200;
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 210, tMs: 1600 });
  assert.equal(r.res.status, 429);
  assert.equal(r.data.error, 'too_fast');

  // Stored values never go down.
  clock.now += 500;
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 190, tMs: 1400 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'stale');
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 150, tMs: 1300 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'stale');

  // Score above the rate limit for tMs.
  clock.now += 500;
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: maxScoreAt(1700) + 1, tMs: 1700 });
  assert.equal(r.res.status, 400);
  assert.equal(r.data.error, 'invalid_score');

  // tMs too far ahead of server elapsed time.
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 100, tMs: 6000 });
  assert.equal(r.res.status, 400);
  assert.equal(r.data.error, 'invalid_time');

  // Not a side, bad integer, not racing.
  r = await postRoute('progress', { playerId: C, matchId: m.matchId, score: 100, tMs: 1700 });
  assert.equal(r.res.status, 403);
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 10.5, tMs: 1700 });
  assert.equal(r.res.status, 400);
  clock.now = 5_000_000;
  await join(C, 'CARA');
  const readyMatch = (await join(D, 'DAN')).match;
  r = await postRoute('progress', { playerId: C, matchId: readyMatch.matchId, score: 0, tMs: 0 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'not_racing');

  // Valid update after 400 ms.
  clock.now = start + 4000;
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 300, tMs: 3000 });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.you.score, duelBaseScoreForTime(3000));
  assert.equal(r.data.match.you.tMs, 3000);

  // Final result locks the row: later result/progress are rejected and the row stays unchanged.
  r = await postRoute('result', { playerId: A, matchId: m.matchId, score: 320, tMs: 3200 });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.you.final, 1);
  assert.equal(r.data.match.you.finished, 1);
  assert.equal(r.data.match.status, 'racing');
  r = await postRoute('result', { playerId: A, matchId: m.matchId, score: 100, tMs: 3500 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'already_submitted');
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 100, tMs: 3600 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'already_submitted');
  const saved = env.DB.db.prepare('SELECT score, t_ms, final, finished FROM results WHERE match_id = ? AND player_id = ?').get(m.matchId, A);
  assert.equal(Number(saved.score), duelBaseScoreForTime(3200));
  assert.equal(Number(saved.t_ms), 3200);
  assert.equal(Number(saved.final), 1);
  assert.equal(Number(saved.finished), 1);
});

test('result: highest final score wins, equal scores draw, second final closes the match', async () => {
  let m = await racing();
  clock.now = m.startAt + 4000;
  let r = await postRoute('result', { playerId: A, matchId: m.matchId, score: 220, tMs: 3000 });
  assert.equal(r.res.status, 200);
  r = await postRoute('result', { playerId: B, matchId: m.matchId, score: 180, tMs: 2800 });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.status, 'finished');
  assert.equal(r.data.match.winner, 'a');
  assert.equal(r.data.match.reason, 'finished');
  assert.equal(r.data.match.you.final, 1);
  assert.equal(r.data.match.opponent.final, 1);
  // Late result after finish.
  const late = await postRoute('result', { playerId: A, matchId: m.matchId, score: 230, tMs: 3100 });
  assert.equal(late.res.status, 409);
  assert.equal(late.data.error, 'already_submitted');

  m = await racing();
  clock.now = m.startAt + 4000;
  await postRoute('result', { playerId: A, matchId: m.matchId, score: 150, tMs: 2000 });
  r = await postRoute('result', { playerId: B, matchId: m.matchId, score: 150, tMs: 2000 });
  assert.equal(r.data.match.status, 'finished');
  assert.equal(r.data.match.winner, 'draw');
});

test('deadline finalize: missing sides keep last score with finished=0; late result is 409', async () => {
  const m = await racing();
  clock.now = m.startAt + 3000;
  let r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 240, tMs: 2500 });
  assert.equal(r.res.status, 200);
  clock.now = m.startAt + 4000;
  r = await postRoute('progress', { playerId: B, matchId: m.matchId, score: 120, tMs: 2000 });
  assert.equal(r.res.status, 200);

  clock.now = m.deadlineAt + 1;
  // A late result is rejected and finalizes the match.
  r = await postRoute('result', { playerId: A, matchId: m.matchId, score: 300, tMs: 2900 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'late');
  const row = env.DB.db.prepare('SELECT status, winner, reason, finished_at FROM matches WHERE match_id = ?').get(m.matchId);
  assert.equal(row.status, 'finished');
  assert.equal(row.winner, 'a');
  assert.equal(row.reason, 'deadline');
  assert.equal(Number(row.finished_at), clock.now);
  const a = env.DB.db.prepare('SELECT score, t_ms, final, finished FROM results WHERE match_id = ? AND player_id = ?').get(m.matchId, A);
  const b = env.DB.db.prepare('SELECT score, t_ms, final, finished FROM results WHERE match_id = ? AND player_id = ?').get(m.matchId, B);
  assert.deepEqual({ ...a }, { score: duelBaseScoreForTime(2500), t_ms: 2500, final: 1, finished: 0 });
  assert.deepEqual({ ...b }, { score: duelBaseScoreForTime(2000), t_ms: 2000, final: 1, finished: 0 });
  const p = await poll(A, m.matchId);
  assert.equal(p.match.status, 'finished');
  assert.equal(p.match.winner, 'a');
  assert.equal(p.match.you.final, 1);
  assert.equal(p.match.you.finished, 0);
  // Progress after finalize is late.
  r = await postRoute('progress', { playerId: A, matchId: m.matchId, score: 245, tMs: 2600 });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'already_submitted');
});

test('poll finalizes a racing match past its deadline lazily', async () => {
  const m = await racing();
  clock.now = m.deadlineAt + 10;
  const p = await poll(B, m.matchId);
  assert.equal(p.match.status, 'finished');
  assert.equal(p.match.winner, 'draw');
  assert.equal(p.match.reason, 'deadline');
  assert.equal(env.DB.db.prepare('SELECT status FROM matches WHERE match_id = ?').get(m.matchId).status, 'finished');
});

test('rematch: both clicks create a linked ready match; poll follows it; first click waits', async () => {
  const m = await racing();
  clock.now = m.startAt + 4000;
  await postRoute('result', { playerId: A, matchId: m.matchId, score: 220, tMs: 3000 });
  let r = await postRoute('result', { playerId: B, matchId: m.matchId, score: 180, tMs: 2800 });
  assert.equal(r.data.match.status, 'finished');

  clock.now += 1000;
  r = await postRoute('rematch', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.matchId, m.matchId);
  assert.equal(r.data.match.you.rematch, true);
  assert.equal(r.data.match.opponent.rematch, false);

  clock.now += 1000;
  r = await postRoute('rematch', { playerId: B, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  const next = r.data.match;
  assert.notEqual(next.matchId, m.matchId);
  assert.match(next.matchId, /^m_[0-9a-f]{16}$/);
  assert.equal(next.status, 'ready');
  assert.equal(next.parentId, undefined);
  assert.deepEqual(
    { a: next.you.side === 'a' ? next.you.name : next.opponent.name, b: next.you.side === 'b' ? next.you.name : next.opponent.name },
    { a: 'ALICE', b: 'BOB' },
  );
  assert.equal(next.you.ready, false);
  assert.equal(next.opponent.ready, false);
  const old = env.DB.db.prepare('SELECT rematch_match, rematch_a, rematch_b, rematch_at FROM matches WHERE match_id = ?').get(m.matchId);
  assert.equal(old.rematch_match, next.matchId);
  assert.equal(Number(old.rematch_a), 1);
  assert.equal(Number(old.rematch_b), 1);
  assert.equal(Number(old.rematch_at), clock.now);
  const newRow = env.DB.db.prepare('SELECT parent_id FROM matches WHERE match_id = ?').get(next.matchId);
  assert.equal(newRow.parent_id, m.matchId);

  // A polling the old match id follows the rematch.
  const p = await poll(A, m.matchId);
  assert.equal(p.match.matchId, next.matchId);
  assert.equal(p.match.status, 'ready');
  // Re-clicking rematch is idempotent and returns the same new match.
  r = await postRoute('rematch', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.matchId, next.matchId);
});

test('rematch closed: leaving the result screen shows RIVAL LEFT and blocks rematch', async () => {
  const m = await racing();
  clock.now = m.startAt + 4000;
  await postRoute('result', { playerId: A, matchId: m.matchId, score: 220, tMs: 3000 });
  await postRoute('result', { playerId: B, matchId: m.matchId, score: 180, tMs: 2800 });
  clock.now += 1000;
  const left = await postRoute('leave', { playerId: B, matchId: m.matchId });
  assert.equal(left.res.status, 200);
  const p = await poll(A, m.matchId);
  assert.equal(p.match.rematchClosed, true);
  const r = await postRoute('rematch', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 409);
  assert.equal(r.data.error, 'rematch_closed');
});

test('leave during racing locks the leaver with last score (finished=0)', async () => {
  const m = await racing();
  clock.now = m.startAt + 3000;
  await postRoute('progress', { playerId: A, matchId: m.matchId, score: 180, tMs: 2000 });
  clock.now += 500;
  let r = await postRoute('leave', { playerId: A, matchId: m.matchId });
  assert.equal(r.res.status, 200);
  assert.equal(r.data.match.you.final, 1);
  assert.equal(r.data.match.you.finished, 0);
  assert.equal(r.data.match.you.score, duelBaseScoreForTime(2000));
  const row = env.DB.db.prepare('SELECT score, final, finished FROM results WHERE match_id = ? AND player_id = ?').get(m.matchId, A);
  assert.deepEqual({ ...row }, { score: duelBaseScoreForTime(2000), final: 1, finished: 0 });
  // B finalizes and wins by score.
  clock.now += 500;
  r = await postRoute('result', { playerId: B, matchId: m.matchId, score: 200, tMs: 2500 });
  assert.equal(r.data.match.status, 'finished');
  assert.equal(r.data.match.winner, 'b');
});

test('cron: drops stale queue, abandons timed-out ready + requeues survivor, finalizes racing, deletes old finished', async () => {
  // 2. Ready match older than 10 s with A ready -> abandon, requeue A.
  const readyRow = await paired();
  clock.now += 1000;
  await postRoute('ready', { playerId: A, matchId: readyRow.matchId });
  const readyCreated = 2_000_000;

  // 3. Racing match past deadline -> finalize with last score.
  clock.now = 2_000_000 + 5000;
  await join(C, 'CARA');
  const m = (await join(D, 'DAN')).match;
  clock.now += 1000;
  await postRoute('ready', { playerId: C, matchId: m.matchId });
  clock.now += 1000;
  const started = await postRoute('ready', { playerId: D, matchId: m.matchId });
  const racingMatch = started.data.match;
  clock.now = racingMatch.startAt + 2500;
  await postRoute('progress', { playerId: C, matchId: m.matchId, score: 180, tMs: 2000 });

  // 1. Stale waiting row (still valid at join time, expired before cron).
  const cronAt = 2_000_000 + QUICK.READY_TIMEOUT_MS + 1;
  const staleExpires = cronAt - 1;
  env.DB.db
    .prepare("INSERT INTO queue (player_id, username, state, created_at, expires_at, last_seen_at) VALUES (?, 'STALE', 'waiting', ?, ?, ?)")
    .run('e'.repeat(32), staleExpires - QUICK.QUEUE_TTL_MS, staleExpires, staleExpires - QUICK.QUEUE_TTL_MS);

  // 4. Old finished match (> 24 h) with results, and a recent finished match.
  const oldAt = clock.now - 25 * 60 * 60 * 1000;
  env.DB.db
    .prepare(
      "INSERT INTO matches (match_id, parent_id, seed, target, player_a, player_b, name_a, name_b, status, created_at, start_at, ends_at, deadline_at, ready_a, ready_b, finished_at, winner, reason, rematch_a, rematch_b, rematch_closed) " +
        "VALUES ('m_0000000000000001', NULL, 1, 0, ?, ?, 'A', 'B', 'finished', ?, ?, ?, ?, 1, 1, ?, 'a', 'finished', 0, 0, 0)",
    )
    .run(C, D, oldAt, oldAt, oldAt + 300000, oldAt + 315000, oldAt + 400000);
  env.DB.db
    .prepare("INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at) VALUES ('m_0000000000000001', ?, 'a', 100, 1000, 1, 1, ?)")
    .run(C, oldAt);

  clock.now = cronAt;
  const summary = await worker.scheduled({}, env);
  assert.equal(summary.queueDropped, 1);
  assert.equal(summary.readyAbandoned, 1);
  assert.equal(env.DB.db.prepare('SELECT status FROM matches WHERE match_id = ?').get(readyRow.matchId).status, 'abandoned');
  assert.equal(env.DB.db.prepare('SELECT status, reason FROM matches WHERE match_id = ?').get(readyRow.matchId).reason, 'ready_timeout');
  const aq = env.DB.db.prepare('SELECT state, match_id FROM queue WHERE player_id = ?').get(A);
  assert.equal(aq.state, 'waiting');
  assert.equal(aq.match_id, null);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE player_id = ?', 'e'.repeat(32)), 0);

  // Racing match was not yet past deadline at this clock; advance and run cron again.
  clock.now = racingMatch.deadlineAt + 1;
  const summary2 = await worker.scheduled({}, env);
  assert.ok(summary2.racingFinalized >= 1);
  const fin = env.DB.db.prepare('SELECT status, winner, reason FROM matches WHERE match_id = ?').get(m.matchId);
  assert.equal(fin.status, 'finished');
  assert.equal(fin.winner, 'a');
  assert.equal(fin.reason, 'deadline');
  const ar = env.DB.db.prepare('SELECT score, final, finished FROM results WHERE match_id = ? AND player_id = ?').get(m.matchId, C);
  assert.deepEqual({ ...ar }, { score: duelBaseScoreForTime(2000), final: 1, finished: 0 });

  // Old finished match + results removed; recent finished match kept.
  assert.equal(count("SELECT COUNT(*) AS n FROM matches WHERE match_id = 'm_0000000000000001'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM results WHERE match_id = 'm_0000000000000001'"), 0);
  assert.ok(count('SELECT COUNT(*) AS n FROM matches') >= 1);
});

test('old finished rows: kept under 24 h, deleted over 24 h by cron', async () => {
  const now = 10_000_000;
  clock.now = now;
  const recentAt = now - 23 * 60 * 60 * 1000;
  const oldAt = now - 25 * 60 * 60 * 1000;
  const insert = (id, at) => {
    env.DB.db
      .prepare(
        "INSERT INTO matches (match_id, seed, target, player_a, player_b, name_a, name_b, status, created_at, finished_at, winner, reason) VALUES (?, 1, 0, ?, ?, 'A', 'B', 'finished', ?, ?, 'a', 'finished')",
      )
      .run(id, A, B, at, at);
    env.DB.db
      .prepare("INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at) VALUES (?, ?, 'a', 10, 100, 1, 1, ?)")
      .run(id, A, at);
  };
  insert('m_00000000000000aa', recentAt);
  insert('m_00000000000000bb', oldAt);
  const summary = await worker.scheduled({}, env);
  assert.equal(summary.oldDeleted, 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM matches WHERE match_id = 'm_00000000000000aa'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM matches WHERE match_id = 'm_00000000000000bb'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM results WHERE match_id = 'm_00000000000000aa'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM results WHERE match_id = 'm_00000000000000bb'"), 0);
});

test('quick routes: JSON no-store, serverTime on every 200, method and body errors do not break /api/scores', async () => {
  const res = await worker.fetch(post('/api/quick/join', { playerId: 'bad' }), env);
  assert.equal(res.status, 400);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await body(res)).error, 'invalid_player');

  const res2 = await worker.fetch(req('/api/quick/join'), env);
  assert.equal(res2.status, 405);
  assert.equal((await body(res2)).error, 'method_not_allowed');

  const res3 = await worker.fetch(post('/api/quick/join', '{bad'), env);
  assert.equal(res3.status, 400);
  assert.equal((await body(res3)).error, 'bad_json');

  const res4 = await worker.fetch(req('/api/quick/nope'), env);
  assert.equal(res4.status, 404);

  const ok = await worker.fetch(getPoll(A), env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.equal(typeof (await body(ok)).serverTime, 'number');

  const scores = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(scores.status, 200);
  assert.deepEqual(await body(scores), { rows: [], total: 0 });
});

test('cron prune: deletes old scores and reports, keeps recent, and runs idempotently', async () => {
  const now = 20_000_000;
  clock.now = now;
  const oldAt = now - 181 * 24 * 60 * 60 * 1000;
  const recentAt = now - 10 * 24 * 60 * 60 * 1000;
  const insertScore = (name, at) =>
    env.DB.db
      .prepare('INSERT INTO scores (name, score, mode, created_at, day) VALUES (?, ?, ?, ?, ?)')
      .run(name, 1000, 'infinite', at, new Date(at).toISOString().slice(0, 10));
  insertScore('OLD', oldAt);
  insertScore('RECENT', recentAt);
  env.DB.db
    .prepare('INSERT INTO reports (name, reason, source, created_at) VALUES (?, ?, ?, ?)')
    .run('OLDREPORT', '', 'other', oldAt);
  env.DB.db
    .prepare('INSERT INTO reports (name, reason, source, created_at) VALUES (?, ?, ?, ?)')
    .run('NEWREPORT', '', 'other', recentAt);
  const insertRun = env.DB.db.prepare(
    'INSERT INTO runs (id, name, started_at, seed, sim_version, used) VALUES (?, ?, ?, ?, ?, 1)',
  );
  insertRun.run('run_old', 'OLD', oldAt, 1, 1);
  insertRun.run('run_recent', 'RECENT', recentAt, 1, 1);

  const summary = await worker.scheduled({}, env);
  assert.equal(summary.scoresDeleted, 1);
  assert.equal(summary.runsDeleted, 1);
  assert.equal(summary.reportsDeleted, 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM runs WHERE id = 'run_old'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM runs WHERE id = 'run_recent'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM scores WHERE name = 'OLD'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM scores WHERE name = 'RECENT'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM reports WHERE name = 'OLDREPORT'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM reports WHERE name = 'NEWREPORT'"), 1);

  // A second run at the same time deletes nothing (idempotent).
  const again = await worker.scheduled({}, env);
  assert.equal(again.scoresDeleted, 0);
  assert.equal(again.runsDeleted, 0);
  assert.equal(again.reportsDeleted, 0);
  assert.equal(again.oldDeleted, 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM scores WHERE name = 'RECENT'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM runs WHERE id = 'run_recent'"), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM reports WHERE name = 'NEWREPORT'"), 1);
});

test('quick write actions and poll have separate rate-limit buckets', async () => {
  const postIp = '192.0.2.90';
  const postAs = (path, payload) =>
    worker.fetch(
      req(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': postIp },
        body: JSON.stringify(payload),
      }),
      env,
    );
  for (let i = 0; i < RATE_LIMIT_LIMITS.quick_cancel; i++) {
    const res = await postAs('/api/quick/cancel', { playerId: A });
    assert.equal(res.status, 200, `cancel ${i + 1}`);
  }
  const blockedCancel = await postAs('/api/quick/cancel', { playerId: A });
  assert.equal(blockedCancel.status, 429);
  assert.equal((await body(blockedCancel)).error, 'rate_limited');

  // A different IP is unaffected; poll has its own 180/min bucket.
  const pollIp = '192.0.2.91';
  for (let i = 0; i < RATE_LIMIT_LIMITS.quick_poll; i++) {
    const res = await worker.fetch(
      req(`/api/quick/poll?playerId=${A}`, { headers: { 'cf-connecting-ip': pollIp } }),
      env,
    );
    assert.equal(res.status, 200, `poll ${i + 1}`);
  }
  const blockedPoll = await worker.fetch(
    req(`/api/quick/poll?playerId=${A}`, { headers: { 'cf-connecting-ip': pollIp } }),
    env,
  );
  assert.equal(blockedPoll.status, 429);
  assert.equal((await body(blockedPoll)).error, 'rate_limited');
  assert.equal(RATE_LIMIT_LIMITS.quick_poll, 180);
});
