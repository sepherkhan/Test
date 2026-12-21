import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import worker from '../hosting/worker.js';
import {
  CLEANUP_BATCH_LIMIT,
  QUEUE_ROW_MAX_AGE_MS,
  ROOM_CLEANUP_GRACE_MS,
  ROOM_SEAT_GRACE_MS,
  duelBaseScoreForTime,
  maxScoreAt,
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
  ASSETS: { async fetch() { return new Response('asset', { status: 200 }); } },
};

const clock = { now: 20_000_000 };
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const url = (path) => `https://neon-dodge.test${path}`;
const req = (path, init = {}) => new Request(url(path), init);
const post = (path, body) =>
  req(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const body = async (res) => res.json();
const count = (sql, ...params) => Number(env.DB.db.prepare(sql).get(...params).n);
const row = (sql, ...params) => env.DB.db.prepare(sql).get(...params);

async function startDuelRoom(now = clock.now) {
  clock.now = now;
  const createRes = await worker.fetch(post('/api/rooms/create', { playerId: A, name: 'ALICE' }), env);
  assert.equal(createRes.status, 200);
  const created = await body(createRes);
  const code = created.room.code;
  assert.equal(code.length, 4);
  assert.match(code, /^[A-Z0-9]{4}$/);
  const joinRes = await worker.fetch(post('/api/rooms/join', { playerId: B, name: 'BOB', code }), env);
  assert.equal(joinRes.status, 200);
  const startRes = await worker.fetch(post('/api/rooms/start', { playerId: A, code }), env);
  assert.equal(startRes.status, 200);
  const started = await body(startRes);
  assert.equal(started.room.status, 'racing');
  return {
    code,
    matchId: started.room.matchId,
    startAt: started.room.startAt,
  };
}

const roomPoll = async (playerId, code) => {
  const res = await worker.fetch(req(`/api/rooms/poll?playerId=${playerId}&code=${code}`), env);
  return { res, data: await body(res) };
};

const roomJoin = async (playerId, name, code) => {
  const res = await worker.fetch(post('/api/rooms/join', { playerId, name, code }), env);
  return { res, data: await body(res) };
};

before(async () => {
  Date.now = () => clock.now;
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  clock.now = 20_000_000;
  for (const table of [
    'duel_uses',
    'rooms',
    'matches',
    'results',
    'queue',
    'scores',
    'rate_limits',
    'rate_limit_counters',
  ]) {
    env.DB.db.exec(`DELETE FROM ${table}`);
  }
});

test('seat grace constants are exact', () => {
  assert.equal(ROOM_SEAT_GRACE_MS, 60_000);
  assert.equal(QUEUE_ROW_MAX_AGE_MS, 10 * 60 * 1000);
  assert.equal(ROOM_CLEANUP_GRACE_MS, 10 * 60 * 1000);
  assert.equal(CLEANUP_BATCH_LIMIT, 50);
});

test('60 s seat hold: a silent guest keeps the seat at 59 s and is freed at 61 s', async () => {
  const duel = await startDuelRoom();
  const seenAt = clock.now;

  // Owner keeps polling; guest is silent. At 59 s the guest seat is still held.
  clock.now = seenAt + 59_000;
  let p = await roomPoll(A, duel.code);
  assert.equal(p.res.status, 200);
  assert.equal(p.data.room.guest.name, 'BOB');
  assert.equal(p.data.room.guestName, 'BOB');
  let room = row('SELECT guest_id, last_seen FROM rooms WHERE code = ?', duel.code);
  assert.equal(room.guest_id, B);
  assert.equal(Number(room.last_seen), clock.now);

  // At 61 s of silence the guest seat is freed.
  clock.now = seenAt + 61_000;
  p = await roomPoll(A, duel.code);
  assert.equal(p.res.status, 200);
  assert.equal(p.data.room.guest, null);
  assert.equal(p.data.room.guestName, null);
  room = row('SELECT guest_id, guest_name, guest_last_seen FROM rooms WHERE code = ?', duel.code);
  assert.equal(room.guest_id, null);
  assert.equal(room.guest_name, null);
  assert.equal(room.guest_last_seen, null);

  // A live heartbeat at 59 s resets the grace window; the guest is still seated at +61 s from start.
  const duel2 = await startDuelRoom();
  clock.now = duel2.startAt;
  p = await roomPoll(B, duel2.code);
  assert.equal(p.res.status, 200);
  const heartbeatAt = clock.now;
  clock.now = heartbeatAt + 59_000;
  p = await roomPoll(A, duel2.code);
  assert.equal(p.data.room.guest.name, 'BOB');
  clock.now = heartbeatAt + 61_000;
  p = await roomPoll(A, duel2.code);
  assert.equal(p.data.room.guest, null);
});

test('direct room row last_seen timestamp controls the 60 s seat grace', async () => {
  const duel = await startDuelRoom();
  const base = clock.now;
  clock.now = base + 59_000;
  env.DB.db.prepare('UPDATE rooms SET last_seen = ? WHERE code = ?').run(base, duel.code);
  let p = await roomPoll(A, duel.code);
  assert.equal(p.data.room.guest.name, 'BOB');
  clock.now = base + 61_000;
  env.DB.db.prepare('UPDATE rooms SET last_seen = ? WHERE code = ?').run(base, duel.code);
  p = await roomPoll(A, duel.code);
  assert.equal(p.data.room.guest, null);
});

test('returning guest rejoins the same seat with the same role and score', async () => {
  const duel = await startDuelRoom();
  clock.now = duel.startAt + 3000;
  // Client sends a fake high score; the server stores only its accepted score.
  let res = await worker.fetch(
    post('/api/quick/progress', { playerId: B, matchId: duel.matchId, score: 200, tMs: 2000 }),
    env,
  );
  assert.equal(res.status, 200);
  const accepted = duelBaseScoreForTime(2000);
  let progress = await body(res);
  assert.equal(progress.match.you.score, accepted);
  assert.equal(progress.match.you.side, 'b');

  // Drop for 59 s, then POST /api/rooms/join (page refresh path).
  clock.now = duel.startAt + 3000 + 59_000;
  await roomPoll(A, duel.code);
  const joined = await roomJoin(B, 'BOB', duel.code);
  assert.equal(joined.res.status, 200);
  assert.equal(joined.data.room.status, 'racing');
  assert.equal(joined.data.room.owner.name, 'ALICE');
  assert.equal(joined.data.room.guest.name, 'BOB');
  assert.equal(joined.data.room.you.side, 'b');
  assert.equal(joined.data.room.you.isGuest, true);
  assert.equal(joined.data.room.matchId, duel.matchId);
  assert.ok(joined.data.room.match);
  assert.equal(joined.data.room.match.matchId, duel.matchId);
  assert.equal(joined.data.room.match.you.side, 'b');
  assert.equal(joined.data.room.match.you.name, 'BOB');
  assert.equal(joined.data.room.match.you.score, accepted);

  // The match row keeps the same seat mapping too.
  res = await worker.fetch(req(`/api/quick/poll?playerId=${B}&matchId=${duel.matchId}`), env);
  assert.equal(res.status, 200);
  progress = await body(res);
  assert.equal(progress.match.you.side, 'b');
  assert.equal(progress.match.you.score, accepted);
});

test('server rejects an impossible client score and ignores a lower fake score', async () => {
  const duel = await startDuelRoom();
  clock.now = duel.startAt + 3000;
  let res = await worker.fetch(
    post('/api/quick/progress', {
      playerId: A,
      matchId: duel.matchId,
      score: maxScoreAt(2000) + 1,
      tMs: 2000,
    }),
    env,
  );
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, 'invalid_score');
  assert.equal(count('SELECT COUNT(*) AS n FROM results WHERE match_id = ?', duel.matchId), 0);

  res = await worker.fetch(
    post('/api/quick/result', {
      playerId: A,
      matchId: duel.matchId,
      score: maxScoreAt(2500) + 50,
      tMs: 2500,
    }),
    env,
  );
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, 'invalid_score');

  res = await worker.fetch(
    post('/api/quick/result', { playerId: A, matchId: duel.matchId, score: 1, tMs: 2500 }),
    env,
  );
  assert.equal(res.status, 200);
  const data = await body(res);
  assert.equal(data.match.you.score, duelBaseScoreForTime(2500));
  assert.notEqual(data.match.you.score, 1);
});

