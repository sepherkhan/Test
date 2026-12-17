/**
 * Boss Practice rules (read-only replay of a cleared boss fight).
 *
 * Practice shows time medals only. The boss list is reconciled to the Pass D
 * bosses (L15/30/45/60/75); caps and fight metadata still come from the live
 * campaign table. Best-time keys are optional live keys and are read only.
 *
 * Wave 5b hook: practice counters (nd.st.pracRuns / nd.st.pracBosses) are
 * intentionally NOT recorded yet. This wave stays completely read-only.
 */

import { LEVELS_TABLE, getLevel } from './levels';

export type PracticeMedalId = 'clear' | 'fast' | 'ace';

export interface PracticeMedal {
  id: PracticeMedalId;
  /** Threshold in whole milliseconds. */
  ms: number;
  /** True when this run reached the medal. */
  reached: boolean;
}

export interface MedalThresholds {
  capMs: number;
  clearMs: number;
  fastMs: number;
  aceMs: number;
}

export interface PracticeBossSpec {
  level: number;
  bossId: number;
  id: string;
  name: string;
}

/** Canonical Pass D boss list used by practice; labels come from the live level table. */
const PRACTICE_BOSS_ROWS = [
  { level: 15, bossId: 1, id: 'pulse-warden' },
  { level: 30, bossId: 2, id: 'twin-tide' },
  { level: 45, bossId: 3, id: 'lock-core' },
  { level: 60, bossId: 4, id: 'echo-core' },
  { level: 75, bossId: 5, id: 'bounce-core' },
] as const;

export const PRACTICE_BOSS_LIST: readonly PracticeBossSpec[] = Object.freeze(
  PRACTICE_BOSS_ROWS.map((boss) => ({
    ...boss,
    name: getLevel(boss.level).name,
  })),
);

const PRACTICE_BOSS_BY_LEVEL = new Map(PRACTICE_BOSS_LIST.map((boss) => [boss.level, boss]));

export interface BossPracticeEntry {
  /** Live campaign level ID (the boss fight itself). */
  level: number;
  /** Boss slot 1..N in the canon boss list. */
  bossId: number;
  name: string;
  /** Live fight cap in milliseconds. */
  capMs: number;
  /** Live boss gauntlet window in seconds. */
  window: number;
  /** Live calm seconds after the boss window. */
  calm: number;
}

/** Round down to the whole second in milliseconds. */
function floorSecondMs(ms: number): number {
  return Math.floor(ms / 1000) * 1000;
}

/** CLEAR = cap, FAST = 75% of cap, ACE = 55% of cap (floored to the second). */
export function medalThresholds(capMs: number): MedalThresholds {
  const cap = Math.max(0, Math.floor(Number.isFinite(capMs) ? capMs : 0));
  return {
    capMs: cap,
    clearMs: cap,
    fastMs: floorSecondMs(cap * 0.75),
    aceMs: floorSecondMs(cap * 0.55),
  };
}

/** Medals reached by one completed run time (ms). A timeout over cap earns none. */
export function medalsForTime(capMs: number, timeMs: number): PracticeMedal[] {
  const limits = medalThresholds(capMs);
  const time = Number.isFinite(timeMs) ? timeMs : Infinity;
  return [
    { id: 'clear', ms: limits.clearMs, reached: time <= limits.clearMs },
    { id: 'fast', ms: limits.fastMs, reached: time <= limits.fastMs },
    { id: 'ace', ms: limits.aceMs, reached: time <= limits.aceMs },
  ];
}

export function medalCount(medals: readonly PracticeMedal[]): number {
  return medals.reduce((count, medal) => count + (medal.reached ? 1 : 0), 0);
}

/** True when this level is one of the five Pass D boss levels. */
export function isPracticeBoss(def: { id: number } | null | undefined): boolean {
  return Boolean(def && PRACTICE_BOSS_BY_LEVEL.has(def.id));
}

/** Practice entries for all five bosses, using live campaign caps. */
export function bossPracticeEntries(): BossPracticeEntry[] {
  return PRACTICE_BOSS_LIST.map((boss) => {
    const def = LEVELS_TABLE[boss.level - 1] ?? getLevel(boss.level);
    return {
      level: boss.level,
      bossId: boss.bossId,
      name: def.name,
      capMs: Math.round(def.target * 1000),
      window: def.gauntlet?.window ?? 0,
      calm: def.gauntlet?.calm ?? 0,
    };
  });
}

/** Find one boss practice entry by campaign level ID. */
export function bossPracticeEntry(level: number): BossPracticeEntry | null {
  return bossPracticeEntries().find((entry) => entry.level === level) ?? null;
}

/** Candidate live best-time keys. Practice only reads them and never creates one. */
export function bossBestMsKeys(level: number): string[] {
  const entry = bossPracticeEntry(level);
  if (!entry) return [];
  const keys = [`boss${entry.bossId}BestMs`, `boss${entry.level}BestMs`];
  const bandBoss = Math.floor(entry.level / 15);
  if (bandBoss > 0 && !keys.includes(`boss${bandBoss}BestMs`)) keys.push(`boss${bandBoss}BestMs`);
  return keys;
}

/** Read the live boss best time in ms, or null when no live key exists. Never writes storage. */
export function readBossBestMs(level: number): number | null {
  if (!bossPracticeEntry(level)) return null;
  for (const key of bossBestMsKeys(level)) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null || raw.trim() === '') continue;
      const value = Number(raw);
      if (Number.isFinite(value) && value > 0) return Math.floor(value);
    } catch {
      return null;
    }
  }
  return null;
}

/** Format a millisecond time as seconds with three decimals for practice cards. */
export function formatPracticeSeconds(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return (safe / 1000).toFixed(3);
}
