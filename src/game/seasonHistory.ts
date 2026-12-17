/**
 * SEASON HISTORY counters. Pure rules plus three localStorage keys.
 *
 * Keys (written only at real season events):
 *   nd.st.seasons      completed past seasons where the player earned 1+ points
 *   nd.st.seasonClaims total season tiers claimed, all seasons
 *   nd.st.seasonBest   most tiers claimed in one season, max at rollover
 *
 * The season clock and save.season are unchanged. The UI only reads these
 * values. No timer, no message push, no currency or items are tied to them.
 */

import {
  SEASON_TIERS,
  sanitizeSeason,
  unclaimedReachedTiers,
  type SeasonState,
} from './season';

export const SEASON_HISTORY_KEYS = Object.freeze({
  seasons: 'nd.st.seasons',
  seasonClaims: 'nd.st.seasonClaims',
  seasonBest: 'nd.st.seasonBest',
} as const);

export interface SeasonHistory {
  seasons: number;
  seasonClaims: number;
  seasonBest: number;
}

const MAX_COUNTER = 1_000_000_000;

function toCounter(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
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

/** Missing keys read as 0; no key is created by reading. */
export function readSeasonHistory(storage: Storage | null = storageOrNull()): SeasonHistory {
  if (!storage) return { seasons: 0, seasonClaims: 0, seasonBest: 0 };
  const get = (key: string): string | null => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  return {
    seasons: toCounter(get(SEASON_HISTORY_KEYS.seasons)),
    seasonClaims: toCounter(get(SEASON_HISTORY_KEYS.seasonClaims)),
    seasonBest: toCounter(get(SEASON_HISTORY_KEYS.seasonBest)),
  };
}

function writeCounter(storage: Storage | null, key: string, value: number): void {
  if (!storage) return;
  try {
    storage.setItem(key, String(toCounter(value)));
  } catch {
    /* Storage blocked or full: counters stay at the stored value. */
  }
}

/** Pure: history after one real tier claim. */
export function claimSeasonHistory(current: SeasonHistory): SeasonHistory {
  return {
    seasons: toCounter(current.seasons),
    seasonClaims: toCounter(toCounter(current.seasonClaims) + 1),
    seasonBest: toCounter(current.seasonBest),
  };
}

/** Pure: history after one real rollover from the ended stored season. */
export function rolloverSeasonHistory(current: SeasonHistory, endedRaw: SeasonState): SeasonHistory {
  const ended = sanitizeSeason(endedRaw);
  const base: SeasonHistory = {
    seasons: toCounter(current.seasons),
    seasonClaims: toCounter(current.seasonClaims),
    seasonBest: toCounter(current.seasonBest),
  };
  if (ended.id <= 0) return base;

  const reachedPoints = SEASON_TIERS.filter((tier) => ended.points >= tier.points).map((tier) => tier.points);
  const claimedInEnded = new Set([...ended.claimed, ...reachedPoints]).size;
  const autoClaimed = unclaimedReachedTiers(ended.points, ended.claimed).length;
  const played = ended.points >= 1;

  return {
    seasons: toCounter(base.seasons + (played ? 1 : 0)),
    seasonClaims: toCounter(base.seasonClaims + autoClaimed),
    seasonBest: Math.max(base.seasonBest, claimedInEnded),
  };
}

/** Record one real rollover. Missing keys stay missing when nothing happened. */
export function recordSeasonRollover(
  ended: SeasonState,
  storage: Storage | null = storageOrNull(),
): SeasonHistory {
  const current = readSeasonHistory(storage);
  const next = rolloverSeasonHistory(current, ended);
  if (next.seasons !== current.seasons) writeCounter(storage, SEASON_HISTORY_KEYS.seasons, next.seasons);
  if (next.seasonClaims !== current.seasonClaims) {
    writeCounter(storage, SEASON_HISTORY_KEYS.seasonClaims, next.seasonClaims);
  }
  if (next.seasonBest !== current.seasonBest) writeCounter(storage, SEASON_HISTORY_KEYS.seasonBest, next.seasonBest);
  return next;
}

/** Record one real tier claim. */
export function recordSeasonClaim(storage: Storage | null = storageOrNull()): SeasonHistory {
  const current = readSeasonHistory(storage);
  const next = claimSeasonHistory(current);
  if (next.seasonClaims !== current.seasonClaims) {
    writeCounter(storage, SEASON_HISTORY_KEYS.seasonClaims, next.seasonClaims);
  }
  return next;
}
