import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import worker from '../hosting/worker.js';
import {
  DUEL_POWERUPS,
  duelBaseScoreForTime,
  duelAcceptedScore,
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

async function startDuelRoom(now = clock.now) {
  clock.now = now;
  const createRes = await worker.fetch(post('/api/rooms/create', { playerId: A, name: 'ALICE' }), env);
  assert.equal(createRes.status, 200);
  const created = await body(createRes);
  const code = created.room.code;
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

async function state(playerId, matchId) {
  const res = await worker.fetch(
    req(`/api/duel/power/state?playerId=${playerId}&matchId=${matchId}`),
    env,
  );
  assert.equal(res.status, 200);
  return body(res);
}

async function use(playerId, matchId, slotIndex) {
  const res = await worker.fetch(post('/api/duel/power/use', { playerId, matchId, slotIndex }), env);
  return { res, data: await body(res) };
}

before(async () => {
  Date.now = () => clock.now;
  const res = await worker.fetch(req('/api/scores?period=all'), env);
  assert.equal(res.status, 200);
});

beforeEach(() => {
  clock.now = 10_000_000;
  for (const table of ['duel_uses', 'rooms', 'matches', 'results', 'queue', 'scores', 'rate_limits']) {
    env.DB.db.exec(`DELETE FROM ${table}`);
  }
});

test('duel power-up rules: exact colours, timings, schedule and both seats share slots', () => {
  assert.equal(DUEL_POWERUPS.shield.color, '#35F2FF');
  assert.equal(DUEL_POWERUPS.blink.color, '#FFD36B');
  assert.equal(DUEL_POWERUPS.slow.color, '#8A5CFF');
  assert.equal(DUEL_POWERUPS.surge.color, '#FF3EA5');
  assert.equal(DUEL_POWERUPS.shield.durationMs, 8000);
  assert.equal(DUEL_POWERUPS.shield.cooldownMs, 15000);
  assert.equal(DUEL_POWERUPS.blink.durationMs, 6000);
  assert.equal(DUEL_POWERUPS.blink.maxHazards, 2);
  assert.equal(DUEL_POWERUPS.blink.cooldownMs, 20000);
  assert.equal(DUEL_POWERUPS.slow.durationMs, 3000);
  assert.equal(DUEL_POWERUPS.slow.startLagMs, 70);
  assert.equal(DUEL_POWERUPS.slow.hazardSpeed, 0.75);
  assert.equal(DUEL_POWERUPS.surge.durationMs, 2500);
  assert.equal(DUEL_POWERUPS.surge.scoreFactor, 1.5);

  const schedule = duelPowerupSchedule(1_000_000);
  assert.deepEqual(
    schedule.slice(0, 9).map((s) => s.offsetMs),
    [20_000, 42_000, 64_000, 86_000, 108_000, 130_000, 152_000, 174_000, 196_000],
  );
  assert.deepEqual(
    schedule.slice(0, 5).map((s) => s.kind),
    ['shield', 'blink', 'slow', 'surge', 'shield'],
  );
  assert.equal(schedule[0].at, 1_020_000);
});

test('room schedule carries kinds and both seats see the same current and next slot', async () => {
  const duel = await startDuelRoom();
  assert.deepEqual(
    duel.match.powerUps.slice(0, 4).map((p) => p.kind),
    ['shield', 'blink', 'slow', 'surge'],
  );
  assert.deepEqual(
    duel.match.powerUps.slice(0, 8).map((p) => p.offsetMs),
    [20_000, 42_000, 64_000, 86_000, 108_000, 130_000, 152_000, 174_000],
  );

  for (const offset of [20_000, 42_000, 64_000, 86_000, 108_000, 130_000, 152_000, 174_000]) {
    clock.now = duel.startAt + offset;
    const a = await state(A, duel.matchId);
    const b = await state(B, duel.matchId);
    assert.equal(a.serverTime, clock.now);
    assert.equal(a.duel.currentSlot.at, duel.startAt + offset);
    assert.equal(a.duel.nextSlot.at, duel.startAt + offset + 22_000);
    assert.equal(a.duel.currentSlot.kind, b.duel.currentSlot.kind);
    assert.equal(a.duel.nextSlot.kind, b.duel.nextSlot.kind);
    assert.equal(a.duel.nextSlot.countdownSec, 22);
    assert.equal(a.duel.currentSlot.started, true);
    assert.equal(a.duel.schedule.length, b.duel.schedule.length);
  }
});

test('early use over 1,000 ms is rejected; confirm starts the effect; repeat tap never adds a second row', async () => {
  const duel = await startDuelRoom();

  // 1,500 ms before the first slot: rejected, no effect.
  clock.now = duel.startAt + 18_500;
  const early = await use(A, duel.matchId, 0);
  assert.equal(early.res.status, 409);
  assert.equal(early.data.error, 'early');
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id = ?', duel.matchId), 0);
  let snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect, null);
  assert.equal(snap.duel.own.canUse, false);

  // At slot 0 (20 s) a tap is confirmed and starts SHIELD for 8 s.
  clock.now = duel.startAt + 20_000;
  const first = await use(A, duel.matchId, 0);
  assert.equal(first.res.status, 200);
  assert.equal(first.data.accepted, true);
  assert.equal(first.data.kind, 'shield');
  assert.equal(first.data.startsAt, clock.now);
  assert.equal(first.data.endsAt, clock.now + 8_000);
  assert.equal(first.data.duel.own.effect.kind, 'shield');
  assert.equal(first.data.duel.own.effect.durationMs, 8_000);
  assert.equal(first.data.duel.own.effect.remainingMs, 8_000);
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect.kind, 'shield');
  assert.equal(snap.duel.own.canUse, false);

  // Second tap in the 15 s cooldown is blocked.
  clock.now += 1_000;
  const second = await use(A, duel.matchId, 0);
  assert.equal(second.res.status, 409);
  assert.equal(second.data.error, 'cooldown');
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id = ?', duel.matchId), 1);

  // Opponent cue comes straight from server state: B sees A's active SHIELD.
  const bState = await state(B, duel.matchId);
  assert.equal(bState.duel.opponent.name, 'ALICE');
  assert.equal(bState.duel.opponent.effect.kind, 'shield');
  assert.equal(bState.duel.opponent.effect.remainingMs, 7_000);

  // B still gets its own trigger for the same slot.
  const bUse = await use(B, duel.matchId, 0);
  assert.equal(bUse.res.status, 200);
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id = ?', duel.matchId), 2);

  // After the cooldown ends the same slot is still closed (one trigger per slot).
  clock.now = duel.startAt + 36_500;
  const usedAgain = await use(A, duel.matchId, 0);
  assert.equal(usedAgain.res.status, 409);
  assert.equal(usedAgain.data.error, 'slot_used');
  assert.equal(count('SELECT COUNT(*) AS n FROM duel_uses WHERE match_id = ?', duel.matchId), 2);
});

