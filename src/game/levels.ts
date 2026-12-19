/**
 * NEON DODGE campaign: 100 typed levels, difficulty formulas, gauntlet scripts,
 * unlock tiers and the campaign copy.
 */

export type PatternCode = 'SG' | 'PR' | 'WG' | 'FS' | 'CO' | 'ST' | 'DG' | 'DR' | 'DS' | 'CC';
export type MechanicCode = 'MG' | 'BN' | 'LS' | 'SP' | 'GT' | 'CG' | 'HM' | 'FN' | 'MF' | 'SZ';
export type LevelCode = PatternCode | MechanicCode;

export interface LevelIntro {
  /** Short banner, for example "NEW: LASER SWEEP". */
  title: string;
  /** One short line that explains the mechanic. */
  line: string;
}

export interface GauntletDef {
  /** Gauntlet window length in seconds. */
  window: number;
  /** Calm seconds after the gauntlet window (no random spawns). */
  calm: number;
  /** Hazard speed used by scripted hazards inside the gauntlet. */
  speed: number;
  /** Engine-level time when the gauntlet starts: target - window - calm. */
  start: (target: number) => number;
  entries: readonly GauntletSpawn[];
  /** Last entry time plus the guaranteed clear margin (debug/verification). */
  lastSpawn: number;
  /** Latest time the field is empty (window ends). */
  clearBy: number;
  /** Boss name for the live boss gauntlets (L15 PULSE WARDEN, L30 TWIN TIDE); omitted for other gauntlets. */
  boss?: string;
}

export type GauntletSpawn =
  | { t: number; wave: 1 | 2 | 3; code: 'MG'; gap: number; centre: number; lateral?: number; range?: number }
  | { t: number; wave: 1 | 2 | 3; code: 'PR'; centre: number }
  | { t: number; wave: 1 | 2 | 3; code: 'LS'; side: 'left' | 'right'; warn: number; sweep: number }
  | { t: number; wave: 1 | 2 | 3; code: 'SG'; x: number }
  | { t: number; wave: 1 | 2 | 3; code: 'BN'; x: number }
  | { t: number; wave: 1 | 2 | 3; code: 'SP'; centre: number }
  | { t: number; wave: 1 | 2 | 3; code: 'WG'; gap: number; centre: number }
  | {
      t: number;
      wave: 1 | 2 | 3;
      code: 'CG';
      fixedGap: number;
      fixedCentre: number;
      closeGap: number;
      closeCentre: number;
    }
  | { t: number; wave: 1 | 2 | 3; code: 'FS'; lane: number; count: number; spacing: number }
  | { t: number; wave: 1 | 2 | 3; code: 'DG'; gaps: ReadonlyArray<{ centre: number; gap: number }> }
  | {
      t: number;
      wave: 1 | 2 | 3;
      code: 'MF';
      gaps: ReadonlyArray<{ centre: number; gap: number }>;
      preview: number;
      flip: number;
    }
  | { t: number; wave: 1 | 2 | 3; code: 'SZ'; x: number; width: number; duration: number; warn?: number }
  | { t: number; wave: 1 | 2 | 3; code: 'HM'; speedScale: number; maxLateral: number; lockY: number };

export interface HazardMix {
  /** Spawn counts per cycle: SOLO, PAIR and LASER. */
  solo: number;
  pair: number;
  laser: number;
  /** Cycle length in spawns. */
  per: number;
}

export interface HazardMixShare {
  solo: number;
  pair: number;
  laser: number;
}

/** Lane rule used by the late three-lane gate engine (levels 61-100). */
export type LatePatternRule =
  | 'step'
  | 'stair'
  | 'outer'
  | 'pair-shift'
  | 'pair-hold'
  | 'pair-alt'
  | 'center-hold';

/** Data for one levels 71-100 gate pattern. */
export interface LatePatternData {
  /** Engine rule for solo lane order and pair side. */
  rule: LatePatternRule;
  /** Ordered SOLO (S), PAIR (P), LASER (L) cycle. */
  cycle: readonly ('S' | 'P' | 'L')[];
  /** Fair gap floor in px between lane blocks. Never below FAIR_GAP_FLOOR_PX. */
  fairGap: number;
}

/** Reserved boss slot. A ready slot has its boss script; a reserved slot plays as a normal gate. */
export interface BossSlot {
  index: number;
  id: string;
  name: string;
  ready: boolean;
}

export interface LevelDef {
  id: number;
  name: string;
  /** Simplified Chinese level name (levels 71-100). */
  nameZh?: string;
  /** Target seconds T(L) = 30 + L. */
  target: number;
  /** Hazard speed v(L), units per second. */
  speed: number;
  /** Spawn interval s(L), seconds. */
  interval: number;
  /** Score multiplier m(L) = 1 + 0.05(L-1). */
  multiplier: number;
  /** Difficulty D(L) = 1.045^(L-1). */
  difficulty: number;
  /** Silver (2 star) and Gold (3 star) score targets. */
  silver: number;
  gold: number;
  /** Allowed patterns and mechanics from the design table. */
  allowed: readonly LevelCode[];
  patterns: readonly PatternCode[];
  mechanics: readonly MechanicCode[];
  /** Exact twist text from the design table. */
  twist: string;
  /** New mechanic intro for the intro card, or null when nothing new appears. */
  intro: LevelIntro | null;
  /** Solo window for a new mechanic (seconds), or null. */
  solo: { code: MechanicCode; duration: number } | null;
  gauntlet: GauntletDef | null;
  /** One short fail-card tip. */
  tip: string;
  /** MG gap width for this level (280 / 260 / 240 / 230). */
  mgGap: number;
  /** Full-width static wall gap width. */
  wallGap: number;
  /** True for the first level (1.5 s grace and the 1.4 s opening). */
  opening: boolean;
  /** Late-level pattern name (levels 61-100). */
  pattern?: string;
  /** Pattern data for levels 71-100 (cycle, rule and fair gap). */
  patternData?: LatePatternData;
  /** Smallest open gap in px for this level's late pattern. */
  fairGap?: number;
  /** Boss slot metadata for the five live boss levels (L15/L30/L45/L60/L75). */
  bossSlot?: BossSlot;
  /** Dedicated BOSS 03 LOCK CORE fight at level 45. */
  boss3?: boolean;
  /** Dedicated BOSS 04 ECHO CORE fight at level 60. */
  boss4?: boolean;
  /** Dedicated BOSS 05 BOUNCE CORE fight at level 75. */
  boss5?: boolean;
  /** Exact SOLO / PAIR / LASER mix for levels 61-100. */
  mix?: HazardMix;
  /** Same mix expressed as shares that sum to 1. */
  mixShare?: HazardMixShare;
  /** Star-3 fraction (levels 61-100 use 0.87). */
  star3Share?: number;
  /** Star-3 time goal in seconds (target x 0.87, rounded to 0.1 s). */
  star3Time?: number;
  /** Optional laser share override for difficulty-audit levels. */
  laserShare?: number;
  /** Optional pair share override for difficulty-audit levels. */
  pairShare?: number;
  /** Optional minimum seconds between laser sweeps. */
  laserMinGap?: number;
}

export const MAX_LEVEL = 100;
export const MAX_STARS = MAX_LEVEL * 3;
export const LATE_LEVEL_START = 61;
/** Levels 71-100 use the gentler curve and data-driven gate patterns. */
export const GENTLE_LEVEL_START = 71;
export const LATE_STAR3_SHARE = 0.87;
/** Smallest fair gap between two late-level lane blocks, in px. */
export const FAIR_GAP_FLOOR_PX = 128;
/** Three late-level lane centres. */
export const LATE_LANE_CENTRES = [140, 500, 860] as const;
/** Block widths for late-level SOLO and PAIR gates. */
export const LATE_BLOCK_WIDTHS = { solo: 180, pair: 220 } as const;
/** Live boss map. Bosses are exactly L15, L30, L45, L60 and L75. */
export const BOSS_SLOTS: Readonly<Record<number, BossSlot>> = {
  15: { index: 1, id: 'pulse-warden', name: 'PULSE WARDEN', ready: true },
  30: { index: 2, id: 'twin-tide', name: 'TWIN TIDE', ready: true },
  45: { index: 3, id: 'lock-core', name: 'LOCK CORE', ready: true },
  60: { index: 4, id: 'echo-core', name: 'ECHO CORE', ready: true },
  75: { index: 5, id: 'bounce-core', name: 'BOUNCE CORE', ready: true },
};
export const BOSS_LEVELS: readonly number[] = Object.keys(BOSS_SLOTS)
  .map(Number)
  .sort((a, b) => a - b);
export function getBossSlot(level: number): BossSlot | undefined {
  return BOSS_SLOTS[Math.trunc(level)];
}
export function bossNameForLevel(level: number): string | undefined {
  return getBossSlot(level)?.name;
}
export const FIELD_WIDTH = 1000;
export const FIELD_HEIGHT = 1000;

/** D(L) = 1.045^(L-1); the softer curve used by levels 1-30 and extendable to 60. */
export function difficultyFor(level: number): number {
  return Math.pow(1.045, Math.max(0, level - 1));
}

