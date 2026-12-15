/**
 * NEON DODGE campaign: 30 typed levels, difficulty formulas, gauntlet scripts,
 * unlock tiers and the campaign copy. All numbers come from the campaign spec.
 */

export type PatternCode = 'SG' | 'PR' | 'WG' | 'FS' | 'CO' | 'ST' | 'DG' | 'DR' | 'DS' | 'CC';
export type MechanicCode = 'MG' | 'BN' | 'LS' | 'SP' | 'GT' | 'CG' | 'HM' | 'BL' | 'GW' | 'FN' | 'MF' | 'SZ';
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
  | { t: number; wave: 1 | 2 | 3; code: 'BL'; duration: number }
  | { t: number; wave: 1 | 2 | 3; code: 'FS'; lane: number; count: number; spacing: number }
  | { t: number; wave: 1 | 2 | 3; code: 'GW'; centre: number; active: number }
  | { t: number; wave: 1 | 2 | 3; code: 'DG'; gaps: ReadonlyArray<{ centre: number; gap: number }> }
  | {
      t: number;
      wave: 1 | 2 | 3;
      code: 'MF';
      gaps: ReadonlyArray<{ centre: number; gap: number }>;
      preview: number;
      flip: number;
    }
  | { t: number; wave: 1 | 2 | 3; code: 'SZ'; x: number; width: number; duration: number }
  | { t: number; wave: 1 | 2 | 3; code: 'HM'; speedScale: number; maxLateral: number; lockY: number };

export interface LevelDef {
  id: number;
  name: string;
  /** Target seconds T(L) = round(40 + 1.2(L-1)). */
  target: number;
  /** Hazard speed v(L), units per second. */
  speed: number;
  /** Spawn interval s(L), seconds. */
  interval: number;
  /** Score multiplier m(L) = 1 + 0.05(L-1). */
  multiplier: number;
  /** Difficulty D(L) = 1.06^(L-1). */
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
}

export const MAX_LEVEL = 30;
export const MAX_STARS = 90;
export const FIELD_WIDTH = 1000;
export const FIELD_HEIGHT = 1000;

/** D(L) = 1.06^(L-1). */
export function difficultyFor(level: number): number {
  return Math.pow(1.06, Math.max(0, level - 1));
}

/** T(L) = round(40 + 1.2(L-1)). */
export function targetFor(level: number): number {
  return Math.round(40 + 1.2 * (level - 1));
}

/** m(L) = 1 + 0.05(L-1). */
export function multiplierForLevel(level: number): number {
  return Math.round((1 + 0.05 * (level - 1)) * 100) / 100;
}

/** s(L) = max(0.40, 1.10 x 0.9635^(L-1)). */
export function spawnIntervalFor(level: number): number {
  return Math.max(0.4, 1.1 * Math.pow(0.9635, level - 1));
}

/** round5(320 x 1.0465^(L-1)); the design table lists a few hand-rounded values. */
export function speedFormulaFor(level: number): number {
  return Math.round((320 * Math.pow(1.0465, level - 1)) / 5) * 5;
}

export function silverFor(level: number): number {
  return Math.round((multiplierForLevel(level) * targetFor(level) * 131.25) / 100) * 100;
}

export function goldFor(level: number): number {
  return Math.round((multiplierForLevel(level) * targetFor(level) * 178.125) / 100) * 100;
}

/** 1 star = clear; +1 for Silver; +1 for Gold (Gold gives all 3). */
export function starsForScore(level: number, score: number): number {
  if (score >= goldFor(level)) return 3;
  if (score >= silverFor(level)) return 2;
  return 1;
}

/** MG gap width by level: 280 (L3-9), 260 (L10-19), 240 (L20-29), 230 (L30). */
export function mgGapFor(level: number): number {
  if (level >= 30) return 230;
  if (level >= 20) return 240;
  if (level >= 10) return 260;
  return 280;
}

const P = (...codes: LevelCode[]): readonly LevelCode[] => codes;
const M = (...codes: MechanicCode[]): readonly MechanicCode[] => codes;

const ALL_PATTERNS: readonly PatternCode[] = ['SG', 'PR', 'WG', 'FS', 'CO', 'ST', 'DG', 'DR', 'DS', 'CC'];
const ALL_MECHANICS: readonly MechanicCode[] = M('MG', 'BN', 'LS', 'SP', 'CG', 'HM', 'BL', 'GW', 'FN', 'MF', 'SZ');
const ALL_NON_GT: readonly LevelCode[] = [...ALL_PATTERNS, ...ALL_MECHANICS];

