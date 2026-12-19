/**
 * PASS L item 2: HONEST COME-BACK REMINDER (Version A, in-app only).
 *
 * Local-only switch and state:
 *   nd.set.remind      "true" | "false" (missing / malformed = false)
 *   nd.set.remindSeen  local YYYY-MM-DD when the note was last shown or handled
 *
 * It reads the real Daily Challenge day key nd.dcday (YYYY-MM-DD|triesUsed)
 * without writing it or changing any Daily Challenge logic. No push, service
 * worker, permission prompt, email or network call is used here.
 *
 * Daily Challenge resets at local calendar midnight (see dailyChallenge.ts).
 */

export const DAILY_REMINDER_KEY = 'nd.set.remind';
export const DAILY_REMINDER_SEEN_KEY = 'nd.set.remindSeen';

/** Keys this feature may read. nd.dcday is never written by this module. */
export const DAILY_REMINDER_READ_KEYS = Object.freeze({
  dailyChallengeDay: 'nd.dcday',
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function safeGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Storage blocked: the switch still works for this screen only.
  }
  return false;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function isRealDateKey(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const probe = new Date(y, m - 1, d);
  return probe.getFullYear() === y && probe.getMonth() === m - 1 && probe.getDate() === d;
}

/** Local calendar date key (same day rule as the Daily Challenge). */
export function reminderLocalDateKey(now: number = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Read nd.set.remind. Missing or malformed means off (default false). */
export function readDailyReminder(): boolean {
  const raw = safeGet(DAILY_REMINDER_KEY);
  if (raw === null) return false;
  const value = raw.trim().toLowerCase();
  return value === 'true' || value === '1' || value === 'on';
}

/** Write only nd.set.remind as a boolean string. Returns the applied value. */
export function writeDailyReminder(on: boolean): boolean {
  const value = Boolean(on);
  safeSet(DAILY_REMINDER_KEY, value ? 'true' : 'false');
  return value;
}

/** Last local date key on which the note was shown or handled. */
export function readDailyReminderSeen(): string {
  const raw = (safeGet(DAILY_REMINDER_SEEN_KEY) ?? '').trim();
  return isRealDateKey(raw) ? raw : '';
}

/** Persist the once-per-day note day key (own key only). */
export function markDailyReminderSeen(todayKey: string = reminderLocalDateKey()): boolean {
  const key = isRealDateKey(todayKey) ? todayKey : reminderLocalDateKey();
  return safeSet(DAILY_REMINDER_SEEN_KEY, key);
}

/** Parse the date part of nd.dcday (`YYYY-MM-DD|triesUsed`). Invalid means ''. */
export function parseDailyChallengeDayKey(raw: string | null): string {
  if (!raw) return '';
  const day = raw.split('|')[0]?.trim() ?? '';
  return isRealDateKey(day) ? day : '';
}

/** Read the real Daily Challenge day key from nd.dcday without writing it. */
export function readDailyChallengeDayKey(): string {
  return parseDailyChallengeDayKey(safeGet(DAILY_REMINDER_READ_KEYS.dailyChallengeDay));
}

/**
 * A new Daily Challenge is ready when the stored day is older than today or
 * missing. A future day (clock turned back) is not treated as ready.
 */
export function isDailyChallengeReady(todayKey: string): boolean {
  if (!isRealDateKey(todayKey)) return false;
  const stored = readDailyChallengeDayKey();
  if (stored === '') return true;
  return stored < todayKey;
}

/** Switch on, a new challenge ready, and the note not already shown today. */
export function isDailyReminderDue(todayKey: string): boolean {
  if (!isRealDateKey(todayKey)) return false;
  if (!readDailyReminder()) return false;
  if (readDailyReminderSeen() === todayKey) return false;
  return isDailyChallengeReady(todayKey);
}

/** Next local midnight, matching the real Daily Challenge reset rule. */
export function nextDailyChallengeReset(now: number = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Real next reset time as 24-hour local HH:MM (e.g. "00:00"). */
export function formatNextDailyChallengeTime(now: number = Date.now()): string {
  const d = new Date(nextDailyChallengeReset(now));
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
