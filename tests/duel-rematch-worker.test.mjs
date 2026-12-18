import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import worker, { RATE_LIMIT_LIMITS, resetRateLimitMemory } from '../hosting/worker.js';
import {
  DUEL_REMATCH_CLEANUP_MS,
  DUEL_REMATCH_CLOSE_MS,
  DUEL_REMATCH_MATCH_MS,
  DUEL_REMATCH_START_DELAY_MS,
  DUEL_REMATCH_WINDOW_MS,
  duelBaseScoreForTime,
  duelPowerupSchedule,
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

const clock = { now: 10_000_000 };
const realNow = Date.now;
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
    match: started.room.match,
  };
}

async function finishDuel(duel, atMs = 5000, times = { a: 1000, b: 2000 }) {
  clock.now = duel.startAt + atMs;
  const aRes = await worker.fetch(
    post('/api/quick/result', { playerId: A, matchId: duel.matchId, score: 1, tMs: times.a }),
    env,
  );
  assert.equal(aRes.status, 200);
  const bRes = await worker.fetch(
    post('/api/quick/result', { playerId: B, matchId: duel.matchId, score: 1, tMs: times.b }),
    env,
  );
  assert.equal(bRes.status, 200);
  const data = await body(bRes);
  assert.equal(data.match.status, 'finished');
  return clock.now;
}

const rematch = async (payload) => {
  const res = await worker.fetch(post('/api/duel/rematch', payload), env);
  return { res, data: await body(res) };
};

const quickPoll = async (playerId, matchId) => {
  const res = await worker.fetch(
    req(`/api/quick/poll?playerId=${playerId}${matchId ? `&matchId=${matchId}` : ''}`),
    env,
  );
  return { res, data: await body(res) };
};

const roomPoll = async (playerId, code) => {
  const res = await worker.fetch(
    req(`/api/rooms/poll?playerId=${playerId}&code=${code}`),
    env,
  );
  return { res, data: await body(res) };
};

before(async () => {
  Date.now = () => clock.now;
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  clock.now = 10_000_000;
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
  resetRateLimitMemory();
});

test('rematch rules constants are exact', () => {
  assert.equal(DUEL_REMATCH_WINDOW_MS, 30_000);
  assert.equal(DUEL_REMATCH_CLOSE_MS, 45_000);
  assert.equal(DUEL_REMATCH_START_DELAY_MS, 3_000);
  assert.equal(DUEL_REMATCH_MATCH_MS, 180_000);
  assert.equal(DUEL_REMATCH_CLEANUP_MS, 3_600_000);
});