const L11_19_SET: readonly LevelCode[] = [
  'SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'ST', 'DG', 'CG', 'HM', 'BL', 'DR', 'GW', 'DS',
];

interface Row {
  name: string;
  /** v from the design table (rounded values as printed). */
  v: number;
  s: number;
  allowed: readonly LevelCode[];
  twist: string;
  intro: LevelIntro | null;
  solo: { code: MechanicCode; duration: number } | null;
  gauntlet: GauntletDef | null;
  tip: string;
  mgGap?: number;
  wallGap?: number;
}

/* -------------------------------------------------------------------------- */
/* Gauntlets (hand-scripted, fixed gap centres)                               */
/* -------------------------------------------------------------------------- */

const gauntlet10: GauntletDef = {
  window: 12,
  calm: 2,
  speed: 480,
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

const gauntlet20: GauntletDef = {
  window: 12,
  calm: 2,
  speed: 760,
  start: (target) => target - 12 - 2,
  entries: [
    { t: 0.0, wave: 1, code: 'CG', fixedGap: 300, fixedCentre: 380, closeGap: 280, closeCentre: 640 },
    { t: 1.2, wave: 1, code: 'BN', x: 400 },
    { t: 2.4, wave: 1, code: 'PR', centre: 560 },
    { t: 4.0, wave: 2, code: 'LS', side: 'right', warn: 1.0, sweep: 2.4 },
    { t: 4.0, wave: 2, code: 'SG', x: 240 },
    { t: 8.0, wave: 3, code: 'BL', duration: 2.5 },
    { t: 8.2, wave: 3, code: 'FS', lane: 220, count: 4, spacing: 0.32 },
    { t: 8.5, wave: 3, code: 'GW', centre: 680, active: 3.5 },
    { t: 9.4, wave: 3, code: 'DG', gaps: [{ centre: 320, gap: 280 }, { centre: 680, gap: 280 }] },
  ],
  lastSpawn: 9.4,
  clearBy: 12.0,
};

const gauntlet30: GauntletDef = {
  window: 15,
  calm: 3,
  speed: 1195,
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
    { t: 4.6, wave: 2, code: 'HM', speedScale: 0.55, maxLateral: 140, lockY: 520 },
    { t: 6.0, wave: 2, code: 'CG', fixedGap: 240, fixedCentre: 620, closeGap: 240, closeCentre: 380 },
    { t: 8.6, wave: 3, code: 'SZ', x: 300, width: 180, duration: 4.0 },
    { t: 8.9, wave: 3, code: 'SP', centre: 300 },
    { t: 9.8, wave: 3, code: 'GW', centre: 380, active: 4.0 },
    { t: 10.6, wave: 3, code: 'DG', gaps: [{ centre: 380, gap: 230 }, { centre: 680, gap: 230 }] },
  ],
  lastSpawn: 10.6,
  clearBy: 15.0,
};

export const GAUNTLETS: Readonly<Record<number, GauntletDef>> = {
  10: gauntlet10,
  20: gauntlet20,
  30: gauntlet30,
};

/* -------------------------------------------------------------------------- */
/* Level table (numbers from the design table and formulas)                   */
/* -------------------------------------------------------------------------- */