/** T(L) = 30 + L seconds. */
export function targetFor(level: number): number {
  return 30 + Math.round(level);
}

/** m(L) = 1 + 0.05(L-1). */
export function multiplierForLevel(level: number): number {
  return Math.round((1 + 0.05 * (level - 1)) * 100) / 100;
}

/** s(L): existing curve for L1-60; L61-70 use the final per-level table values from the
 *  0.540 - 0.0044 x (L - 61) family: .540 .536 .532 .528 .524 .520 .516 .512 .508 .500.
 *  L71-100 use the gentler 0.0012-per-level curve from 0.500 down to 0.464. */
export const LATE_INTERVALS: readonly number[] = [0.54, 0.536, 0.532, 0.528, 0.524, 0.52, 0.516, 0.512, 0.508, 0.5];
export const GENTLE_INTERVAL_START = 0.5;
export const GENTLE_INTERVAL_STEP = 0.0012;
export const GENTLE_INTERVALS: readonly number[] = Array.from(
  { length: MAX_LEVEL - GENTLE_LEVEL_START + 1 },
  (_, i) => Math.round((GENTLE_INTERVAL_START - GENTLE_INTERVAL_STEP * (i + 1)) * 10000) / 10000,
);
export function spawnIntervalFor(level: number): number {
  const L = Math.max(1, Math.round(level));
  if (L >= GENTLE_LEVEL_START) {
    return GENTLE_INTERVALS[Math.min(GENTLE_INTERVALS.length - 1, L - GENTLE_LEVEL_START)];
  }
  if (L >= LATE_LEVEL_START) return LATE_INTERVALS[Math.min(LATE_INTERVALS.length - 1, L - LATE_LEVEL_START)];
  return Math.max(0.46, Math.round(1.1 * Math.pow(0.968, L - 1) * 1000) / 1000);
}

/**
 * Hazard fall speed. L1-30 keep the original round5(320 x 1.04^(L-1)) curve.
 * L31-60 ease from 1000 to the 1400 cap with a smooth concave curve, so late
 * levels stay hard but fair. No level goes above 1400 units/s.
 */
export const LEVEL_SPEED_CAP = 1400;
/** Nominal travel distance used to report reaction time (spawn to orb). */
export const REACTION_DISTANCE = 850;
/** Reaction floor for a Speed Zone hazard (base 1400 x 1.35 = 1890 units/s). */
export const MIN_REACTION_SECONDS = 0.42;

export function speedFormulaFor(level: number): number {
  const L = Math.max(1, Math.round(level));
  if (L <= 30) return Math.round((320 * Math.pow(1.04, L - 1)) / 5) * 5;
  const t = Math.min(1, (L - 30) / 30);
  const raw = 1000 + (LEVEL_SPEED_CAP - 1000) * (1 - Math.pow(1 - t, 4));
  return Math.min(LEVEL_SPEED_CAP, Math.round(raw / 5) * 5);
}

/** Seconds from hazard appearance to the orb at the level speed (850 / speed). */
export function reactionTimeFor(level: number): number {
  return REACTION_DISTANCE / getLevel(level).speed;
}

/** Star-goal curve: the share of a perfect run rises from 0.80 at L1 to 0.88 at L60. */
export const STAR_GOAL_MAX_LEVEL = 60;
export const STAR_GOAL_SHARE_START = 0.8;
export const STAR_GOAL_SHARE_END = 0.88;
export const STAR_GOAL_GOLD_VALUE = 250;
/** Old Silver/Gold ratio: 131.25 / 178.125 = 14 / 19. */
export const STAR_TWO_RATIO = 131.25 / 178.125;

export function goldStarsInPerfectRun(level: number): number {
  return Math.floor(targetFor(level) / 4);
}

/** A gold star is worth 250 x m(L), rounded to a whole point. */
export function goldValueFor(level: number): number {
  return Math.round(STAR_GOAL_GOLD_VALUE * multiplierForLevel(level));
}

/** P(L) = 100 x T(L) + gold(L) x goldValue(L). */
export function perfectRunFor(level: number): number {
  return 100 * targetFor(level) + goldStarsInPerfectRun(level) * goldValueFor(level);
}

/** Share of P(L) for 3 stars: linear from 0.80 at L1 to 0.88 at L60; 0.87 for L61-100. */
export function starShareFor(level: number): number {
  if (level >= LATE_LEVEL_START) return LATE_STAR3_SHARE;
  const t = Math.max(0, Math.min(1, (level - 1) / (STAR_GOAL_MAX_LEVEL - 1)));
  return STAR_GOAL_SHARE_START + (STAR_GOAL_SHARE_END - STAR_GOAL_SHARE_START) * t;
}

/** Star-3 time goal in seconds: round1(0.87 x T(L)) for levels 61-100. */
export function star3TimeFor(level: number): number {
  return Math.round(targetFor(level) * LATE_STAR3_SHARE * 10) / 10;
}

/** 3-star goal: round(P(L) x share(L)). */
export function goldFor(level: number): number {
  return Math.round(perfectRunFor(level) * starShareFor(level));
}

/** 2-star goal keeps the old Silver/Gold ratio of the 3-star goal. */
export function silverFor(level: number): number {
  return Math.round(goldFor(level) * STAR_TWO_RATIO);
}

/** 1 star = clear; +1 for Silver; +1 for Gold (Gold gives all 3). */
export function starsForScore(level: number, score: number): number {
  if (score >= goldFor(level)) return 3;
  if (score >= silverFor(level)) return 2;
  return 1;
}

/**
 * SPEC C: lowest star goal that is still ahead of the player's own best.
 * Returns null when there is no best, all 3 stars are already reached, or the
 * true gap is above 500. The shown number rounds up to a full 10 so it is never
 * smaller than the real gap.
 */
export interface NextStarInfo {
  /** 2 or 3 stars. */
  stars: 2 | 3;
  /** Real gap T_next - best (1..500). */
  gap: number;
  /** Shown number: ceil(gap / 10) * 10. */
  shown: number;
}

export function nextStarGap(level: number, bestRaw: number): NextStarInfo | null {
  const L = Math.max(1, Math.min(MAX_LEVEL, Math.round(Number.isFinite(level) ? level : 1)));
  const best = Math.max(0, Math.floor(Number.isFinite(bestRaw) ? bestRaw : 0));
  if (best <= 0) return null;
  const t2 = silverFor(L);
  const t3 = goldFor(L);
  if (best >= t3) return null;
  const stars: 2 | 3 = best < t2 ? 2 : 3;
  const gap = (stars === 2 ? t2 : t3) - best;
  if (gap < 1 || gap > 500) return null;
  return { stars, gap, shown: Math.ceil(gap / 10) * 10 };
}

export interface NextStarRule {
  /** The star step this rule leads to: 1, 2 or 3. */
  step: 1 | 2 | 3;
  en: string;
  zh: string;
}

/**
 * Live star rule text for the next star step (0->1, 1->2, 2->3) for this level.
 * Built from the live level target and silver/gold goals, never copied values.
 * Returns null at 3 stars or when the live rule values are missing.
 */
export function nextStarRule(level: number, currentStars: number): NextStarRule | null {
  const L = Math.max(1, Math.min(MAX_LEVEL, Math.round(Number.isFinite(level) ? level : 1)));
  const stars = Math.max(0, Math.min(3, Math.floor(Number.isFinite(currentStars) ? currentStars : 0)));
  if (stars >= 3) return null;
  const def = getLevel(L);
  const fmt = (value: number): string => Math.max(0, Math.floor(value)).toLocaleString('en-US');
  if (stars === 0) {
    if (!Number.isFinite(def.target) || def.target <= 0) return null;
    return { step: 1, en: `CLEAR ${def.target} s`, zh: `通关 ${def.target} 秒` };
  }
  if (stars === 1) {
    if (!Number.isFinite(def.silver) || def.silver <= 0) return null;
    return { step: 2, en: `SCORE ${fmt(def.silver)}`, zh: `得分 ${fmt(def.silver)}` };
  }
  if (!Number.isFinite(def.gold) || def.gold <= 0) return null;
  return { step: 3, en: `SCORE ${fmt(def.gold)}`, zh: `得分 ${fmt(def.gold)}` };
}

/** The live next-star rule text in one locale, or null when it is missing. */
export function nextStarRuleText(level: number, currentStars: number, locale: 'en' | 'zh' = 'en'): string | null {
  const rule = nextStarRule(level, currentStars);
  if (!rule) return null;
  const text = locale === 'zh' ? rule.zh : rule.en;
  return text.trim() ? text : null;
}

/** MG gap width by level: 280 (L1-9), 265 (L10-19), 250 (L20-29), 240 (L30). */
export function mgGapFor(level: number): number {
  if (level >= 30) return 240;
  if (level >= 20) return 250;
  if (level >= 10) return 265;
  return 280;
}

const P = (...codes: LevelCode[]): readonly LevelCode[] => codes;
const M = (...codes: MechanicCode[]): readonly MechanicCode[] => codes;

