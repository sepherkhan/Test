/**
 * Shared leaderboard rules used by both the Worker API and the browser client.
 * Plain ESM JavaScript so the Worker can import it directly and Vite can bundle it.
 */

import { DUEL_POWERUPS, duelPowerForSlot } from './duel-powerups.js';

export {
  DUEL_POWERUP_EARLY_MS,
  DUEL_POWERUP_FIRST_MS,
  DUEL_POWERUP_GAP_MS,
  DUEL_POWERUP_HUD_HEIGHT_PX,
  DUEL_POWERUP_MATCH_MS,
  DUEL_POWERUP_ORDER,
  DUEL_POWERUP_WAITING_MS,
  DUEL_POWERUPS,
  buildDuelPowerState,
  duelAcceptedScore,
  duelActiveEffect,
  duelBaseScoreForTime,
  duelBlinkEndsNow,
  duelCooldownRemainingMs,
  duelHudTiming,
  duelPowerEffectWindow,
  duelPowerForSlot,
  duelSeatPowerState,
  duelSlotAt,
  duelSlotCountdownSec,
  evaluateDuelPowerUse,
} from './duel-powerups.js';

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


/**
 * DUEL ROOM rules shared by the Worker and the browser.
 * 4 characters from the 32-character set; no I, L, O, 0 or 1.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;
/** Wait before the lobby offers the tap-only computer player button. */
export const ROOM_BOT_WAIT_MS = 10_000;
/** Friend-room computer tiers. Default is normal; none hides and disables the bot. */
export const ROOM_BOT_TIERS = Object.freeze(['none', 'easy', 'normal']);
export const ROOM_DEFAULT_BOT_TIER = 'normal';
/** Any stored/unknown tier falls back to normal; API validation checks the raw value. */
export function normalizeRoomBotTier(raw) {
  return raw === 'none' || raw === 'easy' || raw === 'normal' ? raw : ROOM_DEFAULT_BOT_TIER;
}
/** One open room lives at most this long without a poll/update. */
export const ROOM_TTL_MS = 30 * 60 * 1000;
/** Closed rooms stay readable briefly so a guest sees duel.closed. */
export const ROOM_CLOSED_TTL_MS = 10 * 60 * 1000;
/** A silent Duel seat is held this long before the server frees it. */
export const ROOM_SEAT_GRACE_MS = 60_000;
/** Queue rows older than this are stale and may be deleted on join. */
export const QUEUE_ROW_MAX_AGE_MS = 10 * 60 * 1000;
/** Extra grace after a Duel room end time before cleanup deletes it. */
export const ROOM_CLEANUP_GRACE_MS = 10 * 60 * 1000;
/** Maximum rows one bounded cleanup statement may touch. */
export const CLEANUP_BATCH_LIMIT = 50;

/** Friend-room rematch timing (all measured from result finalize or new start). */
export const DUEL_REMATCH_WINDOW_MS = 30_000;
export const DUEL_REMATCH_CLOSE_MS = 45_000;
export const DUEL_REMATCH_START_DELAY_MS = 3_000;
export const DUEL_REMATCH_MATCH_MS = 180_000;
export const DUEL_REMATCH_CLEANUP_MS = 3_600_000;

/** Fixed duel schedule (coder reference; never drawn as a countdown). */
export const DUEL_SCHEDULE = Object.freeze({
  /** First four power-up windows in match milliseconds. */
  firstTimesMs: Object.freeze([20_000, 42_000, 64_000, 86_000]),
  intervalMs: 22_000,
  slowTimeLagMs: 70,
  slowTimeDurationMs: 3_000,
  startDelayMs: 2_500,
  matchMs: QUICK.MATCH_MS,
  graceMs: QUICK.GRACE_MS,
});
/** Convenience aliases for source-level checks. */
export const DUEL_POWERUP_TIMES_MS = DUEL_SCHEDULE.firstTimesMs;
export const DUEL_POWERUP_INTERVAL_MS = DUEL_SCHEDULE.intervalMs;
export const DUEL_SLOW_TIME_LAG_MS = DUEL_SCHEDULE.slowTimeLagMs;
export const DUEL_SLOW_TIME_DURATION_MS = DUEL_SCHEDULE.slowTimeDurationMs;
export const DUEL_START_DELAY_MS = DUEL_SCHEDULE.startDelayMs;

/** Uppercase, strip spaces, drop characters outside the 32-char set, cap at 4. */
export function normalizeRoomCodeInput(raw) {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (const ch of raw) {
    if (/\s/.test(ch)) continue;
    const up = ch.toUpperCase();
    if (ROOM_CODE_ALPHABET.includes(up)) out += up;
    if (out.length >= ROOM_CODE_LENGTH) break;
  }
  return out;
}

/** True only for exactly four valid uppercase room-code characters. */
export function isValidRoomCode(raw) {
  return typeof raw === 'string' && ROOM_CODE_RE.test(raw);
}

let roomCodeCounter = 0;
/** Pick one 4-character code from the 32-character alphabet. */
export function generateRoomCode(cryptoImpl = typeof globalThis !== 'undefined' ? globalThis.crypto : null) {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  if (cryptoImpl && typeof cryptoImpl.getRandomValues === 'function') {
    cryptoImpl.getRandomValues(bytes);
  } else {
    roomCodeCounter = (roomCodeCounter + 1) >>> 0;
    let state = (Date.now() ^ Math.imul(roomCodeCounter, 0x9e3779b1)) >>> 0;
    if (state === 0) state = 0x6d2b79f5;
    for (let i = 0; i < bytes.length; i++) {
      state ^= state << 13;
      state >>>= 0;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
      bytes[i] = state & 0xff;
    }
  }
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Server-owned power-up times for a duel starting at startAtMs.
 * Fixed 20, 42, 64, 86 s, then every 22 s for the 300 s match.
 */
export function duelPowerupTimes(startAtMs, matchMs = QUICK.MATCH_MS) {
  const start = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : 0;
  const cap = typeof matchMs === 'number' && Number.isFinite(matchMs) ? Math.max(0, matchMs) : QUICK.MATCH_MS;
  const offsets = [];
  for (const t of DUEL_SCHEDULE.firstTimesMs) if (t < cap) offsets.push(t);
  let next = DUEL_SCHEDULE.firstTimesMs[DUEL_SCHEDULE.firstTimesMs.length - 1] + DUEL_SCHEDULE.intervalMs;
  while (next < cap) {
    offsets.push(next);
    next += DUEL_SCHEDULE.intervalMs;
  }
  return offsets.map((offset) => start + offset);
}

/** Power-up entries with both server timestamp and match offset. */
export function duelPowerupSchedule(startAtMs, matchMs = QUICK.MATCH_MS) {
  const start = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : 0;
  const times = duelPowerupTimes(start, matchMs);
  return times.map((at, index) => {
    const kind = duelPowerForSlot(index);
    const def = DUEL_POWERUPS[kind];
    return {
      index,
      at,
      offsetMs: at - start,
      kind,
      color: def.color,
      durationMs: def.durationMs,
      cooldownMs: def.cooldownMs,
    };
  });
}
