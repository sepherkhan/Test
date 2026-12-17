/**
 * BADGES WALL: about 20 calm profile badges in four groups.
 *
 * Pure data + rules, no DOM and no storage access:
 *   - `BADGES` is the single list of badge ids, names (English + simplified Chinese),
 *     plain rules (English + simplified Chinese), icon shape and two icon colors.
 *   - A badge is earned once and kept forever in `save.badges` as `{ id, at, date }`.
 *   - `backfillBadges` runs once on old saves (`save.badgeMigration < 1`): it awards only
 *     the badges the existing save already proves and never touches SPARKS.
 *   - Countable badges expose a `{ value, target }` progress for the wall and the popup.
 *   - Badges pay no SPARKS and have no timers, no spending requirements and no gameplay effect.
 *   - Crate and secret rules read the live crate catalogues, so new crates are picked up
 *     without touching this file.
 */

import { getLevel, LEVELS_TABLE, MAX_LEVEL } from './levels';
import { CRATE_LOOT_CATALOGUES, isSkinId, STARTER_SKIN_ID } from './skins';
import type { CampaignState } from './campaignSave';
import type { SaveState } from './save';
import { readWave5bBadgeCounter } from './wave5bLeadCounters';
import { t } from './strings';

export type BadgeGroupId = 'progress' | 'collection' | 'play' | 'online';

export type BadgeId =
  | 'first_run'
  | 'level_10'
  | 'level_20'
  | 'level_30'
  | 'level_40'
  | 'level_50'
  | 'level_60'
  | 'boss_clears'
  | 'first_skin'
  | 'crate_complete'
  | 'first_secret'
  | 'three_secrets'
  | 'all_crates'
  | 'streak_3'
  | 'streak_7'
  | 'streak_30'
  | 'runs_10'
  | 'runs_100'
  | 'first_online'
  | 'wins_10'
  | 'sparks_10k'
  | 'w5_col1'
  | 'w5_col110'
  | 'w5_colcrate'
  | 'w5_dup1'
  | 'w5_dup50'
  | 'w5_wk1'
  | 'w5_wk8'
  | 'w5_s1'
  | 'w5_s6'
  | 'w5_c1'
  | 'w5_c10'
  | 'w5_c50'
  | 'w5_g1'
  | 'w5_lv70'
  | 'w5_q1'
  | 'w5_q7'
  | 'w5_q30'
  | 'w5_p1'
  | 'w5_p5'
  | 'w5_sh1'
  | 'w5_sh10'
  | 'w5_lv10'
  | 'w5_inf1'
  | 'w5_inf10'
  | 'w5_s2';

export type BadgeShape =
  | 'flag'
  | 'step'
  | 'crown'
  | 'orb'
  | 'box'
  | 'gem'
  | 'sparkle'
  | 'flame'
  | 'bolt'
  | 'duel'
  | 'trophy'
  | 'star';

export interface BadgeGroup {
  id: BadgeGroupId;
  label: string;
  labelZh: string;
}

export interface BadgeDef {
  id: BadgeId;
  group: BadgeGroupId;
  name: string;
  nameZh: string;
  /** Plain rule shown on the wall and in the popup, also when the badge is locked. */
  rule: string;
  ruleZh: string;
  shape: BadgeShape;
  /** Two colors for the code-drawn icon: [shape, background]. */
  colors: readonly [string, string];
  /** SPARKS paid once on an explicit claim tap (wave 5a). */
  reward?: number;
  /** Wave 5a reward tier. */
  tier?: 'bronze' | 'silver' | 'gold';
  /** Wave 5a badges never auto-pay and never backfill; the player claims them. */
  claimTap?: boolean;
}

export const BADGE_GROUPS: readonly BadgeGroup[] = [
  { id: 'progress', label: 'PROGRESS', labelZh: '进度' },
  { id: 'collection', label: 'COLLECTION', labelZh: '收藏' },
  { id: 'play', label: 'PLAY', labelZh: '游玩' },
  { id: 'online', label: 'ONLINE & SPARKS', labelZh: '对战与 SPARKS' },
];

function wave5Badge(
  id: BadgeId,
  group: BadgeGroupId,
  shape: BadgeShape,
  color: string,
  bg: string,
  reward: number,
  tier: 'bronze' | 'silver' | 'gold',
): BadgeDef {
  return {
    id,
    group,
    name: t(`badge.${id}.name`),
    nameZh: t(`badge.${id}.name`, 'zh'),
    rule: t(`badge.${id}.rule`),
    ruleZh: t(`badge.${id}.rule`, 'zh'),
    shape,
    colors: [color, bg],
    reward,
    tier,
    claimTap: true,
  };
}

