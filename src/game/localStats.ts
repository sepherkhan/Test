/**
 * Pass F LOCAL RUN STATS: local-only numbers for this device, stored in
 * `nd.stats` outside the main save.
 *
 * Shape: { runs, bestScore, bestLevel, sparksEarned, dayCount, lastDay }.
 * The optional `sinceUpdate` flag is stored only when an older save had no
 * total-earned source, so the page can keep showing "Since this update".
 *
 * Writes happen only after the main save write succeeds. A missing or broken
 * key reads as zeros and is seeded on the first real write.
 */

import { isHubDateKey } from './daily';

export const LOCAL_STATS_KEY = 'nd.stats';
export const LOCAL_STATS_MAX = 1_000_000_000;
const MAX_BEST_LEVEL = 100;
const CAMPAIGN_KEY = 'neonDodge.campaign';
const CAMPAIGN_BACKUP_KEY = 'neonDodge.campaign.backup';

export interface LocalStats {
  runs: number;
  bestScore: number;
  bestLevel: number;
  sparksEarned: number;
  dayCount: number;
  lastDay: string;
  /** Present only when the counter started at 0 after this update. */
  sinceUpdate?: boolean;
}

export interface LocalStatsDisplay extends LocalStats {
  sinceUpdate: boolean;
}

export interface LocalStatsSeed {
  bestScore: number;
  bestLevel: number;
  sparksEarned: number;
  canSumSparks: boolean;
}

export interface LocalStatsWriteInput {
  finishedRun?: boolean;
  /** UTC+8 calendar date for a finished run. */
  day?: string;
  /** Change to the save's total-earned source in this write. */
  statsSparksDelta?: number;
  /** Earned SPARKS that the save's lifetime counter does not include (badges, milestones). */
  extraSparks?: number;
  /** Refresh best score even without a run or SPARKS grant (for example a revived run). */
  touchBest?: boolean;
  seed: LocalStatsSeed;
}

export interface LocalStatsWriteResult {
  ok: boolean;
  stats: LocalStats;
}

function clampCount(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.max(0, Math.min(LOCAL_STATS_MAX, n));
}

function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.max(0, Math.min(MAX_BEST_LEVEL, n));
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function safeGet(key: string): string | null {
  try {
    return safeStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function emptyLocalStats(): LocalStats {
  return { runs: 0, bestScore: 0, bestLevel: 0, sparksEarned: 0, dayCount: 0, lastDay: '' };
}

/** Validate anything read from storage. Missing or bad fields become 0 / ''. */
export function sanitizeLocalStats(raw: unknown): LocalStats {
  const base = emptyLocalStats();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const out: LocalStats = {
    runs: clampCount(r.runs),
    bestScore: clampCount(r.bestScore),
    bestLevel: clampLevel(r.bestLevel),
    sparksEarned: clampCount(r.sparksEarned),
    dayCount: clampCount(r.dayCount),
    lastDay: isHubDateKey(r.lastDay) ? r.lastDay : '',
  };
  if (r.sinceUpdate === true) out.sinceUpdate = true;
  return out;
}

function parseStored(raw: string | null): LocalStats | null {
  if (raw === null || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return sanitizeLocalStats(parsed);
  } catch {
    return null;
  }
}

/** Read `nd.stats` as stored, or zeros when it is missing or broken. */
export function readLocalStats(): LocalStats {
  return parseStored(safeGet(LOCAL_STATS_KEY)) ?? emptyLocalStats();
}

/**
 * True when a raw save has a real numeric `stats.sparksEarned` total. A raw
 * save that is absent counts as a fresh device (it can sum from zero).
 */
export function rawSaveHasSparksTotal(raw: string | null): boolean {
  if (raw === null || raw === '') return true;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const stats = (parsed as Record<string, unknown>).stats;
    if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return false;
    const value = (stats as Record<string, unknown>).sparksEarned;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
  } catch {
    return false;
  }
}

function highestClearedLevelInRaw(raw: string | null): number {
  if (raw === null || raw === '') return 0;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 0;
    const levels = (parsed as Record<string, unknown>).levels;
    if (!levels || typeof levels !== 'object' || Array.isArray(levels)) return 0;
    let best = 0;
    for (const [key, value] of Object.entries(levels as Record<string, unknown>)) {
      const level = Number(key);
      if (!Number.isInteger(level) || level < 1 || level > MAX_BEST_LEVEL) continue;
      if (!value || typeof value !== 'object') continue;
      if ((value as Record<string, unknown>).cleared === true && level > best) best = level;
    }
    return best;
  } catch {
    return 0;
  }
}