const ROWS: readonly Row[] = [
  {
    name: 'FIRST LIGHT', v: 320, s: 1.10, allowed: P('SG'),
    twist: 'No hazard 1.5 s; first 10 s one SG every 1.4 s centred x 350-650',
    intro: null, solo: null, gauntlet: null, tip: 'Stay near the middle and grab the gold stars.', wallGap: 280,
  },
  {
    name: 'SIDE STEP', v: 335, s: 1.06, allowed: P('SG', 'PR'),
    twist: 'Pairs only, gap 320',
    intro: null, solo: null, gauntlet: null, tip: 'Line up with the gap before the pair arrives.', wallGap: 280,
  },
  {
    name: 'MOVING GAP', v: 350, s: 1.02, allowed: P('SG', 'MG'),
    twist: 'New MG, solo 12 s, gap 280',
    intro: { title: 'NEW: MOVING GAP', line: 'The gap slides. Follow it across.' }, solo: { code: 'MG', duration: 12 }, gauntlet: null,
    tip: 'The gap slides at 180 units per second. Move with it.', wallGap: 280,
  },
  {
    name: 'HOLD THE LINE', v: 365, s: 0.98, allowed: P('SG', 'PR', 'WG', 'MG'),
    twist: 'Static wall returns, gap 280; MG gap 260',
    intro: null, solo: null, gauntlet: null, tip: 'Read the gap early, then hold your line.', mgGap: 260, wallGap: 280,
  },
  {
    name: 'BOUNCE', v: 385, s: 0.95, allowed: P('SG', 'PR', 'WG', 'MG', 'BN'),
    twist: 'New BN, solo 12 s',
    intro: { title: 'NEW: BOUNCING HAZARD', line: 'It falls, bounces up, then falls again.' }, solo: { code: 'BN', duration: 12 }, gauntlet: null,
    tip: 'The bouncer rises once before it falls again. Wait it out.', wallGap: 280,
  },
  {
    name: 'FAST LANE', v: 400, s: 0.91, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS'),
    twist: 'FS: 4 hazards 0.32 s apart same lane',
    intro: null, solo: null, gauntlet: null, tip: 'Fast streams stay in one lane. Leave that lane early.', wallGap: 280,
  },
  {
    name: 'LASER LINE', v: 420, s: 0.88, allowed: P('SG', 'PR', 'MG', 'FS', 'LS'),
    twist: 'New LS, solo 12 s: one LS per 4 s, SG filler',
    intro: { title: 'NEW: LASER SWEEP', line: 'Stay out of the amber beam.' }, solo: { code: 'LS', duration: 12 }, gauntlet: null,
    tip: 'Watch the countdown bar. The beam only hurts after the warning.', wallGap: 280,
  },
  {
    name: 'CROSSFIRE', v: 440, s: 0.85, allowed: P('SG', 'PR', 'WG', 'BN', 'FS', 'LS', 'CO'),
    twist: 'New CO; LS only with SG or PR',
    intro: null, solo: null, gauntlet: null, tip: 'During a laser sweep only singles and pairs spawn.', wallGap: 280,
  },
  {
    name: 'SPLIT DECISION', v: 460, s: 0.82, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'SP'),
    twist: 'New SP, solo 12 s',
    intro: { title: 'NEW: SPLITTING HAZARD', line: 'A wide block splits in two. Aim for the gap.' }, solo: { code: 'SP', duration: 12 }, gauntlet: null,
    tip: 'Follow the cyan chevron into the middle gap.', wallGap: 280,
  },
  {
    name: 'GAUNTLET I', v: 480, s: 0.79, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'GT'),
    twist: '12 s gauntlet, 2 s calm',
    intro: { title: 'NEW: GAUNTLET', line: 'A scripted rush. Three waves, then calm.' }, solo: null, gauntlet: gauntlet10,
    tip: 'Three waves, three pips. Follow the open gap each wave.', wallGap: 280,
  },
  {
    name: 'SHRINK', v: 505, s: 0.76,
    allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'ST'),
    twist: 'Gap shrinks 300 to 230 over 1.2 s',
    intro: null, solo: null, gauntlet: null, tip: 'A shrinking gap closes from 300 to 230. Keep centred.', wallGap: 280,
  },
  {
    name: 'COLLAPSE', v: 525, s: 0.73, allowed: P('SG', 'PR', 'WG', 'MG', 'CO', 'CG'),
    twist: 'New CG, solo 14 s',
    intro: { title: 'NEW: COLLAPSING GAP', line: 'The second gap closes. Take the fixed gap.' }, solo: { code: 'CG', duration: 14 }, gauntlet: null,
    tip: 'The closing gap shuts over 1.2 s. Aim for the fixed gap.', wallGap: 280,
  },
  {
    name: 'GAP DANCE', v: 550, s: 0.70, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'CO', 'CG'),
    twist: 'MG and CG alternate',
    intro: null, solo: null, gauntlet: null, tip: 'Moving gaps and collapsing gaps alternate. Reset your lane.', wallGap: 280,
  },
  {
    name: 'HOMING', v: 575, s: 0.68, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'CO', 'HM'),
    twist: 'New HM, solo 12 s, max 1',
    intro: { title: 'NEW: HOMING MOTE', line: 'It steers toward you, then locks its lane.' }, solo: { code: 'HM', duration: 12 }, gauntlet: null,
    tip: 'The mote stops steering at the lock ring. Step aside after it.', wallGap: 280,
  },
  {
    name: 'DOUBLE GAP', v: 605, s: 0.65, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'ST', 'DG', 'CG', 'HM'),
    twist: 'New DG: gaps >= 220, centres >= 300 apart',
    intro: null, solo: null, gauntlet: null, tip: 'Two gaps, one wall. Pick the nearest gap early.', wallGap: 280,
  },
  {
    name: 'LIGHTS OUT', v: 630, s: 0.63, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'SP', 'CO', 'HM', 'BL'),
    twist: 'One 3.0 s blackout at t=16 s',
    intro: { title: 'NEW: BLACKOUT', line: 'Lights out. Watch the outlines and chevrons.' }, solo: null, gauntlet: null,
    tip: 'During blackout, hazards glow red and gaps show chevrons.', wallGap: 280,
  },
  {
    name: 'DRIFT', v: 660, s: 0.61, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'CG', 'HM', 'DR'),
    twist: 'New DR: gap drifts 120 u/s, bounces at x 250/750',
    intro: null, solo: null, gauntlet: null, tip: 'The drifting gap moves at 120 units per second. Chase it.', wallGap: 280,
  },
  {
    name: 'GRAVITY', v: 690, s: 0.58, allowed: P('SG', 'PR', 'WG', 'BN', 'SP', 'CO', 'DR', 'GW'),
    twist: 'New GW, solo 12 s, max 1',
    intro: { title: 'NEW: GRAVITY WELL', line: 'It pulls loose hazards off their lane.' }, solo: { code: 'GW', duration: 12 }, gauntlet: null,
    tip: 'Free hazards bend toward the well. Walls do not.', wallGap: 280,
  },
  {
    name: 'CROSSWIND', v: 725, s: 0.56, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'CG', 'HM', 'DR', 'GW', 'DS'),
    twist: 'DS: 5 hazards 0.30 s apart, drift 90 u/s',
    intro: null, solo: null, gauntlet: null, tip: 'Diagonal streams drift sideways. Track the whole line.', wallGap: 280,
  },
  {
    name: 'GAUNTLET II', v: 760, s: 0.54, allowed: [...L11_19_SET, 'CC', 'GT'],
    twist: '12 s gauntlet, 2 s calm',
    intro: { title: 'NEW: GAUNTLET II', line: 'A blackout, a laser and a well in one rush.' }, solo: null, gauntlet: gauntlet20,
    tip: 'Wave three stacks a blackout, a stream and a gravity well.', wallGap: 280,
  },
  {
    name: 'SPIN', v: 795, s: 0.52, allowed: P('SG', 'PR', 'WG', 'MG', 'LS', 'CO', 'FN'),
    twist: 'New FN, solo 15 s, one per 6 s',
    intro: { title: 'NEW: ROTATING FAN', line: 'Stay outside the spinning arms.' }, solo: { code: 'FN', duration: 15 }, gauntlet: null,
    tip: 'Stay outside 360 units from the hub while the fan spins.', wallGap: 280,
  },
  {
    name: 'SPIN CYCLE', v: 830, s: 0.50, allowed: P('SG', 'PR', 'WG', 'MG', 'BN', 'FS', 'ST', 'DG', 'CG', 'DR', 'SP', 'FN'),
    twist: 'FN mixes with gaps; no wall during FN; 0.8 s clear after',
    intro: null, solo: null, gauntlet: null, tip: 'No walls while the fan is out. Use the fan lane.', wallGap: 280,
  },
  {
    name: 'MIRROR', v: 870, s: 0.49, allowed: P('SG', 'PR', 'WG', 'MG', 'DG', 'CO', 'MF'),
    twist: 'New MF, solo 14 s',
    intro: { title: 'NEW: MIRROR FLIP', line: 'The wall flips left to right mid-fall.' }, solo: { code: 'MF', duration: 14 }, gauntlet: null,
    tip: 'Watch the ghost wall. The real gaps flip to the mirrored side.', wallGap: 280,
  },
  {
    name: 'TIGHTEN', v: 910, s: 0.47, allowed: P('SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'ST', 'DG', 'DR', 'CG', 'HM', 'GW', 'CC', 'MF'),
    twist: 'All gap tools in one pool',
    intro: null, solo: null, gauntlet: null, tip: 'Every gap tool is in play. Read each wall before you commit.', wallGap: 280,
  },
  {
    name: 'OVERDRIVE LANE', v: 950, s: 0.45, allowed: P('SG', 'PR', 'FS', 'DS', 'BN', 'HM', 'SZ'),
    twist: 'New SZ, solo 14 s, no walls during SZ',
    intro: { title: 'NEW: SPEED ZONE', line: 'Hazards inside fall faster. Stay outside.' }, solo: { code: 'SZ', duration: 14 }, gauntlet: null,
    tip: 'Amber lane speeds hazards up by 1.35x. Fight outside it.', wallGap: 280,
  },
  {
    name: 'FULL MIX', v: 995, s: 0.43, allowed: ALL_NON_GT,
    twist: 'Full pool; caps 2 BL, 1 FN, 1 GW, 1 MF, 1 SZ',
    intro: null, solo: null, gauntlet: null, tip: 'Everything is in the pool. Keep one lane open and watch warnings.', wallGap: 280,
  },
  {
    name: 'PRESSURE', v: 1040, s: 0.42, allowed: ALL_NON_GT.filter((c) => c !== 'SG'),
    twist: 'Every spawn is PR or harder',
    intro: null, solo: null, gauntlet: null, tip: 'No single blocks here. Every spawn demands a real move.', wallGap: 280,
  },
  {
    name: 'DARK MATTER', v: 1090, s: 0.40, allowed: ALL_NON_GT.filter((c) => c !== 'FN'),
    twist: 'Scripted BL 15-18 s and 45-48 s; GW every 8 s',
    intro: null, solo: null, gauntlet: null, tip: 'Two blackouts and a well every eight seconds. Hold your lane.', wallGap: 280,
  },
  {
    name: 'FINAL EXAM', v: 1140, s: 0.40, allowed: ALL_NON_GT,
    twist: 'Full random pool, no calm',
    intro: null, solo: null, gauntlet: null, tip: 'The full pool, no calm. Stay calm and follow the warnings.', wallGap: 280,
  },
  {
    name: 'REDLINE GAUNTLET', v: 1195, s: 0.40, allowed: [...ALL_NON_GT, 'GT'],
    twist: '15 s gauntlet, 3 s calm',
    intro: { title: 'NEW: REDLINE GAUNTLET', line: 'Fifteen seconds. Every tool in one run.' }, solo: null, gauntlet: gauntlet30,
    tip: 'Wave one moves fast, wave two flips, wave three stacks zones.', wallGap: 280,
  },
];

