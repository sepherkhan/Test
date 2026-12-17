/**
 * Shared leaderboard rules used by both the Worker API and the browser client.
 * Plain ESM JavaScript so the Worker can import it directly and Vite can bundle it.
 */

export const NAME_MAX = 12;
export const NAME_MIN = 1;
export const DEFAULT_NAME = 'Player';
export const SCORE_MAX = 1_000_000;
export const SERVER_RATE_LIMIT_MS = 3_000;

/** Weekly board: weeks start Monday 00:00 UTC+8, first week starts 2026-01-05. */
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** 2026-01-05 00:00 UTC+8 = 2026-01-04 16:00 UTC (a Monday). */
export const WEEK_EPOCH_MS = Date.UTC(2026, 0, 4, 16, 0, 0, 0);

/** Week window [start, end) in ms, or null before the first weekly board week. */
export function weekWindow(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  const t = Math.floor(ms);
  if (t < WEEK_EPOCH_MS) return null;
  const start = WEEK_EPOCH_MS + Math.floor((t - WEEK_EPOCH_MS) / WEEK_MS) * WEEK_MS;
  return { start, end: start + WEEK_MS };
}

/**
 * Shared leaderboard run cap. Uses the same time-played cap approach as QUICK
 * MATCH. 900 points/s covers an honest Infinite run at DEEP REDLINE with
 * fever and Double Points active (continuous score peaks near 540/s; gold
 * stars push the short burst rate higher). 500 points of slack covers rounding
 * and the death animation. A 6 hour ceiling rejects absurd durations.
 */
export const LEADERBOARD_MAX_SCORE_PER_SEC = 900;
export const LEADERBOARD_SCORE_BUFFER = 500;
export const LEADERBOARD_MAX_DURATION_MS = 6 * 60 * 60 * 1000;
/** Hard cap for a claimed run duration (same value as the 6 hour leaderboard cap). */
export const RUN_CAP = LEADERBOARD_MAX_DURATION_MS;

/** Highest leaderboard score allowed for a run of durationMs, with slack. */
export function maxLeaderboardScoreAt(durationMs) {
  const t =
    typeof durationMs === 'number' && Number.isFinite(durationMs)
      ? Math.max(0, Math.min(LEADERBOARD_MAX_DURATION_MS, durationMs))
      : 0;
  return Math.min(SCORE_MAX, Math.floor((LEADERBOARD_MAX_SCORE_PER_SEC * t) / 1000) + LEADERBOARD_SCORE_BUFFER);
}

/** Validate a run duration in milliseconds. Returns the integer or null. */
export function validateDuration(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw)) return null;
  if (raw < 0 || raw > RUN_CAP) return null;
  return raw;
}

/**
 * QUICK MATCH sanity limit. Measured from the real Infinite survival scoring
 * rules: over the 300 s race cap the continuous score reaches 12,212 points and
 * the highest one-second rate is 72.9 points/s (DEEP REDLINE x2.7 at 300 s).
 * 80 gives about 10% slack, so honest runs are never rejected.
 */
export const MAX_SCORE_PER_SEC = 80;
export const QUICK_SCORE_BUFFER = 100;

/** Shared QUICK MATCH timing and identity rules. */
export const QUICK = Object.freeze({
  PLAYER_ID_RE: /^[0-9a-f]{32}$/,
  MATCH_ID_RE: /^m_[0-9a-f]{16}$/,
  QUEUE_TTL_MS: 30_000,
  QUEUE_TOUCH_MS: 5_000,
  READY_TIMEOUT_MS: 10_000,
  COUNTDOWN_MS: 3_000,
  MATCH_MS: 300_000,
  GRACE_MS: 15_000,
  OFFLINE_MS: 20_000,
  PROGRESS_INTERVAL_MS: 2_000,
  PROGRESS_MIN_GAP_MS: 400,
  TIME_SLACK_MS: 2_000,
  MAX_TIME_MS: 300_000,
  MAX_SCORE_PER_SEC,
  SCORE_BUFFER: QUICK_SCORE_BUFFER,
});

/** Normalize a 32-hex player id. Returns the lower-case id or null. */
export function normalizePlayerId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim().toLowerCase();
  return QUICK.PLAYER_ID_RE.test(id) ? id : null;
}

/** Normalize a match id. Returns the id or null. */
export function normalizeMatchId(raw) {
  if (typeof raw !== 'string') return null;
  return QUICK.MATCH_ID_RE.test(raw) ? raw : null;
}

/** Highest score allowed at tMs elapsed, with a small latency buffer. */
export function maxScoreAt(tMs) {
  const t = typeof tMs === 'number' && Number.isFinite(tMs) ? Math.max(0, Math.min(QUICK.MAX_TIME_MS, tMs)) : 0;
  return Math.floor((MAX_SCORE_PER_SEC * t) / 1000) + QUICK_SCORE_BUFFER;
}

/** Game modes that may be stored on the shared board. */
export const KNOWN_MODES = ['infinite', 'campaign', 'duel'];
export const PUBLIC_MODES = ['infinite', 'campaign', 'duel'];

const USERNAME_RE = /^[\p{L}\p{N}_-]+$/u;

export const LEET = Object.freeze({
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  '$': 's',
  '!': 'i',
});