const ALL_PATTERNS: readonly PatternCode[] = ['SG', 'PR', 'WG', 'FS', 'CO', 'ST', 'DG', 'DR', 'DS', 'CC'];
const ALL_MECHANICS: readonly MechanicCode[] = M('MG', 'BN', 'LS', 'SP', 'CG', 'HM', 'FN', 'MF', 'SZ');
const ALL_NON_GT: readonly LevelCode[] = [...ALL_PATTERNS, ...ALL_MECHANICS];

const L11_19_SET: readonly LevelCode[] = [
  'SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'ST', 'DG', 'CG', 'HM', 'DR', 'DS',
];

interface Row {
  name: string;
  nameZh?: string;
  /** v from the design table (rounded values as printed). Levels 31-60 use the formula. */
  v?: number;
  s?: number;
  pattern?: string;
  patternData?: LatePatternData;
  fairGap?: number;
  bossSlot?: BossSlot;
  boss3?: boolean;
  boss4?: boolean;
  boss5?: boolean;
  mix?: HazardMix;
  laserShare?: number;
  pairShare?: number;
  laserMinGap?: number;
  allowed: readonly LevelCode[];
  twist: string;
  intro: LevelIntro | null;
  solo: { code: MechanicCode; duration: number } | null;
  gauntlet: GauntletDef | null;
  tip: string;
  mgGap?: number;
  wallGap?: number;
}