test('POST /api/quick/join cleanup is bounded for queue rows and expired rooms', async () => {
  const now = clock.now;
  const insertQueue = env.DB.db.prepare(
    'INSERT INTO queue (player_id, username, state, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const staleAt = now - QUEUE_ROW_MAX_AGE_MS - 1000;
  for (let i = 0; i < 60; i++) {
    const id = i.toString(16).padStart(32, '0');
    insertQueue.run(id, `OLD${i}`, 'waiting', staleAt, staleAt + 1000, staleAt);
  }
  // Fresh queue row must survive cleanup.
  const freshId = 'f'.repeat(32);
  insertQueue.run(freshId, 'FRESH', 'waiting', now, now + 30_000, now);

  const insertRoom = env.DB.db.prepare(
    "INSERT INTO rooms (code, owner_id, owner_name, bot, status, seed, created_at, updated_at, last_seen, owner_last_seen, waiting_since, expires_at) VALUES (?, ?, 'OLD', 0, 'closed', 1, ?, ?, ?, ?, ?, ?)",
  );
  const expiredAt = now - ROOM_CLEANUP_GRACE_MS - 1000;
  for (let i = 0; i < 60; i++) {
    const code = `R${String(i).padStart(3, '0')}`;
    insertRoom.run(code, A, expiredAt, expiredAt, expiredAt, expiredAt, expiredAt, expiredAt);
  }
  // A room inside the grace window must survive.
  const recentAt = now - ROOM_CLEANUP_GRACE_MS + 30_000;
  insertRoom.run('KEEP', A, recentAt, recentAt, recentAt, recentAt, recentAt, recentAt);

  let res = await worker.fetch(post('/api/quick/join', { playerId: 'c'.repeat(32), name: 'CARA' }), env);
  assert.equal(res.status, 200);
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE username LIKE ?', 'OLD%'), 10);
  assert.equal(count("SELECT COUNT(*) AS n FROM queue WHERE player_id = ?", freshId), 1);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code LIKE 'R%'"), 10);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code = 'KEEP'"), 1);

  // A second join does a second bounded batch, never one unbounded delete.
  res = await worker.fetch(post('/api/quick/join', { playerId: 'd'.repeat(32), name: 'DAN' }), env);
  assert.equal(res.status, 200);
  // The first cleanup pass freed 50 queue rows; the new joins add waiters, so check the old rows.
  assert.equal(count('SELECT COUNT(*) AS n FROM queue WHERE username LIKE ?', 'OLD%'), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code LIKE 'R%'"), 0);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code = 'KEEP'"), 1);
});