/** Seed for best level from the existing campaign save (main, then backup). */
export function readStoredCampaignBestLevel(): number {
  const main = highestClearedLevelInRaw(safeGet(CAMPAIGN_KEY));
  if (main > 0) return main;
  return highestClearedLevelInRaw(safeGet(CAMPAIGN_BACKUP_KEY));
}

function seedDefaults(seed: LocalStatsSeed): LocalStats {
  const out: LocalStats = {
    runs: 0,
    bestScore: clampCount(seed.bestScore),
    bestLevel: clampLevel(seed.bestLevel),
    sparksEarned: seed.canSumSparks ? clampCount(seed.sparksEarned) : 0,
    dayCount: 0,
    lastDay: '',
  };
  if (!seed.canSumSparks) out.sinceUpdate = true;
  return out;
}

/** Values for the Stats page: stored `nd.stats`, or seeded preview when it is missing. */
export function readLocalStatsDisplay(seed: LocalStatsSeed): LocalStatsDisplay {
  const stored = parseStored(safeGet(LOCAL_STATS_KEY));
  const base = stored ?? seedDefaults(seed);
  return {
    runs: base.runs,
    bestScore: base.bestScore,
    bestLevel: base.bestLevel,
    sparksEarned: base.sparksEarned,
    dayCount: base.dayCount,
    lastDay: base.lastDay,
    sinceUpdate: stored ? stored.sinceUpdate === true : seed.canSumSparks !== true,
  };
}

/**
 * Update `nd.stats` for one successful save write. Seeding happens only when
 * the key is missing; later writes add to the stored counters.
 */
export function applyLocalStatsWrite(input: LocalStatsWriteInput): LocalStatsWriteResult {
  const stored = parseStored(safeGet(LOCAL_STATS_KEY));
  const statsDelta = clampCount(input.statsSparksDelta);
  const extra = clampCount(input.extraSparks);
  const finished = input.finishedRun === true;
  const touch = input.touchBest === true;

  if (!stored && !finished && statsDelta === 0 && extra === 0 && !touch) {
    return { ok: true, stats: emptyLocalStats() };
  }
  if (stored && !finished && statsDelta === 0 && extra === 0 && !touch) {
    return { ok: true, stats: stored };
  }

  let next: LocalStats;
  if (stored) {
    next = { ...stored };
    next.sparksEarned = clampCount(next.sparksEarned + statsDelta + extra);
  } else {
    next = seedDefaults(input.seed);
    next.sparksEarned = input.seed.canSumSparks
      ? clampCount(next.sparksEarned + extra)
      : clampCount(statsDelta + extra);
  }

  if (finished) {
    next.runs = clampCount(next.runs + 1);
    if (isHubDateKey(input.day) && next.lastDay !== input.day) {
      next.dayCount = clampCount(next.dayCount + 1);
      next.lastDay = input.day;
    }
  }

  next.bestScore = Math.max(next.bestScore, clampCount(input.seed.bestScore));
  next.bestLevel = Math.max(next.bestLevel, clampLevel(input.seed.bestLevel));

  const out: LocalStats = {
    runs: next.runs,
    bestScore: next.bestScore,
    bestLevel: next.bestLevel,
    sparksEarned: next.sparksEarned,
    dayCount: next.dayCount,
    lastDay: next.lastDay,
  };
  if (next.sinceUpdate === true) out.sinceUpdate = true;

  const storage = safeStorage();
  if (!storage) return { ok: false, stats: stored ?? emptyLocalStats() };
  try {
    storage.setItem(LOCAL_STATS_KEY, JSON.stringify(out));
    return { ok: true, stats: out };
  } catch {
    return { ok: false, stats: stored ?? emptyLocalStats() };
  }
}
