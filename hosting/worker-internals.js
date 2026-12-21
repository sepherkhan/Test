/**
 * Worker internals shared by the shipping Worker and its tests.
 *
 * Kept out of hosting/worker.js so the shipping entry has only `export default`.
 * The Workers runtime rejects other named exports from a module Worker.
 */

/**
 * Leaderboard auto-hide rule: a name is hidden from every leaderboard view
 * when it has reports on at least `minReportDays` different UTC+8 days inside
 * the last `windowDays` days. Taps on the same day count once. Scores are
 * never deleted.
 *
 * Restore a hidden name in D1 (names are stored lower-case):
 *   UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'badname';
 */
export const LEADERBOARD_HIDE_RULE = Object.freeze({
  minReportDays: 5,
  windowDays: 90,
});

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_LIMITS = Object.freeze({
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
export const SCORES_CACHE_TTL_SECONDS = 30;

export const RATE_LIMIT_UPSERT =
  'INSERT INTO rate_limit_counters(key, window_start, count) VALUES (?, ?, 1) ' +
  'ON CONFLICT(key) DO UPDATE SET ' +
  'count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END, ' +
  'window_start = excluded.window_start ' +
  'RETURNING count';

/**
 * One atomic fixed-window counter upsert in D1 per rate-limited request.
 * Returns 0 when allowed, else seconds until the current window resets.
 * D1 is the only gate (no per-isolate state), so the limit holds across
 * Worker isolates and no fast path can reject a request D1 would allow.
 */
export async function rateLimitWait(db, kind, ip, now) {
  const limit = RATE_LIMIT_LIMITS[kind];
  if (!Number.isInteger(limit) || limit <= 0) return 0;
  const key = `${kind}:${ip}`;
  const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
  const row = await db.prepare(RATE_LIMIT_UPSERT).bind(key, windowStart).first();
  const count = Number(row?.count ?? 0);
  if (count <= limit) return 0;
  return Math.max(1, Math.ceil((windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000));
}