test('finished Duel rooms and their match rows are removed only past end time plus grace', async () => {
  const duel = await startDuelRoom();
  clock.now = duel.startAt + 5000;
  for (const [playerId, tMs] of [
    [A, 1000],
    [B, 2000],
  ]) {
    const res = await worker.fetch(
      post('/api/quick/result', { playerId, matchId: duel.matchId, score: 1, tMs }),
      env,
    );
    assert.equal(res.status, 200);
  }
  const roomRow = row('SELECT expires_at FROM rooms WHERE code = ?', duel.code);
  assert.ok(Number(roomRow.expires_at) > clock.now);

  // Before end time + grace the finished room stays.
  clock.now = Number(roomRow.expires_at) + ROOM_CLEANUP_GRACE_MS - 1000;
  let res = await worker.fetch(post('/api/quick/join', { playerId: 'e'.repeat(32), name: 'EVE' }), env);
  assert.equal(res.status, 200);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code = ?", duel.code), 1);

  // Past end time + grace the finished room and its match chain are deleted.
  clock.now = Number(roomRow.expires_at) + ROOM_CLEANUP_GRACE_MS + 1000;
  res = await worker.fetch(post('/api/quick/join', { playerId: 'f'.repeat(32), name: 'FIN' }), env);
  assert.equal(res.status, 200);
  assert.equal(count("SELECT COUNT(*) AS n FROM rooms WHERE code = ?", duel.code), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches WHERE match_id = ?', duel.matchId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM results WHERE match_id = ?', duel.matchId), 0);
});