export const BADGES: readonly BadgeDef[] = [
  // Progress: 8
  {
    id: 'first_run',
    group: 'progress',
    name: 'First Run',
    nameZh: '初次启程',
    rule: 'Finish your first run.',
    ruleZh: '完成第一次游戏。',
    shape: 'flag',
    colors: ['#67e8f9', '#0e7490'],
  },
  {
    id: 'level_10',
    group: 'progress',
    name: 'Level 10',
    nameZh: '第十关',
    rule: 'Clear Level 10.',
    ruleZh: '通关第 10 关。',
    shape: 'step',
    colors: ['#7dd3fc', '#0369a1'],
  },
  {
    id: 'level_20',
    group: 'progress',
    name: 'Level 20',
    nameZh: '第二十关',
    rule: 'Clear Level 20.',
    ruleZh: '通关第 20 关。',
    shape: 'step',
    colors: ['#5eead4', '#0f766e'],
  },
  {
    id: 'level_30',
    group: 'progress',
    name: 'Level 30',
    nameZh: '第三十关',
    rule: 'Clear Level 30.',
    ruleZh: '通关第 30 关。',
    shape: 'step',
    colors: ['#86efac', '#15803d'],
  },
  {
    id: 'level_40',
    group: 'progress',
    name: 'Level 40',
    nameZh: '第四十关',
    rule: 'Clear Level 40.',
    ruleZh: '通关第 40 关。',
    shape: 'step',
    colors: ['#fde68a', '#b45309'],
  },
  {
    id: 'level_50',
    group: 'progress',
    name: 'Level 50',
    nameZh: '第五十关',
    rule: 'Clear Level 50.',
    ruleZh: '通关第 50 关。',
    shape: 'step',
    colors: ['#fdba74', '#c2410c'],
  },
  {
    id: 'level_60',
    group: 'progress',
    name: 'Level 60',
    nameZh: '第六十关',
    rule: 'Clear Level 60.',
    ruleZh: '通关第 60 关。',
    shape: 'step',
    colors: ['#fda4af', '#be123c'],
  },
  {
    id: 'boss_clears',
    group: 'progress',
    name: 'Boss Breaker',
    nameZh: '击败首领',
    rule: 'Clear every boss level.',
    ruleZh: '通关全部首领关卡。',
    shape: 'crown',
    colors: ['#fcd34d', '#92400e'],
  },

  // Collection: 5
  {
    id: 'first_skin',
    group: 'collection',
    name: 'New Look',
    nameZh: '第一套新皮肤',
    rule: 'Own a skin beyond the starter.',
    ruleZh: '拥有初始皮肤以外的一款皮肤。',
    shape: 'orb',
    colors: ['#c4b5fd', '#5b21b6'],
  },
  {
    id: 'crate_complete',
    group: 'collection',
    name: 'Full Crate',
    nameZh: '集齐一箱',
    rule: 'Own every skin in one crate.',
    ruleZh: '集齐任意一个箱子的全部皮肤。',
    shape: 'box',
    colors: ['#93c5fd', '#1d4ed8'],
  },
  {
    id: 'first_secret',
    group: 'collection',
    name: 'Secret Found',
    nameZh: '发现隐藏款',
    rule: 'Own a secret skin.',
    ruleZh: '拥有一款隐藏款皮肤。',
    shape: 'gem',
    colors: ['#f9a8d4', '#be185d'],
  },
  {
    id: 'three_secrets',
    group: 'collection',
    name: 'Secret Trio',
    nameZh: '三款隐藏',
    rule: 'Own 3 secret skins.',
    ruleZh: '拥有 3 款隐藏款皮肤。',
    shape: 'gem',
    colors: ['#f0abfc', '#86198f'],
  },
  {
    id: 'all_crates',
    group: 'collection',
    name: 'Crate Master',
    nameZh: '集齐全部箱子',
    rule: 'Own every skin in all crates.',
    ruleZh: '集齐所有箱子的全部皮肤。',
    shape: 'sparkle',
    colors: ['#fef08a', '#a16207'],
  },

  // Play: 5
  {
    id: 'streak_3',
    group: 'play',
    name: '3-Day Streak',
    nameZh: '连续 3 天',
    rule: 'Play on 3 days in a row.',
    ruleZh: '连续 3 天游玩。',
    shape: 'flame',
    colors: ['#fdba74', '#b45309'],
  },
  {
    id: 'streak_7',
    group: 'play',
    name: '7-Day Streak',
    nameZh: '连续 7 天',
    rule: 'Play on 7 days in a row.',
    ruleZh: '连续 7 天游玩。',
    shape: 'flame',
    colors: ['#fcd34d', '#c2410c'],
  },
  {
    id: 'streak_30',
    group: 'play',
    name: '30-Day Streak',
    nameZh: '连续 30 天',
    rule: 'Play on 30 days in a row.',
    ruleZh: '连续 30 天游玩。',
    shape: 'flame',
    colors: ['#fda4af', '#9f1239'],
  },
  {
    id: 'runs_10',
    group: 'play',
    name: '10 Runs',
    nameZh: '10 次游戏',
    rule: 'Finish 10 runs.',
    ruleZh: '完成 10 次游戏。',
    shape: 'bolt',
    colors: ['#67e8f9', '#155e75'],
  },
  {
    id: 'runs_100',
    group: 'play',
    name: '100 Runs',
    nameZh: '100 次游戏',
    rule: 'Finish 100 runs.',
    ruleZh: '完成 100 次游戏。',
    shape: 'bolt',
    colors: ['#c4b5fd', '#6d28d9'],
  },

  // Online & SPARKS: 3
  {
    id: 'first_online',
    group: 'online',
    name: 'First 1v1',
    nameZh: '首场对战',
    rule: 'Finish your first 1v1 match.',
    ruleZh: '完成第一场 1v1 对战。',
    shape: 'duel',
    colors: ['#7dd3fc', '#1e40af'],
  },
  {
    id: 'wins_10',
    group: 'online',
    name: '10 Wins',
    nameZh: '10 场胜利',
    rule: 'Win 10 1v1 matches.',
    ruleZh: '赢得 10 场 1v1 对战。',
    shape: 'trophy',
    colors: ['#fde68a', '#b45309'],
  },
  {
    id: 'sparks_10k',
    group: 'online',
    name: 'Spark Earner',
    nameZh: '一万 SPARKS',
    rule: 'Earn 10,000 SPARKS in total.',
    ruleZh: '累计获得 10,000 SPARKS。',
    shape: 'star',
    colors: ['#fde047', '#a16207'],
  },

  // Wave 5a: 14 claim-tap badges, 740 SPARKS.
  wave5Badge('w5_col1', 'collection', 'orb', '#c4b5fd', '#5b21b6', 30, 'bronze'),
  wave5Badge('w5_col110', 'collection', 'gem', '#f0abfc', '#86198f', 80, 'gold'),
  wave5Badge('w5_colcrate', 'collection', 'box', '#93c5fd', '#1d4ed8', 50, 'silver'),
  wave5Badge('w5_dup1', 'collection', 'sparkle', '#fde68a', '#92400e', 20, 'bronze'),
  wave5Badge('w5_dup50', 'collection', 'star', '#fcd34d', '#b45309', 80, 'gold'),
  wave5Badge('w5_wk1', 'online', 'flag', '#7dd3fc', '#1e40af', 30, 'bronze'),
  wave5Badge('w5_wk8', 'online', 'trophy', '#fde68a', '#b45309', 80, 'gold'),
  wave5Badge('w5_s1', 'progress', 'step', '#86efac', '#15803d', 30, 'bronze'),
  wave5Badge('w5_s6', 'progress', 'crown', '#fcd34d', '#92400e', 100, 'gold'),
  wave5Badge('w5_c1', 'play', 'orb', '#67e8f9', '#0e7490', 30, 'bronze'),
  wave5Badge('w5_c10', 'play', 'flame', '#67e8f9', '#155e75', 60, 'silver'),
  wave5Badge('w5_c50', 'play', 'star', '#c4b5fd', '#6d28d9', 90, 'gold'),
  wave5Badge('w5_g1', 'progress', 'flag', '#5eead4', '#0f766e', 30, 'bronze'),
  wave5Badge('w5_lv70', 'progress', 'step', '#fda4af', '#be123c', 30, 'bronze'),

  // Wave 5b: 11 claim-tap badges, 660 SPARKS.
  wave5Badge('w5_q1', 'progress', 'flag', '#5eead4', '#0f766e', 30, 'bronze'),
  wave5Badge('w5_q7', 'progress', 'step', '#7dd3fc', '#0369a1', 60, 'silver'),
  wave5Badge('w5_q30', 'progress', 'crown', '#fcd34d', '#92400e', 120, 'gold'),
  wave5Badge('w5_p1', 'play', 'orb', '#67e8f9', '#0e7490', 30, 'bronze'),
  wave5Badge('w5_p5', 'play', 'crown', '#f0abfc', '#86198f', 100, 'gold'),
  wave5Badge('w5_sh1', 'online', 'sparkle', '#93c5fd', '#1d4ed8', 30, 'bronze'),
  wave5Badge('w5_sh10', 'online', 'star', '#fde68a', '#b45309', 60, 'silver'),
  wave5Badge('w5_lv10', 'progress', 'flag', '#86efac', '#15803d', 60, 'silver'),
  wave5Badge('w5_inf1', 'play', 'bolt', '#7dd3fc', '#1e40af', 30, 'bronze'),
  wave5Badge('w5_inf10', 'play', 'star', '#c4b5fd', '#6d28d9', 80, 'gold'),
  wave5Badge('w5_s2', 'progress', 'gem', '#fda4af', '#be123c', 60, 'silver'),
];