/** Build one levels 71-100 row from its pattern data. */
function gentleRow(
  name: string,
  nameZh: string,
  rule: LatePatternRule,
  cycle: readonly ('S' | 'P' | 'L')[],
  twist: string,
  tip: string,
  extra: Partial<Row> = {},
): Row {
  const solo = cycle.filter((c) => c === 'S').length;
  const pair = cycle.filter((c) => c === 'P').length;
  const laser = cycle.filter((c) => c === 'L').length;
  return {
    name,
    nameZh,
    allowed: P('SG', 'PR', 'LS'),
    pattern: name,
    patternData: { rule, cycle, fairGap: FAIR_GAP_FLOOR_PX },
    mix: { solo, pair, laser, per: cycle.length },
    twist,
    intro: null,
    solo: null,
    gauntlet: null,
    tip,
    wallGap: 280,
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */
/* Gauntlets (hand-scripted, fixed gap centres)                               */
/* -------------------------------------------------------------------------- */

const gauntlet10: GauntletDef = {
  window: 12,
  calm: 2,
  speed: 455,
  start: (target) => target - 12 - 2,
  entries: [
    { t: 0.0, wave: 1, code: 'MG', gap: 280, centre: 400 },
    { t: 1.2, wave: 1, code: 'PR', centre: 560 },
    { t: 2.4, wave: 1, code: 'MG', gap: 280, centre: 440 },
    { t: 4.0, wave: 2, code: 'LS', side: 'left', warn: 1.0, sweep: 2.4 },
    { t: 4.0, wave: 2, code: 'SG', x: 760 },
    { t: 8.0, wave: 3, code: 'BN', x: 350 },
    { t: 8.8, wave: 3, code: 'SP', centre: 560 },
    { t: 9.6, wave: 3, code: 'WG', gap: 280, centre: 560 },
  ],
  lastSpawn: 9.6,
  clearBy: 12.0,
};

const gauntlet15: GauntletDef = {
  window: 15,
  calm: 3,
  speed: 555,
  boss: 'PULSE WARDEN',
  start: (target) => target - 15 - 3,
  entries: [
    { t: 0.0, wave: 1, code: 'MG', gap: 300, centre: 400 },
    { t: 1.2, wave: 1, code: 'PR', centre: 600 },
    { t: 2.4, wave: 1, code: 'WG', gap: 300, centre: 500 },
    { t: 4.2, wave: 2, code: 'CG', fixedGap: 300, fixedCentre: 340, closeGap: 280, closeCentre: 660 },
    { t: 5.4, wave: 2, code: 'SG', x: 780 },
    { t: 6.6, wave: 2, code: 'FS', lane: 240, count: 4, spacing: 0.34 },
    { t: 8.8, wave: 3, code: 'DG', gaps: [{ centre: 300, gap: 280 }, { centre: 700, gap: 280 }] },
    { t: 10.4, wave: 3, code: 'HM', speedScale: 0.55, maxLateral: 110, lockY: 520 },
    { t: 11.8, wave: 3, code: 'PR', centre: 500 },
  ],
  lastSpawn: 11.8,
  clearBy: 15.0,
};

const gauntlet20: GauntletDef = {
  window: 12,
  calm: 2,
  speed: 675,
  start: (target) => target - 12 - 2,
  entries: [
    { t: 0.0, wave: 1, code: 'CG', fixedGap: 300, fixedCentre: 380, closeGap: 280, closeCentre: 640 },
    { t: 1.2, wave: 1, code: 'BN', x: 400 },
    { t: 2.4, wave: 1, code: 'PR', centre: 560 },
    { t: 4.0, wave: 2, code: 'LS', side: 'right', warn: 1.0, sweep: 2.4 },
    { t: 4.0, wave: 2, code: 'SG', x: 240 },
    { t: 8.2, wave: 3, code: 'FS', lane: 220, count: 4, spacing: 0.32 },
    { t: 9.4, wave: 3, code: 'DG', gaps: [{ centre: 320, gap: 280 }, { centre: 680, gap: 280 }] },
  ],
  lastSpawn: 9.4,
  clearBy: 12.0,
};

const gauntlet30: GauntletDef = {
  window: 15,
  calm: 3,
  speed: 1000,
  boss: 'TWIN TIDE',
  start: (target) => target - 15 - 3,
  entries: [
    { t: 0.0, wave: 1, code: 'MG', gap: 230, centre: 380, lateral: 90, range: 60 },
    {
      t: 1.2,
      wave: 1,
      code: 'MF',
      gaps: [{ centre: 260, gap: 240 }, { centre: 620, gap: 240 }],
      preview: 1.0,
      flip: 0.6,
    },
    { t: 2.4, wave: 1, code: 'SZ', x: 700, width: 180, duration: 4.0 },
    { t: 2.6, wave: 1, code: 'PR', centre: 700 },
    { t: 4.6, wave: 2, code: 'LS', side: 'left', warn: 1.0, sweep: 2.5 },
    { t: 4.6, wave: 2, code: 'HM', speedScale: 0.55, maxLateral: 125, lockY: 520 },
    { t: 6.0, wave: 2, code: 'CG', fixedGap: 240, fixedCentre: 620, closeGap: 240, closeCentre: 380 },
    { t: 8.6, wave: 3, code: 'SZ', x: 300, width: 180, duration: 4.0 },
    { t: 8.9, wave: 3, code: 'SP', centre: 300 },
    { t: 10.6, wave: 3, code: 'DG', gaps: [{ centre: 380, gap: 230 }, { centre: 680, gap: 230 }] },
  ],
  lastSpawn: 10.6,
  clearBy: 15.0,
};

const gauntlet40: GauntletDef = {
  window: 20,
  calm: 4,
  speed: 1200,
  start: (target) => target - 20 - 4,
  entries: [
    { t: 0.0, wave: 1, code: 'MG', gap: 320, centre: 360, lateral: 70, range: 50 },
    { t: 2.4, wave: 1, code: 'LS', side: 'left', warn: 2.0, sweep: 2.6 },
    { t: 2.6, wave: 1, code: 'SG', x: 780 },
    { t: 5.0, wave: 1, code: 'PR', centre: 560 },
    { t: 7.4, wave: 2, code: 'DG', gaps: [{ centre: 280, gap: 300 }, { centre: 720, gap: 300 }] },
    { t: 9.6, wave: 2, code: 'SP', centre: 500 },
    { t: 11.6, wave: 2, code: 'BN', x: 320 },
    { t: 13.6, wave: 3, code: 'CG', fixedGap: 300, fixedCentre: 340, closeGap: 280, closeCentre: 660 },
    { t: 15.6, wave: 3, code: 'HM', speedScale: 0.55, maxLateral: 110, lockY: 520 },
    { t: 17.4, wave: 3, code: 'PR', centre: 500 },
  ],
  lastSpawn: 17.4,
  clearBy: 20.0,
};

const gauntlet50: GauntletDef = {
  window: 22,
  calm: 5,
  speed: 1320,
  start: (target) => target - 22 - 5,
  entries: [
    { t: 0.0, wave: 1, code: 'MG', gap: 300, centre: 360, lateral: 70, range: 50 },
    { t: 2.4, wave: 1, code: 'LS', side: 'left', warn: 2.2, sweep: 2.8 },
    { t: 2.6, wave: 1, code: 'SG', x: 790 },
    { t: 5.0, wave: 1, code: 'PR', centre: 500 },
    { t: 7.8, wave: 2, code: 'MF', gaps: [{ centre: 280, gap: 300 }, { centre: 720, gap: 300 }], preview: 2.0, flip: 0.8 },
    { t: 10.4, wave: 2, code: 'SZ', x: 700, width: 180, duration: 4.0, warn: 2.0 },
    { t: 10.6, wave: 2, code: 'SG', x: 220 },
    { t: 13.2, wave: 2, code: 'SP', centre: 300 },
    { t: 15.8, wave: 3, code: 'DG', gaps: [{ centre: 300, gap: 300 }, { centre: 700, gap: 300 }] },
    { t: 18.2, wave: 3, code: 'CG', fixedGap: 300, fixedCentre: 640, closeGap: 280, closeCentre: 340 },
    { t: 19.8, wave: 3, code: 'PR', centre: 500 },
  ],
  lastSpawn: 19.8,
  clearBy: 22.0,
};

export const GAUNTLETS: Readonly<Record<number, GauntletDef>> = {
  10: gauntlet10,
  15: gauntlet15,
  20: gauntlet20,
  30: gauntlet30,
  40: gauntlet40,
  50: gauntlet50,
};

/* -------------------------------------------------------------------------- */
/* Levels 31-60: existing tools return one at a time; bosses at 45, 60 and 75  */
/* -------------------------------------------------------------------------- */

const RANGE_BASE: readonly LevelCode[] = P('SG', 'PR', 'WG');
const addCode = (base: readonly LevelCode[], ...codes: LevelCode[]): readonly LevelCode[] => P(...base, ...codes);
const R31 = addCode(RANGE_BASE, 'MG');
const R32 = addCode(R31, 'BN');
const R33 = addCode(R32, 'FS');
const R34 = addCode(R33, 'LS');
const R35 = addCode(R34, 'SP');
const R36 = addCode(R35, 'CO');
const R37 = addCode(R36, 'CG');
const R38 = addCode(R37, 'ST');
const R39 = addCode(R38, 'HM');
const R40 = addCode(R39, 'DG');
const R41 = addCode(R40, 'DR');
const R42 = addCode(R41, 'DS');
const R43 = addCode(R42, 'FN');
const R44 = addCode(R43, 'MF');
const R45 = addCode(R44, 'SZ');
const R46 = addCode(R45, 'CC');
const R_FULL = R46;
const R_BOSS = addCode(R_FULL, 'GT');

/* -------------------------------------------------------------------------- */
/* Level table (numbers from the design table and formulas)                   */
/* -------------------------------------------------------------------------- */

const ROWS: readonly Row[] = [
  {
    name: 'FIRST LIGHT', v: 320, s: 1.1, allowed: P('SG'),
    twist: 'No hazard 1.5 s; first 10 s one SG every 1.4 s centred x 350-650',
    intro: null, solo: null, gauntlet: null, tip: 'Stay near the middle and grab the gold stars.', wallGap: 280,
  },
  {
    name: 'SIDE STEP', v: 335, s: 1.065, allowed: P('SG', 'PR'),
    twist: 'Pairs only, gap 320',
    intro: null, solo: null, gauntlet: null, tip: 'Line up with the gap before the pair arrives.', wallGap: 280,
  },
  {
    name: 'MOVING GAP', v: 345, s: 1.031, allowed: P('SG', 'MG'),
    twist: 'New MG, solo 12 s, gap 280',
    intro: { title: 'NEW: MOVING GAP', line: 'The gap slides. Follow it across.' }, solo: { code: 'MG', duration: 12 }, gauntlet: null,
    tip: 'The gap slides at 180 units per second. Move with it.', wallGap: 280,
  },
  {
    name: 'HOLD THE LINE', v: 360, s: 0.998, allowed: P('SG', 'PR', 'WG', 'MG'),
    twist: 'Static wall returns, gap 280; MG gap 260',
    intro: null, solo: null, gauntlet: null, tip: 'Read the gap early, then hold your line.', mgGap: 260, wallGap: 280,
  },
  {
    name: 'BOUNCE', v: 375, s: 0.966, allowed: P('SG', 'PR', 'WG', 'MG', 'BN'),
    twist: 'New BN, solo 12 s',
    intro: { title: 'NEW: BOUNCING HAZARD', line: 'It falls, bounces up, then falls again.' }, solo: { code: 'BN', duration: 12 }, gauntlet: null,
    tip: 'The bouncer rises once before it falls again. Wait it out.', wallGap: 280,
  },
  {
    name: 'FAST LANE', v: 390, s: 0.935, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS'),
    twist: 'FS: 4 hazards 0.32 s apart same lane',
    intro: null, solo: null, gauntlet: null, tip: 'Fast streams stay in one lane. Leave that lane early.', wallGap: 280,
  },
  {
    name: 'LASER LINE', v: 405, s: 0.905, allowed: P('SG', 'PR', 'MG', 'FS', 'LS'),
    twist: 'New LS, solo 12 s: one LS per 4 s, SG filler',
    intro: { title: 'NEW: LASER SWEEP', line: 'Stay out of the amber beam.' }, solo: { code: 'LS', duration: 12 }, gauntlet: null,
    tip: 'Watch the countdown bar. The beam only hurts after the warning.', wallGap: 280,
  },
  {
    name: 'CROSSFIRE', v: 420, s: 0.876, allowed: P('SG', 'PR', 'WG', 'BN', 'FS', 'LS', 'CO'),
    twist: 'New CO; LS only with SG or PR',
    intro: null, solo: null, gauntlet: null, tip: 'During a laser sweep only singles and pairs spawn.', wallGap: 280,
  },
  {
    name: 'SPLIT DECISION', v: 440, s: 0.848, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'SP'),
    twist: 'New SP, solo 12 s',
    intro: { title: 'NEW: SPLITTING HAZARD', line: 'A wide block splits in two. Aim for the gap.' }, solo: { code: 'SP', duration: 12 }, gauntlet: null,
    tip: 'Follow the cyan chevron into the middle gap.', wallGap: 280,
  },
  {
    name: 'GAUNTLET I', v: 455, s: 0.821, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'GT'),
    twist: '12 s gauntlet, 2 s calm',
    intro: { title: 'NEW: GAUNTLET', line: 'A scripted rush. Three waves, then calm.' }, solo: null, gauntlet: gauntlet10,
    tip: 'Three waves, three pips. Follow the open gap each wave.', wallGap: 280,
  },
  {
    name: 'SHRINK', v: 475, s: 0.795,
    allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'ST'),
    twist: 'Gap shrinks 300 to 230 over 1.2 s',
    intro: null, solo: null, gauntlet: null, tip: 'A shrinking gap closes from 300 to 230. Keep centred.', wallGap: 280,
  },
  {
    name: 'COLLAPSE', v: 495, s: 0.769, allowed: P('SG', 'PR', 'WG', 'MG', 'CO', 'CG'),
    twist: 'New CG, solo 14 s',
    intro: { title: 'NEW: COLLAPSING GAP', line: 'The second gap closes. Take the fixed gap.' }, solo: { code: 'CG', duration: 14 }, gauntlet: null,
    tip: 'The closing gap shuts over 1.2 s. Aim for the fixed gap.', wallGap: 280,
  },
  {
    name: 'GAP DANCE', v: 510, s: 0.745, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'CO', 'CG'),
    twist: 'MG and CG alternate',
    intro: null, solo: null, gauntlet: null, tip: 'Moving gaps and collapsing gaps alternate. Reset your lane.', wallGap: 280,
  },
  {
    name: 'HOMING', v: 535, s: 0.721, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'CO', 'HM'),
    twist: 'New HM, solo 12 s, max 1',
    intro: { title: 'NEW: HOMING MOTE', line: 'It steers toward you, then locks its lane.' }, solo: { code: 'HM', duration: 12 }, gauntlet: null,
    tip: 'The mote stops steering at the lock ring. Step aside after it.', wallGap: 280,
  },
  {
    name: 'PULSE WARDEN', nameZh: '脉冲守卫', v: 555, s: 0.698,
    allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'ST', 'DG', 'CG', 'HM', 'GT'),
    twist: 'Boss 01 PULSE WARDEN: 3 waves, 15 s, 3 s calm; add tool: DG',
    intro: { title: 'BOSS: PULSE WARDEN', line: 'Three waves. Long warnings. Stay in the open gap.' },
    solo: null, gauntlet: gauntlet15, bossSlot: BOSS_SLOTS[15],
    tip: 'Two gaps, one wall. Pick the nearest gap early.', wallGap: 280,
  },
  {
    name: 'CROSS STEP', v: 575, s: 0.675, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'SP', 'CO', 'HM'),
    twist: 'Mixed gap tools; no new mechanic',
    intro: null, solo: null, gauntlet: null,
    tip: 'Mix moving gaps, bouncers and splitters. Read the open lane early.', wallGap: 280,
  },
  {
    name: 'DRIFT', v: 600, s: 0.654, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'CG', 'HM', 'DR'),
    twist: 'New DR: gap drifts 120 u/s, bounces at x 250/750',
    intro: null, solo: null, gauntlet: null, tip: 'The drifting gap moves at 120 units per second. Chase it.', wallGap: 280,
  },
  {
    name: 'SPLIT LANE', v: 625, s: 0.633, allowed: P('SG', 'PR', 'WG', 'BN', 'SP', 'CO', 'DR'),
    twist: 'Drifting gaps with bouncers and splitters',
    intro: null, solo: null, gauntlet: null,
    tip: 'Chase the drifting gap and keep clear of the splitter children.', wallGap: 280,
  },
  {
    name: 'CROSSWIND', v: 650, s: 0.613, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'CG', 'HM', 'DR', 'DS'),
    twist: 'DS: 5 hazards 0.30 s apart, drift 90 u/s',
    intro: null, solo: null, gauntlet: null, tip: 'Diagonal streams drift sideways. Track the whole line.', wallGap: 280,
  },
  {
    name: 'GAUNTLET II', v: 675, s: 0.593, allowed: [...L11_19_SET, 'CC', 'GT'],
    twist: '12 s gauntlet, 2 s calm',
    intro: { title: 'NEW: GAUNTLET II', line: 'A laser, a stream and a double gap in one rush.' }, solo: null, gauntlet: gauntlet20,
    tip: 'Wave three stacks a stream and a double gap.', wallGap: 280,
  },
  {
    name: 'SPIN', v: 700, s: 0.574, allowed: P('SG', 'PR', 'WG', 'MG', 'LS', 'CO', 'FN'),
    twist: 'New FN, solo 15 s, one per 6 s',
    intro: { title: 'NEW: ROTATING FAN', line: 'Stay outside the spinning arms.' }, solo: { code: 'FN', duration: 15 }, gauntlet: null,
    tip: 'Stay outside 360 units from the hub while the fan spins.', wallGap: 280,
  },
  {
    name: 'SPIN CYCLE', v: 730, s: 0.556, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'ST', 'DG', 'CG', 'DR', 'SP', 'FN'),
    twist: 'FN mixes with gaps; no wall during FN; 0.8 s clear after',
    intro: null, solo: null, gauntlet: null, tip: 'No walls while the fan is out. Use the fan lane.', wallGap: 280,
  },
  {
    name: 'MIRROR', v: 760, s: 0.538, allowed: P('SG', 'PR', 'WG', 'MG', 'DG', 'CO', 'MF'),
    twist: 'New MF, solo 14 s',
    intro: { title: 'NEW: MIRROR FLIP', line: 'The wall flips left to right mid-fall.' }, solo: { code: 'MF', duration: 14 }, gauntlet: null,
    tip: 'Watch the ghost wall. The real gaps flip to the mirrored side.', wallGap: 280,
  },
  {
    name: 'TIGHTEN', v: 790, s: 0.521, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'ST', 'DG', 'DR', 'CG', 'HM', 'CC', 'MF'),
    twist: 'All gap tools in one pool',
    intro: null, solo: null, gauntlet: null, tip: 'Every gap tool is in play. Read each wall before you commit.', wallGap: 280,
  },
  {
    name: 'OVERDRIVE LANE', v: 820, s: 0.504, allowed: P('SG', 'PR', 'FS', 'DS', 'BN', 'HM', 'SZ'),
    twist: 'New SZ, solo 14 s, no walls during SZ',
    intro: { title: 'NEW: SPEED ZONE', line: 'Hazards inside fall faster. Stay outside.' }, solo: { code: 'SZ', duration: 14 }, gauntlet: null,
    tip: 'Amber lane speeds hazards up by 1.35x. Fight outside it.', wallGap: 280,
  },
  {
    name: 'FULL MIX', v: 855, s: 0.488, allowed: ALL_NON_GT,
    twist: 'Full pool; caps 1 FN, 1 MF, 1 SZ',
    intro: null, solo: null, gauntlet: null, tip: 'Everything is in the pool. Keep one lane open and watch warnings.', wallGap: 280,
  },
  {
    name: 'PRESSURE', v: 885, s: 0.472, allowed: ALL_NON_GT.filter((c) => c !== 'SG'),
    twist: 'Every spawn is PR or harder',
    intro: null, solo: null, gauntlet: null, tip: 'No single blocks here. Every spawn demands a real move.', wallGap: 280,
  },
  {
    name: 'DARK MATTER', v: 925, s: 0.46, allowed: ALL_NON_GT.filter((c) => c !== 'FN'),
    twist: 'Full random pool; no special script',
    intro: null, solo: null, gauntlet: null, tip: 'Hold your lane and follow every warning.', wallGap: 280,
  },
  {
    name: 'FINAL EXAM', v: 960, s: 0.46, allowed: ALL_NON_GT,
    twist: 'Full random pool, no calm',
    intro: null, solo: null, gauntlet: null, tip: 'The full pool, no calm. Stay calm and follow the warnings.', wallGap: 280,
  },
  {
    name: 'TWIN TIDE', nameZh: '双子潮汐', v: 1000, s: 0.46, allowed: [...ALL_NON_GT, 'GT'],
    twist: 'Boss 02 TWIN TIDE: 3 waves, 15 s, 3 s calm',
    intro: { title: 'BOSS: TWIN TIDE', line: 'Three waves. Long warnings. Hold the open lane.' },
    solo: null, gauntlet: gauntlet30, bossSlot: BOSS_SLOTS[30],
    tip: 'Wave one moves fast, wave two flips, wave three stacks zones.', wallGap: 280,
  },
  // Levels 31-60: existing tools return one at a time (one new code per level, never two).
  {
    name: 'SECOND WIND', allowed: R31,
    twist: 'Back to basics; add one tool: MG',
    intro: { title: 'FOCUS: MOVING GAP', line: 'The gap slides. Follow it across.' },
    solo: { code: 'MG', duration: 10 }, gauntlet: null,
    tip: 'Start slow. Line up with the moving gap early.', wallGap: 280,
  },
  {
    name: 'SIDE WIND', allowed: R32,
    twist: 'Add one tool: BN',
    intro: { title: 'FOCUS: BOUNCING HAZARD', line: 'It falls, bounces up, then falls again.' },
    solo: { code: 'BN', duration: 10 }, gauntlet: null,
    tip: 'The bouncer rises once before it falls again. Wait it out.', wallGap: 280,
  },
  {
    name: 'STREAMLINE', allowed: R33,
    twist: 'Add one tool: FS',
    intro: { title: 'FOCUS: FAST LANE', line: 'Fast streams stay in one lane. Leave that lane early.' },
    solo: null, gauntlet: null,
    tip: 'Streams stay in one lane. Step out before they arrive.', wallGap: 280,
  },
  {
    name: 'BEAM WALK', allowed: R34,
    twist: 'Add one tool: LS',
    intro: { title: 'FOCUS: LASER SWEEP', line: 'Stay out of the amber beam.' },
    solo: { code: 'LS', duration: 11 }, gauntlet: null,
    tip: 'Watch the countdown bar. The beam only hurts after the warning.', wallGap: 280,
  },
  {
    name: 'SPLIT STEP', allowed: R35,
    twist: 'Add one tool: SP',
    intro: { title: 'FOCUS: SPLITTING HAZARD', line: 'A wide block splits in two. Aim for the gap.' },
    solo: { code: 'SP', duration: 11 }, gauntlet: null,
    tip: 'Follow the cyan chevron into the middle gap.', wallGap: 280,
  },
  {
    name: 'CROSSROADS', allowed: R36,
    twist: 'Add one tool: CO',
    intro: { title: 'FOCUS: CORRIDOR', line: 'Four blocks form a corridor. Take the middle.' },
    solo: null, gauntlet: null,
    tip: 'Corridors narrow the field. Aim for the centre gap.', wallGap: 280,
  },
  {
    name: 'CLOSING IN', allowed: R37,
    twist: 'Add one tool: CG',
    intro: { title: 'FOCUS: COLLAPSING GAP', line: 'The second gap closes. Take the fixed gap.' },
    solo: { code: 'CG', duration: 11 }, gauntlet: null,
    tip: 'The closing gap shuts over 1.2 s. Aim for the fixed gap.', wallGap: 280,
  },
  {
    name: 'PINCH', allowed: R38,
    twist: 'Add one tool: ST',
    intro: { title: 'FOCUS: SHRINK', line: 'A shrinking gap closes to 230. Keep centred.' },
    solo: null, gauntlet: null,
    tip: 'Shrinking gaps close fast. Stay in the middle.', wallGap: 280,
  },
  {
    name: 'SEEKER', allowed: R39,
    twist: 'Add one tool: HM',
    intro: { title: 'FOCUS: HOMING MOTE', line: 'It steers toward you, then locks its lane.' },
    solo: { code: 'HM', duration: 11 }, gauntlet: null,
    tip: 'The mote stops steering at the lock ring. Step aside after it.', wallGap: 280,
  },
  {
    name: 'GATEKEEPER', allowed: addCode(R40, 'GT'),
    twist: 'Gauntlet: three waves with long telegraphs; add tool: DG',
    intro: { title: 'GAUNTLET: GATEKEEPER', line: 'Three waves. Long warnings. Read each gap.' },
    solo: null, gauntlet: gauntlet40,
    tip: 'Watch the long warning bar. Move after it locks.', wallGap: 280,
  },
  {
    name: 'GLIDE PATH', allowed: R41,
    twist: 'Add one tool: DR',
    intro: { title: 'FOCUS: DRIFT', line: 'The drifting gap moves at 120 units per second. Chase it.' },
    solo: null, gauntlet: null,
    tip: 'The gap drifts at 120 units per second. Follow it.', wallGap: 280,
  },
  {
    name: 'DIAGONAL RUN', allowed: R42,
    twist: 'Add one tool: DS',
    intro: { title: 'FOCUS: CROSSWIND', line: 'Diagonal streams drift sideways. Track the whole line.' },
    solo: null, gauntlet: null,
    tip: 'Diagonal streams drift sideways. Track the whole line.', wallGap: 280,
  },
  {
    name: 'SPIN UP', allowed: R43,
    twist: 'Add one tool: FN',
    intro: { title: 'FOCUS: ROTATING FAN', line: 'Stay outside the spinning arms.' },
    solo: { code: 'FN', duration: 12 }, gauntlet: null,
    tip: 'Stay outside 360 units from the hub while the fan spins.', wallGap: 280,
  },
  {
    name: 'MIRRORED', allowed: R44,
    twist: 'Add one tool: MF',
    intro: { title: 'FOCUS: MIRROR FLIP', line: 'The wall flips left to right mid-fall.' },
    solo: { code: 'MF', duration: 12 }, gauntlet: null,
    tip: 'Watch the ghost wall. The real gaps flip to the mirrored side.', wallGap: 280,
  },
  {
    name: 'LOCK CORE', nameZh: '锁定核心', allowed: R45,
    twist: 'Boss 03 LOCK CORE: 36 pips in 3 phases; leave the marked lane',
    intro: { title: 'BOSS: LOCK CORE', line: 'Lock Core. Leave the marked lane.' },
    solo: null, gauntlet: null, boss3: true, bossSlot: BOSS_SLOTS[45],
    tip: 'Leave the marked lane before the lock pillar lands.', wallGap: 280,
  },
  {
    name: 'CLOSE QUARTERS', allowed: R46,
    twist: 'Add one tool: CC; full pool is back',
    intro: { title: 'FOCUS: NARROW CORRIDOR', line: 'A tight corridor. Commit to the gap early.' },
    solo: null, gauntlet: null,
    tip: 'A narrow corridor leaves little room. Commit early.', wallGap: 280,
  },
  {
    name: 'STEADY HAND', allowed: R_FULL,
    twist: 'Full pool at a gentle pace',
    intro: null, solo: null, gauntlet: null,
    tip: 'Use every tool you learned. Keep one lane open.', wallGap: 280,
  },
  {
    name: 'CROSS CURRENT', allowed: R_FULL,
    twist: 'Full pool; streams in every lane',
    intro: null, solo: null, gauntlet: null,
    tip: 'Streams and drift together. Pick your gap early.', wallGap: 280,
  },
  {
    name: 'PRESSURE POINT', allowed: R_FULL,
    twist: 'Full pool; no calm',
    intro: null, solo: null, gauntlet: null,
    tip: 'No calm here. Keep moving after each gap.', wallGap: 280,
  },
  {
    name: 'WARDEN', allowed: R_BOSS,
    twist: 'Gauntlet: three waves with long telegraphs',
    intro: { title: 'GAUNTLET: WARDEN', line: 'Three waves. Long warnings. Stay calm.' },
    solo: null, gauntlet: gauntlet50,
    tip: 'Find the gap during the long warning, then commit.', wallGap: 280,
  },
  {
    name: 'AFTERSHOCK', allowed: R_FULL,
    twist: 'Full pool; fast gaps in a row',
    intro: null, solo: null, gauntlet: null,
    tip: 'Fast gaps in a row. Reset your lane between each.', wallGap: 280,
  },
  {
    name: 'TIGHTROPE', allowed: R_FULL,
    twist: 'Full pool; narrow gaps',
    intro: null, solo: null, gauntlet: null,
    tip: 'Narrow gaps need small moves. Do not oversteer.', wallGap: 280,
  },
  {
    name: 'HIGH GEAR', allowed: R_FULL,
    twist: 'Full pool; steady pressure',
    intro: null, solo: null, gauntlet: null,
    tip: 'Read the warning ring early. Move once.', wallGap: 280,
  },
  {
    name: 'TWIN STREAMS', allowed: R_FULL,
    twist: 'Full pool; streams and splitters',
    intro: null, solo: null, gauntlet: null,
    tip: 'Two streams can close a lane. Keep the other side open.', wallGap: 280,
  },
  {
    name: 'HIGH WIRE', allowed: R_FULL,
    twist: 'Full pool; long run',
    intro: null, solo: null, gauntlet: null,
    tip: 'Long level, steady pace. Breathe and read each wall.', wallGap: 280,
  },
  {
    name: 'HEADWIND', allowed: R_FULL,
    twist: 'Full pool; homing motes and lasers',
    intro: null, solo: null, gauntlet: null,
    tip: 'Homing motes and lasers need space. Stay near the middle.', wallGap: 280,
  },
  {
    name: 'REDLINE RUN', allowed: R_FULL,
    twist: 'Full pool; high speed, wide gaps',
    intro: null, solo: null, gauntlet: null,
    tip: 'Speed is high but gaps stay wide. Trust the warning.', wallGap: 280,
  },
  {
    name: 'LAST LAP', allowed: R_FULL,
    twist: 'Full pool; every tool; laser share 35%',
    intro: null, solo: null, gauntlet: null,
    tip: 'You know every tool now. Keep your moves small.', wallGap: 280,
    laserShare: 0.35,
  },
  {
    name: 'FINAL PUSH', allowed: R_FULL,
    twist: 'Full pool; one level to go; laser gap 1.60 s',
    intro: null, solo: null, gauntlet: null,
    tip: 'One level to go. Stay calm and follow the warnings.', wallGap: 280,
    laserMinGap: 1.6,
  },
  {
    name: 'ECHO CORE', nameZh: '回声核心', allowed: R_BOSS,
    twist: 'Boss 04: 45 gates in three phases — pair, triple, mirror',
    intro: { title: 'BOSS: ECHO CORE', line: 'Echo Core. Hold the gap for every beat.' },
    solo: null, gauntlet: null, boss4: true, bossSlot: BOSS_SLOTS[60],
    tip: 'Hold the gap for every beat. The beat caught you? Try again.', wallGap: 280,
    s: 0.55,
    laserShare: 0.45,
    pairShare: 0.08,
  },
  // Levels 61-70: fixed 3-lane gate set. SOLO / PAIR / LASER mix per 10 spawns.
  {
    name: 'TWIN GATES', v: 1400, s: 0.54, allowed: P('SG', 'PR', 'LS'),
    pattern: 'TWIN GATES', mix: { solo: 7, pair: 1, laser: 2, per: 10 },
    twist: 'Twin Gates: two static gaps, no laser in the first 6 s; mix 7/1/2',
    intro: { title: 'NEW: PAIR HAZARD', line: 'Two lanes block at once. One lane always stays open.' },
    solo: null, gauntlet: null, tip: 'Use the twin gaps. Pick the open lane early.', wallGap: 280,
  },
  {
    name: 'LANE SWAP', v: 1400, s: 0.536, allowed: P('SG', 'PR', 'LS'),
    pattern: 'LANE SWAP', mix: { solo: 6, pair: 2, laser: 2, per: 10 },
    twist: 'Lane Swap: the pair shifts one lane after each laser; mix 6/2/2',
    intro: null, solo: null, gauntlet: null,
    tip: 'After each laser, the pair moves one lane. Follow the open lane.', wallGap: 280,
  },
  {
    name: 'STAIRCASE', v: 1400, s: 0.532, allowed: P('SG', 'LS'),
    pattern: 'STAIRCASE', mix: { solo: 7, pair: 0, laser: 3, per: 10 },
    twist: 'Staircase: staggered singles across 3 lanes; mix 7/0/3',
    intro: null, solo: null, gauntlet: null,
    tip: 'The singles step across the lanes. Move one lane at a time.', wallGap: 280,
  },
  {
    name: 'CROSS SWEEP', v: 1400, s: 0.528, allowed: P('SG', 'PR', 'LS'),
    pattern: 'CROSS SWEEP', mix: { solo: 6, pair: 1, laser: 3, per: 10 },
    twist: 'Cross Sweep: two lasers from opposite sides 1.8 s apart; mix 6/1/3',
    intro: null, solo: null, gauntlet: null,
    tip: 'Two sweeps come from opposite sides. Cross behind the first beam.', wallGap: 280,
  },
  {
    name: 'NARROW HALL', v: 1400, s: 0.524, allowed: P('SG', 'PR', 'LS'),
    pattern: 'NARROW HALL', mix: { solo: 6, pair: 1, laser: 3, per: 10 },
    twist: 'Narrow Hall: 2-lane corridor alternating side; mix 6/1/3',
    intro: null, solo: null, gauntlet: null,
    tip: 'The two-lane hall shifts left and right. Step across early.', wallGap: 280,
  },
  {
    name: 'ECHO', v: 1400, s: 0.52, allowed: P('SG', 'PR', 'LS'),
    pattern: 'ECHO', mix: { solo: 5, pair: 2, laser: 3, per: 10 },
    twist: 'Echo: the pair repeats the same lane after 1.2 s; mix 5/2/3',
    intro: null, solo: null, gauntlet: null,
    tip: 'The same pair comes back 1.2 s later. Hold your open lane.', wallGap: 280,
  },
  {
    name: 'SWITCHBACK', v: 1400, s: 0.516, allowed: P('SG', 'PR', 'LS'),
    pattern: 'SWITCHBACK', mix: { solo: 5, pair: 2, laser: 3, per: 10 },
    twist: 'Switchback: pairs alternate left and right with a 0.9 s hold; mix 5/2/3',
    intro: null, solo: null, gauntlet: null,
    tip: 'Pairs switch sides. Hold the open lane, then cross.', wallGap: 280,
  },
  {
    name: 'GATE WARDEN', v: 1400, s: 0.512, allowed: P('SG', 'PR', 'LS'),
    pattern: 'GATE WARDEN', mix: { solo: 5, pair: 1, laser: 4, per: 10 },
    twist: 'Gatekeeper: every 5th spawn is a laser plus a pair; mix 5/1/4',
    intro: null, solo: null, gauntlet: null,
    tip: 'Every fifth spawn adds a laser. Keep the side lane ready.', wallGap: 280,
  },
  {
    name: 'WEAVE', v: 1400, s: 0.508, allowed: P('SG', 'PR', 'LS'),
    pattern: 'WEAVE', mix: { solo: 5, pair: 1, laser: 4, per: 10 },
    twist: 'Weave: single wave across lanes, min gap 0.70 s; mix 5/1/4',
    intro: null, solo: null, gauntlet: null,
    tip: 'The singles weave across all lanes. Do not chase them.', wallGap: 280,
  },
  {
    name: 'FINAL GATE', v: 1400, s: 0.5, allowed: P('SG', 'PR', 'LS'),
    pattern: 'FINAL GATE', mix: { solo: 12, pair: 3, laser: 10, per: 25 },
    twist: 'Final Gate: all three types, one extra wall at t = 45 s; mix 48% / 12% / 40%',
    intro: { title: 'FINAL GATE', line: 'All three hazard types. One extra wall at 45 s.' },
    solo: null, gauntlet: null, tip: 'Read the mix. One extra wall arrives at 45 s.', wallGap: 280,
  },
  // Levels 71-100: gentler curve, data-driven gate patterns, fair gap >= 128 px.
  gentleRow(
    'OPENING GAMBIT', '开局妙手', 'step',
    ['S', 'S', 'S', 'S', 'S', 'S', 'L', 'P', 'S', 'L'],
    'Opening Gambit: gentle step gates; mix 7/1/2; fair gap 128 px',
    'Pick the open lane early. The pace stays fair.',
  ),
  gentleRow(
    'RICOCHET', '弹跳回旋', 'pair-shift',
    ['P', 'L', 'S', 'P', 'L', 'S', 'S', 'S', 'S', 'S'],
    'Ricochet: pair shifts after each laser; mix 6/2/2; fair gap 128 px',
    'After each laser the pair moves. Follow the free lane.',
  ),
  gentleRow(
    'CROSSOVER', '交错穿越', 'pair-alt',
    ['S', 'P', 'L', 'S', 'P', 'L', 'S', 'S', 'S', 'S'],
    'Crossover: pairs alternate sides; mix 6/2/2; fair gap 128 px',
    'Pairs switch sides. Hold the open lane, then cross.',
  ),
  gentleRow(
    'PULSE GATE', '脉冲之门', 'stair',
    ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'S', 'L', 'S'],
    'Pulse Gate: singles step across lanes; mix 7/0/3; fair gap 128 px',
    'The singles step across the lanes. Move one lane at a time.',
  ),
  gentleRow(
    'BOUNCE CORE', '反弹核心', 'pair-hold',
    ['P', 'L', 'S', 'P', 'L', 'S', 'S', 'S', 'S', 'S'],
    'Boss 05 BOUNCE CORE: 3 phases, 48 pips, fixed B/C/B/A gap cycle, bounce orbs; gap 160-176 px',
    'Balls bounce off the side walls.',
    { bossSlot: BOSS_SLOTS[75], boss5: true },
  ),
  gentleRow(
    'PHASE SHIFT', '相位切换', 'pair-shift',
    ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'P', 'S', 'L'],
    'Phase Shift: pair shifts with the laser count; mix 6/1/3; fair gap 128 px',
    'Watch the laser count and move with the pair shift.',
  ),
  gentleRow(
    'CUTBACK', '急转回切', 'pair-alt',
    ['S', 'L', 'S', 'S', 'L', 'S', 'P', 'S', 'L', 'S'],
    'Cutback: pairs alternate outer lanes; mix 6/1/3; fair gap 128 px',
    'Pairs cut back to the other side. Reset your lane.',
  ),
  gentleRow(
    'SHATTER LANE', '碎裂车道', 'outer',
    ['S', 'S', 'L', 'S', 'S', 'L', 'S', 'P', 'S', 'L'],
    'Shatter Lane: singles use the outer lanes; mix 6/1/3; fair gap 128 px',
    'Outer blocks open the middle. Slip through the centre.',
  ),
  gentleRow(
    'TIDAL LANE', '潮汐车道', 'stair',
    ['S', 'P', 'S', 'L', 'S', 'P', 'S', 'L', 'S', 'S'],
    'Tidal Lane: singles sweep like a tide; mix 6/2/2; fair gap 128 px',
    'The single line drifts across. Keep one lane ready.',
  ),
  gentleRow(
    'SPLIT TIDE', '分流潮汐', 'center-hold',
    ['S', 'L', 'P', 'S', 'S', 'L', 'P', 'S', 'S', 'S'],
    'Split Tide: pairs keep the centre open; mix 6/2/2; fair gap 128 px',
    'The centre lane stays open on pairs. Aim for the middle.',
  ),
  gentleRow(
    'MIRROR GATE', '镜像之门', 'pair-alt',
    ['S', 'L', 'P', 'S', 'S', 'L', 'P', 'S', 'S', 'S'],
    'Mirror Gate: pairs alternate outer lanes; mix 6/2/2; fair gap 128 px',
    'The open side mirrors each pair. Read it early.',
  ),
  gentleRow(
    'OUTER RIM', '外环边缘', 'outer',
    ['S', 'L', 'S', 'L', 'S', 'S', 'P', 'L', 'S', 'S'],
    'Outer Rim: outer lanes take the singles; mix 6/1/3; fair gap 128 px',
    'Stay inside the outer blocks. The middle stays open.',
  ),
  gentleRow(
    'UNDERTOW', '暗流涌动', 'stair',
    ['L', 'S', 'S', 'S', 'L', 'P', 'S', 'L', 'S', 'L'],
    'Undertow: singles stair under the sweep; mix 5/1/4; fair gap 128 px',
    'Sweeps and stairs mix. Cross behind each beam.',
  ),
  gentleRow(
    'DOUBLE HELIX', '双螺旋', 'pair-hold',
    ['S', 'S', 'L', 'P', 'S', 'L', 'P', 'S', 'L', 'S'],
    'Double Helix: pairs hold the same open lane; mix 5/2/3; fair gap 128 px',
    'The same lane opens for both pairs. Hold your line.',
  ),
  gentleRow(
    'LASER LATTICE', '激光网格', 'pair-shift',
    ['S', 'L', 'S', 'L', 'S', 'P', 'S', 'L', 'S', 'L'],
    'Laser Lattice: pairs shift with each laser; mix 5/1/4; fair gap 128 px',
    'Lasers build a grid. Move with the pair shift.',
  ),
  gentleRow(
    'PINBALL', '弹珠台', 'pair-alt',
    ['S', 'L', 'S', 'P', 'L', 'S', 'P', 'S', 'L', 'S'],
    'Pinball: pairs bounce between sides; mix 5/2/3; fair gap 128 px',
    'Pairs bounce left and right. Chase the open side.',
  ),
  gentleRow(
    'RAPID RELAY', '急速接力', 'step',
    ['S', 'L', 'S', 'L', 'S', 'P', 'L', 'S', 'L', 'S'],
    'Rapid Relay: step singles with a fast relay; mix 5/1/4; fair gap 128 px',
    'Step through the singles. Do not chase the beams.',
  ),
  gentleRow(
    'GHOST LANE', '幽灵车道', 'center-hold',
    ['P', 'S', 'L', 'S', 'P', 'L', 'S', 'L', 'S', 'S'],
    'Ghost Lane: pairs keep the centre open; mix 5/2/3; fair gap 128 px',
    'Pairs leave the middle lane free. Stay centred.',
  ),
  gentleRow(
    'OVERLAP', '重叠交错', 'pair-shift',
    ['S', 'P', 'L', 'S', 'L', 'S', 'P', 'L', 'S', 'S'],
    'Overlap: pairs shift with the laser count; mix 5/2/3; fair gap 128 px',
    'Sweeps overlap the pairs. Keep the free lane.',
  ),
  gentleRow(
    'SIDEWINDER', '侧风蛇行', 'outer',
    ['S', 'S', 'L', 'S', 'L', 'P', 'L', 'S', 'S', 'L'],
    'Sidewinder: outer singles weave with lasers; mix 5/1/4; fair gap 128 px',
    'Outer blocks and lasers weave. Move side to side.',
  ),
  gentleRow(
    'FOCUS FIRE', '聚焦火力', 'stair',
    ['L', 'S', 'S', 'S', 'L', 'P', 'S', 'L', 'S', 'L'],
    'Focus Fire: stairs under steady beams; mix 5/1/4; fair gap 128 px',
    'Keep your moves small under the beams.',
  ),
  gentleRow(
    'CROSS HATCH', '交叉网纹', 'pair-alt',
    ['S', 'L', 'P', 'S', 'S', 'L', 'P', 'S', 'S', 'S'],
    'Cross Hatch: pairs alternate sides; mix 5/2/3; fair gap 128 px',
    'Cross the open side before the next pair.',
  ),
  gentleRow(
    'LAST BEAT', '最后节拍', 'pair-hold',
    ['S', 'L', 'S', 'L', 'S', 'P', 'L', 'S', 'L', 'S'],
    'Last Beat: pairs hold their open lane; mix 5/1/4; fair gap 128 px',
    'Hold the open lane through the beat.',
  ),
  gentleRow(
    'TIGHT SPIRAL', '紧致螺旋', 'center-hold',
    ['S', 'L', 'P', 'S', 'L', 'S', 'P', 'S', 'L', 'S'],
    'Tight Spiral: pairs keep the centre open; mix 5/2/3; fair gap 128 px',
    'The centre lane is your anchor. Stay near it.',
  ),
  gentleRow(
    'NIGHT RUN', '夜行', 'step',
    ['P', 'S', 'L', 'S', 'L', 'P', 'S', 'L', 'S', 'S'],
    'Night Run: step singles in the dark; mix 5/2/3; fair gap 128 px',
    'Read each gap early and move once.',
  ),
  gentleRow(
    'ZERO HOUR', '零时', 'pair-shift',
    ['S', 'S', 'L', 'S', 'L', 'P', 'L', 'S', 'S', 'L'],
    'Zero Hour: pairs shift with each laser; mix 5/1/4; fair gap 128 px',
    'Keep calm. Follow the pair shift.',
  ),
  gentleRow(
    'STARFALL', '星陨', 'outer',
    ['P', 'S', 'L', 'S', 'L', 'P', 'S', 'L', 'S', 'S'],
    'Starfall: outer singles fall with pairs; mix 5/2/3; fair gap 128 px',
    'Outer blocks fall like stars. Use the middle gap.',
  ),
  gentleRow(
    'SINGULARITY', '奇点', 'pair-alt',
    ['S', 'S', 'L', 'S', 'L', 'P', 'L', 'S', 'S', 'L'],
    'Singularity: pairs alternate sides around the core; mix 5/1/4; fair gap 128 px',
    'Pairs pull to both sides. Cross behind the beam.',
  ),
  gentleRow(
    'RED HORIZON', '赤色地平线', 'center-hold',
    ['L', 'S', 'P', 'S', 'L', 'S', 'S', 'P', 'L', 'S'],
    'Red Horizon: pairs hold the centre lane open; mix 5/2/3; fair gap 128 px',
    'Stay near the middle and watch the sweep.',
  ),
  gentleRow(
    'GRAND GATE', '终极大闸', 'step',
    ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'L', 'P', 'L', 'L', 'P', 'L', 'L', 'P', 'L', 'L', 'L', 'L'],
    'Grand Gate: the long gentle cycle; mix 13/3/9 (52/12/36); fair gap 128 px',
    'One long gentle run. Keep your lane and breathe.',
  ),
];

