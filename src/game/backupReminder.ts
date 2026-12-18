/**
 * Pass F BACKUP REMINDER: local-only save backup reminder state.
 *
 * Keys (localStorage only, no migration, no network):
 *   nd.bk.need (0/1), nd.bk.last (ms), nd.bk.later (ms), nd.bk.got (ms),
 *   nd.bk.off (0/1), nd.bk.done (0/1), nd.bk.dayCount (0-3), nd.bk.dayLast (YYYY-MM-DD UTC+8)
 *
 * Missing keys read as 0 or ''. Old saves start at 0 and still trigger later.
 */

export const BACKUP_REMINDER_KEYS = Object.freeze({
  need: 'nd.bk.need',
  last: 'nd.bk.last',
  later: 'nd.bk.later',
  got: 'nd.bk.got',
  off: 'nd.bk.off',
  done: 'nd.bk.done',
  dayCount: 'nd.bk.dayCount',
  dayLast: 'nd.bk.dayLast',
});

export const BK_SHOW_GAP_MS = 7 * 24 * 60 * 60 * 1000;
export const BK_LATER_HIDE_MS = 7 * 24 * 60 * 60 * 1000;
export const BK_GOT_HIDE_MS = 14 * 24 * 60 * 60 * 1000;
export const BK_DAY_TARGET = 3;

export interface BackupReminderStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BackupReminderState {
  need: boolean;
  last: number;
  later: number;
  got: number;
  off: boolean;
  done: boolean;
  dayCount: number;
  dayLast: string;
}

export interface BackupReminderExport {
  need: number;
  last: number;
  later: number;
  got: number;
  off: number;
  done: number;
  dayCount: number;
  dayLast: string;
}

export type BackupReminderDismiss = 'got' | 'later' | 'never';

