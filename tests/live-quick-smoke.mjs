/**
 * Scripted two-client QUICK MATCH smoke test against a live deployment.
 * Usage: node tests/live-quick-smoke.mjs [baseUrl]
 * Uses two random 32-hex playerIds: queue -> pair -> ready -> race -> one win
 * -> rematch -> leave, plus a cancel sample.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const BASE = process.argv[2] || process.env.QUICK_BASE || 'https://neon-dodge-2xp8rz.freebuff.site';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const newPlayerId = () => randomBytes(16).toString('hex');

const samples = {};

async function call(path, { method = 'GET', body, playerId, matchId } = {}) {
  let url = `${BASE}${path}`;
  if (method === 'GET') {
    const params = [];
    if (playerId) params.push(`playerId=${encodeURIComponent(playerId)}`);
    if (matchId) params.push(`matchId=${encodeURIComponent(matchId)}`);
    if (params.length) url += (url.includes('?') ? '&' : '?') + params.join('&');
  }
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${method} ${path} returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  return { status: res.status, data, cacheControl: res.headers.get('cache-control') };
}

async function ok(path, opts, label) {
  const out = await call(path, opts);
  assert.equal(out.status, 200, `${label || path}: status ${out.status} ${JSON.stringify(out.data)}`);
  assert.equal(out.data.ok, true, `${label || path}: ok !== true`);
  assert.equal(typeof out.data.serverTime, 'number', `${label || path}: missing serverTime`);
  assert.match(out.cacheControl || '', /no-store/, `${label || path}: missing no-store`);
  return out.data;
}

async function main() {
  console.log('LIVE BASE', BASE);

  // --- cancel route: join a waiting player, poll, then cancel -----------------
  const cId = newPlayerId();
  const cJoin = await ok('/api/quick/join', { method: 'POST', body: { playerId: cId, name: 'CANCEL_ME' } }, 'join C');
  samples.join_waiting = cJoin;
  assert.equal(cJoin.match, null);
  assert.equal(cJoin.searching, true);

  const cPoll = await ok('/api/quick/poll', { method: 'GET', playerId: cId }, 'poll C');
  samples.poll_searching = cPoll;
  assert.equal(cPoll.searching, true);

  const cCancel = await ok('/api/quick/cancel', { method: 'POST', body: { playerId: cId } }, 'cancel C');
  samples.cancel = cCancel;
  assert.equal(cCancel.cancelled, true);
  assert.equal(cCancel.match, null);

  // --- two-client match -------------------------------------------------------
  const aId = newPlayerId();
  const bId = newPlayerId();
  assert.match(aId, /^[0-9a-f]{32}$/);
  assert.match(bId, /^[0-9a-f]{32}$/);

  const aJoin = await ok('/api/quick/join', { method: 'POST', body: { playerId: aId, name: 'SMOKE_A' } }, 'join A');
  assert.equal(aJoin.match, null);
  assert.equal(aJoin.searching, true);

  const bJoin = await ok('/api/quick/join', { method: 'POST', body: { playerId: bId, name: 'SMOKE_B' } }, 'join B');
  samples.join_paired_b = bJoin;
  assert.ok(bJoin.match, 'B should be paired with A');
  assert.equal(bJoin.match.status, 'ready');
  const matchId = bJoin.match.matchId;
  assert.match(matchId, /^m_[0-9a-f]{16}$/);
  assert.equal(bJoin.match.you.name, 'SMOKE_B');
  assert.equal(bJoin.match.opponent.name, 'SMOKE_A');
  assert.equal(bJoin.match.you.side, 'b');
  assert.equal(bJoin.match.opponent.side, 'a');

  const aPoll = await ok('/api/quick/poll', { method: 'GET', playerId: aId }, 'poll A match');
  assert.ok(aPoll.match);
  assert.equal(aPoll.match.matchId, matchId);
  assert.equal(aPoll.match.you.side, 'a');

  const aReady = await ok('/api/quick/ready', { method: 'POST', body: { playerId: aId, matchId } }, 'ready A');
  samples.ready_first = aReady;
  assert.equal(aReady.match.status, 'ready');
  assert.equal(aReady.match.you.ready, true);

  const bReady = await ok('/api/quick/ready', { method: 'POST', body: { playerId: bId, matchId } }, 'ready B');
  samples.ready_second = bReady;
  assert.equal(bReady.match.status, 'racing');
  assert.equal(bReady.match.you.ready, true);
  assert.equal(bReady.match.opponent.ready, true);
  assert.ok(bReady.match.startAt - bReady.serverTime > 0);
  assert.ok(Math.abs(bReady.match.startAt - bReady.serverTime - 3000) < 1500, 'countdown is about 3 s');

  const waitToStart = Math.max(0, bReady.match.startAt - bReady.serverTime);
  await sleep(waitToStart + 1500);

  const aProg = await ok('/api/quick/progress', { method: 'POST', body: { playerId: aId, matchId, score: 20, tMs: 1400 } }, 'progress A');
  samples.progress = aProg;
  assert.equal(aProg.match.status, 'racing');
  assert.equal(aProg.match.you.score, 20);

  await sleep(1700);
  const bRes = await ok('/api/quick/result', { method: 'POST', body: { playerId: bId, matchId, score: 30, tMs: 3000 } }, 'result B');
  assert.equal(bRes.match.status, 'racing', 'match stays racing until both final scores are in');
  assert.equal(bRes.match.you.final, 1);

  const aRes = await ok('/api/quick/result', { method: 'POST', body: { playerId: aId, matchId, score: 45, tMs: 3000 } }, 'result A');
  samples.result_second = aRes;
  assert.equal(aRes.match.status, 'finished');
  assert.equal(aRes.match.you.side, 'a');
  assert.equal(aRes.match.winner, 'a', 'A (45) beats B (30)');
  assert.equal(aRes.match.you.score, 45);
  assert.equal(aRes.match.opponent.score, 30);
  assert.equal(aRes.match.you.final, 1);
  assert.equal(aRes.match.opponent.final, 1);

  const late = await call('/api/quick/result', { method: 'POST', body: { playerId: aId, matchId, score: 50, tMs: 3100 } });
  assert.equal(late.status, 409, 'late/duplicate final is rejected with 409');
  assert.equal(late.data.error, 'already_submitted');
  samples.result_late = late.data;

  // --- rematch ----------------------------------------------------------------
  const aRematch = await ok('/api/quick/rematch', { method: 'POST', body: { playerId: aId, matchId } }, 'rematch A');
  samples.rematch_first = aRematch;
  assert.equal(aRematch.match.matchId, matchId);
  assert.equal(aRematch.match.you.rematch, true);
  assert.equal(aRematch.match.opponent.rematch, false);

  const bRematch = await ok('/api/quick/rematch', { method: 'POST', body: { playerId: bId, matchId } }, 'rematch B');
  samples.rematch_second = bRematch;
  assert.ok(bRematch.match, 'rematch returns the linked match');
  assert.notEqual(bRematch.match.matchId, matchId, 'rematch creates a new match');
  assert.equal(bRematch.match.status, 'ready');
  assert.ok(Number.isInteger(bRematch.match.seed) && bRematch.match.seed >= 0, 'rematch has a seed');
  assert.equal(bRematch.match.you.name, 'SMOKE_B');
  assert.equal(bRematch.match.opponent.name, 'SMOKE_A');
  const rematchId = bRematch.match.matchId;

  // A polls and follows the rematch link too.
  const aPollNew = await ok('/api/quick/poll', { method: 'GET', playerId: aId, matchId: matchId }, 'poll A rematch link');
  assert.ok(aPollNew.match);
  assert.equal(aPollNew.match.matchId, rematchId);

  // --- leave from the rematch ready screen: survivor is requeued -------------
  const aLeave = await ok('/api/quick/leave', { method: 'POST', body: { playerId: aId, matchId: rematchId } }, 'leave A');
  samples.leave = aLeave;
  assert.equal(aLeave.left, true);

  const bRequeued = await ok('/api/quick/poll', { method: 'GET', playerId: bId, matchId: rematchId }, 'poll B survivor');
  samples.poll_requeued = bRequeued;
  assert.equal(bRequeued.match, null);
  assert.equal(bRequeued.searching, true);
  assert.equal(bRequeued.requeued, true);
  assert.equal(bRequeued.reason, 'left');

  // Clean up B's requeued entry.
  const bCancel = await ok('/api/quick/cancel', { method: 'POST', body: { playerId: bId } }, 'cancel B');
  assert.equal(bCancel.cancelled, true);

  console.log('SMOKE PASS', JSON.stringify({
    base: BASE,
    matchId,
    rematchId,
    players: { a: aId, b: bId },
    winner: aRes.match.winner,
    scores: { a: aRes.match.you.score, b: aRes.match.opponent.score },
    startDelayMs: bReady.match.startAt - bReady.serverTime,
    late: { status: late.status, error: late.data.error },
  }, null, 2));
  console.log('SAMPLES', JSON.stringify(samples, null, 2));
}

main().catch((err) => {
  console.error('SMOKE FAIL', err);
  process.exit(1);
});