function buildLevel(id: number): LevelDef {
  const row = ROWS[id - 1];
  const allowed = row.allowed;
  const patterns = allowed.filter((c): c is PatternCode => (ALL_PATTERNS as readonly string[]).includes(c));
  const mechanics = allowed.filter((c): c is MechanicCode => (ALL_MECHANICS as readonly string[]).includes(c) || c === 'GT');
  return {
    id,
    name: row.name,
    target: targetFor(id),
    speed: row.v,
    interval: row.s,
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

export type RewardKind = 'skin' | 'theme';

export interface LevelReward {
  kind: RewardKind;
  id: string;
  /** Card label, for example "VOLT SKIN". */
  label: string;
}

/** Level-only cosmetics, free and granted on the first clear. */
export const LEVEL_REWARDS: Readonly<Record<number, LevelReward>> = {
  10: { kind: 'theme', id: 'neonvoid', label: 'NEON VOID THEME' },
  15: { kind: 'skin', id: 'volt', label: 'VOLT SKIN' },
  20: { kind: 'skin', id: 'aurora', label: 'AURORA SKIN' },
  25: { kind: 'theme', id: 'emberdusk', label: 'EMBER DUSK THEME' },
  30: { kind: 'skin', id: 'nova', label: 'NOVA SKIN' },
};

/** Shop skins gated by campaign level (shards still buy them once open). */
export const SKIN_UNLOCK_LEVELS: Readonly<Record<string, number>> = {
  classic: 1,
  ember: 3,
  violet: 6,
  lime: 9,
  solar: 12,
  panda: 15,
  magma: 18,
  ice: 21,
  prism: 24,
  star: 27,
  volt: 15,
  aurora: 20,
  nova: 30,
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
export const skinRewardKey = (id: string): string => `skin:${id}`;

export const COPY = {
  subtitle: 'DODGE. SURVIVE. REPEAT.',
  infiniteTitle: 'INFINITE',
  infiniteLine: 'Play until you get hit.',
  infiniteSub: 'Gets faster the longer you last.',
  campaignTitle: 'CAMPAIGN',
  campaignLine: '30 levels. New hazards as you go.',
  lockedTitle: 'LOCKED',
  lockedBody: (level: number) => `Clear Level ${level} to open this level.`,
} as const;

/** Which level must be cleared to open a level: Level 1 is open, clearing L opens L+1. */
export function isLevelOpen(id: number, cleared: ReadonlySet<number>): boolean {
  if (id <= 1) return true;
  return cleared.has(id - 1);
}

/** First level that is not cleared yet (1..30), or null when all 30 levels are cleared. */
export function nextLevelFor(cleared: ReadonlySet<number>): number | null {
  for (let i = 1; i <= MAX_LEVEL; i++) if (!cleared.has(i)) return i;
  return null;
}
