/**
 * Cloudflare Worker entry for NEON DODGE.
 *
 * - GET/POST /api/scores: shared leaderboard backed by D1 (env.DB).
 * - POST /api/runs/start: creates one run ticket for a verified score.
 * - Everything else: serves the static Vite build (dist/) through env.ASSETS
 *   and adds cache headers. Hashed assets are immutable; the HTML shell revalidates.
 */

import {
  CLEANUP_BATCH_LIMIT,
  DEFAULT_NAME,
  NAME_MAX,
  NAME_MIN,
  QUEUE_ROW_MAX_AGE_MS,
  ROOM_CLEANUP_GRACE_MS,
  ROOM_SEAT_GRACE_MS,
  DUEL_REMATCH_CLEANUP_MS,
  DUEL_REMATCH_CLOSE_MS,
  DUEL_REMATCH_MATCH_MS,
  DUEL_REMATCH_START_DELAY_MS,
  DUEL_REMATCH_WINDOW_MS,
  DUEL_SCHEDULE,
  KNOWN_MODES,
  QUICK,
  ROOM_BOT_TIERS,
  ROOM_BOT_WAIT_MS,
  ROOM_CLOSED_TTL_MS,
  ROOM_TTL_MS,
  countCodePoints,
  buildDuelPowerState,
  duelAcceptedScore,
  duelPowerupSchedule,
  evaluateDuelPowerUse,
  generateRoomCode,
  isValidRoomCode,
  maxScoreAt,
  normalizeMatchId,
  normalizePlayerId,
  normalizeRoomBotTier,
  normalizeRoomCodeInput,
  normalizeUsername,
  safeDisplayName,
  stripBadChars,
  validateName,
  validateSubmission,
  weekWindow,
} from './leaderboard-rules.js';
import {
  LEADERBOARD_HIDE_RULE,
  SCORES_CACHE_TTL_SECONDS,
  rateLimitWait,
} from './worker-internals.js';

