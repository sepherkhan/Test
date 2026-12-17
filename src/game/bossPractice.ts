/**
 * Boss Practice rules (read-only replay of a cleared boss fight).
 *
 * Practice shows time medals only. It reads the live boss list and fight caps
 * from the campaign table, and reads an optional live best-time key without
 * ever writing to storage.
 */

import { LEVELS_TABLE, MAX_LEVEL, getLevel, type LevelDef } from './levels';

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

export interface BossPracticeEntry {
  /** Live campaign level ID (the boss fight itself). */
  level: number;
  /** Boss slot 1..N in the live boss table. */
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

/** True when this level is a live boss fight (gauntlet names a boss). */
export function isPracticeBoss(def: LevelDef | null | undefined): boolean {
  return Boolean(def?.gauntlet?.boss);
}

/** Live boss practice entries, read from the campaign level table. L75 stays absent until live. */
export function bossPracticeEntries(): BossPracticeEntry[] {
  const out: BossPracticeEntry[] = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const def = LEVELS_TABLE[level - 1] ?? getLevel(level);
    if (!isPracticeBoss(def)) continue;
    out.push({
      level: def.id,
      bossId: out.length + 1,
      name: def.gauntlet?.boss ?? def.name,
      capMs: Math.round(def.target * 1000),
      window: def.gauntlet?.window ?? 0,
      calm: def.gauntlet?.calm ?? 0,
    });
  }
  return out;
}

/** Find one live boss practice entry by campaign level ID. */
export function bossPracticeEntry(level: number): BossPracticeEntry | null {
  return bossPracticeEntries().find((entry) => entry.level === level) ?? null;
}

/** Candidate live best-time keys. Practice only reads them and never creates one. */
export function bossBestMsKeys(level: number): string[] {
  const entry = bossPracticeEntry(level);
  if (!entry) return [];
  const keys = [`boss${entry.bossId}BestMs`, `boss${entry.level}BestMs`];
  // Spec table maps boss groups by 15-level bands (L15/30/45/60/75 -> boss 1..5).
  const bandBoss = Math.floor(entry.level / 15);
  if (bandBoss > 0) keys.push(`boss${bandBoss}BestMs`);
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
