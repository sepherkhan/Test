/**
 * Boss Chain Practice rules (client-only, no rewards).
 *
 * The chain pool is the fixed canon order L15 PULSE WARDEN, L30 TWIN TIDE,
 * L45 LOCK CORE, L60 ECHO CORE, L75 BOUNCE CORE, filtered to the bosses the
 * player has cleared on the live campaign save. Names and caps come from the
 * live boss practice table.
 *
 * A finished chain writes only the existing Wave 5b counters:
 *   nd.st.pracRuns   +1 per chain
 *   nd.st.pracBosses +1 per boss defeated in the chain
 * It never writes nd.st.pracBossRecord, saveVersion or any other key.
 */

import { bossPracticeEntries } from './bossPractice';
import { WAVE5B_COUNTER_KEYS } from './wave5bCounters';
import type { CampaignState } from './campaignSave';

/** Fixed time on the between-boss countdown card. */
export const CHAIN_COUNTDOWN_MS = 3000;

/** Fixed canon order for the boss chain. */
export const CHAIN_BOSS_ORDER = Object.freeze([15, 30, 45, 60, 75] as const);

export interface ChainBoss {
  level: number;
  bossId: number;
  name: string;
  capMs: number;
}

export interface ChainCounters {
  pracRuns: number;
  pracBosses: number;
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

function readCounter(storage: Storage | null, key: string): number {
  if (!storage) return 0;
  try {
    return toCounter(storage.getItem(key));
  } catch {
    return 0;
  }
}

function writeCounter(storage: Storage | null, key: string, value: number): void {
  if (!storage) return;
  try {
    storage.setItem(key, String(toCounter(value)));
  } catch {
    /* Storage blocked or full: counters keep the stored value. */
  }
}

/** Full canon roster in fixed chain order, using live boss names and caps. */
export function bossChainRoster(): ChainBoss[] {
  const entries = bossPracticeEntries();
  const roster: ChainBoss[] = [];
  for (const level of CHAIN_BOSS_ORDER) {
    const entry = entries.find((candidate) => candidate.level === level);
    if (!entry) continue;
    roster.push({
      level: entry.level,
      bossId: entry.bossId,
      name: entry.name,
      capMs: entry.capMs,
    });
  }
  return roster;
}

/** Chain pool from live cleared campaign levels, in fixed order. */
export function bossChainPool(campaign: CampaignState | null | undefined): ChainBoss[] {
  if (!campaign || !campaign.levels) return [];
  return bossChainRoster().filter((boss) => campaign.levels[String(boss.level)]?.cleared === true);
}

/** Chain pool from an explicit set of cleared live level IDs. */
export function bossChainPoolFromCleared(cleared: ReadonlySet<number>): ChainBoss[] {
  return bossChainRoster().filter((boss) => cleared.has(boss.level));
}

/** Number of cleared live bosses that can form a chain. */
export function chainEntryCount(campaign: CampaignState | null | undefined): number {
  return bossChainPool(campaign).length;
}

/**
 * One finished chain: +1 pracRuns, and +pracBosses per defeated boss in the chain.
 * Writes only these two existing counters and never lowers a stored value.
 */
export function recordChainCounters(
  bossesDefeated: number,
  storage: Storage | null = storageOrNull(),
): ChainCounters {
  const defeated = Math.max(0, Math.min(5, Math.trunc(Number.isFinite(bossesDefeated) ? bossesDefeated : 0)));
  const runsKey = WAVE5B_COUNTER_KEYS.pracRuns;
  const bossesKey = WAVE5B_COUNTER_KEYS.pracBosses;
  const currentRuns = readCounter(storage, runsKey);
  const nextRuns = Math.min(MAX_COUNTER, currentRuns + 1);
  if (nextRuns > currentRuns) writeCounter(storage, runsKey, nextRuns);

  const currentBosses = readCounter(storage, bossesKey);
  let nextBosses = currentBosses;
  if (defeated > 0) {
    nextBosses = Math.min(MAX_COUNTER, currentBosses + defeated);
    if (nextBosses > currentBosses) writeCounter(storage, bossesKey, nextBosses);
  }
  return { pracRuns: nextRuns, pracBosses: nextBosses };
}