/** Wave 5a badge ids in exact brief order. */
export const WAVE5A_BADGE_IDS: readonly BadgeId[] = [
  'w5_col1',
  'w5_col110',
  'w5_colcrate',
  'w5_dup1',
  'w5_dup50',
  'w5_wk1',
  'w5_wk8',
  'w5_s1',
  'w5_s6',
  'w5_c1',
  'w5_c10',
  'w5_c50',
  'w5_g1',
  'w5_lv70',
];
/** Wave 5b badge ids in exact brief order. */
export const WAVE5B_BADGE_IDS: readonly BadgeId[] = [
  'w5_q1',
  'w5_q7',
  'w5_q30',
  'w5_p1',
  'w5_p5',
  'w5_sh1',
  'w5_sh10',
  'w5_lv10',
  'w5_inf1',
  'w5_inf10',
  'w5_s2',
];

/** All wave 5 claim-tap badge ids: 5a then 5b in brief order. */
export const WAVE5_BADGE_IDS: readonly BadgeId[] = [...WAVE5A_BADGE_IDS, ...WAVE5B_BADGE_IDS];
export const WAVE5_BADGE_COUNT = WAVE5_BADGE_IDS.length;

export const WAVE5A_REWARD_TOTAL = 740;
export const WAVE5A_TIER_TOTALS = Object.freeze({ bronze: 200, silver: 110, gold: 430 });
export const WAVE5B_REWARD_TOTAL = 660;
export const WAVE5B_TIER_TOTALS = Object.freeze({ bronze: 120, silver: 240, gold: 300 });
export const WAVE5_REWARD_TOTAL = WAVE5A_REWARD_TOTAL + WAVE5B_REWARD_TOTAL;
export const BADGE_REWARD_TOTAL = BADGES.reduce((sum, badge) => sum + (badge.reward ?? 0), 0);