export const RESERVED = Object.freeze([
  'admin',
  'administrator',
  'system',
  'staff',
  'neon',
  'dev',
  'developer',
  'mod',
  'moderator',
  'support',
  'help',
  'official',
  'rigby',
  'rigbyplayz',
  'owner',
  'root',
  'null',
  'undefined',
  'player',
  'anonymous',
  'ghost',
  'bot',
  '官方',
  '管理员',
  '管理',
  '系统',
  '客服',
  '开发者',
  '工作人员',
]);

export const BLOCKED = Object.freeze([
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'asshole',
  'slut',
  'whore',
  'nigger',
  'faggot',
  'retard',
  'rape',
  'nazi',
  'porn',
  'sex',
  'hitler',
  '傻逼',
  '煞笔',
  '操你',
  '草泥马',
  '妈的',
  '婊子',
  '贱人',
  '去死',
  '色情',
  '裸聊',
]);

/** Strip non-strings, normalize NFKC, drop controls and zero-width chars, trim spaces. */
export function stripBadChars(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2060\uFEFF]/g, '')
    .trim();
}

/** Count Unicode code points (each CJK character counts as 1). */
export function countCodePoints(s) {
  return Array.from(typeof s === 'string' ? s : '').length;
}

/** Lower-case, un-leet, remove underscores and collapse repeated characters to 2. */
export function foldName(s) {
  if (typeof s !== 'string') return '';
  let out = '';
  for (const ch of s.toLowerCase()) out += LEET[ch] ?? ch;
  out = out.replace(/_/g, '');
  return out.replace(/(.)\1+/gu, '$1$1');
}

function hitsList(list, text) {
  if (!text) return false;
  for (const word of list) {
    if (word && text.includes(word)) return true;
  }
  return false;
}

/** Validate a leaderboard name with the shared App Store safe-name rule. */
export function validateName(raw) {
  const cleaned = stripBadChars(raw);
  if (cleaned === '') return { ok: false, cleaned, code: 'empty' };
  if (countCodePoints(cleaned) > NAME_MAX) return { ok: false, cleaned, code: 'too_long' };
  if (!/^[A-Za-z0-9_\u4E00-\u9FFF]+$/.test(cleaned)) return { ok: false, cleaned, code: 'bad_char' };
  // The neutral default name stays valid even though its folded form is reserved.
  if (cleaned === DEFAULT_NAME) return { ok: true, cleaned, code: 'ok' };
  const folded = foldName(cleaned);
  const flattened = folded.replace(/(.)\1+/gu, '$1');
  if (hitsList(BLOCKED, folded) || hitsList(RESERVED, folded) || hitsList(BLOCKED, flattened) || hitsList(RESERVED, flattened)) {
    return { ok: false, cleaned, code: 'blocked' };
  }
  return { ok: true, cleaned, code: 'ok' };
}

/** True when validateName accepts the input. */
export function isValidName(raw) {
  return validateName(raw).ok;
}

/** Name safe to draw: valid cleaned name or the neutral default. */
export function safeDisplayName(raw) {
  const result = validateName(raw);
  return result.ok ? result.cleaned : DEFAULT_NAME;
}

/** Legacy helper: true when a name contains a blocked word after folding. */
export function isBlockedName(name) {
  const lower = String(name ?? '').toLowerCase().replace(/[-_\s]/g, '');
  const folded = foldName(lower);
  const flattened = folded.replace(/(.)\1+/gu, '$1');
  return hitsList(BLOCKED, folded) || hitsList(BLOCKED, flattened);
}

/** Trim and validate a username. Returns the clean name or null. */
export function normalizeUsername(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const length = Array.from(trimmed).length;
  if (length === 0 || length > NAME_MAX) return null;
  if (!USERNAME_RE.test(trimmed)) return null;
  if (isBlockedName(trimmed)) return null;
  return trimmed;
}

/** User-facing error for a name field. Empty string means the name is fine. */
export function usernameError(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const length = Array.from(text).length;
  if (length === 0) return 'Type a name first.';
  if (length > NAME_MAX) return 'Max 12 characters.';
  if (!USERNAME_RE.test(text)) return 'Letters, numbers, Chinese, _ or - only.';
  if (isBlockedName(text)) return 'Pick another name.';
  return '';
}

/** Validate a score: an integer from 0 to 1,000,000. Returns the number or null. */
export function validateScore(raw) {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  if (raw < 0 || raw > SCORE_MAX) return null;
  return raw;
}

/** Validate a mode string. Returns the mode or null. */
export function validateMode(raw) {
  if (typeof raw !== 'string') return null;
  return KNOWN_MODES.includes(raw) ? raw : null;
}

/**
 * Validate a POST body. Returns the clean values or the first failing field.
 * `code` is the server error code when it differs from `invalid_<field>`.
 */
export function validateSubmission(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, field: 'body' };
  }
  const raw = /** @type {Record<string, unknown>} */ (input);
  const nameResult = validateName(raw.name);
  if (!nameResult.ok) return { ok: false, field: 'name', code: nameResult.code };
  const name = nameResult.cleaned;
  const score = validateScore(raw.score);
  if (score === null) return { ok: false, field: 'score' };
  const mode = validateMode(raw.mode);
  if (!mode) return { ok: false, field: 'mode' };
  const durationMs = validateDuration(raw.durationMs);
  if (durationMs === null) return { ok: false, field: 'duration' };
  if (score > maxLeaderboardScoreAt(durationMs)) return { ok: false, field: 'score', code: 'score_too_high' };
  const steady = raw.steady === true;
  return { ok: true, value: { name, score, mode, durationMs, steady } };
}