function buildLevel(id: number): LevelDef {
  const row = ROWS[id - 1];
  const allowed = row.allowed;
  const patterns = allowed.filter((c): c is PatternCode => (ALL_PATTERNS as readonly string[]).includes(c));
  const mechanics = allowed.filter((c): c is MechanicCode => (ALL_MECHANICS as readonly string[]).includes(c) || c === 'GT');
  return {
    id,
    name: row.name,
    ...(row.nameZh ? { nameZh: row.nameZh } : {}),
    target: targetFor(id),
    speed: row.v ?? speedFormulaFor(id),
    interval: row.s ?? spawnIntervalFor(id),
    multiplier: multiplierForLevel(id),
    difficulty: difficultyFor(id),
    silver: silverFor(id),
    gold: goldFor(id),
    allowed,
    patterns,
    mechanics,
    twist: row.twist,
    intro: row.intro,
    solo: row.solo,
    gauntlet: row.gauntlet,
    tip: row.tip,
    mgGap: row.mgGap ?? mgGapFor(id),
    wallGap: row.wallGap ?? 280,
    opening: id === 1,
    ...(row.pattern ? { pattern: row.pattern } : {}),
    ...(row.patternData ? { patternData: row.patternData } : {}),
    ...(row.fairGap !== undefined || row.patternData ? { fairGap: row.patternData?.fairGap ?? row.fairGap } : {}),
    ...(row.bossSlot ? { bossSlot: row.bossSlot } : {}),
    ...(row.boss3 ? { boss3: true } : {}),
    ...(row.boss4 ? { boss4: true } : {}),
    ...(row.boss5 ? { boss5: true } : {}),
    ...(row.mix
      ? {
          mix: row.mix,
          mixShare: {
            solo: row.mix.solo / row.mix.per,
            pair: row.mix.pair / row.mix.per,
            laser: row.mix.laser / row.mix.per,
          },
          star3Share: LATE_STAR3_SHARE,
          star3Time: star3TimeFor(id),
        }
      : {}),
    ...(row.laserShare !== undefined ? { laserShare: row.laserShare } : {}),
    ...(row.pairShare !== undefined ? { pairShare: row.pairShare } : {}),
    ...(row.laserMinGap !== undefined ? { laserMinGap: row.laserMinGap } : {}),
  };
}