test('owner rematch: same 4-char room, roundNo+1, startAt now+3000, old round untouched, new 180 s round', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel);
  const oldMatchBefore = row('SELECT * FROM matches WHERE match_id = ?', duel.matchId);
  const oldResultsBefore = env.DB.db.prepare('SELECT * FROM results WHERE match_id = ? ORDER BY player_id').all(duel.matchId);
  assert.equal(oldResultsBefore.length, 2);

  clock.now = finishedAt + 1000;
  const { res, data } = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.roomCode, duel.code);
  assert.equal(data.roundNo, 2);
  assert.equal(data.startAt, clock.now + 3000);
  assert.equal(data.serverTime, clock.now);
  assert.equal(count('SELECT COUNT(*) AS n FROM rooms'), 1, 'no second room and no new code');

  const room = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  assert.equal(room.round_no, 2);
  assert.notEqual(room.match_id, duel.matchId);
  assert.equal(room.expires_at, data.startAt + 3_600_000);
  assert.equal(room.status, 'racing');
  assert.equal(room.guest_id, B);
  assert.equal(room.guest_name, 'BOB');

  const oldMatchAfter = row('SELECT * FROM matches WHERE match_id = ?', duel.matchId);
  assert.deepEqual(oldMatchAfter, oldMatchBefore, 'finished round row is never edited');
  const oldResultsAfter = env.DB.db.prepare('SELECT * FROM results WHERE match_id = ? ORDER BY player_id').all(duel.matchId);
  assert.deepEqual(oldResultsAfter, oldResultsBefore, 'finished round results are never edited');

  const fresh = row('SELECT * FROM matches WHERE match_id = ?', room.match_id);
  assert.equal(fresh.status, 'racing');
  assert.equal(fresh.parent_id, duel.matchId);
  assert.equal(fresh.seed, duel.match.seed);
  assert.equal(fresh.player_a, A);
  assert.equal(fresh.player_b, B);
  assert.equal(fresh.start_at, data.startAt);
  assert.equal(fresh.ends_at, data.startAt + 180_000);
  assert.equal(fresh.deadline_at, data.startAt + 180_000 + 15_000);
  assert.equal(fresh.ready_a, 0);
  assert.equal(fresh.ready_b, 0);
  assert.equal(fresh.rematch_a, 0);
  assert.equal(fresh.rematch_b, 0);
  assert.equal(fresh.rematch_closed, 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM results WHERE match_id = ?', fresh.match_id), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id = ?', fresh.match_id), 0);

  // Power-up slots restart at 20..174 s from the new startAt (8 slots for 180 s).
  clock.now = data.startAt + 20_000;
  const stateRes = await worker.fetch(
    req(`/api/duel/power/state?playerId=${A}&matchId=${fresh.match_id}`),
    env,
  );
  assert.equal(stateRes.status, 200);
  const state = await body(stateRes);
  assert.deepEqual(
    state.duel.schedule.map((p) => p.offsetMs),
    [20_000, 42_000, 64_000, 86_000, 108_000, 130_000, 152_000, 174_000],
  );
  assert.equal(state.duel.schedule.length, duelPowerupSchedule(data.startAt, 180_000).length);
  assert.equal(state.duel.currentSlot.at, data.startAt + 20_000);
  assert.equal(state.duel.own.effect, null);
  assert.equal(state.duel.own.cooldownMs, 0);

  // Next poll on the old match follows the room's new round for both seats.
  clock.now = data.startAt - 2000;
  const bPoll = await quickPoll(B, duel.matchId);
  assert.equal(bPoll.res.status, 200);
  assert.equal(bPoll.data.match.matchId, fresh.match_id);
  assert.equal(bPoll.data.match.roundNo, 2);
  assert.equal(bPoll.data.match.rematchCountdown, true);
  assert.equal(bPoll.data.match.room, true);
  assert.equal(bPoll.data.match.roomCode, duel.code);
  assert.equal(bPoll.data.match.startAt, data.startAt);
  assert.equal(bPoll.data.match.endsAt, data.startAt + 180_000);
  assert.equal(bPoll.data.match.you.side, 'b');
  assert.equal(bPoll.data.match.rematchClosed, false);
  const aPoll = await quickPoll(A, duel.matchId);
  assert.equal(aPoll.res.status, 200);
  assert.equal(aPoll.data.match.matchId, fresh.match_id);
  assert.equal(aPoll.data.match.rematchCountdown, true);
  assert.equal(aPoll.data.match.you.side, 'a');
});

test('guest gets NOT_OWNER; owner before result gets NOT_READY; active room stays untouched', async () => {
  const duel = await startDuelRoom();
  const early = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(early.res.status, 409);
  assert.equal(early.data.error, 'NOT_READY');
  const guestEarly = await rematch({ roomCode: duel.code, seatToken: B });
  assert.equal(guestEarly.res.status, 403);
  assert.equal(guestEarly.data.error, 'NOT_OWNER');

  await finishDuel(duel);
  clock.now += 1000;
  const guest = await rematch({ roomCode: duel.code, seatToken: B });
  assert.equal(guest.res.status, 403);
  assert.equal(guest.data.error, 'NOT_OWNER');
  const room = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  assert.equal(room.match_id, duel.matchId);
  assert.equal(room.round_no, 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 1);
});

test('owner tap after 30,000 ms returns WINDOW_CLOSED; exactly 30,000 ms still works', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel);
  clock.now = finishedAt + 30_001;
  const late = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(late.res.status, 409);
  assert.equal(late.data.error, 'WINDOW_CLOSED');
  assert.equal(row('SELECT match_id FROM rooms WHERE code = ?', duel.code).match_id, duel.matchId);
  assert.equal(row('SELECT round_no FROM rooms WHERE code = ?', duel.code).round_no, 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 1);

  clock.now = finishedAt + 30_000;
  const edge = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(edge.res.status, 200);
  assert.equal(edge.data.roundNo, 2);
  assert.equal(edge.data.startAt, clock.now + 3000);
});

