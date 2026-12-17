/**
 * WAVE 5b tracking counters. Pure storage helpers plus one local finish record.
 *
 * Save keys (start at 0, only go up, written only at real events):
 *   nd.st.lvReplay   runs started from level select
 *   nd.st.shares     completed shares only
 *   nd.st.pracRuns   finished boss practice runs
 *   nd.st.pracBosses distinct bosses with 1+ finished practice runs
 *   nd.st.modRuns    Infinite runs started with 1+ modifiers on
 *
 * Distinct practice bosses need a small local finish record. It is internal
 * bookkeeping for nd.st.pracBosses only: nd.st.pracBossRecord holds the JSON
 * list of live boss ids that finished at least one practice run. Nothing here
 * pays SPARKS, stars or items, changes the save object, or touches the UI.
 */

export const WAVE5B_COUNTER_KEYS = Object.freeze({
  lvReplay: 'nd.st.lvReplay',
  shares: 'nd.st.shares',
  pracRuns: 'nd.st.pracRuns',
  pracBosses: 'nd.st.pracBosses',
  modRuns: 'nd.st.modRuns',
  /** Internal finish record for distinct practice bosses (not a counter). */
  pracBossRecord: 'nd.st.pracBossRecord',
} as const);

export interface Wave5bCounters {
  lvReplay: number;
  shares: number;
  pracRuns: number;
  pracBosses: number;
  modRuns: number;
}

const MAX_COUNTER = 1_000_000_000;

function toCounter(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_COUNTER, Math.trunc(n));
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

function readRaw(storage: Storage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function readCounter(storage: Storage | null, key: string): number {
  return toCounter(readRaw(storage, key));
}

function writeCounter(storage: Storage | null, key: string, value: number): void {
  if (!storage) return;
  try {
    storage.setItem(key, String(toCounter(value)));
  } catch {
    /* Storage blocked or full: counters keep the stored value. */
  }
}

/** Bump one counter by one. Missing keys read as 0, and a write never lowers a value. */
function bumpCounter(storage: Storage | null, key: string): number {
  const current = readCounter(storage, key);
  const next = toCounter(current + 1);
  if (next > current) writeCounter(storage, key, next);
  return next;
}

/** Read all five counters. Missing keys read as 0 and reading creates no key. */
export function readWave5bCounters(storage: Storage | null = storageOrNull()): Wave5bCounters {
  return {
    lvReplay: readCounter(storage, WAVE5B_COUNTER_KEYS.lvReplay),
    shares: readCounter(storage, WAVE5B_COUNTER_KEYS.shares),
    pracRuns: readCounter(storage, WAVE5B_COUNTER_KEYS.pracRuns),
    pracBosses: readCounter(storage, WAVE5B_COUNTER_KEYS.pracBosses),
    modRuns: readCounter(storage, WAVE5B_COUNTER_KEYS.modRuns),
  };
}

/** A valid live boss id is a positive whole number. Anything else is ignored. */
function validBossId(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const n = Math.trunc(value);
  if (n <= 0 || n !== value) return null;
  return n;
}

function readBossRecord(storage: Storage | null): number[] {
  const raw = readRaw(storage, WAVE5B_COUNTER_KEYS.pracBossRecord);
  if (raw === null || raw.trim() === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen: number[] = [];
    for (const item of parsed) {
      const id = validBossId(item);
      if (id !== null && !seen.includes(id)) seen.push(id);
    }
    return seen;
  } catch {
    return [];
  }
}

function writeBossRecord(storage: Storage | null, ids: readonly number[]): void {
  if (!storage) return;
  try {
    storage.setItem(WAVE5B_COUNTER_KEYS.pracBossRecord, JSON.stringify(ids));
  } catch {
    /* Storage blocked or full: the record stays at the stored value. */
  }
}

/** One run started from the level select Start handler (before gameplay). */
export function recordLevelSelectRun(storage: Storage | null = storageOrNull()): Wave5bCounters {
  bumpCounter(storage, WAVE5B_COUNTER_KEYS.lvReplay);
  return readWave5bCounters(storage);
}

/** One completed share. Opened, cancelled, failed and unsupported shares never call this. */
export function recordShareCompleted(storage: Storage | null = storageOrNull()): Wave5bCounters {
  bumpCounter(storage, WAVE5B_COUNTER_KEYS.shares);
  return readWave5bCounters(storage);
}

/** One Infinite run started with at least one modifier on. */
export function recordInfiniteModifierRun(storage: Storage | null = storageOrNull()): Wave5bCounters {
  bumpCounter(storage, WAVE5B_COUNTER_KEYS.modRuns);
  return readWave5bCounters(storage);
}

/**
 * One finished boss practice run (any result, once per run).
 * The boss id must come from the live boss table. The finish record gets the
 * id only when absent, then nd.st.pracBosses is set to the record count and
 * never lowered.
 */
export function recordPracticeFinish(
  bossId: number,
  storage: Storage | null = storageOrNull(),
): Wave5bCounters {
  const id = validBossId(bossId);
  if (id === null) return readWave5bCounters(storage);
  bumpCounter(storage, WAVE5B_COUNTER_KEYS.pracRuns);
  const record = readBossRecord(storage);
  if (!record.includes(id)) {
    record.push(id);
    writeBossRecord(storage, record);
  }
  const currentBosses = readCounter(storage, WAVE5B_COUNTER_KEYS.pracBosses);
  const nextBosses = Math.max(currentBosses, record.length);
  if (nextBosses > currentBosses) {
    writeCounter(storage, WAVE5B_COUNTER_KEYS.pracBosses, nextBosses);
  }
  return readWave5bCounters(storage);
}