export function isWave5BadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5_BADGE_IDS as readonly string[]).includes(id);
}
export function isWave5ABadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5A_BADGE_IDS as readonly string[]).includes(id);
}
export function isWave5BBadgeId(id: unknown): boolean {
  return typeof id === 'string' && (WAVE5B_BADGE_IDS as readonly string[]).includes(id);
}

export const WAVE5A_COUNTERS: Readonly<Record<string, { counter: string; threshold: number }>> = Object.freeze({
  w5_col1: { counter: 'ownedSkins', threshold: 1 },
  w5_col110: { counter: 'ownedSkins', threshold: 110 },
  w5_colcrate: { counter: 'fullCrates', threshold: 1 },
  w5_dup1: { counter: 'dupes', threshold: 1 },
  w5_dup50: { counter: 'dupes', threshold: 50 },
  w5_wk1: { counter: 'weeklyPosts', threshold: 1 },
  w5_wk8: { counter: 'weeklyPosts', threshold: 8 },
  w5_s1: { counter: 'seasonClaims', threshold: 1 },
  w5_s6: { counter: 'seasonClaims', threshold: 6 },
  w5_c1: { counter: 'calmRuns', threshold: 1 },
  w5_c10: { counter: 'calmRuns', threshold: 10 },
  w5_c50: { counter: 'calmRuns', threshold: 50 },
  w5_g1: { counter: 'guideDone', threshold: 1 },
  w5_lv70: { counter: 'levelSelectReach', threshold: 70 },
});

export const WAVE5B_COUNTERS: Readonly<Record<string, { counter: string; threshold: number }>> = Object.freeze({
  w5_q1: { counter: 'nd.st.qDays', threshold: 1 },
  w5_q7: { counter: 'nd.st.qBest', threshold: 7 },
  w5_q30: { counter: 'nd.st.qBest', threshold: 30 },
  w5_p1: { counter: 'nd.st.pracRuns', threshold: 1 },
  w5_p5: { counter: 'nd.st.pracBosses', threshold: 5 },
  w5_sh1: { counter: 'nd.st.shares', threshold: 1 },
  w5_sh10: { counter: 'nd.st.shares', threshold: 10 },
  w5_lv10: { counter: 'nd.st.lvReplay', threshold: 10 },
  w5_inf1: { counter: 'nd.st.modRuns', threshold: 1 },
  w5_inf10: { counter: 'nd.st.modRuns', threshold: 10 },
  w5_s2: { counter: 'nd.st.seasons', threshold: 2 },
});

export const BADGE_IDS: readonly BadgeId[] = BADGES.map((badge) => badge.id);

const BADGE_INDEX: ReadonlyMap<string, BadgeDef> = new Map(BADGES.map((badge) => [badge.id, badge]));
const BADGE_ORDER: ReadonlyMap<string, number> = new Map(BADGES.map((badge, index) => [badge.id, index]));

export function isBadgeId(value: unknown): value is BadgeId {
  return typeof value === 'string' && BADGE_INDEX.has(value);
}

export function getBadge(id: string): BadgeDef | undefined {
  return BADGE_INDEX.get(id);
}

/** Earned badge record kept in the save: id, unlock time (ms) and local date. */
export interface BadgeRecord {
  id: BadgeId;
  at: number;
  date: string;
}

/** Lifetime counters used by badge rules. All are monotonic (merged with max). */
export interface SaveStats {
  /** Finished runs of any mode (Infinite, Campaign, Duel, Quick Match). */
  runs: number;
  /** Current run of consecutive play days. */
  streak: number;
  /** Longest run of consecutive play days ever reached. */
  bestStreak: number;
  /** Local YYYY-MM-DD of the latest play day, or '' when none. */
  lastPlayDate: string;
  /** Finished 1v1 matches (Quick Match and Duel challenge runs). */
  matches: number;
  /** Won 1v1 matches. */
  wins: number;
  /** Lifetime SPARKS earned from play (not counting starting balance or crate refunds). */
  sparksEarned: number;
  /** Wave 5a: finished runs in Calm Play. */
  calmRuns: number;
  /** Wave 5a: scores posted to the weekly board. */
  weeklyPosts: number;
  /** Wave 5a: season reward claims. */
  seasonClaims: number;
  /** Wave 5a: first-run guide completed once (0 or 1). */
  guideDone: number;
  /** Wave 5a: highest level reached in the level select. */
  levelSelectReach: number;
}

export function emptyStats(): SaveStats {
  return {
    runs: 0,
    streak: 0,
    bestStreak: 0,
    lastPlayDate: '',
    matches: 0,
    wins: 0,
    sparksEarned: 0,
    calmRuns: 0,
    weeklyPosts: 0,
    seasonClaims: 0,
    guideDone: 0,
    levelSelectReach: 0,
  };
}