test('guest seat gone or past 45,000 ms reconnect returns ROOM_CLOSED; no bot fill', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel);

  clock.now = finishedAt + 1000;
  const leaveRes = await worker.fetch(post('/api/rooms/leave', { playerId: B, code: duel.code }), env);
  assert.equal(leaveRes.status, 200);
  const ownerGone = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(ownerGone.res.status, 409);
  assert.equal(ownerGone.data.error, 'ROOM_CLOSED');
  const room = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  assert.equal(room.guest_id, null);
  assert.equal(room.bot, 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 1, 'no bot match and no fresh match');
  // Once 45 s pass with the seat gone, the guest reconnect poll also gets ROOM_CLOSED.
  clock.now = finishedAt + 45_001;
  const guestAfter = await quickPoll(B, duel.matchId);
  assert.equal(guestAfter.res.status, 409);
  assert.equal(guestAfter.data.error, 'ROOM_CLOSED');

  // Fresh room: after 45 s the result window is gone for owner, guest poll and room poll.
  for (const table of ['duel_uses', 'rooms', 'matches', 'results', 'queue']) {
    env.DB.db.exec(`DELETE FROM ${table}`);
  }
  const second = await startDuelRoom(20_000_000);
  const finished2 = await finishDuel(second);
  clock.now = finished2 + 45_001;
  const lateOwner = await rematch({ roomCode: second.code, seatToken: A });
  assert.equal(lateOwner.res.status, 409);
  assert.equal(lateOwner.data.error, 'ROOM_CLOSED');
  assert.equal(row('SELECT status FROM rooms WHERE code = ?', second.code).status, 'closed');
  const lateGuestPoll = await quickPoll(B, second.matchId);
  assert.equal(lateGuestPoll.res.status, 409);
  assert.equal(lateGuestPoll.data.error, 'ROOM_CLOSED');
  const lateRoomPoll = await roomPoll(B, second.code);
  assert.equal(lateRoomPoll.res.status, 409);
  assert.equal(lateRoomPoll.data.error, 'ROOM_CLOSED');
});

test('new round scores are capped at 180,000 ms from the new startAt; quick rematch route cannot fork a friend room', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel);
  clock.now = finishedAt + 1000;
  const rm = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(rm.res.status, 200);
  const room = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  const startAt = rm.data.startAt;

  // A result inside the 185 s deadline but beyond the 180 s cap cannot earn past-180 s points.
  clock.now = startAt + 190_000;
  const aLate = await worker.fetch(
    post('/api/quick/result', { playerId: A, matchId: room.match_id, score: 1, tMs: 190_000 }),
    env,
  );
  assert.equal(aLate.status, 200);
  const aData = await body(aLate);
  assert.equal(aData.match.you.score, duelBaseScoreForTime(180_000));

  const bRes = await worker.fetch(
    post('/api/quick/result', { playerId: B, matchId: room.match_id, score: 1, tMs: 180_000 }),
    env,
  );
  assert.equal(bRes.status, 200);
  const done = await body(bRes);
  assert.equal(done.match.status, 'finished');
  assert.equal(done.match.opponent.score, duelBaseScoreForTime(180_000));
  assert.equal(done.match.you.score, duelBaseScoreForTime(180_000));
  assert.equal(done.match.winner, 'draw');

  // The old quick-rematch route must not rewrite a friend-room finished round either.
  const pollRes = await quickPoll(A, duel.matchId);
  assert.equal(pollRes.data.match.matchId, room.match_id);
  const quickRm = await worker.fetch(
    post('/api/quick/rematch', { playerId: A, matchId: room.match_id }),
    env,
  );
  assert.equal(quickRm.status, 409);
  assert.equal((await body(quickRm)).error, 'room_match');
  assert.equal(count('SELECT COUNT(*) AS n FROM rooms'), 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches'), 2);
});

test('new round has fresh scores and finalizing it never changes the first round; next rematch is round 3', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel, 5000, { a: 1000, b: 2000 });
  const oldResults = env.DB.db.prepare('SELECT * FROM results WHERE match_id = ? ORDER BY player_id').all(duel.matchId);

  clock.now = finishedAt + 500;
  const firstRematch = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(firstRematch.res.status, 200);
  const room = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  const round2Id = room.match_id;
  const round2Start = firstRematch.data.startAt;

  // Round 2 accepts fresh scores and finalizes its own row only.
  clock.now = round2Start + 5000;
  const a2 = await worker.fetch(
    post('/api/quick/result', { playerId: A, matchId: round2Id, score: 1, tMs: 500 }),
    env,
  );
  assert.equal(a2.status, 200);
  const b2 = await worker.fetch(
    post('/api/quick/result', { playerId: B, matchId: round2Id, score: 1, tMs: 750 }),
    env,
  );
  assert.equal(b2.status, 200);
  const finished2 = await body(b2);
  assert.equal(finished2.match.status, 'finished');
  assert.equal(finished2.match.you.score, duelBaseScoreForTime(750));
  assert.equal(finished2.match.opponent.score, duelBaseScoreForTime(500));
  assert.equal(finished2.match.winner, 'b');

  assert.deepEqual(
    env.DB.db.prepare('SELECT * FROM results WHERE match_id = ? ORDER BY player_id').all(duel.matchId),
    oldResults,
    'round 1 results stay frozen',
  );
  assert.equal(row('SELECT status FROM matches WHERE match_id = ?', duel.matchId).status, 'finished');
  assert.equal(row('SELECT winner FROM matches WHERE match_id = ?', duel.matchId).winner, 'b');

  // The poll from the first match still follows to round 2 and then round 3.
  clock.now += 1000;
  const secondRematch = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(secondRematch.res.status, 200);
  assert.equal(secondRematch.data.roomCode, duel.code);
  assert.equal(secondRematch.data.roundNo, 3);
  assert.equal(secondRematch.data.startAt, clock.now + 3000);
  const roomAfter = row('SELECT * FROM rooms WHERE code = ?', duel.code);
  assert.equal(roomAfter.round_no, 3);
  const round3 = row('SELECT * FROM matches WHERE match_id = ?', roomAfter.match_id);
  assert.equal(round3.parent_id, round2Id);
  assert.equal(round3.ends_at, secondRematch.data.startAt + 180_000);
  const pollR3 = await quickPoll(B, duel.matchId);
  assert.equal(pollR3.res.status, 200);
  assert.equal(pollR3.data.match.matchId, roomAfter.match_id);
  assert.equal(pollR3.data.match.roundNo, 3);
  assert.equal(pollR3.data.match.startAt, secondRematch.data.startAt);
  assert.equal(count('SELECT COUNT(*) AS n FROM rooms'), 1);
});