function defaultStorage(): BackupReminderStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getRaw(key: string, storage: BackupReminderStorage | null): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function setRaw(key: string, value: string, storage: BackupReminderStorage | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function flagValue(raw: unknown): number {
  if (raw === true || raw === 1 || raw === '1' || raw === 'true') return 1;
  return 0;
}

function msValue(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function dayCountValue(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(BK_DAY_TARGET, Math.floor(value)));
}

/** True for a real calendar date key YYYY-MM-DD (UTC+8 calendar date). */
export function isBackupDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function dayLastValue(raw: unknown): string {
  return isBackupDayKey(raw) ? raw : '';
}

function stateFromRaw(get: (key: string) => unknown): BackupReminderState {
  return {
    need: flagValue(get(BACKUP_REMINDER_KEYS.need)) === 1,
    last: msValue(get(BACKUP_REMINDER_KEYS.last)),
    later: msValue(get(BACKUP_REMINDER_KEYS.later)),
    got: msValue(get(BACKUP_REMINDER_KEYS.got)),
    off: flagValue(get(BACKUP_REMINDER_KEYS.off)) === 1,
    done: flagValue(get(BACKUP_REMINDER_KEYS.done)) === 1,
    dayCount: dayCountValue(get(BACKUP_REMINDER_KEYS.dayCount)),
    dayLast: dayLastValue(get(BACKUP_REMINDER_KEYS.dayLast)),
  };
}

/** Read all reminder keys. Missing or malformed keys read as 0 / false / ''. */
export function readBackupReminder(storage: BackupReminderStorage | null = defaultStorage()): BackupReminderState {
  return stateFromRaw((key) => getRaw(key, storage));
}

/**
 * True when the Home card may be shown now:
 * need=1, off=0, done=0, at least 7 days since the last show, and not hidden by Later (7 d) or Got it (14 d).
 */
export function canShowBackupReminder(state: BackupReminderState, now: number = Date.now()): boolean {
  if (!state.need || state.off || state.done) return false;
  const t = Number.isFinite(now) ? now : Date.now();
  if (state.last > 0 && t - state.last < BK_SHOW_GAP_MS) return false;
  if (state.later > 0 && t - state.later < BK_LATER_HIDE_MS) return false;
  if (state.got > 0 && t - state.got < BK_GOT_HIDE_MS) return false;
  return true;
}

/** Set nd.bk.need=1 (first crate open or third run day). */
export function markBackupReminderNeeded(storage: BackupReminderStorage | null = defaultStorage()): BackupReminderState {
  const state = readBackupReminder(storage);
  if (!state.need) setRaw(BACKUP_REMINDER_KEYS.need, '1', storage);
  return { ...state, need: true };
}

/** First crate open trigger. Any successful crate open marks the reminder as needed. */
export function recordBackupCrateOpened(storage: BackupReminderStorage | null = defaultStorage()): BackupReminderState {
  return markBackupReminderNeeded(storage);
}

/**
 * Count one UTC+8 date with at least one finished run. The count moves up once per date,
 * stops at 3, and sets nd.bk.need=1 on the third date.
 */
export function recordBackupFinishedRunDay(
  dayKey: string,
  storage: BackupReminderStorage | null = defaultStorage(),
): { state: BackupReminderState; changed: boolean; triggered: boolean } {
  const state = readBackupReminder(storage);
  if (!isBackupDayKey(dayKey) || state.dayLast === dayKey) {
    return { state, changed: false, triggered: false };
  }
  const dayCount = Math.min(BK_DAY_TARGET, state.dayCount + 1);
  const reached = dayCount >= BK_DAY_TARGET;
  setRaw(BACKUP_REMINDER_KEYS.dayCount, String(dayCount), storage);
  setRaw(BACKUP_REMINDER_KEYS.dayLast, dayKey, storage);
  const triggered = reached && !state.need;
  if (reached) setRaw(BACKUP_REMINDER_KEYS.need, '1', storage);
  return {
    state: { ...state, dayCount, dayLast: dayKey, need: state.need || reached },
    changed: true,
    triggered,
  };
}

/** Record the one show time (nd.bk.last) when the Home card appears. */
export function markBackupReminderShown(
  now: number = Date.now(),
  storage: BackupReminderStorage | null = defaultStorage(),
): BackupReminderState {
  const state = readBackupReminder(storage);
  const last = msValue(now);
  setRaw(BACKUP_REMINDER_KEYS.last, String(last), storage);
  return { ...state, last };
}

/** Press action: Got it hides 14 days, Later hides 7 days, Stop reminders sets nd.bk.off=1 forever. */
export function dismissBackupReminder(
  action: BackupReminderDismiss,
  now: number = Date.now(),
  storage: BackupReminderStorage | null = defaultStorage(),
): BackupReminderState {
  const state = readBackupReminder(storage);
  if (action === 'got') {
    const got = msValue(now);
    setRaw(BACKUP_REMINDER_KEYS.got, String(got), storage);
    return { ...state, got };
  }
  if (action === 'later') {
    const later = msValue(now);
    setRaw(BACKUP_REMINDER_KEYS.later, String(later), storage);
    return { ...state, later };
  }
  setRaw(BACKUP_REMINDER_KEYS.off, '1', storage);
  return { ...state, off: true };
}

/** Export code or Import code success: hide forever. */
export function markBackupReminderDone(
  storage: BackupReminderStorage | null = defaultStorage(),
): BackupReminderState {
  const state = readBackupReminder(storage);
  setRaw(BACKUP_REMINDER_KEYS.done, '1', storage);
  return { ...state, done: true };
}

function toExport(state: BackupReminderState): BackupReminderExport {
  return {
    need: state.need ? 1 : 0,
    last: state.last,
    later: state.later,
    got: state.got,
    off: state.off ? 1 : 0,
    done: state.done ? 1 : 0,
    dayCount: state.dayCount,
    dayLast: state.dayLast,
  };
}

/** Read the eight reminder keys for the backup code payload. Does not write storage. */
export function backupReminderExportData(
  storage: BackupReminderStorage | null = defaultStorage(),
): BackupReminderExport {
  return toExport(readBackupReminder(storage));
}

/** True when a decoded backup payload carries a reminder object (not null, array or primitive). */
export function isBackupReminderPayload(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

/** Sanitize a decoded backup payload's reminder object into safe stored values. */
export function sanitizeBackupReminderPayload(raw: unknown): BackupReminderExport {
  const rec = isBackupReminderPayload(raw) ? raw : {};
  return toExport(
    stateFromRaw((key) => {
      const short = key.slice('nd.bk.'.length);
      return rec[short];
    }),
  );
}

/** Write an imported reminder payload to the eight local keys. Returns false if storage fails. */
export function applyBackupReminderPayload(
  data: BackupReminderExport,
  storage: BackupReminderStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  const clean = toExport({
    need: data.need === 1,
    last: msValue(data.last),
    later: msValue(data.later),
    got: msValue(data.got),
    off: data.off === 1,
    done: data.done === 1,
    dayCount: dayCountValue(data.dayCount),
    dayLast: dayLastValue(data.dayLast),
  });
  const entries: Array<[string, string]> = [
    [BACKUP_REMINDER_KEYS.need, String(clean.need)],
    [BACKUP_REMINDER_KEYS.last, String(clean.last)],
    [BACKUP_REMINDER_KEYS.later, String(clean.later)],
    [BACKUP_REMINDER_KEYS.got, String(clean.got)],
    [BACKUP_REMINDER_KEYS.off, String(clean.off)],
    [BACKUP_REMINDER_KEYS.done, String(clean.done)],
    [BACKUP_REMINDER_KEYS.dayCount, String(clean.dayCount)],
    [BACKUP_REMINDER_KEYS.dayLast, clean.dayLast],
  ];
  let ok = true;
  for (const [key, value] of entries) {
    if (!setRaw(key, value, storage)) ok = false;
  }
  return ok;
}
