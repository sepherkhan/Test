import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RATE_LIMIT_LIMITS,
  RATE_LIMIT_UPSERT,
  RATE_LIMIT_WINDOW_MS,
  rateLimitWait,
} from '../hosting/worker-internals.js';

/**
 * Small fake D1 that emulates only the rate_limit_counters upsert:
 * INSERT ... ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = excluded.window_start
 * THEN count + 1 ELSE 1 END, window_start = excluded.window_start RETURNING count.
 * It records every prepare/first call so a test can count statements.
 */
class FakeCounterD1 {
  constructor() {
    this.rows = new Map();
    this.calls = [];
  }

  prepare(sql) {
    const db = this;
    return {
      sql,
      params: [],
      bind(...params) {
        this.params = params;
        return this;
      },
      async first() {
        db.calls.push({ sql: this.sql, params: this.params });
        assert.match(
          this.sql,
          /^INSERT INTO rate_limit_counters\(key, window_start, count\) VALUES \(\?, \?, 1\)/,
        );
        const [key, windowStart] = this.params;
        const previous = db.rows.get(key);
        const count = previous && previous.window_start === windowStart ? previous.count + 1 : 1;
        db.rows.set(key, { window_start: windowStart, count });
        return { count };
      },
    };
  }
}

const NOW = 1_700_000_000_000;
const windowStartOf = (ms) => Math.floor(ms / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;

test('rate limit upsert is one atomic fixed-window statement and the existing limits are unchanged', () => {
  assert.equal(RATE_LIMIT_WINDOW_MS, 60_000);
  assert.deepEqual(RATE_LIMIT_LIMITS, {
    score: 20,
    run: 20,
    report: 6,
    duel: 60,
    room_create: 20,
    room_join: 20,
    room_poll: 180,
    room_rematch: 20,
    quick_poll: 180,
    quick_ready: 30,
    quick_progress: 60,
    quick_start: 30,
    quick_cancel: 30,
  });
  assert.match(RATE_LIMIT_UPSERT, /^INSERT INTO rate_limit_counters\(key, window_start, count\) VALUES \(\?, \?, 1\) /);
  assert.match(RATE_LIMIT_UPSERT, /ON CONFLICT\(key\) DO UPDATE SET /);
  assert.match(RATE_LIMIT_UPSERT, /count = CASE WHEN window_start = excluded\.window_start THEN count \+ 1 ELSE 1 END/);
  assert.match(RATE_LIMIT_UPSERT, /window_start = excluded\.window_start /);
  assert.match(RATE_LIMIT_UPSERT, /RETURNING count$/);
});

test('fake D1 upsert counts requests in the same window and resets on a new window', async () => {
  const db = new FakeCounterD1();
  const ip = '198.51.100.10';

  // One statement per request: one upsert, no SELECT before or after.
  assert.equal(await rateLimitWait(db, 'score', ip, NOW), 0);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].sql, RATE_LIMIT_UPSERT);
  assert.deepEqual(db.calls[0].params, [`score:${ip}`, windowStartOf(NOW)]);
  assert.deepEqual(db.rows.get(`score:${ip}`), { window_start: windowStartOf(NOW), count: 1 });

  // A second request 1 s later is counted and allowed: D1 decides, not memory.
  assert.equal(await rateLimitWait(db, 'score', ip, NOW + 1_000), 0);
  assert.equal(db.calls.length, 2);
  assert.equal(db.rows.get(`score:${ip}`).count, 2);

  // Another IP has its own row.
  assert.equal(await rateLimitWait(db, 'score', '198.51.100.11', NOW), 0);
  assert.equal(db.rows.get('score:198.51.100.11').count, 1);

  // New window: count resets to 1 and window_start moves.
  const next = NOW + RATE_LIMIT_WINDOW_MS;
  assert.equal(await rateLimitWait(db, 'score', ip, next), 0);
  assert.deepEqual(db.rows.get(`score:${ip}`), { window_start: windowStartOf(next), count: 1 });
});

test('requests are allowed up to the limit and rejected when the returned count is above it', async () => {
  const db = new FakeCounterD1();
  const ip = '198.51.100.20';

  for (let i = 1; i <= RATE_LIMIT_LIMITS.report; i++) {
    assert.equal(await rateLimitWait(db, 'report', ip, NOW + i), 0, `report ${i}`);
  }
  assert.equal(db.rows.get(`report:${ip}`).count, RATE_LIMIT_LIMITS.report);

  // The upsert still runs and counts the rejected request (count = limit + 1).
  const at = NOW + 500;
  const wait = await rateLimitWait(db, 'report', ip, at);
  assert.equal(db.rows.get(`report:${ip}`).count, RATE_LIMIT_LIMITS.report + 1);
  assert.equal(wait, Math.ceil((windowStartOf(at) + RATE_LIMIT_WINDOW_MS - at) / 1000));

  // The next fixed window allows requests again.
  assert.equal(await rateLimitWait(db, 'report', ip, NOW + RATE_LIMIT_WINDOW_MS), 0);
  assert.equal(db.rows.get(`report:${ip}`).count, 1);
});

test('there is no in-memory gate: once the D1 row allows it, the next request is allowed', async () => {
  const db = new FakeCounterD1();
  const ip = '198.51.100.30';

  // A full bucket in the current window rejects the request.
  db.rows.set(`score:${ip}`, { window_start: windowStartOf(NOW), count: RATE_LIMIT_LIMITS.score });
  assert.ok((await rateLimitWait(db, 'score', ip, NOW)) > 0);

  // D1 is the only state: when the row no longer blocks, the next request passes
  // at once, so no per-isolate fast path can reject a request D1 would allow.
  db.rows.clear();
  assert.equal(await rateLimitWait(db, 'score', ip, NOW), 0);
  assert.equal(db.rows.get(`score:${ip}`).count, 1);
});

test('an unknown kind does not touch D1 and is not rejected', async () => {
  const db = new FakeCounterD1();
  assert.equal(await rateLimitWait(db, 'not_a_kind', '198.51.100.40', NOW), 0);
  assert.equal(db.calls.length, 0);
});