test('BLINK ends at 2 skipped hazards or 6 s; SLOW TIME starts after 70 ms and lasts 3 s', async () => {
  const duel = await startDuelRoom();

  clock.now = duel.startAt + 42_000;
  const blink = await use(A, duel.matchId, 1);
  assert.equal(blink.res.status, 200);
  assert.equal(blink.data.kind, 'blink');
  assert.equal(blink.data.endsAt, clock.now + 6_000);

  const skip1 = await worker.fetch(
    post('/api/duel/power/skip', { playerId: A, matchId: duel.matchId, slotIndex: 1 }),
    env,
  );
  assert.equal(skip1.status, 200);
  const s1 = await body(skip1);
  assert.equal(s1.ended, false);
  assert.equal(s1.duel.own.effect.hazardsSkipped, 1);

  clock.now += 1_000;
  const skip2 = await worker.fetch(
    post('/api/duel/power/skip', { playerId: A, matchId: duel.matchId, slotIndex: 1 }),
    env,
  );
  assert.equal(skip2.status, 200);
  const s2 = await body(skip2);
  assert.equal(s2.ended, true);
  assert.equal(s2.duel.own.effect, null, 'BLINK ends on the second hazard');

  // SLOW TIME at slot 2 (64 s): starts 70 ms after confirm, 3 s duration, x0.75.
  clock.now = duel.startAt + 64_000;
  const slow = await use(A, duel.matchId, 2);
  assert.equal(slow.res.status, 200);
  assert.equal(slow.data.kind, 'slow');
  assert.equal(slow.data.startsAt, clock.now + 70);
  assert.equal(slow.data.endsAt, clock.now + 70 + 3_000);
  let snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect, null, 'slow waits 70 ms after confirm');
  clock.now += 70;
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect.kind, 'slow');
  assert.equal(snap.duel.own.effect.hazardSpeed, 0.75);
  assert.equal(snap.duel.own.effect.durationMs, 3_000);
  clock.now += 3_000;
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect, null, 'slow ends at 3,000 ms');

  // BLINK otherwise ends at 6 s with one skip.
  clock.now = duel.startAt + 130_000;
  const blink2 = await use(A, duel.matchId, 5);
  assert.equal(blink2.res.status, 200);
  assert.equal(blink2.data.kind, 'blink');
  clock.now += 6_000;
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect, null, 'blink ends at 6 s');

  // SHIELD ends at 8 s even when it never blocked a hit.
  clock.now = duel.startAt + 108_000;
  const shield = await use(A, duel.matchId, 4);
  assert.equal(shield.res.status, 200);
  assert.equal(shield.data.kind, 'shield');
  clock.now += 7_999;
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect.kind, 'shield');
  clock.now += 1;
  snap = await state(A, duel.matchId);
  assert.equal(snap.duel.own.effect, null, 'shield ends at 8 s');
});