/** Append-only paid entries: a key exists only after that badge paid once. */
export type AchPaidMap = Record<string, true>;

/** Wave 5a paid guard: empty on a fresh save; each claim adds one true entry. */
export function emptyAchPaid(): AchPaidMap {
  return {};
}

export function sanitizeAchPaid(raw: unknown): AchPaidMap {
  const out: AchPaidMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const id of WAVE5_BADGE_IDS) if (r[id] === true) out[id] = true;
  return out;
}

export function mergeAchPaid(a: AchPaidMap | undefined, b: AchPaidMap | undefined): AchPaidMap {
  const out: AchPaidMap = {};
  for (const id of WAVE5_BADGE_IDS) if (a?.[id] === true || b?.[id] === true) out[id] = true;
  return out;
}

export function sameAchPaid(a: AchPaidMap | undefined, b: AchPaidMap | undefined): boolean {
  const ak = WAVE5_BADGE_IDS.filter((id) => a?.[id] === true);
  const bk = WAVE5_BADGE_IDS.filter((id) => b?.[id] === true);
  return ak.length === bk.length && ak.every((id) => b?.[id] === true);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNTER = 1_000_000_000;
const MAX_STAMP = 8_640_000_000_000_000;

function isDateText(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

/** Local date key of a day before the given YYYY-MM-DD date. Returns '' for bad input. */
export function previousDateKey(date: string): string {
  if (!isDateText(date)) return '';
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (!Number.isFinite(dt.getTime())) return '';
  dt.setDate(dt.getDate() - 1);
  const month = `${dt.getMonth() + 1}`.padStart(2, '0');
  const day = `${dt.getDate()}`.padStart(2, '0');
  return `${dt.getFullYear()}-${month}-${day}`;
}

function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_COUNTER, Math.trunc(n)));
}

function toStamp(value: unknown): number {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_STAMP, Math.trunc(n));
}

function dateFromStamp(at: number): string {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const month = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function sortBadges(list: readonly BadgeRecord[]): BadgeRecord[] {
  return list.slice().sort((a, b) => (BADGE_ORDER.get(a.id) ?? 0) - (BADGE_ORDER.get(b.id) ?? 0));
}

/** Validate a stored badge list: known ids only, one record per id, earliest unlock kept. */
export function sanitizeBadges(raw: unknown): BadgeRecord[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<BadgeId, BadgeRecord>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    if (!isBadgeId(r.id)) continue;
    const at = toStamp(r.at);
    const date = isDateText(r.date) ? r.date : at > 0 ? dateFromStamp(at) : '';
    if (at <= 0 && date === '') continue;
    const next: BadgeRecord = { id: r.id, at, date };
    const prev = byId.get(r.id);
    if (!prev || next.at < prev.at || (prev.at === 0 && next.at > 0)) byId.set(r.id, next);
  }
  return sortBadges(Array.from(byId.values()));
}

/** Validate stored lifetime counters. Missing fields become 0. */
export function sanitizeStats(raw: unknown): SaveStats {
  const base = emptyStats();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const matches = toCount(r.matches);
  return {
    runs: toCount(r.runs),
    streak: toCount(r.streak),
    bestStreak: Math.max(toCount(r.bestStreak), toCount(r.streak)),
    lastPlayDate: isDateText(r.lastPlayDate) ? r.lastPlayDate : '',
    matches,
    wins: Math.min(matches, toCount(r.wins)),
    sparksEarned: toCount(r.sparksEarned),
    calmRuns: toCount(r.calmRuns),
    weeklyPosts: toCount(r.weeklyPosts),
    seasonClaims: toCount(r.seasonClaims),
    guideDone: Math.min(1, toCount(r.guideDone)),
    levelSelectReach: toCount(r.levelSelectReach),
  };
}

/** Union of two badge lists; an unlock is kept forever and the earliest unlock wins. */
export function mergeBadgeLists(a: readonly BadgeRecord[], b: readonly BadgeRecord[]): BadgeRecord[] {
  const byId = new Map<BadgeId, BadgeRecord>();
  for (const item of [...a, ...b]) {
    const prev = byId.get(item.id);
    if (!prev || item.at < prev.at) byId.set(item.id, { ...item });
  }
  return sortBadges(Array.from(byId.values()));
}

/** Merge lifetime counters across tabs: max for monotonic counters, newest play day for the streak. */
export function mergeStats(a: SaveStats, b: SaveStats): SaveStats {
  const streakSrc =
    b.lastPlayDate > a.lastPlayDate || (b.lastPlayDate === a.lastPlayDate && b.streak > a.streak) ? b : a;
  const matches = Math.max(a.matches, b.matches);
  return {
    runs: Math.max(a.runs, b.runs),
    streak: streakSrc.streak,
    bestStreak: Math.max(a.bestStreak, b.bestStreak),
    lastPlayDate: streakSrc.lastPlayDate,
    matches,
    wins: Math.min(matches, Math.max(a.wins, b.wins)),
    sparksEarned: Math.max(a.sparksEarned, b.sparksEarned),
    calmRuns: Math.max(a.calmRuns ?? 0, b.calmRuns ?? 0),
    weeklyPosts: Math.max(a.weeklyPosts ?? 0, b.weeklyPosts ?? 0),
    seasonClaims: Math.max(a.seasonClaims ?? 0, b.seasonClaims ?? 0),
    guideDone: Math.max(a.guideDone ?? 0, b.guideDone ?? 0),
    levelSelectReach: Math.max(a.levelSelectReach ?? 0, b.levelSelectReach ?? 0),
  };
}

