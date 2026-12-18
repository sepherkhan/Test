/**
 * Guarded reader for Wave 5b badge counters.
 *
 * The counter writers live on other branches and arrive at merge. This module
 * only reads localStorage: missing, malformed or negative values read as 0, and
 * reading never writes or creates a key.
 */

export const WAVE5B_LEAD_COUNTER_KEYS = Object.freeze({
  qDays: 'nd.st.qDays',
  qBest: 'nd.st.qBest',
  seasons: 'nd.st.seasons',
  seasonClaims: 'nd.st.seasonClaims',
  seasonBest: 'nd.st.seasonBest',
  lvReplay: 'nd.st.lvReplay',
  shares: 'nd.st.shares',
  pracRuns: 'nd.st.pracRuns',
  pracBosses: 'nd.st.pracBosses',
  modRuns: 'nd.st.modRuns',
} as const);

export interface Wave5bLeadCounters {
  qDays: number;
  qBest: number;
  seasons: number;
  seasonClaims: number;
  seasonBest: number;
  lvReplay: number;
  shares: number;
  pracRuns: number;
  pracBosses: number;
  modRuns: number;
}

const MAX_COUNTER = 1_000_000_000;
const PRACTICE_BOSS_RECORD_KEY = 'nd.st.pracBossRecord';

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

function toCounter(raw: string | null): number {
  if (raw === null || raw.trim() === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_COUNTER, Math.trunc(n));
}

/** Read one nd.st.* counter. Missing, malformed and negative values are 0. */
export function readWave5bBadgeCounter(key: string, storage: Storage | null = storageOrNull()): number {
  const raw = readRaw(storage, key);
  // Season claims moved to a per-season map. Old numeric values stay readable.
  if (key === 'nd.st.seasonClaims' && raw !== null && raw.trim().startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const total = Object.values(parsed as Record<string, unknown>).reduce<number>((sum, entry) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return sum;
          const claimed = (entry as Record<string, unknown>).claimed;
          return sum + (Array.isArray(claimed) ? new Set<unknown>(claimed).size : 0);
        }, 0);
        return Math.min(MAX_COUNTER, total);
      }
    } catch {
      /* Malformed map reads as 0. */
    }
    return 0;
  }
  const own = toCounter(raw);
  // Distinct practice bosses can also be counted from the internal finish record
  // when nd.st.pracBosses is missing. A present counter stays authoritative.
  if (key === 'nd.st.pracBosses' && (raw === null || raw.trim() === '')) {
    const recordRaw = readRaw(storage, PRACTICE_BOSS_RECORD_KEY);
    if (recordRaw !== null && recordRaw.trim() !== '') {
      try {
        const parsed: unknown = JSON.parse(recordRaw);
        if (Array.isArray(parsed)) {
          const seen = new Set<number>();
          for (const item of parsed) {
            if (typeof item !== 'number' || !Number.isFinite(item)) continue;
            const id = Math.trunc(item);
            if (id > 0 && id === item) seen.add(id);
          }
          return Math.min(MAX_COUNTER, seen.size);
        }
      } catch {
        /* Malformed finish record reads as 0. */
      }
    }
  }
  return own;
}

/** Read all Wave 5b counters without writing any key. */
export function readWave5bLeadCounters(storage: Storage | null = storageOrNull()): Wave5bLeadCounters {
  return {
    qDays: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.qDays, storage),
    qBest: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.qBest, storage),
    seasons: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.seasons, storage),
    seasonClaims: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.seasonClaims, storage),
    seasonBest: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.seasonBest, storage),
    lvReplay: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.lvReplay, storage),
    shares: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.shares, storage),
    pracRuns: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.pracRuns, storage),
    pracBosses: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.pracBosses, storage),
    modRuns: readWave5bBadgeCounter(WAVE5B_LEAD_COUNTER_KEYS.modRuns, storage),
  };
}