test('SURGE applies x1.5 only for 2.5 s and server accepted score and winner win', async () => {
  const duel = await startDuelRoom();
  const baseAt = (ms) => duelBaseScoreForTime(ms);

  clock.now = duel.startAt + 86_000;
  const surge = await use(A, duel.matchId, 3);
  assert.equal(surge.res.status, 200);
  assert.equal(surge.data.kind, 'surge');
  assert.equal(surge.data.startsAt, clock.now);
  assert.equal(surge.data.endsAt, clock.now + 2_500);

  // Submit bogus client points below the hard cap; the server recomputes accepted score from tMs + surge.
  clock.now = duel.startAt + 88_000;
  const prog = await worker.fetch(
    post('/api/quick/progress', { playerId: A, matchId: duel.matchId, score: 5000, tMs: 88_000 }),
    env,
  );
  assert.equal(prog.status, 200);
  const progData = await body(prog);
  const useRows = env.DB.db.prepare('SELECT * FROM duel_uses WHERE match_id = ? AND player_id = ?').all(duel.matchId, A);
  const expected = duelAcceptedScore(88_000, duel.startAt, useRows);
  assert.equal(progData.match.you.score, expected);
  assert.ok(expected > baseAt(88_000), 'surge raises accepted score');
  assert.ok(expected < Math.floor(baseAt(88_000) * 1.5) + 10, 'surge is capped at x1.5');

  // After the 2.5 s window the accepted score is back to the base curve.
  clock.now = duel.startAt + 90_000;
  const aRes = await worker.fetch(
    post('/api/quick/result', { playerId: A, matchId: duel.matchId, score: 12, tMs: 90_000 }),
    env,
  );
  assert.equal(aRes.status, 200);
  const bRes = await worker.fetch(
    post('/api/quick/result', { playerId: B, matchId: duel.matchId, score: 5000, tMs: 80_000 }),
    env,
  );
  assert.equal(bRes.status, 200);
  const done = await body(bRes);
  assert.equal(done.match.status, 'finished');
  assert.equal(done.match.winner, 'a');
  assert.equal(done.match.you.score, baseAt(80_000));
  const expectedAfter = duelAcceptedScore(90_000, duel.startAt, useRows);
  assert.equal(done.match.opponent.score, expectedAfter);
  assert.ok(expectedAfter > baseAt(90_000), 'surge gain earned in its 2.5 s window stays accepted');
});