export function sameBadges(a: readonly BadgeRecord[], b: readonly BadgeRecord[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].at !== b[i].at || a[i].date !== b[i].date) return false;
  }
  return true;
}

export function sameStats(a: SaveStats, b: SaveStats): boolean {
  return (
    a.runs === b.runs &&
    a.streak === b.streak &&
    a.bestStreak === b.bestStreak &&
    a.lastPlayDate === b.lastPlayDate &&
    a.matches === b.matches &&
    a.wins === b.wins &&
    a.sparksEarned === b.sparksEarned &&
    (a.calmRuns ?? 0) === (b.calmRuns ?? 0) &&
    (a.weeklyPosts ?? 0) === (b.weeklyPosts ?? 0) &&
    (a.seasonClaims ?? 0) === (b.seasonClaims ?? 0) &&
    (a.guideDone ?? 0) === (b.guideDone ?? 0) &&
    (a.levelSelectReach ?? 0) === (b.levelSelectReach ?? 0)
  );
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export interface BadgeProgress {
  value: number;
  target: number;
}

/** Levels whose gauntlet names a boss (currently L40, L50 and L60). Read from the level table. */
export function bossLevelIds(): number[] {
  const out: number[] = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const def = LEVELS_TABLE[level - 1] ?? getLevel(level);
    if (def?.gauntlet?.boss) out.push(level);
  }
  return out;
}

interface CrateInfo {
  id: string;
  total: number;
  owned: number;
}

function crateInfo(owned: ReadonlySet<string>): CrateInfo[] {
  const out: CrateInfo[] = [];
  for (const [id, entries] of Object.entries(CRATE_LOOT_CATALOGUES)) {
    if (!entries || entries.length === 0) continue;
    let have = 0;
    for (const entry of entries) if (owned.has(entry.id)) have++;
    out.push({ id, total: entries.length, owned: have });
  }
  return out;
}

function secretInfo(owned: ReadonlySet<string>): { total: number; owned: number } {
  let total = 0;
  let have = 0;
  for (const entries of Object.values(CRATE_LOOT_CATALOGUES)) {
    for (const entry of entries) {
      if (entry.tier !== 'secret') continue;
      total++;
      if (owned.has(entry.id)) have++;
    }
  }
  return { total, owned: have };
}

function levelCleared(campaign: CampaignState | null, level: number): boolean {
  return campaign?.levels[String(level)]?.cleared === true;
}

/** Owned skins: a fresh save that only has the starter shows 0. */
function ownedSkinCount(save: SaveState): number {
  const seen = new Set<string>();
  for (const id of save.owned) if (isSkinId(id)) seen.add(id);
  if (seen.size === 0) return 0;
  if (seen.size === 1 && seen.has(STARTER_SKIN_ID)) return 0;
  return seen.size;
}

function fullCrateCount(owned: ReadonlySet<string>): number {
  return crateInfo(owned).filter((c) => c.total > 0 && c.owned >= c.total).length;
}

function clearedLevelReach(campaign: CampaignState | null): number {
  if (!campaign) return 0;
  let best = 0;
  for (const [key, prog] of Object.entries(campaign.levels)) {
    if (!prog?.cleared) continue;
    const level = Number(key);
    if (Number.isFinite(level) && level > best) best = level;
  }
  return best > 0 ? best + 1 : 0;
}

/** Live wave 5a counter value (never stored for collection counters). */
export function badgeCounterValue(id: BadgeId, save: SaveState, campaign: CampaignState | null): number {
  const owned = new Set(save.owned);
  const stats = save.stats;
  switch (id) {
    case 'w5_col1':
    case 'w5_col110':
      return ownedSkinCount(save);
    case 'w5_colcrate':
      return fullCrateCount(owned);
    case 'w5_dup1':
    case 'w5_dup50':
      return Math.max(0, Math.trunc(save.dupCount ?? 0));
    case 'w5_wk1':
    case 'w5_wk8':
      return Math.max(0, Math.trunc(stats.weeklyPosts ?? 0));
    case 'w5_s1':
    case 'w5_s6':
      return Math.max(0, Math.trunc(stats.seasonClaims ?? 0));
    case 'w5_c1':
    case 'w5_c10':
    case 'w5_c50':
      return Math.max(0, Math.trunc(stats.calmRuns ?? 0));
    case 'w5_g1':
      return Math.max(0, Math.trunc(stats.guideDone ?? 0));
    case 'w5_lv70':
      return Math.max(Math.trunc(stats.levelSelectReach ?? 0), clearedLevelReach(campaign));
    case 'w5_q1':
      return readWave5bBadgeCounter('nd.st.qDays');
    case 'w5_q7':
    case 'w5_q30':
      return readWave5bBadgeCounter('nd.st.qBest');
    case 'w5_p1':
      return readWave5bBadgeCounter('nd.st.pracRuns');
    case 'w5_p5':
      return readWave5bBadgeCounter('nd.st.pracBosses');
    case 'w5_sh1':
    case 'w5_sh10':
      return readWave5bBadgeCounter('nd.st.shares');
    case 'w5_lv10':
      return readWave5bBadgeCounter('nd.st.lvReplay');
    case 'w5_inf1':
    case 'w5_inf10':
      return readWave5bBadgeCounter('nd.st.modRuns');
    case 'w5_s2':
      return readWave5bBadgeCounter('nd.st.seasons');
    default:
      return 0;
  }
}