test('D1 cleanup runs 3,600 s from the new startAt and removes the whole match chain', async () => {
  const duel = await startDuelRoom();
  const finishedAt = await finishDuel(duel);
  clock.now = finishedAt + 1000;
  const rm = await rematch({ roomCode: duel.code, seatToken: A });
  assert.equal(rm.res.status, 200);
  const newStart = rm.data.startAt;
  const newId = row('SELECT match_id FROM rooms WHERE code = ?', duel.code).match_id;

  clock.now = newStart + 3_600_000 - 1;
  const before = await worker.scheduled({}, env);
  assert.equal(before.roomsDeleted, 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM rooms WHERE code = ?', duel.code), 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches WHERE match_id IN (?, ?)', duel.matchId, newId), 2);

  clock.now = newStart + 3_600_000 + 1;
  const after = await worker.scheduled({}, env);
  assert.equal(after.roomsDeleted, 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM rooms WHERE code = ?', duel.code), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM matches WHERE match_id IN (?, ?)', duel.matchId, newId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM results WHERE match_id IN (?, ?)', duel.matchId, newId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id IN (?, ?)', duel.matchId, newId), 0);
});

test('room create, join and rematch have per-IP write buckets; poll has its own 180/min bucket', async () => {
  const postAs = (path, payload, ip) =>
    worker.fetch(
      req(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify(payload),
      }),
      env,
    );

  // Join (also the code-guessing route) is limited before the room lookup.
  const joinIp = '192.0.2.80';
  for (let i = 0; i < RATE_LIMIT_LIMITS.room_join; i++) {
    const res = await postAs('/api/rooms/join', { playerId: B, name: 'BOB', code: 'AAAA' }, joinIp);
    assert.equal(res.status, 404, `join ${i + 1}`);
  }
  const blockedJoin = await postAs('/api/rooms/join', { playerId: B, name: 'BOB', code: 'AAAA' }, joinIp);
  assert.equal(blockedJoin.status, 429);
  assert.equal((await body(blockedJoin)).error, 'rate_limited');

  const createIp = '192.0.2.81';
  for (let i = 0; i < RATE_LIMIT_LIMITS.room_create; i++) {
    const res = await postAs('/api/rooms/create', { playerId: A, name: 'ALICE' }, createIp);
    assert.equal(res.status, 200, `create ${i + 1}`);
  }
  const blockedCreate = await postAs('/api/rooms/create', { playerId: A, name: 'ALICE' }, createIp);
  assert.equal(blockedCreate.status, 429);

  const rematchIp = '192.0.2.82';
  for (let i = 0; i < RATE_LIMIT_LIMITS.room_rematch; i++) {
    const res = await postAs('/api/duel/rematch', { roomCode: 'AAAA', seatToken: A }, rematchIp);
    assert.equal(res.status, 404, `rematch ${i + 1}`);
  }
  const blockedRematch = await postAs('/api/duel/rematch', { roomCode: 'AAAA', seatToken: A }, rematchIp);
  assert.equal(blockedRematch.status, 429);

  const pollIp = '192.0.2.83';
  for (let i = 0; i < RATE_LIMIT_LIMITS.room_poll; i++) {
    const res = await worker.fetch(
      req(`/api/rooms/poll?playerId=${A}&code=AAAA`, { headers: { 'cf-connecting-ip': pollIp } }),
      env,
    );
    assert.equal(res.status, 200, `poll ${i + 1}`);
  }
  const blockedPoll = await worker.fetch(
    req(`/api/rooms/poll?playerId=${A}&code=AAAA`, { headers: { 'cf-connecting-ip': pollIp } }),
    env,
  );
  assert.equal(blockedPoll.status, 429);
  assert.equal(RATE_LIMIT_LIMITS.room_poll, 180);
});