export const LEVELS_TABLE: readonly LevelDef[] = Array.from({ length: MAX_LEVEL }, (_, i) => buildLevel(i + 1));

export function getLevel(id: number): LevelDef {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.round(id)));
  return LEVELS_TABLE[n - 1];
}

/* -------------------------------------------------------------------------- */
/* Campaign scoring and rewards                                               */
/* -------------------------------------------------------------------------- */

export const CAMPAIGN_SCORING = {
  /** 100 x m(L) per full second alive. */
  perSecond: 100,
  star: 250,
  shield: 100,
  token: 100,
  bombPerHazard: 10,
  starInterval: 2.0,
  tokenFirst: 7,
  tokenGap: 11,
  /** Last seconds of the level shown as the red hatched danger zone. */
  dangerSeconds: 12,
  dangerSecondsFinal: 15,
  shardsFirstClear: 20,
  shardsPerNewStar: 10,
  dailyScore: 5000,
  dailyShards: 25,
  shardsTotal: 1500,
} as const;

export type RewardKind = 'theme';

export interface LevelReward {
  kind: RewardKind;
  id: string;
  /** Card label, for example "NEON VOID THEME". */
  label: string;
}

/** Level-only theme rewards, free and granted on the first clear. */
export const LEVEL_REWARDS: Readonly<Record<number, LevelReward>> = {
  10: { kind: 'theme', id: 'neonvoid', label: 'NEON VOID THEME' },
  25: { kind: 'theme', id: 'emberdusk', label: 'EMBER DUSK THEME' },
};