/**
 * Progress for countable badges. Returns null for simple yes/no badges.
 * Countable badges show a bar and "value / target" on the wall and in the popup.
 */
export function badgeProgress(id: BadgeId, save: SaveState, campaign: CampaignState | null): BadgeProgress | null {
  const stats = save.stats;
  const owned = new Set(save.owned);
  switch (id) {
    case 'boss_clears': {
      const bosses = bossLevelIds();
      return { value: bosses.filter((level) => levelCleared(campaign, level)).length, target: Math.max(1, bosses.length) };
    }
    case 'crate_complete': {
      const crates = crateInfo(owned);
      if (crates.length === 0) return null;
      // Best crate: highest owned count, then the smallest crate to finish.
      let best = crates[0];
      for (const c of crates) {
        if (c.owned > best.owned || (c.owned === best.owned && c.total - c.owned < best.total - best.owned)) best = c;
      }
      return { value: Math.min(best.owned, best.total), target: best.total };
    }
    case 'three_secrets': {
      const secrets = secretInfo(owned);
      return { value: Math.min(secrets.owned, 3), target: 3 };
    }
    case 'all_crates': {
      const crates = crateInfo(owned);
      if (crates.length === 0) return null;
      return {
        value: crates.reduce((sum, c) => sum + Math.min(c.owned, c.total), 0),
        target: crates.reduce((sum, c) => sum + c.total, 0),
      };
    }
    case 'streak_3':
      return { value: Math.min(stats.bestStreak, 3), target: 3 };
    case 'streak_7':
      return { value: Math.min(stats.bestStreak, 7), target: 7 };
    case 'streak_30':
      return { value: Math.min(stats.bestStreak, 30), target: 30 };
    case 'runs_10':
      return { value: Math.min(stats.runs, 10), target: 10 };
    case 'runs_100':
      return { value: Math.min(stats.runs, 100), target: 100 };
    case 'wins_10':
      return { value: Math.min(stats.wins, 10), target: 10 };
    case 'sparks_10k':
      return { value: Math.min(stats.sparksEarned, 10_000), target: 10_000 };
    case 'w5_col1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_col110':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 110), target: 110 };
    case 'w5_colcrate':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_dup1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_dup50':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 50), target: 50 };
    case 'w5_wk1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_wk8':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 8), target: 8 };
    case 'w5_s1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_s6':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 6), target: 6 };
    case 'w5_c1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_c10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_c50':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 50), target: 50 };
    case 'w5_g1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_lv70':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 70), target: 70 };
    case 'w5_q1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_q7':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 7), target: 7 };
    case 'w5_q30':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 30), target: 30 };
    case 'w5_p1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_p5':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 5), target: 5 };
    case 'w5_sh1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_sh10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_lv10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_inf1':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 1), target: 1 };
    case 'w5_inf10':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 10), target: 10 };
    case 'w5_s2':
      return { value: Math.min(badgeCounterValue(id, save, campaign), 2), target: 2 };
    default:
      return null;
  }
}

/** True when the badge rule is met right now by the save (and campaign, for level rules). */
export function badgeRuleMet(id: BadgeId, save: SaveState, campaign: CampaignState | null): boolean {
  const owned = new Set(save.owned);
  switch (id) {
    case 'first_run':
      return save.stats.runs >= 1;
    case 'level_10':
      return levelCleared(campaign, 10);
    case 'level_20':
      return levelCleared(campaign, 20);
    case 'level_30':
      return levelCleared(campaign, 30);
    case 'level_40':
      return levelCleared(campaign, 40);
    case 'level_50':
      return levelCleared(campaign, 50);
    case 'level_60':
      return levelCleared(campaign, 60);
    case 'boss_clears': {
      const bosses = bossLevelIds();
      return bosses.length > 0 && bosses.every((level) => levelCleared(campaign, level));
    }
    case 'first_skin':
      return save.owned.some((skinId) => skinId !== STARTER_SKIN_ID);
    case 'crate_complete':
      return crateInfo(owned).some((c) => c.total > 0 && c.owned >= c.total);
    case 'first_secret':
      return secretInfo(owned).owned >= 1;
    case 'three_secrets':
      return secretInfo(owned).owned >= 3;
    case 'all_crates': {
      const crates = crateInfo(owned);
      return crates.length > 0 && crates.every((c) => c.owned >= c.total);
    }
    case 'streak_3':
      return save.stats.bestStreak >= 3;
    case 'streak_7':
      return save.stats.bestStreak >= 7;
    case 'streak_30':
      return save.stats.bestStreak >= 30;
    case 'runs_10':
      return save.stats.runs >= 10;
    case 'runs_100':
      return save.stats.runs >= 100;
    case 'first_online':
      return save.stats.matches >= 1;
    case 'wins_10':
      return save.stats.wins >= 10;
    case 'sparks_10k':
      return save.stats.sparksEarned >= 10_000;
    case 'w5_col1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_col110':
      return badgeCounterValue(id, save, campaign) >= 110;
    case 'w5_colcrate':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_dup1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_dup50':
      return badgeCounterValue(id, save, campaign) >= 50;
    case 'w5_wk1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_wk8':
      return badgeCounterValue(id, save, campaign) >= 8;
    case 'w5_s1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_s6':
      return badgeCounterValue(id, save, campaign) >= 6;
    case 'w5_c1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_c10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_c50':
      return badgeCounterValue(id, save, campaign) >= 50;
    case 'w5_g1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_lv70':
      return badgeCounterValue(id, save, campaign) >= 70;
    case 'w5_q1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_q7':
      return badgeCounterValue(id, save, campaign) >= 7;
    case 'w5_q30':
      return badgeCounterValue(id, save, campaign) >= 30;
    case 'w5_p1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_p5':
      return badgeCounterValue(id, save, campaign) >= 5;
    case 'w5_sh1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_sh10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_lv10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_inf1':
      return badgeCounterValue(id, save, campaign) >= 1;
    case 'w5_inf10':
      return badgeCounterValue(id, save, campaign) >= 10;
    case 'w5_s2':
      return badgeCounterValue(id, save, campaign) >= 2;
    default:
      return false;
  }
}