const MAX_BODY_BYTES = 2_048;
const TOP_ROWS = 20;
const RUN_TICKET_SLACK_MS = 5_000;
const RUN_TICKET_SIM_VERSION = 1;
const RUN_ID_MAX_LENGTH = 128;
const SCORE_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const RUN_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const MATCH_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const REPORT_MAX_AGE_MS = LEADERBOARD_HIDE_RULE.windowDays * 24 * 60 * 60 * 1000;
const LEADERBOARD_REPORT_MAX_AGE_MS = REPORT_MAX_AGE_MS;
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;
const RATE_LIMIT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CORS_PRODUCTION_ORIGIN = 'https://neon-dodge-2xp8rz.freebuff.site';
const CORS_LOCALHOST_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score >= 0 AND score <= 1000000),
    mode TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    day TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    run_id TEXT,
    steady INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_scores_rank ON scores (score DESC, created_at ASC)`,
  `CREATE INDEX IF NOT EXISTS idx_scores_day_rank ON scores (day, score DESC, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (ip TEXT PRIMARY KEY, last_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS queue (
    player_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('waiting', 'claimed')),
    match_id TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_queue_waiting ON queue (state, expires_at, created_at)`,
  `CREATE TABLE IF NOT EXISTS matches (
    match_id TEXT PRIMARY KEY,
    parent_id TEXT,
    seed INTEGER NOT NULL,
    target INTEGER NOT NULL DEFAULT 0,
    player_a TEXT NOT NULL,
    player_b TEXT NOT NULL,
    name_a TEXT NOT NULL,
    name_b TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ready', 'racing', 'finished', 'abandoned')),
    created_at INTEGER NOT NULL,
    start_at INTEGER,
    ends_at INTEGER,
    deadline_at INTEGER,
    seen_a INTEGER NOT NULL DEFAULT 0,
    seen_b INTEGER NOT NULL DEFAULT 0,
    ready_a INTEGER NOT NULL DEFAULT 0,
    ready_b INTEGER NOT NULL DEFAULT 0,
    finished_at INTEGER,
    winner TEXT,
    reason TEXT,
    rematch_a INTEGER NOT NULL DEFAULT 0,
    rematch_b INTEGER NOT NULL DEFAULT 0,
    rematch_closed INTEGER NOT NULL DEFAULT 0,
    rematch_match TEXT,
    rematch_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_matches_status_created ON matches (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_matches_player_a ON matches (player_a, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_matches_player_b ON matches (player_b, created_at)`,
  `CREATE TABLE IF NOT EXISTS results (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('a', 'b')),
    score INTEGER NOT NULL DEFAULT 0,
    t_ms INTEGER NOT NULL DEFAULT 0,
    final INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (match_id, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    reason TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reports_created ON reports (created_at)`,
  `CREATE TABLE IF NOT EXISTS report_rate_limits (ip TEXT PRIMARY KEY, last_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rate_limit_counters (
    key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limit_counters_window ON rate_limit_counters (window_start)`,
  `CREATE TABLE IF NOT EXISTS leaderboard_reports (name TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (name, day))`,
  `CREATE TABLE IF NOT EXISTS leaderboard_hidden_names (name TEXT PRIMARY KEY, hidden INTEGER NOT NULL DEFAULT 1, hidden_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    name TEXT,
    started_at INTEGER,
    seed INTEGER,
    sim_version INTEGER,
    used INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    guest_id TEXT,
    guest_name TEXT,
    bot INTEGER NOT NULL DEFAULT 0,
    bot_tier TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL CHECK (status IN ('open', 'racing', 'closed')),
    seed INTEGER NOT NULL,
    match_id TEXT,
    round_no INTEGER NOT NULL DEFAULT 1,
    start_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL DEFAULT 0,
    owner_last_seen INTEGER NOT NULL DEFAULT 0,
    guest_last_seen INTEGER,
    waiting_since INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rooms_status_expires ON rooms (status, expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_rooms_owner ON rooms (owner_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS duel_uses (
    match_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    slot_index INTEGER NOT NULL,
    power TEXT NOT NULL,
    used_at INTEGER NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    hazards_skipped INTEGER NOT NULL DEFAULT 0,
    ended_at INTEGER,
    PRIMARY KEY (match_id, player_id, slot_index)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_duel_uses_match ON duel_uses (match_id, used_at)`,
];

let schemaReady = null;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders,
    },
  });
}

/**
 * Default CORS allow list when `CORS_ORIGINS` is not set: the production site,
 * the Capacitor wrapper, and local dev servers on localhost/127.0.0.1. Requests
 * without an Origin header are allowed (they get no CORS header). Same-origin is
 * compared against the request URL. `CORS_ORIGINS` replaces this list when set.
 */
function isDefaultAllowedOrigin(origin, request) {
  if (!origin) return false;
  if (origin === CORS_PRODUCTION_ORIGIN) return true;
  if (origin === 'capacitor://localhost') return true;
  if (CORS_LOCALHOST_RE.test(origin)) return true;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** CORS headers for API routes. `CORS_ORIGINS` is an optional comma list. */
function corsHeaders(request, env) {
  const raw = env && typeof env.CORS_ORIGINS === 'string' ? env.CORS_ORIGINS : '';
  const allowed = raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const origin = request.headers.get('origin');
  const headers = {
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
  };
  if (allowed.length > 0) {
    if (allowed.includes('*')) {
      headers['access-control-allow-origin'] = '*';
      return headers;
    }
    headers.vary = 'Origin';
    if (origin && allowed.includes(origin)) headers['access-control-allow-origin'] = origin;
    return headers;
  }
  headers.vary = 'Origin';
  if (isDefaultAllowedOrigin(origin, request)) headers['access-control-allow-origin'] = origin;
  return headers;
}

function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request, env))) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function preflight(request, env) {
  return new Response(null, { status: 204, headers: corsHeaders(request, env) });
}

function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Day key (YYYY-MM-DD) in UTC+8, matching the client report day key. */
function utc8Day(ms) {
  return new Date(ms + UTC8_OFFSET_MS).toISOString().slice(0, 10);
}

/** Strict real calendar date in YYYY-MM-DD form. */
function isStrictDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return false;
  return new Date(parsed).toISOString().slice(0, 10) === value;
}

function ensureSchema(env) {
  if (!env || !env.DB) return Promise.reject(new Error('storage_unavailable'));
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = env.DB;
      const statements = SCHEMA_STATEMENTS.map((sql) => db.prepare(sql));
      if (typeof db.batch === 'function') await db.batch(statements);
      else for (const stmt of statements) await stmt.run();

      // Existing D1 databases predate run tickets: add the columns once, keep
      // real legacy scores visible, and delete the old QA junk rows.
      const tableInfo = await db.prepare('PRAGMA table_info(scores)').all();
      const columns = new Set(
        (Array.isArray(tableInfo?.results) ? tableInfo.results : []).map((row) => String(row?.name ?? '')),
      );
      let addedVerified = false;
      if (!columns.has('verified')) {
        await db.prepare('ALTER TABLE scores ADD COLUMN verified INTEGER NOT NULL DEFAULT 0').run();
        addedVerified = true;
      }
      if (!columns.has('run_id')) {
        await db.prepare('ALTER TABLE scores ADD COLUMN run_id TEXT').run();
      }
      if (!columns.has('steady')) {
        await db.prepare('ALTER TABLE scores ADD COLUMN steady INTEGER NOT NULL DEFAULT 0').run();
      }
      if (addedVerified) {
        await db.prepare("UPDATE scores SET verified = 1 WHERE name NOT LIKE 'QATMP%'").run();
      }
      await db.prepare("DELETE FROM scores WHERE name LIKE 'QATMP%'").run();

      const upgrades = [
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_run_id ON scores (run_id) WHERE run_id IS NOT NULL',
        'CREATE INDEX IF NOT EXISTS idx_scores_verified_rank ON scores (verified, score DESC, created_at ASC)',
        'CREATE INDEX IF NOT EXISTS idx_scores_verified_day_rank ON scores (verified, day, score DESC, created_at ASC)',
        'CREATE INDEX IF NOT EXISTS idx_scores_verified_steady_rank ON scores (verified, steady, score DESC, created_at ASC)',
        'CREATE INDEX IF NOT EXISTS idx_runs_started ON runs (started_at)',
      ];
      for (const sql of upgrades) await db.prepare(sql).run();

      // Existing D1 databases predate friend-room bot tiers: default to normal.
      const roomInfo = await db.prepare('PRAGMA table_info(rooms)').all();
      const roomColumns = new Set(
        (Array.isArray(roomInfo?.results) ? roomInfo.results : []).map((row) => String(row?.name ?? '')),
      );
      if (!roomColumns.has('bot_tier')) {
        await db.prepare("ALTER TABLE rooms ADD COLUMN bot_tier TEXT NOT NULL DEFAULT 'normal'").run();
      }
      if (!roomColumns.has('round_no')) {
        await db.prepare('ALTER TABLE rooms ADD COLUMN round_no INTEGER NOT NULL DEFAULT 1').run();
      }
      if (!roomColumns.has('last_seen')) {
        await db.prepare('ALTER TABLE rooms ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0').run();
        await db.prepare('UPDATE rooms SET last_seen = COALESCE(NULLIF(updated_at, 0), created_at)').run();
      }
      if (!roomColumns.has('owner_last_seen')) {
        await db.prepare('ALTER TABLE rooms ADD COLUMN owner_last_seen INTEGER NOT NULL DEFAULT 0').run();
        await db.prepare('UPDATE rooms SET owner_last_seen = COALESCE(NULLIF(last_seen, 0), updated_at, created_at)').run();
      }
      if (!roomColumns.has('guest_last_seen')) {
        await db.prepare('ALTER TABLE rooms ADD COLUMN guest_last_seen INTEGER').run();
        await db.prepare(
          'UPDATE rooms SET guest_last_seen = CASE WHEN guest_id IS NULL THEN NULL ELSE COALESCE(NULLIF(last_seen, 0), updated_at, created_at) END',
        ).run();
      }
      // Existing D1 databases predate quick-match presence: start the 60 s grace at deploy time.
      const matchInfo = await db.prepare('PRAGMA table_info(matches)').all();
      const matchColumns = new Set(
        (Array.isArray(matchInfo?.results) ? matchInfo.results : []).map((row) => String(row?.name ?? '')),
      );
      if (!matchColumns.has('seen_a')) {
        await db.prepare('ALTER TABLE matches ADD COLUMN seen_a INTEGER NOT NULL DEFAULT 0').run();
        await db.prepare('UPDATE matches SET seen_a = ? WHERE seen_a = 0').bind(Date.now()).run();
      }
      if (!matchColumns.has('seen_b')) {
        await db.prepare('ALTER TABLE matches ADD COLUMN seen_b INTEGER NOT NULL DEFAULT 0').run();
        await db.prepare('UPDATE matches SET seen_b = ? WHERE seen_b = 0').bind(Date.now()).run();
      }
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

async function isLeaderboardNameHidden(db, rawName) {
  const clean = stripBadChars(rawName).toLowerCase();
  if (!clean) return false;
  const row = await db
    .prepare('SELECT hidden FROM leaderboard_hidden_names WHERE name = ?')
    .bind(clean)
    .first();
  return Number(row?.hidden ?? 0) === 1;
}

async function readBoard(db, period, now) {
  const today = period === 'today';
  const steady = period === 'steady';
  const visible =
    'NOT EXISTS (SELECT 1 FROM leaderboard_hidden_names h WHERE h.hidden = 1 AND h.name = lower(scores.name))';
  const where = today
    ? `WHERE verified = 1 AND day = ? AND ${visible}`
    : steady
      ? `WHERE verified = 1 AND steady = 1 AND ${visible}`
      : `WHERE verified = 1 AND ${visible}`;
  const args = today ? [utcDay(now)] : [];
  const rowsResult = await db
    .prepare(
      `SELECT id, name, score, mode, created_at, steady FROM scores ${where} ` +
        'ORDER BY score DESC, created_at ASC, id ASC LIMIT ?',
    )
    .bind(...args, TOP_ROWS)
    .all();
  const countRow = await db.prepare(`SELECT COUNT(*) AS total FROM scores ${where}`).bind(...args).first();
  const results = Array.isArray(rowsResult?.results) ? rowsResult.results : [];
  const rows = results.slice(0, TOP_ROWS).map((row, index) => ({
    rank: index + 1,
    name: safeDisplayName(row.name),
    score: Number(row.score),
    mode: String(row.mode),
    when: Number(row.created_at),
    steady: Number(row.steady ?? 0) === 1,
  }));
  const total = Number(countRow?.total ?? 0);
  return { rows, total: Number.isFinite(total) ? total : rows.length };
}

/** One verified best row per player for the current week (UTC+8 Monday start). */
const WEEK_BEST_CTE =
  'WITH best AS (' +
  'SELECT s.id AS id, s.name AS name, s.score AS score, s.mode AS mode, s.created_at AS created_at ' +
  'FROM scores s ' +
  'WHERE s.verified = 1 AND s.created_at >= ? AND s.created_at < ? ' +
  'AND NOT EXISTS (SELECT 1 FROM leaderboard_hidden_names h WHERE h.hidden = 1 AND h.name = lower(s.name)) ' +
  'AND NOT EXISTS (SELECT 1 FROM scores b ' +
  'WHERE b.verified = 1 AND b.created_at >= ? AND b.created_at < ? ' +
  'AND lower(b.name) = lower(s.name) ' +
  'AND (b.score > s.score OR (b.score = s.score AND ' +
  '(b.created_at < s.created_at OR (b.created_at = s.created_at AND b.id < s.id))))) ' +
  ')';

/** Weekly board: top 20 verified player bests, real total, and the player's real rank row. */
async function readWeekBoard(db, now, nameParam, hasNameParam) {
  const hidden = hasNameParam ? await isLeaderboardNameHidden(db, nameParam) : false;
  const win = weekWindow(now);
  if (!win) {
    const empty = { rows: [], total: 0 };
    return hasNameParam ? { ...empty, me: null, ...(hidden ? { hidden: true } : {}) } : empty;
  }
  const args = [win.start, win.end, win.start, win.end];
  const rowsResult = await db
    .prepare(
      `${WEEK_BEST_CTE} SELECT name, score, mode, created_at FROM best ` +
        'ORDER BY score DESC, created_at ASC, id ASC LIMIT ?',
    )
    .bind(...args, TOP_ROWS)
    .all();
  const countRow = await db.prepare(`${WEEK_BEST_CTE} SELECT COUNT(*) AS total FROM best`).bind(...args).first();
  const results = Array.isArray(rowsResult?.results) ? rowsResult.results : [];
  const rows = results.slice(0, TOP_ROWS).map((row, index) => ({
    rank: index + 1,
    name: String(row.name),
    score: Number(row.score),
    mode: String(row.mode),
    when: Number(row.created_at),
  }));
  const total = Number(countRow?.total ?? 0);
  const out = {
    rows,
    total: Number.isFinite(total) ? total : rows.length,
    ...(hidden ? { hidden: true } : {}),
  };
  if (!hasNameParam) return out;
  const clean = normalizeUsername(nameParam);
  if (!clean || hidden) return { ...out, me: null };
  const mine = await db
    .prepare(
      `${WEEK_BEST_CTE} SELECT id, name, score, mode, created_at FROM best ` +
        'WHERE lower(name) = lower(?) ORDER BY score DESC, created_at ASC, id ASC LIMIT 1',
    )
    .bind(...args, clean)
    .first();
  if (!mine) return { ...out, me: null };
  const score = Number(mine.score);
  const createdAt = Number(mine.created_at);
  const id = Number(mine.id);
  const better = await db
    .prepare(
      `${WEEK_BEST_CTE} SELECT COUNT(*) AS n FROM best WHERE score > ? OR ` +
        '(score = ? AND (created_at < ? OR (created_at = ? AND id < ?)))',
    )
    .bind(...args, score, score, createdAt, createdAt, id)
    .first();
  const rank = 1 + Number(better?.n ?? 0);
  return {
    ...out,
    me: { rank, name: String(mine.name), score, mode: String(mine.mode), when: createdAt },
  };
}

function clientIp(request) {
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

async function handleGet(request, env) {
  const url = new URL(request.url);
  const rawPeriod = url.searchParams.get('period');
  const period = rawPeriod === null || rawPeriod === '' ? 'all' : rawPeriod;
  if (period !== 'all' && period !== 'today' && period !== 'steady' && period !== 'week') {
    return json({ ok: false, error: 'invalid_period' }, 400);
  }
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  if (period === 'week') {
    const board = await readWeekBoard(db, now, url.searchParams.get('name'), url.searchParams.has('name'));
    return json(board);
  }
  const board = await readBoard(db, period, now);
  const rawName = url.searchParams.get('name');
  if (rawName && (await isLeaderboardNameHidden(db, rawName))) return json({ ...board, hidden: true });
  return json(board);
}

async function scoreResponse(db, name, score, now, id, verified, steady = false) {
  let rank = 0;
  if (verified && id > 0) {
    const better = steady
      ? await db
          .prepare(
            'SELECT COUNT(*) AS n FROM scores WHERE verified = 1 AND steady = 1 AND id <> ? AND ' +
              '(score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))',
          )
          .bind(id, score, score, now, now, id)
          .first()
      : await db
          .prepare(
            'SELECT COUNT(*) AS n FROM scores WHERE verified = 1 AND id <> ? AND ' +
              '(score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))',
          )
          .bind(id, score, score, now, now, id)
          .first();
    rank = 1 + Number(better?.n ?? 0);
  }
  const bestRow = steady
    ? await db
        .prepare('SELECT MAX(score) AS best FROM scores WHERE verified = 1 AND steady = 1 AND name = ? COLLATE NOCASE')
        .bind(name)
        .first()
    : await db
        .prepare('SELECT MAX(score) AS best FROM scores WHERE verified = 1 AND name = ? COLLATE NOCASE')
        .bind(name)
        .first();
  const best = Math.max(Number(bestRow?.best ?? 0), score);
  const board = await readBoard(db, 'all', now);
  const hidden = await isLeaderboardNameHidden(db, name);
  return json({ ok: true, rank, best, rows: board.rows, total: board.total, ...(hidden ? { hidden: true } : {}) });
}

async function handlePost(request, env) {
  let text;
  try {
    text = await request.text();
  } catch {
    return json({ ok: false, error: 'bad_body' }, 400);
  }
  if (text.length > MAX_BODY_BYTES) return json({ ok: false, error: 'body_too_large' }, 413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }
  const check = validateSubmission(body);
  if (!check.ok) {
    if (check.field === 'name') return json({ ok: false, error: 'invalid_name', code: check.code }, 400);
    return json({ ok: false, error: check.code ?? `invalid_${check.field}` }, 400);
  }
  const { name, score, mode, durationMs, steady } = check.value;
  const steadyFlag = steady ? 1 : 0;

  const rawRunId =
    body.runId !== undefined
      ? body.runId
      : body.run_id !== undefined
        ? body.run_id
        : body.id !== undefined
          ? body.id
          : body.run;
  let runId = null;
  if (rawRunId !== undefined && rawRunId !== null) {
    if (typeof rawRunId !== 'string') return json({ ok: false, error: 'unknown_run' }, 400);
    const clean = rawRunId.trim();
    if (clean.length === 0 || clean.length > RUN_ID_MAX_LENGTH) {
      return json({ ok: false, error: 'unknown_run' }, 400);
    }
    runId = clean;
  }

  const now = Date.now();
  const ip = clientIp(request);

  await ensureSchema(env);
  const db = env.DB;

  let run = null;
  if (runId) {
    run = await db.prepare('SELECT * FROM runs WHERE id = ?').bind(runId).first();
    if (!run) return json({ ok: false, error: 'unknown_run' }, 400);
    if (Number(run.used) === 1) return json({ ok: false, error: 'run_used' }, 409);
    // Stopgap: the submit must echo the ticket seed and sim version returned by /api/runs/start.
    const submitSeed = body.seed;
    const submitSimVersion = body.simVersion !== undefined ? body.simVersion : body.sim_version;
    if (
      !Number.isInteger(submitSeed) ||
      submitSeed !== Number(run.seed) ||
      !Number.isInteger(submitSimVersion) ||
      submitSimVersion !== Number(run.sim_version)
    ) {
      return json({ ok: false, error: 'run_mismatch' }, 400);
    }
    const elapsed = now - Number(run.started_at ?? now);
    if (elapsed < durationMs - RUN_TICKET_SLACK_MS) {
      return json({ ok: false, error: 'too_fast' }, 400);
    }
  }

  const waitSeconds = await rateLimitWait(db, 'score', ip, now);
  if (waitSeconds > 0) {
    return json({ ok: false, error: 'rate_limited' }, 429, { 'retry-after': String(waitSeconds) });
  }

  const day = utcDay(now);
  if (runId) {
    // One batch is one D1 transaction: consume the ticket and insert the score
    // together, so two submits with the same run id can never both score.
    const batch = await db.batch([
      db.prepare('UPDATE runs SET used = 1 WHERE id = ? AND used = 0').bind(runId),
      db
        .prepare(
          'INSERT INTO scores (name, score, mode, created_at, day, verified, run_id, steady) ' +
            'SELECT ?, ?, ?, ?, ?, 1, ?, ? ' +
            'WHERE EXISTS (SELECT 1 FROM runs WHERE id = ? AND used = 1) ' +
            'AND NOT EXISTS (SELECT 1 FROM scores WHERE run_id = ?)',
        )
        .bind(name, score, mode, now, day, runId, steadyFlag, runId, runId),
    ]);
    const consumed = Number(batch?.[0]?.meta?.changes ?? 0);
    const inserted = Number(batch?.[1]?.meta?.changes ?? 0);
    if (consumed === 0 || inserted === 0) return json({ ok: false, error: 'run_used' }, 409);
    const insertedMeta = batch?.[1]?.meta ?? {};
    const id = Number(insertedMeta.last_row_id ?? insertedMeta.lastRowId ?? 0);
    return scoreResponse(db, name, score, now, id, true, steady);
  }

  // Backward compatibility for a cached client without a run id: accept the
  // score, but keep it unverified and out of the public top 20.
  const inserted = await db
    .prepare('INSERT INTO scores (name, score, mode, created_at, day, verified, steady) VALUES (?, ?, ?, ?, ?, 0, ?)')
    .bind(name, score, mode, now, day, steadyFlag)
    .run();
  const id = Number(inserted?.meta?.last_row_id ?? inserted?.meta?.lastRowId ?? 0);
  return scoreResponse(db, name, score, now, id, false, steady);
}

function newRunId() {
  return `run_${randomHex(randomBytes(16))}`;
}

async function handleRunStart(request, env) {
  if (!env || !env.DB) return json({ ok: false, error: 'storage_unavailable' }, 503);
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  let text;
  try {
    text = await request.text();
  } catch {
    return json({ ok: false, error: 'bad_body' }, 400);
  }
  if (text.length > MAX_BODY_BYTES) return json({ ok: false, error: 'body_too_large' }, 413);
  let body = {};
  if (text.trim() !== '') {
    try {
      body = JSON.parse(text);
    } catch {
      return json({ ok: false, error: 'bad_json' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ ok: false, error: 'invalid_body' }, 400);
    }
  }
  let name = null;
  if (body.name !== undefined && body.name !== null) {
    const nameResult = validateName(body.name);
    if (!nameResult.ok) return json({ ok: false, error: 'invalid_name', code: nameResult.code }, 400);
    name = nameResult.cleaned;
  }
  const now = Date.now();
  const ip = clientIp(request);
  await ensureSchema(env);
  const db = env.DB;
  const waitSeconds = await rateLimitWait(db, 'run', ip, now);
  if (waitSeconds > 0) {
    return json({ ok: false, error: 'rate_limited' }, 429, { 'retry-after': String(waitSeconds) });
  }
  const runId = newRunId();
  const seed = newSeed();
  await db
    .prepare('INSERT INTO runs (id, name, started_at, seed, sim_version, used) VALUES (?, ?, ?, ?, ?, 0)')
    .bind(runId, name, now, seed, RUN_TICKET_SIM_VERSION)
    .run();
  return json({ ok: true, runId, id: runId, seed, simVersion: RUN_TICKET_SIM_VERSION });
}

async function handleScores(request, env) {
  if (!env || !env.DB) return json({ ok: false, error: 'storage_unavailable' }, 503);
  if (request.method === 'GET') return handleGet(request, env);
  if (request.method === 'POST') return handlePost(request, env);
  return json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET, POST' });
}

// ---------------------------------------------------------------------------
// REPORTS (name moderation)
// ---------------------------------------------------------------------------

/** Validate a leaderboard name report body: real mode, day is today or yesterday in UTC+8. */
function validateLeaderboardReportBody(body, now) {
  const name = stripBadChars(body.name);
  const length = countCodePoints(name);
  if (length < NAME_MIN || length > NAME_MAX) {
    return { ok: false, error: 'invalid_name', code: length === 0 ? 'empty' : 'too_long', status: 400 };
  }
  const rawMode = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : '';
  if (!KNOWN_MODES.includes(rawMode)) return { ok: false, error: 'invalid_mode', status: 400 };
  const rawDay = typeof body.day === 'string' ? body.day.trim() : '';
  const today = utc8Day(now);
  const yesterday = utc8Day(now - 24 * 60 * 60 * 1000);
  if (!isStrictDay(rawDay) || (rawDay !== today && rawDay !== yesterday)) {
    return { ok: false, error: 'invalid_day', status: 400 };
  }
  return { ok: true, name, mode: rawMode, day: rawDay };
}

/**
 * New leaderboard name report: validates, rate-limits, then stores name, day
 * and count only in leaderboard_reports. Reports on enough different days set
 * hidden = 1 in leaderboard_hidden_names; scores are never deleted.
 */
async function submitLeaderboardReport(body, request, env, now) {
  const validated = validateLeaderboardReportBody(body, now);
  if (!validated.ok) {
    const payload = { ok: false, error: validated.error };
    if (validated.code) payload.code = validated.code;
    return json(payload, validated.status);
  }
  await ensureSchema(env);
  const db = env.DB;
  const waitSeconds = await rateLimitWait(db, 'report', clientIp(request), now);
  if (waitSeconds > 0) {
    return json({ ok: false, error: 'rate_limited' }, 429, { 'retry-after': String(waitSeconds) });
  }
  await db
    .prepare(
      'INSERT INTO leaderboard_reports (name, day, count) VALUES (?, ?, 1) ' +
        'ON CONFLICT(name, day) DO UPDATE SET count = count + 1',
    )
    .bind(validated.name, validated.day)
    .run();
  // Count different UTC+8 days, not taps. Persist the hide so the name stays
  // hidden after the 90-day report rows are cleaned up. ON CONFLICT DO NOTHING
  // keeps a manual restore (hidden = 0) in place.
  const windowStart = utc8Day(now - LEADERBOARD_REPORT_MAX_AGE_MS);
  // Count distinct days, and only for a name that already has a verified
  // board row. A name cannot be hidden before it reaches the board.
  const dayCount = await db
    .prepare(
      'SELECT COUNT(DISTINCT day) AS n FROM leaderboard_reports ' +
        'WHERE lower(name) = lower(?) AND day >= ? ' +
        'AND EXISTS (SELECT 1 FROM scores WHERE verified = 1 AND lower(name) = lower(?))',
    )
    .bind(validated.name, windowStart, validated.name)
    .first();
  if (Number(dayCount?.n ?? 0) >= LEADERBOARD_HIDE_RULE.minReportDays) {
    await db
      .prepare(
        'INSERT INTO leaderboard_hidden_names (name, hidden, hidden_at) VALUES (lower(?), 1, ?) ' +
          'ON CONFLICT(name) DO NOTHING',
      )
      .bind(validated.name, now)
      .run();
  }
  return json({ ok: true });
}

async function handleLeaderboardReport(request, env) {
  if (!env || !env.DB) return json({ ok: false, error: 'storage_unavailable' }, 503);
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  const parsed = await readQuickBody(request);
  if (parsed.error) return json({ ok: false, error: parsed.error.error }, parsed.error.status);
  const body = parsed.body;
  return submitLeaderboardReport(body, request, env, Date.now());
}

async function handleReport(request, env) {
  if (!env || !env.DB) return json({ ok: false, error: 'storage_unavailable' }, 503);
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  const parsed = await readQuickBody(request);
  if (parsed.error) return json({ ok: false, error: parsed.error.error }, parsed.error.status);
  const body = parsed.body;
  const now = Date.now();
  if (body.mode !== undefined || body.day !== undefined) {
    return submitLeaderboardReport(body, request, env, now);
  }
  // Legacy request shape: old clients send only {name, reason?, source?}.
  // Accept it, but store only name, mode and day in leaderboard_reports;
  // reason and source are ignored and never stored. Mode defaults to infinite
  // and day to today in UTC+8. Rows keep 90 days, like the new report path.
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  const nameLength = Array.from(rawName).length;
  if (nameLength < 1 || nameLength > 24 || /[\u0000-\u001f\u007f]/.test(rawName)) {
    return json({ ok: false, error: 'invalid_name' }, 400);
  }
  return submitLeaderboardReport(
    { name: rawName, mode: 'infinite', day: utc8Day(now) },
    request,
    env,
    now,
  );
}

// ---------------------------------------------------------------------------
// QUICK MATCH
// ---------------------------------------------------------------------------

function quickJson(now, body, status = 200, extraHeaders = {}) {
  return json({ ...body, serverTime: now }, status, extraHeaders);
}

function quickError(now, error, status, extraHeaders = {}) {
  return quickJson(now, { ok: false, error }, status, extraHeaders);
}

function randomBytes(count) {
  const bytes = new Uint8Array(count);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < count; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function randomHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function newMatchId() {
  return `m_${randomHex(randomBytes(8))}`;
}

function newSeed() {
  const b = randomBytes(2);
  return ((b[0] << 8) | b[1]) & 0xffff;
}

async function readQuickBody(request) {
  let text;
  try {
    text = await request.text();
  } catch {
    return { error: { error: 'bad_body', status: 400 } };
  }
  if (text.length > MAX_BODY_BYTES) return { error: { error: 'body_too_large', status: 413 } };
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { error: { error: 'bad_json', status: 400 } };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: { error: 'bad_json', status: 400 } };
  }
  return { body };
}

function matchSide(row, playerId) {
  if (!row) return null;
  if (row.player_a === playerId) return 'a';
  if (row.player_b === playerId) return 'b';
  return null;
}

async function getMatchRow(db, matchId) {
  return db.prepare('SELECT * FROM matches WHERE match_id = ?').bind(matchId).first();
}

async function getResultRow(db, matchId, playerId) {
  return db
    .prepare('SELECT * FROM results WHERE match_id = ? AND player_id = ?')
    .bind(matchId, playerId)
    .first();
}

async function getResultRows(db, matchId) {
  const res = await db.prepare('SELECT * FROM results WHERE match_id = ?').bind(matchId).all();
  return Array.isArray(res?.results) ? res.results : [];
}

function scoreWinner(scoreA, scoreB) {
  if (scoreA > scoreB) return 'a';
  if (scoreB > scoreA) return 'b';
  return 'draw';
}

async function matchJson(db, row, resultRows, playerId) {
  const side = matchSide(row, playerId) ?? 'a';
  const byPlayer = new Map(resultRows.map((r) => [r.player_id, r]));
  const nameA = safeDisplayName(row.name_a);
  const nameB = safeDisplayName(row.name_b);
  const [hiddenA, hiddenB] = await Promise.all([
    isLeaderboardNameHidden(db, nameA),
    isLeaderboardNameHidden(db, nameB),
  ]);
  const pick = (which) => {
    const pid = which === 'a' ? row.player_a : row.player_b;
    const r = byPlayer.get(pid) ?? null;
    const hidden = which === 'a' ? hiddenA : hiddenB;
    return {
      side: which,
      name: hidden ? '' : which === 'a' ? nameA : nameB,
      score: Number(r?.score ?? 0),
      tMs: Number(r?.t_ms ?? 0),
      final: Number(r?.final ?? 0),
      finished: Number(r?.finished ?? 0),
      ready: Number(which === 'a' ? row.ready_a : row.ready_b) === 1,
      rematch: Number(which === 'a' ? row.rematch_a : row.rematch_b) === 1,
    };
  };
  return {
    matchId: row.match_id,
    seed: Number(row.seed),
    target: Number(row.target),
    status: row.status,
    startAt: row.start_at === null || row.start_at === undefined ? null : Number(row.start_at),
    endsAt: row.ends_at === null || row.ends_at === undefined ? null : Number(row.ends_at),
    deadlineAt: row.deadline_at === null || row.deadline_at === undefined ? null : Number(row.deadline_at),
    you: pick(side),
    opponent: pick(side === 'a' ? 'b' : 'a'),
    winner: row.winner ?? null,
    reason: row.reason ?? null,
    finishedAt: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
    rematchClosed: Number(row.rematch_closed ?? 0) === 1,
  };
}

async function loadMatchJson(db, matchId, playerId) {
  const row = await getMatchRow(db, matchId);
  if (!row) return null;
  const results = await getResultRows(db, matchId);
  return await matchJson(db, row, results, playerId);
}

function waitingStmt(db, playerId, username, now) {
  return db
    .prepare(
      `INSERT INTO queue (player_id, username, state, match_id, created_at, expires_at, last_seen_at)
       VALUES (?, ?, 'waiting', NULL, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET
         username = excluded.username,
         state = 'waiting',
         match_id = NULL,
         created_at = excluded.created_at,
         expires_at = excluded.expires_at,
         last_seen_at = excluded.last_seen_at`,
    )
    .bind(playerId, username, now, now + QUICK.QUEUE_TTL_MS, now);
}

/** Abandon a ready match at the 10 s ready timeout and requeue the ready survivor. */
async function abandonReadyMatch(db, row, now, reason) {
  const readyA = Number(row.ready_a) === 1;
  const readyB = Number(row.ready_b) === 1;
  let survivor = null;
  if (readyA !== readyB) {
    survivor = readyA
      ? { playerId: row.player_a, username: row.name_a }
      : { playerId: row.player_b, username: row.name_b };
  }
  const statements = [
    db
      .prepare("UPDATE matches SET status = 'abandoned', finished_at = ?, reason = ? WHERE match_id = ? AND status = 'ready'")
      .bind(now, reason, row.match_id),
  ];
  if (survivor) statements.push(waitingStmt(db, survivor.playerId, survivor.username, now));
  await db.batch(statements);
  return survivor;
}

/** One side leaves before the race starts: abandon and requeue the other side. */
async function abandonBeforeStart(db, row, leaverId, now) {
  const otherId = row.player_a === leaverId ? row.player_b : row.player_a;
  const otherName = row.player_a === leaverId ? row.name_b : row.name_a;
  await db.batch([
    db
      .prepare(
        "UPDATE matches SET status = 'abandoned', finished_at = ?, reason = 'left' " +
          "WHERE match_id = ? AND (status = 'ready' OR (status = 'racing' AND start_at > ?))",
      )
      .bind(now, row.match_id, now),
    waitingStmt(db, otherId, otherName, now),
    db.prepare('DELETE FROM queue WHERE player_id = ?').bind(leaverId),
  ]);
}

/** Finalize a racing match at the deadline, keeping last scores for missing sides. */
async function finalizeRacingMatch(db, row, now, reason) {
  const statements = [];
  for (const which of ['a', 'b']) {
    const pid = which === 'a' ? row.player_a : row.player_b;
    statements.push(
      db
        .prepare(
          `INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at)
           VALUES (?, ?, ?, 0, 0, 1, 0, ?)
           ON CONFLICT(match_id, player_id) DO UPDATE SET
             final = 1,
             finished = CASE WHEN results.final = 1 THEN results.finished ELSE 0 END,
             updated_at = excluded.updated_at
           WHERE results.final = 0`,
        )
        .bind(row.match_id, pid, which, now),
    );
  }
  await db.batch(statements);
  const results = await getResultRows(db, row.match_id);
  const scoreA = Number(results.find((r) => r.player_id === row.player_a)?.score ?? 0);
  const scoreB = Number(results.find((r) => r.player_id === row.player_b)?.score ?? 0);
  const winner = scoreWinner(scoreA, scoreB);
  await db
    .prepare(
      "UPDATE matches SET status = 'finished', finished_at = ?, winner = ?, reason = ? WHERE match_id = ? AND status = 'racing'",
    )
    .bind(now, winner, reason, row.match_id)
    .run();
  return getMatchRow(db, row.match_id);
}

async function finalizeIfBothFinal(db, row, now) {
  if (!row || row.status !== 'racing') return row;
  const results = await getResultRows(db, row.match_id);
  const a = results.find((r) => r.player_id === row.player_a);
  const b = results.find((r) => r.player_id === row.player_b);
  if (!a || !b || Number(a.final) !== 1 || Number(b.final) !== 1) return row;
  const winner = scoreWinner(Number(a.score ?? 0), Number(b.score ?? 0));
  await db
    .prepare(
      "UPDATE matches SET status = 'finished', finished_at = ?, winner = ?, reason = 'finished' WHERE match_id = ? AND status = 'racing'",
    )
    .bind(now, winner, row.match_id)
    .run();
  return getMatchRow(db, row.match_id);
}

function validateQuickBody(body) {
  const playerId = normalizePlayerId(body.playerId);
  if (!playerId) return { error: 'invalid_player', status: 400 };
  const matchId = normalizeMatchId(body.matchId);
  if (!matchId) return { error: 'invalid_match', status: 400 };
  const score = body.score;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0) {
    return { error: 'invalid_score', status: 400 };
  }
  const tMs = body.tMs;
  if (typeof tMs !== 'number' || !Number.isInteger(tMs) || tMs < 0 || tMs > QUICK.MAX_TIME_MS) {
    return { error: 'invalid_time', status: 400 };
  }
  return { ok: true, playerId, matchId, score, tMs };
}

function roomSeatSeenAt(row, side) {
  const overall = Number(row?.last_seen ?? row?.updated_at ?? row?.created_at ?? 0);
  const safeOverall = Number.isFinite(overall) ? overall : 0;
  const ownerRaw = Number(row?.owner_last_seen ?? 0);
  const ownerSeen = Number.isFinite(ownerRaw) ? ownerRaw : 0;
  const guestRaw = Number(row?.guest_last_seen ?? 0);
  const guestSeen = Number.isFinite(guestRaw) ? guestRaw : 0;
  if (side === 'a') {
    const seat = ownerSeen > 0 ? ownerSeen : safeOverall;
    // A direct room-row heartbeat (last_seen newer than the guest seat) counts for the owner seat.
    if (safeOverall > guestSeen && safeOverall > seat) return safeOverall;
    return Math.min(safeOverall, seat);
  }
  const raw = row?.guest_last_seen;
  const seat = raw === null || raw === undefined ? safeOverall : Number(raw);
  const safeSeat = Number.isFinite(seat) ? seat : safeOverall;
  if (safeOverall > ownerSeen && safeOverall > safeSeat) return safeOverall;
  return Math.min(safeOverall, safeSeat);
}

/** Mark one seat final with its last accepted score (finished=0), like a mid-race leave. */
async function lockResultForLeave(db, row, playerId, now) {
  const side = matchSide(row, playerId);
  if (!side) return;
  const existing = await getResultRow(db, row.match_id, playerId);
  if (!existing) {
    await db
      .prepare(
        'INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at) VALUES (?, ?, ?, 0, 0, 1, 0, ?)',
      )
      .bind(row.match_id, playerId, side, now)
      .run();
  } else if (Number(existing.final) === 0) {
    await db
      .prepare('UPDATE results SET final = 1, finished = 0, updated_at = ? WHERE match_id = ? AND player_id = ? AND final = 0')
      .bind(now, row.match_id, playerId)
      .run();
  }
}

function matchSeatSeenAt(row, side) {
  const raw = Number(side === 'a' ? row?.seen_a : row?.seen_b);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return Number(row?.start_at ?? row?.created_at ?? 0) || 0;
}

/** Quick-queue seat heartbeat: at most one write per 5 s per seat. */
async function touchMatchSeat(db, row, playerId, now) {
  const side = matchSide(row, playerId);
  if (!side) return row;
  const col = side === 'a' ? 'seen_a' : 'seen_b';
  const prev = Number(row[col] ?? 0);
  if (prev > 0 && now - prev < 5000) return row;
  await db.prepare(`UPDATE matches SET ${col} = ? WHERE match_id = ?`).bind(now, row.match_id).run();
  return { ...row, [col]: now };
}

async function touchRoomSeat(db, row, playerId, now) {
  const side = roomMemberSide(row, playerId);
  if (!side) return row;
  const col = side === 'a' ? 'owner_last_seen' : 'guest_last_seen';
  await db.prepare(`UPDATE rooms SET last_seen = ?, ${col} = ? WHERE code = ?`).bind(now, now, row.code).run();
  return { ...row, last_seen: now, [col]: now };
}

async function touchRoomForMatch(db, matchId, playerId, now) {
  const room = await db.prepare('SELECT * FROM rooms WHERE match_id = ?').bind(matchId).first();
  if (!room) return null;
  return touchRoomSeat(db, room, playerId, now);
}

/** Free the guest seat only after the full 60 s of silence; lock a silent racer's last score as final. */
async function releaseStaleRoomSeat(db, row, now, viewerId = null) {
  if (!row) return row;
  if (row.status === 'racing' && row.match_id) {
    const match = await getMatchRow(db, row.match_id);
    if (match && match.status === 'racing') {
      let changed = false;
      if (row.owner_id && row.owner_id !== viewerId && now - roomSeatSeenAt(row, 'a') > ROOM_SEAT_GRACE_MS) {
        await lockResultForLeave(db, match, row.owner_id, now);
        changed = true;
      }
      if (row.guest_id && row.guest_id !== viewerId && now - roomSeatSeenAt(row, 'b') > ROOM_SEAT_GRACE_MS) {
        await lockResultForLeave(db, match, row.guest_id, now);
        changed = true;
      }
      if (changed) await finalizeIfBothFinal(db, match, now);
    }
  }
  if (!row.guest_id) return row;
  if (now - roomSeatSeenAt(row, 'b') <= ROOM_SEAT_GRACE_MS) return row;
  await db
    .prepare(
      "UPDATE rooms SET guest_id = NULL, guest_name = NULL, bot = 0, guest_last_seen = NULL, updated_at = ?, " +
        "waiting_since = CASE WHEN status = 'open' THEN ? ELSE waiting_since END WHERE code = ? AND guest_id = ?",
    )
    .bind(now, now, row.code, row.guest_id)
    .run();
  return db.prepare('SELECT * FROM rooms WHERE code = ?').bind(row.code).first();
}

async function deleteRoomMatchChain(db, room) {
  const ids = [];
  let cur = room.match_id;
  for (let depth = 0; depth < 32 && cur; depth++) {
    ids.push(cur);
    const mr = await getMatchRow(db, cur);
    const parent = mr?.parent_id ?? null;
    if (!parent) break;
    cur = parent;
  }
  for (const id of ids) {
    await db.prepare('DELETE FROM duel_uses WHERE match_id = ?').bind(id).run();
    await db.prepare('DELETE FROM results WHERE match_id = ?').bind(id).run();
    await db.prepare('DELETE FROM queue WHERE match_id = ?').bind(id).run();
    await db.prepare('DELETE FROM matches WHERE match_id = ?').bind(id).run();
  }
  await db.prepare('DELETE FROM rooms WHERE code = ?').bind(room.code).run();
}

/** Bounded cleanup on POST /api/quick/join before pairing: never unbounded work. */
async function cleanupBeforeQuickJoin(db, now) {
  const staleQueueCutoff = now - QUEUE_ROW_MAX_AGE_MS;
  const staleRoomCutoff = now - ROOM_CLEANUP_GRACE_MS;
  await db
    .prepare(
      `DELETE FROM queue WHERE player_id IN (
         SELECT player_id FROM queue
         WHERE (state = 'waiting' AND expires_at < ?) OR created_at < ?
         ORDER BY created_at ASC, player_id ASC LIMIT ?
       )`,
    )
    .bind(now, staleQueueCutoff, CLEANUP_BATCH_LIMIT)
    .run();
  const staleRooms = await db
    .prepare(
      `SELECT * FROM rooms
       WHERE expires_at < ?
         AND (
           status IN ('open', 'closed')
           OR EXISTS (SELECT 1 FROM matches m WHERE m.match_id = rooms.match_id AND m.status IN ('finished', 'abandoned'))
         )
       ORDER BY expires_at ASC, code ASC LIMIT ?`,
    )
    .bind(staleRoomCutoff, CLEANUP_BATCH_LIMIT)
    .all();
  for (const room of Array.isArray(staleRooms?.results) ? staleRooms.results : []) {
    await deleteRoomMatchChain(db, room);
  }
}

async function handleQuickJoin(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const body = parsed.body;
  const playerId = normalizePlayerId(body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const nameResult = validateName(body.name);
  const name = nameResult.ok ? nameResult.cleaned : DEFAULT_NAME;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'duel', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });

  // Bounded table cleanup runs before pairing on every join request.
  await cleanupBeforeQuickJoin(db, now);

  // Already paired and still in a live match: return it instead of queueing again.
  const existing = await db.prepare('SELECT * FROM queue WHERE player_id = ?').bind(playerId).first();
  if (existing && existing.state === 'claimed' && existing.match_id) {
    const live = await getMatchRow(db, existing.match_id);
    if (live && (live.status === 'ready' || live.status === 'racing')) {
      return quickJson(now, {
        ok: true,
        match: await loadMatchJson(db, existing.match_id, playerId),
        searching: false,
      });
    }
    await db.prepare('DELETE FROM queue WHERE player_id = ?').bind(playerId).run();
  }

  const matchId = newMatchId();
  const seed = newSeed();
  const statements = [
    db
      .prepare(
        `INSERT INTO queue (player_id, username, state, match_id, created_at, expires_at, last_seen_at)
         VALUES (?, ?, 'waiting', NULL, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           username = excluded.username,
           state = 'waiting',
           match_id = NULL,
           created_at = excluded.created_at,
           expires_at = excluded.expires_at,
           last_seen_at = excluded.last_seen_at`,
      )
      .bind(playerId, name, now, now + QUICK.QUEUE_TTL_MS, now),
    // Claim the oldest waiting opponent (excluding me).
    db
      .prepare(
        `UPDATE queue SET state = 'claimed', match_id = ?, last_seen_at = ?
         WHERE player_id = (
           SELECT player_id FROM queue
           WHERE state = 'waiting' AND player_id <> ? AND expires_at >= ?
           ORDER BY created_at ASC, player_id ASC LIMIT 1
         ) AND state = 'waiting' AND expires_at >= ?
         RETURNING player_id`,
      )
      .bind(matchId, now, playerId, now, now),
    // Claim me only if the opponent was claimed.
    db
      .prepare(
        `UPDATE queue SET state = 'claimed', match_id = ?, last_seen_at = ?
         WHERE player_id = ? AND state = 'waiting'
           AND EXISTS (
             SELECT 1 FROM queue
             WHERE match_id = ? AND state = 'claimed' AND player_id <> ?
           )
         RETURNING player_id`,
      )
      .bind(matchId, now, playerId, matchId, playerId),
    // Insert the match only if both rows are claimed for this match id.
    db
      .prepare(
        `INSERT INTO matches (
           match_id, parent_id, seed, target, player_a, player_b, name_a, name_b,
           status, created_at, ready_a, ready_b, rematch_a, rematch_b, rematch_closed, seen_a, seen_b
         )
         SELECT ?, NULL, ?, 0,
           (SELECT player_id FROM queue WHERE match_id = ? AND state = 'claimed' AND player_id <> ? LIMIT 1),
           ?,
           (SELECT username FROM queue WHERE match_id = ? AND state = 'claimed' AND player_id <> ? LIMIT 1),
           ?,
           'ready', ?, 0, 0, 0, 0, 0, ?, ?
         WHERE EXISTS (SELECT 1 FROM queue WHERE match_id = ? AND state = 'claimed' AND player_id <> ?)
           AND EXISTS (SELECT 1 FROM queue WHERE match_id = ? AND state = 'claimed' AND player_id = ?)`,
      )
      .bind(matchId, seed, matchId, playerId, playerId, matchId, playerId, name, now, now, now, matchId, playerId, matchId, playerId),
  ];
  await db.batch(statements);
  const row = await getMatchRow(db, matchId);
  if (row) {
    return quickJson(now, {
      ok: true,
      match: await loadMatchJson(db, matchId, playerId),
      searching: false,
    });
  }
  return quickJson(now, { ok: true, match: null, searching: true });
}

async function quickMatchPayload(db, row, playerId, roomRow, now) {
  const base = await matchJson(db, row, await getResultRows(db, row.match_id), playerId);
  return roomRow ? roomMatchJson(base, roomRow, now) : base;
}

async function handleQuickPoll(request, env) {
  if (request.method !== 'GET') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'GET' });
  const url = new URL(request.url);
  const playerId = normalizePlayerId(url.searchParams.get('playerId'));
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const rawMatchId = url.searchParams.get('matchId');
  let matchId = null;
  if (rawMatchId !== null && rawMatchId !== '') {
    matchId = normalizeMatchId(rawMatchId);
    if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  }
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'quick_poll', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });

  if (!matchId) {
    const q = await db.prepare('SELECT * FROM queue WHERE player_id = ?').bind(playerId).first();
    if (!q) return quickJson(now, { ok: true, match: null, searching: false });
    if (q.state === 'claimed' && q.match_id) matchId = q.match_id;
    else {
      if (Number(q.expires_at) < now) {
        await db.prepare("DELETE FROM queue WHERE player_id = ? AND state = 'waiting'").bind(playerId).run();
        return quickJson(now, { ok: true, match: null, searching: false });
      }
      // Slide the 30 s queue TTL while polling, with at most one write every 5 s.
      if (now - Number(q.last_seen_at) >= QUICK.QUEUE_TOUCH_MS) {
        await db
          .prepare("UPDATE queue SET last_seen_at = ?, expires_at = ? WHERE player_id = ? AND state = 'waiting'")
          .bind(now, now + QUICK.QUEUE_TTL_MS, playerId)
          .run();
      }
      return quickJson(now, { ok: true, match: null, searching: true });
    }
  }

  let row = await getMatchRow(db, matchId);
  if (!row) return quickJson(now, { ok: true, match: null, searching: false });
  if (!matchSide(row, playerId)) return quickError(now, 'not_found', 404);

  // A finished match that already started a rematch points at the new match.
  if (row.rematch_match) {
    const next = await getMatchRow(db, row.rematch_match);
    if (next) row = next;
  }

  // Friend rooms: follow the room's current round. A completed room closes 45 s after result.
  let roomRow = null;
  const roomHit = await findRoomForMatch(db, matchId);
  if (roomHit) {
    let beforeRoom = await releaseStaleRoomSeat(db, roomHit.row, now, playerId);
    if (roomMemberSide(beforeRoom, playerId) && beforeRoom.status !== 'closed') {
      beforeRoom = await touchRoomSeat(db, beforeRoom, playerId, now);
    }
    // A former guest still owns the finished match row after the seat expires.
    if (!roomMemberSide(beforeRoom, playerId) && !matchSide(row, playerId)) {
      return quickError(now, 'not_found', 403);
    }
    const closedRoom = await autoCloseFinishedRoom(db, beforeRoom, now);
    if (closedRoom.status === 'closed' && beforeRoom.status === 'racing') {
      const fm = await getMatchRow(db, closedRoom.match_id);
      if (fm && fm.status === 'finished') return quickError(now, 'ROOM_CLOSED', 409);
    }
    if (closedRoom.status === 'closed' && !closedRoom.guest_id && closedRoom.match_id) {
      const fm = await getMatchRow(db, closedRoom.match_id);
      if (fm && fm.status === 'finished' && now - Number(fm.finished_at ?? 0) > DUEL_REMATCH_CLOSE_MS) {
        return quickError(now, 'ROOM_CLOSED', 409);
      }
    }
    roomRow = closedRoom;
    const currentRow = roomRow.match_id ? await getMatchRow(db, roomRow.match_id) : null;
    if (currentRow) row = currentRow;
  }

  // Quick-queue matches: lock a silent opponent's last accepted score after the 60 s seat grace.
  if (!roomHit && row.status === 'racing') {
    const viewerSide = matchSide(row, playerId);
    const otherSide = viewerSide === 'a' ? 'b' : 'a';
    const otherId = otherSide === 'a' ? row.player_a : row.player_b;
    const otherSeen = matchSeatSeenAt(row, otherSide);
    if (otherSeen > 0 && now - otherSeen > ROOM_SEAT_GRACE_MS && now <= Number(row.deadline_at)) {
      await lockResultForLeave(db, row, otherId, now);
      row = await finalizeIfBothFinal(db, await getMatchRow(db, row.match_id), now);
    }
    row = await touchMatchSeat(db, row, playerId, now);
  }

  // Ready timeout: abandon at created_at + 10 s and requeue the ready survivor.
  if (row.status === 'ready' && now >= Number(row.created_at) + QUICK.READY_TIMEOUT_MS) {
    const survivor = await abandonReadyMatch(db, row, now, 'ready_timeout');
    const updated = await getMatchRow(db, row.match_id);
    if (survivor && survivor.playerId === playerId) {
      return quickJson(now, {
        ok: true,
        match: null,
        searching: true,
        requeued: true,
        reason: 'ready_timeout',
      });
    }
    return quickJson(now, {
      ok: true,
      match: updated ? await quickMatchPayload(db, updated, playerId, roomRow, now) : null,
      searching: false,
      reason: 'ready_timeout',
    });
  }

  // Deadline finalize happens lazily on poll too, so clients do not wait for cron.
  if (row.status === 'racing' && now > Number(row.deadline_at)) {
    row = await finalizeRacingMatch(db, row, now, 'deadline');
  }

  if (row.status === 'abandoned') {
    const q = await db.prepare('SELECT state FROM queue WHERE player_id = ?').bind(playerId).first();
    if (q && q.state === 'waiting') {
      return quickJson(now, {
        ok: true,
        match: null,
        searching: true,
        requeued: true,
        reason: row.reason ?? null,
      });
    }
    return quickJson(now, {
      ok: true,
      match: await quickMatchPayload(db, row, playerId, roomRow, now),
      searching: false,
    });
  }

  return quickJson(now, {
    ok: true,
    match: await quickMatchPayload(db, row, playerId, roomRow, now),
    searching: false,
  });
}

async function handleQuickCancel(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'quick_cancel', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  const q = await db.prepare('SELECT * FROM queue WHERE player_id = ?').bind(playerId).first();
  if (!q) return quickJson(now, { ok: true, cancelled: true, match: null });
  if (q.state === 'waiting') {
    await db.prepare("DELETE FROM queue WHERE player_id = ? AND state = 'waiting'").bind(playerId).run();
    return quickJson(now, { ok: true, cancelled: true, match: null });
  }
  if (q.match_id) {
    const row = await getMatchRow(db, q.match_id);
    if (row) {
      // Cancel while claimed returns the matched game, never idle.
      return quickJson(now, {
        ok: true,
        cancelled: false,
        match: await matchJson(db, row, await getResultRows(db, row.match_id), playerId),
      });
    }
  }
  await db.prepare('DELETE FROM queue WHERE player_id = ?').bind(playerId).run();
  return quickJson(now, { ok: true, cancelled: true, match: null });
}

async function handleQuickReady(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  const matchId = normalizeMatchId(parsed.body.matchId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'quick_ready', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  let row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  const side = matchSide(row, playerId);
  if (!side) return quickError(now, 'not_side', 403);

  if (row.status === 'ready' && now >= Number(row.created_at) + QUICK.READY_TIMEOUT_MS) {
    const survivor = await abandonReadyMatch(db, row, now, 'ready_timeout');
    if (survivor && survivor.playerId === playerId) {
      return quickJson(now, {
        ok: true,
        match: null,
        searching: true,
        requeued: true,
        reason: 'ready_timeout',
      });
    }
    row = await getMatchRow(db, matchId);
    return quickJson(now, {
      ok: true,
      match: row ? await matchJson(db, row, await getResultRows(db, matchId), playerId) : null,
      searching: false,
    });
  }

  if (row.status !== 'ready') {
    return quickJson(now, {
      ok: true,
      match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
      searching: false,
    });
  }

  const col = side === 'a' ? 'ready_a' : 'ready_b';
  await db.prepare(`UPDATE matches SET ${col} = 1 WHERE match_id = ? AND status = 'ready'`).bind(matchId).run();
  row = await getMatchRow(db, matchId);
  if (Number(row.ready_a) === 1 && Number(row.ready_b) === 1) {
    const startAt = now + QUICK.COUNTDOWN_MS;
    const endsAt = startAt + QUICK.MATCH_MS;
    const deadlineAt = endsAt + QUICK.GRACE_MS;
    await db
      .prepare(
        "UPDATE matches SET status = 'racing', start_at = ?, ends_at = ?, deadline_at = ? " +
          "WHERE match_id = ? AND status = 'ready' AND ready_a = 1 AND ready_b = 1",
      )
      .bind(startAt, endsAt, deadlineAt, matchId)
      .run();
    row = await getMatchRow(db, matchId);
  }
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function handleQuickStart(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  const matchId = normalizeMatchId(parsed.body.matchId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'quick_start', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  const row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  const side = matchSide(row, playerId);
  if (!side) return quickError(now, 'not_side', 403);
  if (side !== 'a') return quickError(now, 'owner_only', 403);
  if (row.status === 'ready') {
    const startAt = now;
    const endsAt = startAt + QUICK.MATCH_MS;
    const deadlineAt = endsAt + QUICK.GRACE_MS;
    await db
      .prepare("UPDATE matches SET status = 'racing', start_at = ?, ends_at = ?, deadline_at = ? WHERE match_id = ? AND status = 'ready'")
      .bind(startAt, endsAt, deadlineAt, matchId)
      .run();
  }
  const updated = await getMatchRow(db, matchId);
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, updated, await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function duelAcceptedScoreForMatch(db, row, playerId, tMs, _submittedScore = 0) {
  const useRows = await db
    .prepare('SELECT * FROM duel_uses WHERE match_id = ? AND player_id = ?')
    .bind(row.match_id, playerId)
    .all();
  const startAt = Number(row.start_at);
  const endsAt = row.ends_at === null || row.ends_at === undefined ? null : Number(row.ends_at);
  const matchMs = endsAt !== null && Number.isFinite(endsAt) && endsAt > startAt ? endsAt - startAt : 300_000;
  // A rematch round is capped at 180,000 ms from its new startAt; points beyond the cap cannot count.
  const cappedTMs = Math.min(Math.max(0, Number.isFinite(tMs) ? tMs : 0), matchMs);
  return duelAcceptedScore(cappedTMs, startAt, Array.isArray(useRows?.results) ? useRows.results : []);
}

async function handleQuickProgress(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const checked = validateQuickBody(parsed.body);
  if (!checked.ok) return quickError(Date.now(), checked.error, checked.status);
  const { playerId, matchId, tMs } = checked;
  const submittedScore = checked.score;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'quick_progress', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  const row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  if (!matchSide(row, playerId)) return quickError(now, 'not_side', 403);
  // The server is the only score truth: reject impossible client points, then compute the accepted score.
  if (submittedScore > maxScoreAt(tMs)) return quickError(now, 'invalid_score', 400);
  const score = await duelAcceptedScoreForMatch(db, row, playerId, tMs, submittedScore);
  await touchRoomForMatch(db, matchId, playerId, now);
  let existing = await getResultRow(db, matchId, playerId);
  if (existing && Number(existing.final) === 1) return quickError(now, 'already_submitted', 409);
  if (row.status !== 'racing') {
    return quickError(now, row.status === 'finished' || row.status === 'abandoned' ? 'late' : 'not_racing', 409);
  }
  if (now > Number(row.deadline_at)) {
    await finalizeRacingMatch(db, row, now, 'deadline');
    return quickError(now, 'late', 409);
  }
  if (tMs > now - Number(row.start_at) + QUICK.TIME_SLACK_MS) {
    return quickError(now, 'invalid_time', 400);
  }
  if (existing && now - Number(existing.updated_at) < QUICK.PROGRESS_MIN_GAP_MS) {
    return quickError(now, 'too_fast', 429, { 'retry-after': '1' });
  }
  if (existing && (score < Number(existing.score) || tMs < Number(existing.t_ms))) {
    return quickError(now, 'stale', 409);
  }
  const res = await db
    .prepare(
      `INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?)
       ON CONFLICT(match_id, player_id) DO UPDATE SET
         score = excluded.score,
         t_ms = excluded.t_ms,
         final = 0,
         finished = 0,
         updated_at = excluded.updated_at
       WHERE results.final = 0
         AND excluded.score >= results.score
         AND excluded.t_ms >= results.t_ms`,
    )
    .bind(matchId, playerId, matchSide(row, playerId), score, tMs, now)
    .run();
  if (Number(res?.meta?.changes ?? 0) === 0) {
    existing = await getResultRow(db, matchId, playerId);
    if (existing && Number(existing.final) === 1) return quickError(now, 'already_submitted', 409);
    return quickError(now, 'stale', 409);
  }
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, await getMatchRow(db, matchId), await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function handleQuickResult(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const checked = validateQuickBody(parsed.body);
  if (!checked.ok) return quickError(Date.now(), checked.error, checked.status);
  const { playerId, matchId, tMs } = checked;
  const submittedScore = checked.score;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'duel', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  let row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  if (!matchSide(row, playerId)) return quickError(now, 'not_side', 403);
  if (submittedScore > maxScoreAt(tMs)) return quickError(now, 'invalid_score', 400);
  const score = await duelAcceptedScoreForMatch(db, row, playerId, tMs, submittedScore);
  await touchRoomForMatch(db, matchId, playerId, now);
  let existing = await getResultRow(db, matchId, playerId);
  // Final rows are immutable, even after the match has finished.
  if (existing && Number(existing.final) === 1) return quickError(now, 'already_submitted', 409);
  if (row.status !== 'racing') {
    return quickError(now, row.status === 'finished' || row.status === 'abandoned' ? 'late' : 'not_racing', 409);
  }
  if (now > Number(row.deadline_at)) {
    await finalizeRacingMatch(db, row, now, 'deadline');
    return quickError(now, 'late', 409);
  }
  if (tMs > now - Number(row.start_at) + QUICK.TIME_SLACK_MS) {
    return quickError(now, 'invalid_time', 400);
  }
  if (existing && (score < Number(existing.score) || tMs < Number(existing.t_ms))) {
    return quickError(now, 'stale', 409);
  }
  const res = await db
    .prepare(
      `INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 1, ?)
       ON CONFLICT(match_id, player_id) DO UPDATE SET
         score = excluded.score,
         t_ms = excluded.t_ms,
         final = 1,
         finished = 1,
         updated_at = excluded.updated_at
       WHERE results.final = 0`,
    )
    .bind(matchId, playerId, matchSide(row, playerId), score, tMs, now)
    .run();
  if (Number(res?.meta?.changes ?? 0) === 0) return quickError(now, 'already_submitted', 409);
  row = await finalizeIfBothFinal(db, await getMatchRow(db, matchId), now);
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function handleQuickBotResult(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const checked = validateQuickBody(parsed.body);
  if (!checked.ok) return quickError(Date.now(), checked.error, checked.status);
  const { playerId, matchId, tMs } = checked;
  const submittedScore = checked.score;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  let row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  const side = matchSide(row, playerId);
  if (!side) return quickError(now, 'not_side', 403);
  if (side !== 'a') return quickError(now, 'owner_only', 403);
  const botId = row.player_b;
  if (!(typeof botId === 'string' && botId.startsWith('bot_'))) {
    return quickError(now, 'not_bot', 400);
  }
  if (submittedScore > maxScoreAt(tMs)) return quickError(now, 'invalid_score', 400);
  const score = await duelAcceptedScoreForMatch(db, row, botId, tMs, submittedScore);
  await touchRoomForMatch(db, matchId, playerId, now);
  let existing = await getResultRow(db, matchId, botId);
  if (existing && Number(existing.final) === 1) return quickError(now, 'already_submitted', 409);
  if (row.status !== 'racing') {
    return quickError(now, row.status === 'finished' || row.status === 'abandoned' ? 'late' : 'not_racing', 409);
  }
  if (now > Number(row.deadline_at)) {
    await finalizeRacingMatch(db, row, now, 'deadline');
    return quickError(now, 'late', 409);
  }
  if (tMs > now - Number(row.start_at) + QUICK.TIME_SLACK_MS) {
    return quickError(now, 'invalid_time', 400);
  }
  if (existing && (score < Number(existing.score) || tMs < Number(existing.t_ms))) {
    return quickError(now, 'stale', 409);
  }
  const res = await db
    .prepare(
      `INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at)
       VALUES (?, ?, 'b', ?, ?, 1, 1, ?)
       ON CONFLICT(match_id, player_id) DO UPDATE SET
         score = excluded.score,
         t_ms = excluded.t_ms,
         final = 1,
         finished = 1,
         updated_at = excluded.updated_at
       WHERE results.final = 0`,
    )
    .bind(matchId, botId, score, tMs, now)
    .run();
  if (Number(res?.meta?.changes ?? 0) === 0) return quickError(now, 'already_submitted', 409);
  row = await finalizeIfBothFinal(db, await getMatchRow(db, matchId), now);
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function handleQuickRematch(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  const matchId = normalizeMatchId(parsed.body.matchId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'duel', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  let row = await getMatchRow(db, matchId);
  if (!row) return quickError(now, 'not_found', 404);
  const side = matchSide(row, playerId);
  if (!side) return quickError(now, 'not_side', 403);
  // Friend rooms rematch only through POST /api/duel/rematch; never create a second quick match.
  if (await findRoomForMatch(db, matchId)) return quickError(now, 'room_match', 409);
  if (row.status !== 'finished') return quickError(now, 'not_finished', 409);
  if (Number(row.rematch_closed) === 1 && !row.rematch_match) return quickError(now, 'rematch_closed', 409);
  if (row.rematch_match) {
    const next = await getMatchRow(db, row.rematch_match);
    if (next) {
      return quickJson(now, {
        ok: true,
        match: await matchJson(db, next, await getResultRows(db, next.match_id), playerId),
        searching: false,
      });
    }
  }

  const nextId = newMatchId();
  const nextSeed = newSeed();
  const col = side === 'a' ? 'rematch_a' : 'rematch_b';
  await db.batch([
    db.prepare(`UPDATE matches SET ${col} = 1 WHERE match_id = ? AND status = 'finished'`).bind(matchId),
    db
      .prepare(
        `INSERT INTO matches (
           match_id, parent_id, seed, target, player_a, player_b, name_a, name_b,
           status, created_at, ready_a, ready_b, rematch_a, rematch_b, rematch_closed, seen_a, seen_b
         )
         SELECT ?, match_id, ?, 0, player_a, player_b, name_a, name_b, 'ready', ?, 0, 0, 0, 0, 0, ?, ?
         FROM matches
         WHERE match_id = ? AND rematch_a = 1 AND rematch_b = 1 AND rematch_match IS NULL`,
      )
      .bind(nextId, nextSeed, now, now, now, matchId),
    db
      .prepare(
        'UPDATE matches SET rematch_match = ?, rematch_at = ? ' +
          'WHERE match_id = ? AND rematch_match IS NULL AND rematch_a = 1 AND rematch_b = 1',
      )
      .bind(nextId, now, matchId),
  ]);
  row = await getMatchRow(db, matchId);
  if (row.rematch_match) {
    const next = await getMatchRow(db, row.rematch_match);
    if (next) {
      return quickJson(now, {
        ok: true,
        match: await matchJson(db, next, await getResultRows(db, next.match_id), playerId),
        searching: false,
      });
    }
  }
  return quickJson(now, {
    ok: true,
    match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
    searching: false,
  });
}

async function handleQuickLeave(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  let matchId = null;
  if (parsed.body.matchId !== undefined && parsed.body.matchId !== null && parsed.body.matchId !== '') {
    matchId = normalizeMatchId(parsed.body.matchId);
    if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  }
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();

  if (!matchId) {
    const q = await db.prepare('SELECT * FROM queue WHERE player_id = ?').bind(playerId).first();
    if (!q) return quickJson(now, { ok: true, left: true, match: null });
    if (q.state === 'waiting') {
      await db.prepare("DELETE FROM queue WHERE player_id = ? AND state = 'waiting'").bind(playerId).run();
      return quickJson(now, { ok: true, left: true, match: null });
    }
    matchId = q.match_id;
    if (!matchId) return quickJson(now, { ok: true, left: true, match: null });
  }
  let row = await getMatchRow(db, matchId);
  if (!row) return quickJson(now, { ok: true, left: true, match: null });
  const side = matchSide(row, playerId);
  if (!side) return quickError(now, 'not_side', 403);

  // Friend-room finished rounds leave through the room only; never edit the final match row.
  if (row.status === 'finished') {
    const roomHit = await findRoomForMatch(db, matchId);
    if (roomHit) {
      const room = roomHit.row;
      if (side === 'a') {
        await db
          .prepare("UPDATE rooms SET status = 'closed', updated_at = ? WHERE code = ? AND status = 'racing'")
          .bind(now, room.code)
          .run();
      } else {
        await db
          .prepare("UPDATE rooms SET guest_id = NULL, guest_name = NULL, bot = 0, updated_at = ? WHERE code = ? AND status = 'racing'")
          .bind(now, room.code)
          .run();
      }
      return quickJson(now, { ok: true, left: true, match: null, room: null });
    }
  }

  if (row.status === 'ready' || (row.status === 'racing' && now < Number(row.start_at))) {
    await abandonBeforeStart(db, row, playerId, now);
    return quickJson(now, { ok: true, left: true, match: null });
  }

  if (row.status === 'racing') {
    if (now > Number(row.deadline_at)) {
      row = await finalizeRacingMatch(db, row, now, 'deadline');
      return quickJson(now, {
        ok: true,
        left: true,
        match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
        searching: false,
      });
    }
    const existing = await getResultRow(db, matchId, playerId);
    if (!existing) {
      await db
        .prepare(
          'INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at) VALUES (?, ?, ?, 0, 0, 1, 0, ?)',
        )
        .bind(matchId, playerId, side, now)
        .run();
    } else if (Number(existing.final) === 0) {
      await db
        .prepare('UPDATE results SET final = 1, finished = 0, updated_at = ? WHERE match_id = ? AND player_id = ? AND final = 0')
        .bind(now, matchId, playerId)
        .run();
    }
    row = await finalizeIfBothFinal(db, await getMatchRow(db, matchId), now);
    return quickJson(now, {
      ok: true,
      left: true,
      match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
      searching: false,
    });
  }

  if (row.status === 'finished') {
    if (!row.rematch_match) {
      await db
        .prepare('UPDATE matches SET rematch_closed = 1 WHERE match_id = ? AND rematch_match IS NULL')
        .bind(matchId)
        .run();
      row = await getMatchRow(db, matchId);
    }
    return quickJson(now, {
      ok: true,
      left: true,
      match: await matchJson(db, row, await getResultRows(db, matchId), playerId),
      searching: false,
    });
  }

  return quickJson(now, { ok: true, left: true, match: null });
}


// ---------------------------------------------------------------------------
// DUEL ROOMS (server-issued 4-character codes, owner start, tap-only bot)
// ---------------------------------------------------------------------------

function normalizeRoomBodyCode(raw) {
  const code = normalizeRoomCodeInput(raw);
  return isValidRoomCode(code) ? code : null;
}

async function findFreeRoomCode(db) {
  for (let attempt = 0; attempt < 64; attempt++) {
    const code = generateRoomCode(typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!isValidRoomCode(code)) continue;
    const row = await db.prepare('SELECT code FROM rooms WHERE code = ?').bind(code).first();
    if (!row) return code;
  }
  // Extremely unlikely fallback: deterministic scan over the 32^4 space.
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let seed = Date.now() >>> 0;
  for (let n = 0; n < 1024; n++) {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 + n) >>> 0;
    let x = seed;
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += alphabet[x & 31];
      x = (x >>> 5) ^ (x << 7);
      x >>>= 0;
    }
    const row = await db.prepare('SELECT code FROM rooms WHERE code = ?').bind(code).first();
    if (!row) return code;
  }
  throw new Error('room_code_exhausted');
}

function roomMemberSide(row, playerId) {
  if (!row) return null;
  if (row.owner_id === playerId) return 'a';
  if (row.guest_id && row.guest_id === playerId) return 'b';
  return null;
}

function roomIsExpired(row, now) {
  return Number(row.expires_at) < now;
}

function roomJson(row, playerId, now, match = null) {
  const side = roomMemberSide(row, playerId);
  const isOwner = side === 'a';
  const isGuest = side === 'b';
  const hasBot = Number(row.bot) === 1;
  const hasGuest = Boolean(row.guest_id);
  const botTier = normalizeRoomBotTier(row.bot_tier);
  const opponent = hasGuest
    ? { kind: 'player', side: 'b', name: row.guest_name ?? 'PLAYER', bot: false }
    : hasBot
      ? { kind: 'bot', side: 'b', name: 'Computer', bot: true }
      : null;
  const waitingMs = Math.max(0, now - Number(row.waiting_since ?? row.created_at ?? now));
  const botReady = botTier !== 'none' && !hasGuest && !hasBot && waitingMs >= ROOM_BOT_WAIT_MS;
  const bot = {
    available: botReady,
    ready: botReady,
    joined: hasBot,
    afterMs: ROOM_BOT_WAIT_MS,
    waitMs: waitingMs,
    tier: botTier,
  };
  const startAt = row.start_at === null || row.start_at === undefined ? null : Number(row.start_at);
  const matchMs = match && match.startAt !== null && match.endsAt !== null
    ? Math.max(0, Number(match.endsAt) - Number(match.startAt))
    : DUEL_SCHEDULE.matchMs;
  const powerUps = startAt !== null ? duelPowerupSchedule(startAt, matchMs || DUEL_SCHEDULE.matchMs) : null;
  return {
    code: row.code,
    status: row.status,
    seed: Number(row.seed),
    roundNo: Math.max(1, Number(row.round_no ?? 1)),
    owner: { name: row.owner_name, host: true, you: isOwner, side: 'a' },
    guest: hasGuest
      ? { name: row.guest_name, host: false, you: isGuest, side: 'b', bot: false }
      : hasBot
        ? { name: 'Computer', host: false, you: false, side: 'b', bot: true }
        : null,
    hostName: row.owner_name,
    guestName: hasGuest ? row.guest_name : null,
    opponent,
    you: { side: side ?? null, isOwner, isGuest, name: isOwner ? row.owner_name : isGuest ? row.guest_name ?? '' : '', seatToken: side ? playerId : null },
    seatToken: side ? playerId : null,
    bot: hasBot,
    botTier,
    botInfo: bot,
    waitingMs,
    waitingSince: Number(row.waiting_since ?? row.created_at ?? now),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    expiresAt: Number(row.expires_at),
    startAt,
    matchId: row.match_id ?? null,
    match,
    powerUps,
    powerupTimes: powerUps ? powerUps.map((p) => p.at) : null,
    serverNow: now,
  };
}

function roomMatchJson(match, row, now = null) {
  if (!match) return null;
  const startAt = match.startAt;
  const hasBot = Number(row.bot) === 1;
  const roundNo = Math.max(1, Number(row.round_no ?? 1));
  const matchMs = startAt !== null && match.endsAt !== null
    ? Math.max(0, Number(match.endsAt) - Number(startAt))
    : DUEL_SCHEDULE.matchMs;
  const closed = Number(match.rematchClosed ?? 0) === 1 || row.status === 'closed';
  let rematchClosed = closed;
  if (!rematchClosed && row.status !== 'open' && match.status === 'finished' && now !== null) {
    const finishedAt = Number(match.finishedAt ?? match.finished_at ?? now);
    if (Number.isFinite(finishedAt) && now - finishedAt > DUEL_REMATCH_CLOSE_MS) rematchClosed = true;
  }
  return {
    ...match,
    roomCode: row.code,
    ownerSide: 'a',
    room: true,
    noCountdown: true,
    roundNo,
    rematchCountdown: roundNo > 1,
    rematchClosed,
    roomBot: hasBot,
    botTier: hasBot ? normalizeRoomBotTier(row.bot_tier) : null,
    startAt,
    powerUps: startAt !== null ? duelPowerupSchedule(startAt, matchMs || DUEL_SCHEDULE.matchMs) : null,
  };
}

async function loadRoomJson(db, row, playerId, now) {
  let match = null;
  if (row.match_id) {
    const mrow = await getMatchRow(db, row.match_id);
    if (mrow) match = roomMatchJson(await matchJson(db, mrow, await getResultRows(db, row.match_id), playerId), row, now);
  }
  return roomJson(row, playerId, now, match);
}

/** Find the room for a match id, following parent_id links through rematch rounds. */
async function findRoomForMatch(db, matchId) {
  let cur = matchId;
  for (let depth = 0; depth < 32 && cur; depth++) {
    const room = await db.prepare('SELECT * FROM rooms WHERE match_id = ?').bind(cur).first();
    if (room) {
      const current = await getMatchRow(db, room.match_id);
      return { row: room, currentMatch: current ?? (await getMatchRow(db, cur)) };
    }
    const child = await db.prepare('SELECT * FROM matches WHERE parent_id = ? ORDER BY created_at ASC LIMIT 1').bind(cur).first();
    if (!child) return null;
    cur = child.match_id;
  }
  return null;
}

/** After the result window, close a finished friend room and clear the guest seat. */
async function autoCloseFinishedRoom(db, row, now) {
  if (!row || row.status !== 'racing' || !row.match_id) return row;
  const match = await getMatchRow(db, row.match_id);
  if (!match || match.status !== 'finished') return row;
  const finishedAt = Number(match.finished_at ?? match.created_at ?? now);
  if (!Number.isFinite(finishedAt) || now - finishedAt <= DUEL_REMATCH_CLOSE_MS) return row;
  // Keep the existing expires_at so rematch cleanup still lands at startAt + 3,600 s.
  await db
    .prepare("UPDATE rooms SET status = 'closed', guest_id = NULL, guest_name = NULL, bot = 0, updated_at = ? WHERE code = ? AND status = 'racing'")
    .bind(now, row.code)
    .run();
  return db.prepare('SELECT * FROM rooms WHERE code = ?').bind(row.code).first();
}

async function expireRoomIfNeeded(db, row, now) {
  if (!row || row.status === 'closed') return row;
  if (row.status === 'open' && roomIsExpired(row, now)) {
    await db
      .prepare("UPDATE rooms SET status = 'closed', updated_at = ?, expires_at = ? WHERE code = ? AND status = 'open'")
      .bind(now, now + ROOM_CLOSED_TTL_MS, row.code)
      .run();
    return db.prepare('SELECT * FROM rooms WHERE code = ?').bind(row.code).first();
  }
  return row;
}

async function handleRoomCreate(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const name = normalizeUsername(parsed.body.name) ?? 'PLAYER';
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'room_create', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  const code = await findFreeRoomCode(db);
  const seed = newSeed();
  await db
    .prepare(
      `INSERT INTO rooms (code, owner_id, owner_name, guest_id, guest_name, bot, status, seed, match_id, start_at, created_at, updated_at, last_seen, owner_last_seen, guest_last_seen, waiting_since, expires_at)
       VALUES (?, ?, ?, NULL, NULL, 0, 'open', ?, NULL, NULL, ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .bind(code, playerId, name, seed, now, now, now, now, now, now + ROOM_TTL_MS)
    .run();
  const row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  return quickJson(now, { ok: true, room: roomJson(row, playerId, now, null) });
}

async function handleRoomJoin(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(parsed.body.code);
  if (!code) return quickError(Date.now(), 'code_short', 400);
  const name = normalizeUsername(parsed.body.name) ?? 'PLAYER';
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'room_join', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickError(now, 'not_found', 404);
  row = await expireRoomIfNeeded(db, row, now);
  row = await releaseStaleRoomSeat(db, row, now, playerId);
  if (row.status === 'closed') return quickError(now, 'ended', 410);
  const memberSide = roomMemberSide(row, playerId);
  if (memberSide) {
    // Returning owner or guest keeps the same seat, role and stored score.
    row = await touchRoomSeat(db, row, playerId, now);
    return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
  }
  if (row.status === 'racing') return quickError(now, 'ended', 410);
  if (row.guest_id && row.guest_id !== playerId) return quickError(now, 'full', 409);
  if (row.guest_id !== playerId) {
    // A real player always takes the second seat and removes any bot.
    await db
      .prepare(
        "UPDATE rooms SET guest_id = ?, guest_name = ?, bot = 0, last_seen = ?, guest_last_seen = ?, updated_at = ?, waiting_since = ?, expires_at = ? WHERE code = ? AND status = 'open' AND (guest_id IS NULL OR guest_id = ?)",
      )
      .bind(playerId, name, now, now, now, now, now + ROOM_TTL_MS, code, playerId)
      .run();
    row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
    if (!row || row.guest_id !== playerId) return quickError(now, 'full', 409);
  }
  return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
}

async function handleRoomPoll(request, env) {
  if (request.method !== 'GET') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'GET' });
  const url = new URL(request.url);
  const playerId = normalizePlayerId(url.searchParams.get('playerId'));
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(url.searchParams.get('code'));
  if (!code) return quickError(Date.now(), 'code_short', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'room_poll', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickJson(now, { ok: true, room: null, closed: true, ended: true });
  row = await expireRoomIfNeeded(db, row, now);
  row = await releaseStaleRoomSeat(db, row, now, playerId);
  const beforeAutoClose = row.status;
  row = await autoCloseFinishedRoom(db, row, now);
  if (row.status === 'closed') {
    const fm = row.match_id ? await getMatchRow(db, row.match_id) : null;
    if (fm && fm.status === 'finished') {
      const wasMember = fm.player_a === playerId || fm.player_b === playerId;
      if (wasMember && (beforeAutoClose === 'racing' || !row.guest_id) && now - Number(fm.finished_at ?? 0) > DUEL_REMATCH_CLOSE_MS) {
        return quickError(now, 'ROOM_CLOSED', 409);
      }
    }
    return quickJson(now, { ok: true, room: null, closed: true, ended: true });
  }
  if (!roomMemberSide(row, playerId)) return quickError(now, 'not_member', 403);
  row = await touchRoomSeat(db, row, playerId, now);
  if (row.status === 'racing' && row.match_id) {
    let mrow = await getMatchRow(db, row.match_id);
    if (mrow && mrow.status === 'racing' && now > Number(mrow.deadline_at)) {
      await finalizeRacingMatch(db, mrow, now, 'deadline');
      mrow = await getMatchRow(db, row.match_id);
    }
  }
  // Slide the room TTL at most once every 5 s while open.
  if (row.status === 'open' && now - Number(row.updated_at) >= 5000) {
    await db.prepare("UPDATE rooms SET updated_at = ?, expires_at = ? WHERE code = ? AND status = 'open'").bind(now, now + ROOM_TTL_MS, code).run();
    row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  }
  return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
}

async function handleRoomBot(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(parsed.body.code);
  if (!code) return quickError(Date.now(), 'code_short', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickError(now, 'not_found', 404);
  row = await expireRoomIfNeeded(db, row, now);
  row = await releaseStaleRoomSeat(db, row, now, playerId);
  if (row.owner_id !== playerId) return quickError(now, 'owner_only', 403);
  row = await touchRoomSeat(db, row, playerId, now);
  if (row.status !== 'open') return quickError(now, 'ended', 409);
  if (normalizeRoomBotTier(row.bot_tier) === 'none') return quickError(now, 'bot_disabled', 409);
  if (row.guest_id) return quickError(now, 'full', 409);
  if (Number(row.bot) === 1) {
    return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
  }
  if (now - Number(row.waiting_since) < ROOM_BOT_WAIT_MS) {
    return quickError(now, 'too_early', 409);
  }
  await db.prepare("UPDATE rooms SET bot = 1, updated_at = ? WHERE code = ? AND status = 'open' AND guest_id IS NULL AND bot = 0").bind(now, code).run();
  row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
}

async function handleRoomTier(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(parsed.body.code);
  if (!code) return quickError(Date.now(), 'code_short', 400);
  const rawTier = parsed.body.tier;
  if (typeof rawTier !== 'string' || !ROOM_BOT_TIERS.includes(rawTier)) {
    return quickError(Date.now(), 'invalid_tier', 400);
  }
  const tier = rawTier;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickError(now, 'not_found', 404);
  row = await expireRoomIfNeeded(db, row, now);
  row = await releaseStaleRoomSeat(db, row, now, playerId);
  if (row.owner_id !== playerId) return quickError(now, 'owner_only', 403);
  row = await touchRoomSeat(db, row, playerId, now);
  // Tier is fixed once the match starts; it can only change during the open lobby.
  if (row.status !== 'open') return quickError(now, 'ended', 409);
  if (tier === 'none') {
    await db
      .prepare("UPDATE rooms SET bot_tier = ?, bot = 0, updated_at = ? WHERE code = ? AND status = 'open'")
      .bind(tier, now, code)
      .run();
  } else {
    await db
      .prepare("UPDATE rooms SET bot_tier = ?, updated_at = ? WHERE code = ? AND status = 'open'")
      .bind(tier, now, code)
      .run();
  }
  row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
}

async function handleRoomStart(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(parsed.body.code);
  if (!code) return quickError(Date.now(), 'code_short', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickError(now, 'not_found', 404);
  row = await expireRoomIfNeeded(db, row, now);
  row = await releaseStaleRoomSeat(db, row, now, playerId);
  if (row.owner_id !== playerId) return quickError(now, 'owner_only', 403);
  row = await touchRoomSeat(db, row, playerId, now);
  if (row.status === 'racing' && row.match_id) {
    return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
  }
  if (row.status !== 'open') return quickError(now, 'ended', 409);
  const hasBot = Number(row.bot) === 1;
  if (hasBot && normalizeRoomBotTier(row.bot_tier) === 'none') return quickError(now, 'bot_disabled', 409);
  if (!row.guest_id && !hasBot) return quickError(now, 'no_opponent', 409);
  const matchId = newMatchId();
  const seed = Number(row.seed) & 0xffff;
  const startAt = now + DUEL_SCHEDULE.startDelayMs;
  const endsAt = startAt + QUICK.MATCH_MS;
  const deadlineAt = endsAt + QUICK.GRACE_MS;
  const playerB = row.guest_id || `bot_${row.code}`;
  const nameB = row.guest_id ? row.guest_name || 'PLAYER' : 'Computer';
  await db.batch([
    db
      .prepare(
        `INSERT INTO matches (
           match_id, parent_id, seed, target, player_a, player_b, name_a, name_b,
           status, created_at, start_at, ends_at, deadline_at, ready_a, ready_b,
           rematch_a, rematch_b, rematch_closed, seen_a, seen_b
         ) VALUES (?, NULL, ?, 0, ?, ?, ?, ?, 'racing', ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?)`,
      )
      .bind(matchId, seed, row.owner_id, playerB, row.owner_name, nameB, now, startAt, endsAt, deadlineAt, now, now),
    db
      .prepare("UPDATE rooms SET status = 'racing', match_id = ?, start_at = ?, updated_at = ?, expires_at = ? WHERE code = ? AND status = 'open'")
      .bind(matchId, startAt, now, now + ROOM_TTL_MS, code),
  ]);
  row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  return quickJson(now, { ok: true, room: await loadRoomJson(db, row, playerId, now) });
}

async function handleRoomLeave(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const code = normalizeRoomBodyCode(parsed.body.code);
  if (!code) return quickError(Date.now(), 'code_short', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  let row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!row) return quickJson(now, { ok: true, left: true, closed: false, room: null });
  const side = roomMemberSide(row, playerId);
  if (!side) return quickError(now, 'not_member', 403);
  if (side === 'a') {
    // Host leaving closes the room; the guest sees duel.closed on its next poll.
    const statements = [
      db
        .prepare("UPDATE rooms SET status = 'closed', updated_at = ?, expires_at = ? WHERE code = ?")
        .bind(now, now + ROOM_CLOSED_TTL_MS, code),
    ];
    if (row.match_id) {
      statements.push(
        db
          .prepare("UPDATE matches SET status = 'abandoned', finished_at = ?, reason = 'left' WHERE match_id = ? AND status IN ('ready', 'racing') AND winner IS NULL")
          .bind(now, row.match_id),
      );
    }
    await db.batch(statements);
    return quickJson(now, { ok: true, left: true, closed: true, room: null });
  }
  // Guest leaving after a finished round removes the seat. In the open lobby it can be refilled.
  if (row.status === 'racing' && row.match_id) {
    const current = await getMatchRow(db, row.match_id);
    if (current && current.status === 'finished') {
      await db
        .prepare("UPDATE rooms SET guest_id = NULL, guest_name = NULL, bot = 0, updated_at = ? WHERE code = ? AND status = 'racing'")
        .bind(now, code)
        .run();
      return quickJson(now, { ok: true, left: true, closed: false, room: null });
    }
  }
  // Guest leaving empties the second seat for the host; remove any bot too.
  await db
    .prepare("UPDATE rooms SET guest_id = NULL, guest_name = NULL, bot = 0, waiting_since = ?, updated_at = ? WHERE code = ? AND status = 'open'")
    .bind(now, now, code)
    .run();
  row = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  return quickJson(now, { ok: true, left: true, closed: false, room: await loadRoomJson(db, row, playerId, now) });
}

function duelPowerMatchMs(match) {
  if (!match) return QUICK.MATCH_MS;
  const start = match.start_at === null || match.start_at === undefined ? null : Number(match.start_at);
  const end = match.ends_at === null || match.ends_at === undefined ? null : Number(match.ends_at);
  if (start === null || end === null || !Number.isFinite(start) || !Number.isFinite(end)) return QUICK.MATCH_MS;
  return end > start ? end - start : QUICK.MATCH_MS;
}

async function loadDuelPowerContext(db, matchId, playerId, now) {
  const match = await getMatchRow(db, matchId);
  if (!match) return { error: ['not_found', 404] };
  const room = await db.prepare('SELECT * FROM rooms WHERE match_id = ?').bind(matchId).first();
  if (!room) return { error: ['not_found', 404] };
  const side = roomMemberSide(room, playerId);
  if (!side) return { error: ['not_member', 403] };
  const usesRes = await db.prepare('SELECT * FROM duel_uses WHERE match_id = ?').bind(matchId).all();
  return { match, room, side, uses: Array.isArray(usesRes?.results) ? usesRes.results : [] };
}

async function handleDuelPowerState(request, env, url) {
  if (request.method !== 'GET') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'GET' });
  const playerId = normalizePlayerId(url.searchParams.get('playerId'));
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const matchId = normalizeMatchId(url.searchParams.get('matchId'));
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const ctx = await loadDuelPowerContext(db, matchId, playerId, now);
  if (ctx.error) return quickError(now, ctx.error[0], ctx.error[1]);
  const { match, room, side, uses } = ctx;
  await touchRoomSeat(db, room, playerId, now);
  const bot = Number(room.bot) === 1;
  const opponentName = side === 'a' ? room.guest_name ?? (bot ? 'Computer' : 'Opponent') : room.owner_name;
  const duel = buildDuelPowerState({
    matchId,
    startAt: match.start_at === null || match.start_at === undefined ? room.start_at : Number(match.start_at),
    endsAt: match.ends_at === null || match.ends_at === undefined ? null : Number(match.ends_at),
    serverNow: now,
    matchMs: duelPowerMatchMs(match),
    viewerId: playerId,
    side,
    ownerId: room.owner_id,
    guestId: room.guest_id,
    opponentName,
    bot,
    uses,
  });
  return quickJson(now, { ok: true, duel });
}

async function handleDuelPowerUse(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const matchId = normalizeMatchId(parsed.body.matchId);
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  let slotIndex;
  if (parsed.body.slotIndex !== undefined && parsed.body.slotIndex !== null) {
    if (!Number.isInteger(parsed.body.slotIndex) || parsed.body.slotIndex < 0) {
      return quickError(Date.now(), 'no_slot', 400);
    }
    slotIndex = parsed.body.slotIndex;
  }
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const ctx = await loadDuelPowerContext(db, matchId, playerId, now);
  if (ctx.error) return quickError(now, ctx.error[0], ctx.error[1]);
  const { match, room, side, uses } = ctx;
  await touchRoomSeat(db, room, playerId, now);
  if (match.status !== 'racing') return quickError(now, match.status === 'finished' || match.status === 'abandoned' ? 'late' : 'not_racing', 409);
  if (match.deadline_at !== null && match.deadline_at !== undefined && now > Number(match.deadline_at)) {
    return quickError(now, 'late', 409);
  }
  const startAt = match.start_at === null || match.start_at === undefined ? Number(room.start_at) : Number(match.start_at);
  const evaluated = evaluateDuelPowerUse({
    startAt,
    serverNow: now,
    playerId,
    slotIndex,
    matchMs: duelPowerMatchMs(match),
    uses,
  });
  if (!evaluated.ok) return quickError(now, evaluated.error, evaluated.status);
  const insert = await db
    .prepare(
      `INSERT OR IGNORE INTO duel_uses
       (match_id, player_id, slot_index, power, used_at, starts_at, ends_at, hazards_skipped, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
    )
    .bind(matchId, playerId, evaluated.slotIndex, evaluated.kind, now, evaluated.startsAt, evaluated.endsAt)
    .run();
  if (Number(insert?.meta?.changes ?? 0) === 0) return quickError(now, 'slot_used', 409);
  const updatedUsesRes = await db.prepare('SELECT * FROM duel_uses WHERE match_id = ?').bind(matchId).all();
  const updatedUses = Array.isArray(updatedUsesRes?.results) ? updatedUsesRes.results : [];
  const bot = Number(room.bot) === 1;
  const opponentName = side === 'a' ? room.guest_name ?? (bot ? 'Computer' : 'Opponent') : room.owner_name;
  const duel = buildDuelPowerState({
    matchId,
    startAt,
    endsAt: match.ends_at === null || match.ends_at === undefined ? null : Number(match.ends_at),
    serverNow: now,
    matchMs: duelPowerMatchMs(match),
    viewerId: playerId,
    side,
    ownerId: room.owner_id,
    guestId: room.guest_id,
    opponentName,
    bot,
    uses: updatedUses,
  });
  return quickJson(now, {
    ok: true,
    accepted: true,
    used: true,
    slotIndex: evaluated.slotIndex,
    kind: evaluated.kind,
    power: evaluated.kind,
    color: evaluated.color,
    startsAt: evaluated.startsAt,
    endsAt: evaluated.endsAt,
    slot: {
      index: evaluated.slotIndex,
      kind: evaluated.kind,
      color: evaluated.color,
      startsAt: evaluated.startsAt,
      endsAt: evaluated.endsAt,
      durationMs: evaluated.durationMs,
      cooldownMs: evaluated.cooldownMs,
    },
    duel,
  });
}

async function handleDuelPowerSkip(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const playerId = normalizePlayerId(parsed.body.playerId);
  if (!playerId) return quickError(Date.now(), 'invalid_player', 400);
  const matchId = normalizeMatchId(parsed.body.matchId);
  if (!matchId) return quickError(Date.now(), 'invalid_match', 400);
  const slotIndex = Number.isInteger(parsed.body.slotIndex) ? parsed.body.slotIndex : 0;
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const ctx = await loadDuelPowerContext(db, matchId, playerId, now);
  if (ctx.error) return quickError(now, ctx.error[0], ctx.error[1]);
  const { match, room, side } = ctx;
  await touchRoomSeat(db, room, playerId, now);
  const row = await db
    .prepare('SELECT * FROM duel_uses WHERE match_id = ? AND player_id = ? AND slot_index = ?')
    .bind(matchId, playerId, slotIndex)
    .first();
  if (!row || row.power !== 'blink') return quickError(now, 'no_effect', 404);
  if (now >= Number(row.ends_at)) return quickJson(now, { ok: true, ended: true });
  const skipped = Math.min(2, Number(row.hazards_skipped ?? 0) + 1);
  const ended = skipped >= 2;
  await db
    .prepare('UPDATE duel_uses SET hazards_skipped = ?, ends_at = ?, ended_at = ? WHERE match_id = ? AND player_id = ? AND slot_index = ?')
    .bind(skipped, ended ? now : Number(row.ends_at), ended ? now : null, matchId, playerId, slotIndex)
    .run();
  const usesRes = await db.prepare('SELECT * FROM duel_uses WHERE match_id = ?').bind(matchId).all();
  const bot = Number(room.bot) === 1;
  const opponentName = side === 'a' ? room.guest_name ?? (bot ? 'Computer' : 'Opponent') : room.owner_name;
  const duel = buildDuelPowerState({
    matchId,
    startAt: match.start_at === null || match.start_at === undefined ? Number(room.start_at) : Number(match.start_at),
    endsAt: match.ends_at === null || match.ends_at === undefined ? null : Number(match.ends_at),
    serverNow: now,
    matchMs: duelPowerMatchMs(match),
    viewerId: playerId,
    side,
    ownerId: room.owner_id,
    guestId: room.guest_id,
    opponentName,
    bot,
    uses: Array.isArray(usesRes?.results) ? usesRes.results : [],
  });
  return quickJson(now, { ok: true, ended, skipped, duel });
}

async function handleDuelRematch(request, env) {
  if (request.method !== 'POST') return quickError(Date.now(), 'method_not_allowed', 405, { allow: 'POST' });
  const parsed = await readQuickBody(request);
  if (parsed.error) return quickError(Date.now(), parsed.error.error, parsed.error.status);
  const code = normalizeRoomBodyCode(parsed.body.roomCode ?? parsed.body.code);
  const seatToken = normalizePlayerId(parsed.body.seatToken ?? parsed.body.playerId);
  if (!code) return quickError(Date.now(), 'ROOM_CLOSED', 404);
  if (!seatToken) return quickError(Date.now(), 'NOT_OWNER', 403);
  await ensureSchema(env);
  const db = env.DB;
  const now = Date.now();
  const waitSeconds = await rateLimitWait(db, 'room_rematch', clientIp(request), now);
  if (waitSeconds > 0) return quickError(now, 'rate_limited', 429, { 'retry-after': String(waitSeconds) });
  const initial = await db.prepare('SELECT * FROM rooms WHERE code = ?').bind(code).first();
  if (!initial) return quickError(now, 'ROOM_CLOSED', 404);
  let row = initial;
  row = await expireRoomIfNeeded(db, row, now);
  if (row.status === 'racing') row = await autoCloseFinishedRoom(db, row, now);
  if (row.status === 'closed') return quickError(now, 'ROOM_CLOSED', 409);
  if (row.owner_id !== seatToken) return quickError(now, 'NOT_OWNER', 403);
  await touchRoomSeat(db, row, seatToken, now);
  const current = row.match_id ? await getMatchRow(db, row.match_id) : null;
  if (!current || row.status !== 'racing' || current.status !== 'finished') {
    return quickError(now, 'NOT_READY', 409);
  }
  // A friend-room rematch needs the real guest seat; never fill it with a bot.
  if (Number(row.bot) === 1 || !row.guest_id) return quickError(now, 'ROOM_CLOSED', 409);
  const finishedAt = current.finished_at === null || current.finished_at === undefined ? now : Number(current.finished_at);
  if (now - finishedAt > DUEL_REMATCH_CLOSE_MS) return quickError(now, 'ROOM_CLOSED', 409);
  if (now - finishedAt > DUEL_REMATCH_WINDOW_MS) return quickError(now, 'WINDOW_CLOSED', 409);

  const oldRound = Math.max(1, Number(row.round_no ?? 1));
  const roundNo = oldRound + 1;
  const startAt = now + DUEL_REMATCH_START_DELAY_MS;
  const endsAt = startAt + DUEL_REMATCH_MATCH_MS;
  const deadlineAt = endsAt + QUICK.GRACE_MS;
  const cleanupAt = startAt + DUEL_REMATCH_CLEANUP_MS;
  const newId = newMatchId();
  const seed = Number(row.seed) & 0xffff;
  const guestName = row.guest_name || 'PLAYER';
  const out = await db.batch([
    db
      .prepare(
        `INSERT INTO matches (
           match_id, parent_id, seed, target, player_a, player_b, name_a, name_b,
           status, created_at, start_at, ends_at, deadline_at, ready_a, ready_b,
           rematch_a, rematch_b, rematch_closed, seen_a, seen_b
         )
         SELECT ?, ?, ?, 0, ?, ?, ?, ?, 'racing', ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM rooms WHERE code = ? AND match_id = ? AND status = 'racing' AND round_no = ?
         )`,
      )
      .bind(newId, current.match_id, seed, row.owner_id, row.guest_id, row.owner_name, guestName, now, startAt, endsAt, deadlineAt, now, now, code, current.match_id, oldRound),
    db
      .prepare(
        `UPDATE rooms
         SET match_id = ?, round_no = round_no + 1, start_at = ?, updated_at = ?, expires_at = ?
         WHERE code = ? AND match_id = ? AND status = 'racing' AND round_no = ?`,
      )
      .bind(newId, startAt, now, cleanupAt, code, current.match_id, oldRound),
  ]);
  const updated = Number(out?.[1]?.meta?.changes ?? 0);
  if (updated === 0) return quickError(now, 'NOT_READY', 409);
  return quickJson(now, { ok: true, roomCode: row.code, roundNo, startAt });
}

async function handleRooms(request, env) {
  if (!env || !env.DB) return quickError(Date.now(), 'storage_unavailable', 503);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '/api/duel/rematch') return handleDuelRematch(request, env);
  if (path === '/api/duel/power/state') return handleDuelPowerState(request, env, url);
  if (path === '/api/duel/power/use') return handleDuelPowerUse(request, env);
  if (path === '/api/duel/power/skip') return handleDuelPowerSkip(request, env);
  const match = path.match(/^\/api\/(?:duel\/)?rooms?\/(create|join|poll|bot|tier|start|leave|bot-result)$/);
  const handler = match
    ? {
        create: handleRoomCreate,
        join: handleRoomJoin,
        poll: handleRoomPoll,
        bot: handleRoomBot,
        tier: handleRoomTier,
        start: handleRoomStart,
        leave: handleRoomLeave,
        'bot-result': handleQuickBotResult,
      }[match[1]]
    : null;
  if (!handler) return quickError(Date.now(), 'not_found', 404);
  return handler(request, env);
}

async function runQuickCron(db, now) {
  const summary = {
    queueDropped: 0,
    readyAbandoned: 0,
    racingFinalized: 0,
    oldDeleted: 0,
    scoresDeleted: 0,
    runsDeleted: 0,
    reportsDeleted: 0,
    leaderboardReportsDeleted: 0,
    roomsDeleted: 0,
  };

  const dropped = await db.prepare("DELETE FROM queue WHERE state = 'waiting' AND expires_at < ?").bind(now).run();
  summary.queueDropped = Number(dropped?.meta?.changes ?? 0);

  const readyRows = await db
    .prepare("SELECT * FROM matches WHERE status = 'ready' AND created_at <= ?")
    .bind(now - QUICK.READY_TIMEOUT_MS)
    .all();
  for (const row of Array.isArray(readyRows?.results) ? readyRows.results : []) {
    await abandonReadyMatch(db, row, now, 'ready_timeout');
    summary.readyAbandoned++;
  }

  const racingRows = await db
    .prepare("SELECT * FROM matches WHERE status = 'racing' AND deadline_at < ?")
    .bind(now)
    .all();
  for (const row of Array.isArray(racingRows?.results) ? racingRows.results : []) {
    await finalizeRacingMatch(db, row, now, 'deadline');
    summary.racingFinalized++;
  }

  const scoreCutoff = now - SCORE_MAX_AGE_MS;
  const oldScores = await db.prepare('DELETE FROM scores WHERE created_at < ?').bind(scoreCutoff).run();
  summary.scoresDeleted = Number(oldScores?.meta?.changes ?? 0);

  const oldRuns = await db.prepare('DELETE FROM runs WHERE started_at < ?').bind(now - RUN_MAX_AGE_MS).run();
  summary.runsDeleted = Number(oldRuns?.meta?.changes ?? 0);

  const cutoff = now - MATCH_MAX_AGE_MS;
  await db
    .prepare(
      "DELETE FROM results WHERE match_id IN (SELECT match_id FROM matches WHERE status IN ('finished', 'abandoned') AND COALESCE(finished_at, created_at) < ?)",
    )
    .bind(cutoff)
    .run();
  await db
    .prepare(
      "DELETE FROM queue WHERE state = 'claimed' AND match_id IN (SELECT match_id FROM matches WHERE status IN ('finished', 'abandoned') AND COALESCE(finished_at, created_at) < ?)",
    )
    .bind(cutoff)
    .run();
  const old = await db
    .prepare("DELETE FROM matches WHERE status IN ('finished', 'abandoned') AND COALESCE(finished_at, created_at) < ?")
    .bind(cutoff)
    .run();
  summary.oldDeleted = Number(old?.meta?.changes ?? 0);

  // Expired rooms (open, closed or completed racing) clean their match chain and power-up rows.
  const expiredRoomsRes = await db.prepare('SELECT * FROM rooms WHERE expires_at < ?').bind(now).all();
  const expiredRooms = Array.isArray(expiredRoomsRes?.results) ? expiredRoomsRes.results : [];
  for (const room of expiredRooms) {
    const ids = [];
    let cur = room.match_id;
    for (let depth = 0; depth < 32 && cur; depth++) {
      ids.push(cur);
      const mr = await getMatchRow(db, cur);
      const parent = mr?.parent_id ?? null;
      if (!parent) break;
      cur = parent;
    }
    for (const id of ids) {
      await db.prepare('DELETE FROM duel_uses WHERE match_id = ?').bind(id).run();
      await db.prepare('DELETE FROM results WHERE match_id = ?').bind(id).run();
      await db.prepare('DELETE FROM queue WHERE match_id = ?').bind(id).run();
      await db.prepare('DELETE FROM matches WHERE match_id = ?').bind(id).run();
    }
    await db.prepare('DELETE FROM rooms WHERE code = ?').bind(room.code).run();
  }
  summary.roomsDeleted = expiredRooms.length;

  const reportCutoff = now - REPORT_MAX_AGE_MS;
  const oldReports = await db.prepare('DELETE FROM reports WHERE created_at < ?').bind(reportCutoff).run();
  summary.reportsDeleted = Number(oldReports?.meta?.changes ?? 0);
  const leaderboardReportCutoff = utc8Day(now - LEADERBOARD_REPORT_MAX_AGE_MS);
  const oldLeaderboardReports = await db
    .prepare('DELETE FROM leaderboard_reports WHERE day < ?')
    .bind(leaderboardReportCutoff)
    .run();
  summary.leaderboardReportsDeleted = Number(oldLeaderboardReports?.meta?.changes ?? 0);
  const rateCutoff = now - RATE_LIMIT_MAX_AGE_MS;
  await db.prepare('DELETE FROM rate_limits WHERE last_at < ?').bind(rateCutoff).run();
  await db.prepare('DELETE FROM report_rate_limits WHERE last_at < ?').bind(rateCutoff).run();
  await db.prepare('DELETE FROM rate_limit_counters WHERE window_start < ?').bind(rateCutoff).run();
  return summary;
}

async function handleQuick(request, env) {
  if (!env || !env.DB) return quickError(Date.now(), 'storage_unavailable', 503);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const routes = {
    '/api/quick/join': handleQuickJoin,
    '/api/quick/poll': handleQuickPoll,
    '/api/quick/cancel': handleQuickCancel,
    '/api/quick/ready': handleQuickReady,
    '/api/quick/start': handleQuickStart,
    '/api/quick/progress': handleQuickProgress,
    '/api/quick/result': handleQuickResult,
    '/api/quick/bot-result': handleQuickBotResult,
    '/api/quick/rematch': handleQuickRematch,
    '/api/quick/leave': handleQuickLeave,
  };
  const handler = routes[path];
  if (!handler) return quickError(Date.now(), 'not_found', 404);
  return handler(request, env);
}

function edgeCache() {
  try {
    if (typeof caches !== 'undefined' && caches && caches.default) return caches.default;
  } catch {
    /* Cache API unavailable. */
  }
  return null;
}

function withCacheHeaders(response, cacheControl) {
  const headers = new Headers(response.headers);
  headers.set('cache-control', cacheControl);
  return new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const LEGAL_PAGE_PATHS = new Set([
  '/support',
  '/support.html',
  '/privacy',
  '/privacy.html',
  '/terms',
  '/terms.html',
]);

/** Send clean and .html legal URLs to their static page assets, never the SPA shell. */
function staticAssetRequest(request, url) {
  if ((request.method === 'GET' || request.method === 'HEAD') && LEGAL_PAGE_PATHS.has(url.pathname)) {
    const pageUrl = new URL(url);
    pageUrl.pathname = url.pathname.replace(/\.html$/, '');
    pageUrl.search = '';
    return new Request(pageUrl.href, request);
  }
  return request;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    if (isApi && request.method === 'OPTIONS') return preflight(request, env);
    const respond = (response) => withCors(response, request, env);
    if (url.pathname === '/api/scores' || url.pathname === '/api/scores/') {
      try {
        const cache = request.method === 'GET' ? edgeCache() : null;
        const cacheKey = cache ? new Request(url.toString(), { method: 'GET' }) : null;
        if (cache && cacheKey) {
          try {
            const cached = await cache.match(cacheKey);
            if (cached) return respond(withCacheHeaders(cached, 'no-store'));
          } catch {
            /* Cache read failure must not break the API. */
          }
        }
        const response = await handleScores(request, env);
        if (cache && cacheKey && response.status === 200) {
          try {
            await cache.put(cacheKey, withCacheHeaders(response, `public, max-age=${SCORES_CACHE_TTL_SECONDS}`));
          } catch {
            /* Cache write failure must not break the API. */
          }
        }
        return respond(response);
      } catch {
        return respond(json({ ok: false, error: 'server_error' }, 500));
      }
    }
    if (url.pathname === '/api/runs/start' || url.pathname === '/api/runs/start/') {
      try {
        return respond(await handleRunStart(request, env));
      } catch {
        return respond(json({ ok: false, error: 'server_error' }, 500));
      }
    }
    if (url.pathname === '/api/report' || url.pathname === '/api/report/') {
      try {
        return respond(await handleReport(request, env));
      } catch {
        return respond(json({ ok: false, error: 'server_error' }, 500));
      }
    }
    if (url.pathname === '/api/leaderboard/report' || url.pathname === '/api/leaderboard/report/') {
      try {
        return respond(await handleLeaderboardReport(request, env));
      } catch {
        return respond(json({ ok: false, error: 'server_error' }, 500));
      }
    }
    if (url.pathname === '/api/quick' || url.pathname.startsWith('/api/quick/')) {
      try {
        return respond(await handleQuick(request, env));
      } catch {
        return respond(quickError(Date.now(), 'server_error', 500));
      }
    }
    if (
      url.pathname.startsWith('/api/rooms/') ||
      url.pathname.startsWith('/api/room/') ||
      url.pathname.startsWith('/api/duel/')
    ) {
      try {
        return respond(await handleRooms(request, env));
      } catch {
        return respond(quickError(Date.now(), 'server_error', 500));
      }
    }
    if (url.pathname.startsWith('/api/')) {
      return respond(json({ ok: false, error: 'not_found' }, 404));
    }

    const response = await env.ASSETS.fetch(staticAssetRequest(request, url));
    if (request.method !== 'GET' || response.status !== 200) return response;

    const headers = new Headers(response.headers);
    if (url.pathname.startsWith('/assets/')) {
      headers.set('cache-control', 'public, max-age=31536000, immutable');
    } else if (url.pathname === '/' || url.pathname.endsWith('.html') || LEGAL_PAGE_PATHS.has(url.pathname)) {
      headers.set('cache-control', 'public, max-age=0, must-revalidate');
    }
    headers.set('x-content-type-options', 'nosniff');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },

  /** Cron every 10 min: drop stale queue, abandon timed-out ready matches, finalize racing, clean old rows. */
  async scheduled(event, env) {
    if (!env || !env.DB) return null;
    await ensureSchema(env);
    return runQuickCron(env.DB, Date.now());
  },
};