/** Level-only themes and the level that grants them. Existing 4 themes are free. */
export const THEME_UNLOCK_LEVELS: Readonly<Record<string, number>> = {
  midnight: 0,
  magenta: 0,
  teal: 0,
  blood: 0,
  neonvoid: 10,
  emberdusk: 25,
};

export const themeRewardKey = (id: string): string => `theme:${id}`;

export const COPY = {
  subtitle: 'DODGE. SURVIVE. REPEAT.',
  infiniteTitle: 'INFINITE',
  infiniteLine: 'Play until you get hit.',
  infiniteSub: 'Gets faster the longer you last.',
  campaignTitle: 'CAMPAIGN',
  campaignLine: `${MAX_LEVEL} levels. New hazards as you go.`,
  lockedTitle: 'LOCKED',
  lockedBody: (level: number) => `Clear Level ${level} to open this level.`,
} as const;

/** Which level must be cleared to open a level: Level 1 is open, clearing L opens L+1.
 *  Levels 61-100 need the new-version L60 clear flag so old 60-level saves keep
 *  every star but start the late set locked. */
export function isLevelOpen(id: number, cleared: ReadonlySet<number>, lateUnlocked?: boolean): boolean {
  if (id <= 1) return true;
  if (id >= LATE_LEVEL_START) {
    let hasLate = lateUnlocked;
    if (hasLate === undefined) {
      hasLate = false;
      for (const n of cleared) if (n >= LATE_LEVEL_START) { hasLate = true; break; }
    }
    if (!hasLate) return false;
  }
  return cleared.has(id - 1);
}

/** First level that is not cleared yet (1..100), or null when all open levels are cleared. */
export function nextLevelFor(cleared: ReadonlySet<number>, lateUnlocked?: boolean): number | null {
  let hasLate = lateUnlocked;
  if (hasLate === undefined) {
    hasLate = false;
    for (const n of cleared) if (n >= LATE_LEVEL_START) { hasLate = true; break; }
  }
  for (let i = 1; i <= MAX_LEVEL; i++) {
    if (i >= LATE_LEVEL_START && !hasLate) return null;
    if (!cleared.has(i)) return i;
  }
  return null;
}