/** Ids of all badges whose rule is met right now, earned or not. */
export function earnedBadgeIds(save: SaveState, campaign: CampaignState | null): BadgeId[] {
  return BADGES.filter((def) => !def.claimTap && badgeRuleMet(def.id, save, campaign)).map((def) => def.id);
}

/**
 * Add every badge whose rule is met and that is not in the save yet.
 * Mutates `save.badges` and returns the newly added ids.
 */
export function newlyEarnedBadges(save: SaveState, campaign: CampaignState | null, today: string, now: number): BadgeId[] {
  const have = new Set<string>(save.badges.map((b) => b.id));
  const added: BadgeId[] = [];
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  const safeDate = isDateText(today) ? today : dateFromStamp(safeNow);
  for (const def of BADGES) {
    if (def.claimTap) continue;
    if (have.has(def.id)) continue;
    if (!badgeRuleMet(def.id, save, campaign)) continue;
    save.badges.push({ id: def.id, at: safeNow, date: safeDate });
    have.add(def.id);
    added.push(def.id);
  }
  if (added.length > 0) save.badges = sortBadges(save.badges);
  return added;
}

// ---------------------------------------------------------------------------
// Migration / backfill
// ---------------------------------------------------------------------------

function campaignHasRun(campaign: CampaignState | null): boolean {
  if (!campaign) return false;
  if (campaign.daily.length > 0) return true;
  if (Object.keys(campaign.achievements).length > 0) return true;
  for (const prog of Object.values(campaign.levels)) {
    if (prog.cleared || prog.stars > 0 || prog.best > 0) return true;
  }
  return false;
}

/** Longest and trailing runs of consecutive dates in a sorted list of YYYY-MM-DD keys. */
function streakInfo(dates: readonly string[]): { longest: number; trailing: number; last: string } {
  let longest = 0;
  let current = 0;
  let prev = '';
  for (const date of dates) {
    if (prev && previousDateKey(date) === prev) current += 1;
    else current = 1;
    longest = Math.max(longest, current);
    prev = date;
  }
  return { longest, trailing: current, last: prev };
}

/**
 * One-time migration for saves made before the badges wall existed.
 * Awards only what the save already proves:
 *   - first run: best score, any daily date, or any campaign progress/achievement/reward;
 *   - levels and bosses: campaign levels marked cleared;
 *   - collection badges: owned skins against the live crate catalogues;
 *   - day streaks: consecutive dates in the stored daily lists (the save keeps 14 days,
 *     so a 30-day streak cannot be proven and is never granted here);
 *   - runs, 1v1 matches/wins and lifetime SPARKS: not stored before, so only the proven
 *     first run is counted and the rest starts from zero.
 * Never touches SPARKS, SPARKS timestamps, owned skins or any other save value.
 * Sets `badgeMigration = 1` so it runs once only. Returns the newly awarded ids.
 */
export function backfillBadges(save: SaveState, campaign: CampaignState | null, today: string, now: number): BadgeId[] {
  if (save.badgeMigration >= 1) return [];
  const provenRun = save.best > 0 || save.daily.length > 0 || campaignHasRun(campaign);
  if (provenRun && save.stats.runs < 1) save.stats.runs = 1;

  const datesSet = new Set<string>();
  for (const d of save.daily) if (isDateText(d)) datesSet.add(d);
  if (campaign) for (const d of campaign.daily) if (isDateText(d)) datesSet.add(d);
  const info = streakInfo(Array.from(datesSet).sort());
  if (info.longest > save.stats.bestStreak) save.stats.bestStreak = info.longest;
  if (info.last && info.last > save.stats.lastPlayDate) {
    save.stats.lastPlayDate = info.last;
    save.stats.streak = info.trailing;
  }

  save.badgeMigration = 1;
  return newlyEarnedBadges(save, campaign, today, now);
}
