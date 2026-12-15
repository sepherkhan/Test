/**
 * Pure QUICK MATCH level-mechanic timeline: no DOM, no rendering, no timers and no Math.random.
 *
 * - One deterministic timeline per match seed, built once. It covers the full campaign
 *   mechanic pool (all 19 non-gauntlet codes) in a fixed teaching order, then keeps
 *   rotating every code with seeded shuffle bags until the 300 s round cap.
 * - Every event has a warning phase of at least 0.6 s before it acts, a fixed active
 *   window, a hazard cost of at most 7 and fair gap widths (>= 230, >= 220 for double
 *   gaps). Events never overlap, so the 7-hazard cap and "one new mechanic at a time"
 *   hold by construction.
 * - The timeline uses its own salted mulberry32 stream from the 16-bit match seed. It
 *   never reads or advances the duel hazard RNG, so both players get the same mechanics
 *   at the same times and the hazard timeline stays unchanged.
 * - `stepQuickMechanics` is the hot path: it reuses one modifier block and allocates
 *   nothing. Pure helpers let the sim recompute moving gaps and flips from a hazard's
 *   own local elapsed time when Slow or Freeze changes that hazard's motion.
 *
 * See docs/QUICK_MATCH_POWERUPS.md for the full design.
 */

import { QUICK } from '../../hosting/leaderboard-rules.js';
import { DIFFICULTY } from './config';
import { MECH } from './mechanics';
import { normalizeQuickPowerSeed } from './quickPowerups';
import { speedFor } from './spawner';

/** All 19 non-gauntlet campaign codes. */
export type QuickMechCode =
  | 'SG'
  | 'PR'
  | 'WG'
  | 'FS'
  | 'CO'
  | 'ST'
  | 'DG'
  | 'DR'
  | 'DS'
  | 'CC'
  | 'MG'
  | 'BN'
  | 'LS'
  | 'SP'
  | 'CG'
  | 'HM'
  | 'FN'
  | 'MF'
  | 'SZ';

/** Hazard shape the sim should build or modify for a mechanic. */
export type QuickMechHazard =
  | 'block'
  | 'pair'
  | 'wall'
  | 'stream'
  | 'corridor'
  | 'shrink-wall'
  | 'double-gap-wall'
  | 'drift-wall'
  | 'diagonal-stream'
  | 'narrow-corridor'
  | 'moving-gap-wall'
  | 'bouncer'
  | 'laser'
  | 'splitter'
  | 'collapsing-wall'
  | 'homing'
  | 'fan'
  | 'mirror-wall'
  | 'zone';

export type QuickMechPhase = 'idle' | 'warning' | 'active';
export type QuickMechTier = 'intro' | 'mix' | 'deep';

/** The full pool in teaching order. Every code appears once before any repeat. */
export const QUICK_MECH_INTRO: readonly QuickMechCode[] = [
  'SG',
  'PR',
  'WG',
  'MG',
  'BN',
  'FS',
  'CO',
  'ST',
  'LS',
  'SP',
  'CG',
  'DG',
  'HM',
  'DR',
  'DS',
  'CC',
  'FN',
  'MF',
  'SZ',
];

/** The full campaign mechanic pool (all 19 non-gauntlet codes). */
export const QUICK_MECH_CODES: readonly QuickMechCode[] = [
  'SG',
  'PR',
  'WG',
  'FS',
  'CO',
  'ST',
  'DG',
  'DR',
  'DS',
  'CC',
  'MG',
  'BN',
  'LS',
  'SP',
  'CG',
  'HM',
  'FN',
  'MF',
  'SZ',
];

export const QUICK_MECH = {
  /** First warning starts here; the opening 8.5 s has no scripted mechanic. */
  firstWarnAt: 8.5,
  /** Rest after an intro event before the next warning. */
  introGap: 0.9,
  /** Rest after a full-pool rotation event before the next warning. */
  mixGap: 1.2,
  /** Rest after a DEEP REDLINE event (240 s and later). */
  deepGap: 0.9,
  deepStart: DIFFICULTY.deepStart,
  maxHazards: DIFFICULTY.maxHazards,
  /** Minimum single gap width. */
  minGap: 230,
  /** Minimum double gap width. */
  minDoubleGap: 220,
  /** Minimum visible warning before a mechanic acts. */
  minWarning: 0.6,
  fieldW: 1000,
  fieldH: 1000,
  matchSeconds: QUICK.MATCH_MS / 1000,
  laserSafeLane: MECH.laser.safeLane,
  maxEvents: 120,
  seedSalt: 0x51ed270b,
} as const;

interface CodeSpec {
  readonly warn: number;
  readonly banner: string;
  readonly cost: number;
  readonly hazard: QuickMechHazard;
}

/** Warning lead, banner, max hazard cost and hazard shape per code. */
const SPEC: Readonly<Record<QuickMechCode, CodeSpec>> = {
  SG: { warn: 0.7, banner: 'BLOCK', cost: 1, hazard: 'block' },
  PR: { warn: 0.7, banner: 'PAIR', cost: 2, hazard: 'pair' },
  WG: { warn: 0.8, banner: 'GAP WALL', cost: 2, hazard: 'wall' },
  FS: { warn: 0.7, banner: 'FAST STREAM', cost: 4, hazard: 'stream' },
  CO: { warn: 0.7, banner: 'CORRIDOR', cost: 4, hazard: 'corridor' },
  ST: { warn: 0.8, banner: 'SHRINKING GAP', cost: 2, hazard: 'shrink-wall' },
  DG: { warn: 0.8, banner: 'DOUBLE GAP', cost: 3, hazard: 'double-gap-wall' },
  DR: { warn: 0.7, banner: 'DRIFTING GAP', cost: 2, hazard: 'drift-wall' },
  DS: { warn: 0.7, banner: 'DIAGONAL STREAM', cost: 5, hazard: 'diagonal-stream' },
  CC: { warn: 0.7, banner: 'NARROW CORRIDOR', cost: 4, hazard: 'narrow-corridor' },
  MG: { warn: 1.0, banner: 'MOVING GAP', cost: 2, hazard: 'moving-gap-wall' },
  BN: { warn: 0.7, banner: 'BOUNCER', cost: 1, hazard: 'bouncer' },
  LS: { warn: 1.1, banner: 'LASER INCOMING', cost: 1, hazard: 'laser' },
  SP: { warn: 0.8, banner: 'SPLITTER', cost: 2, hazard: 'splitter' },
  CG: { warn: 1.0, banner: 'COLLAPSING GAP', cost: 3, hazard: 'collapsing-wall' },
  HM: { warn: 0.8, banner: 'HOMING', cost: 1, hazard: 'homing' },
  FN: { warn: 1.2, banner: 'FAN INCOMING', cost: 1, hazard: 'fan' },
  MF: { warn: 0.75, banner: 'MIRROR', cost: 3, hazard: 'mirror-wall' },
  SZ: { warn: 1.5, banner: 'SPEED ZONE', cost: 1, hazard: 'zone' },
};

/** Campaign names for every mechanic code (shared by the duel HUD and Infinite HUD). */
export const QUICK_MECH_NAMES: Readonly<Record<QuickMechCode, string>> = {
  SG: SPEC.SG.banner,
  PR: SPEC.PR.banner,
  WG: SPEC.WG.banner,
  FS: SPEC.FS.banner,
  CO: SPEC.CO.banner,
  ST: SPEC.ST.banner,
  DG: SPEC.DG.banner,
  DR: SPEC.DR.banner,
  DS: SPEC.DS.banner,
  CC: SPEC.CC.banner,
  MG: SPEC.MG.banner,
  BN: SPEC.BN.banner,
  LS: SPEC.LS.banner,
  SP: SPEC.SP.banner,
  CG: SPEC.CG.banner,
  HM: SPEC.HM.banner,
  FN: SPEC.FN.banner,
  MF: SPEC.MF.banner,
  SZ: SPEC.SZ.banner,
};

export function quickMechName(code: QuickMechCode): string {
  return QUICK_MECH_NAMES[code] ?? code;
}

export interface QuickMechGap {
  readonly centre: number;
  readonly width: number;
}

/** One scheduled stage mechanic. All geometry is seeded and precomputed. */
export interface QuickMechEvent {
  readonly index: number;
  readonly code: QuickMechCode;
  readonly hazard: QuickMechHazard;
  readonly tier: QuickMechTier;
  /** Match time when the warning starts. */
  readonly warnAt: number;
  /** Match time when the mechanic becomes active (spawns or starts). */
  readonly at: number;
  /** Match time when the mechanic is gone; duration = end - at. */
  readonly end: number;
  /** Warning lead in seconds (at - warnAt), always >= 0.6. */
  readonly warningLead: number;
  /** Maximum hazards this event adds at once (1..5, always <= 7). */
  readonly cost: number;
  /** Short HUD banner text. */
  readonly banner: string;
  /** Primary centre, lane x, fan hub or zone x. */
  readonly x: number;
  /** Primary gap width (0 when the code has no gap). */
  readonly gap: number;
  /** Second gap width for DG, CG and double MF (0 when none). */
  readonly gap2: number;
  /** Precomputed starting gaps (1..2). */
  readonly gaps: readonly QuickMechGap[];
  /** Zone width (SZ) or laser width (LS); 0 otherwise. */
  readonly width: number;
  /** Hazard height (walls, blocks, bouncer, splitter, homing). */
  readonly height: number;
  /** Block width or arm width; 0 for walls. */
  readonly blockW: number;
  /** Number of blocks for streams/corridors or arms for FN; 0 otherwise. */
  readonly count: number;
  /** Seconds between stream blocks; 0 otherwise. */
  readonly spacing: number;
  /** Match hazard speed at `at` in world units per second. */
  readonly speed: number;
  /** Scripted speed scale relative to match speed (HM 0.55, SP 0.9, BN 1, ...). */
  readonly speedScale: number;
  /** Lateral speed for MG (180) or DR (120); diagonal stream vx for DS (90). */
  readonly lateral: number;
  /** Half-range for MG gap travel; 0 otherwise. */
  readonly range: number;
  /** Direction: -1 left/down, 0 none, 1 right. Laser sweep side and diagonal stream. */
  readonly dir: -1 | 0 | 1;
  /** Active duration in seconds (end - at). */
  readonly duration: number;
  /** Homing lock y (0 when not HM). */
  readonly lockY: number;
  /** Homing lateral steer speed (0 when not HM). */
  readonly maxLateral: number;
  /** Splitter split y (0 when not SP). */
  readonly splitY: number;
  /** Splitter child offset from centre (0 when not SP). */
  readonly splitOffset: number;
  /** True while random wall spawns should pause (LS, FN, SZ). */
  readonly blocksWalls: boolean;
}

/** Reused scalar modifiers for the current event. Updated in place by the step. */
export interface QuickMechModifiers {
  code: QuickMechCode | null;
  hazard: QuickMechHazard | null;
  phase: QuickMechPhase;
  warning: boolean;
  warnAt: number;
  at: number;
  end: number;
  warningLead: number;
  cost: number;
  blocksWalls: boolean;
  speed: number;
  speedScale: number;
  x: number;
  count: number;
  /** Current primary gap centre (moves for MG/DR, mirrors for MF, fixed otherwise). */
  gapCentre: number;
  /** Current primary gap width (shrinks for ST). */
  gapWidth: number;
  /** Current second gap centre (DG/CG/MF) or 0. */
  gap2Centre: number;
  /** Current second gap width (closes to 0 for CG) or 0. */
  gap2Width: number;
  /** MG/DR gap travel bounds; 0 otherwise. */
  gapMin: number;
  gapMax: number;
  /** Shrink / collapse progress 0..1 for ST and CG. */
  shrink: number;
  /** Split progress 0..1 for SP. */
  split: number;
  /** Laser sweep x and direction. */
  laserX: number;
  laserDir: -1 | 0 | 1;
  /** Safe lane for LS (far side, 160 wide); 0 for other codes. */
  safeLaneX: number;
  safeLaneWidth: number;
  /** Fan hub, angle and safe radius. */
  fanHubX: number;
  fanAngle: number;
  fanSafeRadius: number;
  /** Speed zone centre, width, factor and active flag. */
  zoneX: number;
  zoneWidth: number;
  zoneFactor: number;
  zoneActive: boolean;
  /** Mirror flip progress 0..1 and flipped flag. */
  mirrorFlip: number;
  mirrorFlipped: boolean;
  warnRemaining: number;
  warnProgress: number;
  activeProgress: number;
}

/** One player's reusable timeline cursor and modifier block (shared timeline data). */
export interface QuickMechState {
  seed: number;
  timeline: readonly QuickMechEvent[];
  time: number;
  /** Covering event index while warning/active, else -1. */
  index: number;
  /** Covering event while warning/active, else null. */
  event: QuickMechEvent | null;
  /** Next event whose warning has not started, or -1. */
  nextIndex: number;
  nextEvent: QuickMechEvent | null;
  phase: QuickMechPhase;
  warning: boolean;
  active: boolean;
  warnRemaining: number;
  activeRemaining: number;
  /** Progress 0..1 inside the current warning or active phase. */
  progress: number;
  /** True only on the step when an event's warning starts. */
  warned: boolean;
  /** True only on the step when an event becomes active. */
  started: boolean;
  /** True only on the step when the previous active event ends. */
  ended: boolean;
  modifiers: QuickMechModifiers;
}

const W = QUICK_MECH.fieldW;
const H = QUICK_MECH.fieldH;
const WALL_SPAWN_Y = -MECH.wallH / 2 - 24;
const WALL_CULL_Y = H + 70 + MECH.wallH / 2;
const LASER_SAFE = QUICK_MECH.laserSafeLane;

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Clamp a 0..1 progress value and snap floating point noise at the ends. */
function progressOf(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 1e-9) return 0;
  if (value >= 1 - 1e-9) return 1;
  return value;
}

function lerpNumber(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function easeInOut(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

/** 32-bit mix of the 16-bit match seed and the stage-mechanic salt. */
function stageSeed(seed: number): number {
  let x = (seed & 0xffff) ^ QUICK_MECH.seedSalt;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function fallDuration(speed: number): number {
  return Math.max(0.5, (WALL_CULL_Y - WALL_SPAWN_Y) / Math.max(1, speed));
}

/** Build one event with seeded geometry. Called only while precomputing the timeline. */
function makeEvent(
  index: number,
  code: QuickMechCode,
  warnAt: number,
  tier: QuickMechTier,
  rnd: () => number,
): QuickMechEvent {
  const spec = SPEC[code];
  const at = warnAt + spec.warn;
  const speed = Math.max(1, speedFor(at));
  const rand = (min: number, max: number): number => min + rnd() * (max - min);
  const direction = (): -1 | 1 => (rnd() < 0.5 ? -1 : 1);

  let x = W / 2;
  let gap = 0;
  let gap2 = 0;
  let gaps: QuickMechGap[] = [];
  let width = 0;
  let height = 0;
  let blockW = 0;
  let count = 0;
  let spacing = 0;
  let speedScale = 1;
  let lateral = 0;
  let range = 0;
  let dir: -1 | 0 | 1 = 0;
  let duration = fallDuration(speed);
  let lockY = 0;
  let maxLateral = 0;
  let splitY = 0;
  let splitOffset = 0;

  switch (code) {
    case 'SG': {
      x = rand(40, W - 40);
      blockW = 64;
      height = 44;
      break;
    }
    case 'PR': {
      gap = 280;
      blockW = 88;
      height = 48;
      x = rand(gap / 2 + blockW + 8, W - gap / 2 - blockW - 8);
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'WG': {
      gap = 280;
      height = MECH.wallH;
      x = rand(gap / 2 + 40, W - gap / 2 - 40);
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'FS': {
      x = rand(40, W - 40);
      count = 4;
      spacing = 0.32;
      blockW = 64;
      height = 44;
      duration = spacing * (count - 1) + fallDuration(speed);
      break;
    }
    case 'DS': {
      x = rand(40, W - 40);
      count = 5;
      spacing = 0.3;
      blockW = 64;
      height = 44;
      dir = direction();
      lateral = 90;
      duration = spacing * (count - 1) + fallDuration(speed);
      break;
    }
    case 'CO': {
      gap = 240;
      count = 4;
      height = 46;
      x = rand(150, W - 150);
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'CC': {
      gap = 230;
      count = 4;
      height = 46;
      x = rand(150, W - 150);
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'ST': {
      gap = 300;
      height = MECH.wallH;
      x = rand(200, W - 200);
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'DG': {
      gap = 230;
      gap2 = 230;
      height = MECH.wallH;
      const first = rand(gap / 2 + 20, W / 2 - gap / 2 - 20);
      x = first;
      gaps = [
        { centre: first, width: gap },
        { centre: first + 320, width: gap2 },
      ];
      break;
    }
    case 'DR': {
      gap = 280;
      height = MECH.wallH;
      x = rand(250, 750);
      dir = direction();
      lateral = 120;
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'MG': {
      gap = at < 30 ? 280 : at < 120 ? 260 : 240;
      height = MECH.wallH;
      const lo = gap / 2 + 120;
      const hi = W - gap / 2 - 120;
      x = rand(lo, hi);
      dir = direction();
      lateral = 180;
      range = (hi - lo) / 2;
      gaps = [{ centre: x, width: gap }];
      break;
    }
    case 'BN': {
      x = rand(60, W - 60);
      blockW = MECH.bouncer.w;
      height = MECH.bouncer.h;
      const startY = -MECH.bouncer.h / 2 - 24;
      const cullY = H + 70 + MECH.bouncer.h / 2;
      duration =
        (MECH.bouncer.bottom - startY) / speed +
        MECH.bouncer.pause1 +
        MECH.bouncer.riseTime +
        MECH.bouncer.pause2 +
        (cullY - MECH.bouncer.top) / (MECH.bouncer.secondScale * speed);
      break;
    }
    case 'LS': {
      dir = direction();
      width = MECH.laser.width;
      duration = MECH.laser.crossing;
      break;
    }
    case 'SP': {
      // Quick Match widens the splitter offset to 150 so the final gap is 230 (fair).
      gap = 230;
      blockW = MECH.splitter.w;
      height = MECH.splitter.h;
      splitY = MECH.splitter.splitY;
      splitOffset = 150;
      speedScale = MECH.splitter.firstScale;
      const reach = splitOffset + MECH.splitter.childW / 2 + 10;
      x = rand(reach, W - reach);
      gaps = [{ centre: x, width: gap }];
      const startY = -MECH.splitter.h / 2 - 24;
      const cullY = H + 70 + MECH.splitter.h / 2;
      const toSplit = (splitY - startY) / (speedScale * speed);
      const yAfterSplit = splitY + speedScale * speed * MECH.splitter.splitTime;
      const after = Math.max(0.1, (cullY - yAfterSplit) / speed);
      duration = toSplit + MECH.splitter.splitTime + after;
      break;
    }
    case 'CG': {
      gap = 280;
      gap2 = 260;
      height = MECH.wallH;
      const closeSide = direction();
      const fixedCentre = closeSide > 0 ? rand(190, 460) : rand(540, 810);
      const closeCentre = fixedCentre + closeSide * ((gap + gap2) / 2 + 100);
      x = fixedCentre;
      dir = closeSide;
      gaps = [
        { centre: fixedCentre, width: gap },
        { centre: closeCentre, width: gap2 },
      ];
      break;
    }
    case 'HM': {
      x = rand(60, W - 60);
      blockW = MECH.homing.w;
      height = MECH.homing.h;
      lockY = MECH.homing.lockY;
      maxLateral = MECH.homing.steer;
      speedScale = MECH.homing.firstScale;
      const startY = -MECH.homing.h / 2 - 24;
      const cullY = H + 70 + MECH.homing.h / 2;
      const toLock = (lockY - startY) / (speedScale * speed);
      const after = (cullY - lockY) / (MECH.homing.lockScale * speed);
      duration = toLock + after;
      break;
    }
    case 'FN': {
      x = rand(MECH.fan.hubMin, MECH.fan.hubMax);
      blockW = MECH.fan.armW;
      count = 3;
      range = MECH.fan.safe;
      duration = MECH.fan.active;
      break;
    }
    case 'MF': {
      height = MECH.wallH;
      if (rnd() < 0.5) {
        gap = 230;
        gap2 = 230;
        const first = rand(gap / 2 + 20, W / 2 - gap / 2 - 20);
        x = first;
        gaps = [
          { centre: first, width: gap },
          { centre: first + 320, width: gap2 },
        ];
      } else {
        gap = 280;
        const centre = rand(180, W - 180);
        x = centre;
        gaps = [{ centre, width: gap }];
      }
      break;
    }
    case 'SZ': {
      width = MECH.zone.width;
      x = rnd() < 0.5 ? rand(160, 340) : rand(660, 840);
      duration = MECH.zone.active;
      break;
    }
  }

  return {
    index,
    code,
    hazard: spec.hazard,
    tier,
    warnAt,
    at,
    end: at + duration,
    warningLead: spec.warn,
    cost: spec.cost,
    banner: spec.banner,
    x,
    gap,
    gap2,
    gaps,
    width,
    height,
    blockW,
    count,
    spacing,
    speed,
    speedScale,
    lateral,
    range,
    dir,
    duration,
    lockY,
    maxLateral,
    splitY,
    splitOffset,
    blocksWalls: code === 'LS' || code === 'FN' || code === 'SZ',
  };
}

/**
 * Deterministic mechanic timeline for a match seed.
 * Both players get the exact same list. Precomputed once per match.
 */
export function quickMechTimeline(seed: number): QuickMechEvent[] {
  const safeSeed = normalizeQuickPowerSeed(seed);
  let rng = stageSeed(safeSeed);
  const rnd = (): number => {
    rng = (rng + 0x6d2b79f5) | 0;
    let t = rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const events: QuickMechEvent[] = [];
  let cursor = QUICK_MECH.firstWarnAt;
  let lastCode: QuickMechCode | null = null;

  // Opening: every code once in teaching order, one at a time.
  for (let i = 0; i < QUICK_MECH_INTRO.length && events.length < QUICK_MECH.maxEvents; i++) {
    const code = QUICK_MECH_INTRO[i];
    const event = makeEvent(events.length, code, cursor, 'intro', rnd);
    if (event.end > QUICK_MECH.matchSeconds) break;
    events.push(event);
    cursor = event.end + QUICK_MECH.introGap;
    lastCode = code;
  }

  // Rotation: seeded shuffle bags of the full pool, then DEEP REDLINE keeps mixing.
  let bag: QuickMechCode[] = [];
  while (events.length < QUICK_MECH.maxEvents) {
    if (bag.length === 0) {
      bag = QUICK_MECH_CODES.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
      if (lastCode !== null && bag.length > 1 && bag[0] === lastCode) {
        const tmp = bag[0];
        bag[0] = bag[1];
        bag[1] = tmp;
      }
    }
    const code = bag.shift() as QuickMechCode;
    const tier: QuickMechTier = cursor >= QUICK_MECH.deepStart ? 'deep' : 'mix';
    const event = makeEvent(events.length, code, cursor, tier, rnd);
    if (event.end > QUICK_MECH.matchSeconds) break;
    events.push(event);
    cursor = event.end + (tier === 'deep' ? QUICK_MECH.deepGap : QUICK_MECH.mixGap);
    lastCode = code;
  }

  return events;
}

function defaultModifiers(): QuickMechModifiers {
  return {
    code: null,
    hazard: null,
    phase: 'idle',
    warning: false,
    warnAt: 0,
    at: 0,
    end: 0,
    warningLead: 0,
    cost: 0,
    blocksWalls: false,
    speed: 0,
    speedScale: 1,
    x: 0,
    count: 0,
    gapCentre: 0,
    gapWidth: 0,
    gap2Centre: 0,
    gap2Width: 0,
    gapMin: 0,
    gapMax: 0,
    shrink: 0,
    split: 0,
    laserX: 0,
    laserDir: 0,
    safeLaneX: 0,
    safeLaneWidth: 0,
    fanHubX: 0,
    fanAngle: 0,
    fanSafeRadius: 0,
    zoneX: 0,
    zoneWidth: 0,
    zoneFactor: 1,
    zoneActive: false,
    mirrorFlip: 0,
    mirrorFlipped: false,
    warnRemaining: 0,
    warnProgress: 0,
    activeProgress: 0,
  };
}

/** Create one player's timeline cursor and modifier block from the match seed. */
export function createQuickMechState(seed: number): QuickMechState {
  const safeSeed = normalizeQuickPowerSeed(seed);
  const timeline = quickMechTimeline(safeSeed);
  return {
    seed: safeSeed,
    timeline,
    time: 0,
    index: -1,
    event: null,
    nextIndex: timeline.length > 0 ? 0 : -1,
    nextEvent: timeline.length > 0 ? timeline[0] : null,
    phase: 'idle',
    warning: false,
    active: false,
    warnRemaining: 0,
    activeRemaining: 0,
    progress: 0,
    warned: false,
    started: false,
    ended: false,
    modifiers: defaultModifiers(),
  };
}

/** Phase of one event at a match time: warning before `at`, active until `end`. */
export function quickMechPhaseOf(event: QuickMechEvent, time: number): QuickMechPhase {
  if (!event || !Number.isFinite(time)) return 'idle';
  if (time < event.warnAt || time >= event.end) return 'idle';
  return time < event.at ? 'warning' : 'active';
}

/** Floating-point guard for event lookups. */
function safeElapsed(elapsed: number): number {
  return Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
}

/** Reflect a moving point inside [min, max] with a triangle wave. */
function bouncePosition(start: number, min: number, max: number, dir: number, speed: number, elapsed: number): number {
  const span = max - min;
  if (!(span > 0)) return clampNumber(start, min, max);
  const raw = start - min + (dir < 0 ? -1 : 1) * speed * elapsed;
  const period = span * 2;
  const m = ((raw % period) + period) % period;
  return m <= span ? min + m : max - (m - span);
}

/** Mirror flip progress 0..1 for MF at hazard-local elapsed seconds. */
export function quickMechMirrorFlip(event: QuickMechEvent, elapsed: number): number {
  if (!event || event.code !== 'MF') return 0;
  const e = safeElapsed(elapsed);
  const flipStart = (MECH.mirror.flipY - WALL_SPAWN_Y) / Math.max(1, event.speed);
  return progressOf((e - flipStart) / Math.max(0.001, MECH.mirror.flipTime));
}

/** True once the mirror wall has finished flipping (gaps are at the mirrored side). */
export function quickMechMirrorFlipped(event: QuickMechEvent, elapsed: number): boolean {
  return quickMechMirrorFlip(event, elapsed) >= 1;
}

/** Shrink (ST) or collapse (CG) progress 0..1 at hazard-local elapsed seconds. */
export function quickMechShrinkProgress(event: QuickMechEvent, elapsed: number): number {
  if (!event || (event.code !== 'ST' && event.code !== 'CG')) return 0;
  const e = safeElapsed(elapsed);
  const trigger = (150 - WALL_SPAWN_Y) / Math.max(1, event.speed);
  return progressOf((e - trigger) / 1.2);
}

/** Splitter split progress 0..1 at hazard-local elapsed seconds. */
export function quickMechSplitProgress(event: QuickMechEvent, elapsed: number): number {
  if (!event || event.code !== 'SP') return 0;
  const e = safeElapsed(elapsed);
  const startY = -event.height / 2 - 24;
  const trigger = (event.splitY - startY) / (Math.max(1, event.speed) * Math.max(0.01, event.speedScale));
  return progressOf((e - trigger) / Math.max(0.001, MECH.splitter.splitTime));
}

/**
 * Current gap centre for a mechanic at hazard-local elapsed seconds.
 * `gapIndex` is 0 for the primary gap and 1 for a second gap (DG/CG/double MF).
 */
export function quickMechGapCentre(event: QuickMechEvent, elapsed: number, gapIndex = 0): number {
  if (!event || (gapIndex !== 0 && gapIndex !== 1)) return 0;
  const e = safeElapsed(elapsed);
  const second = gapIndex === 1;
  const base = second ? (event.gaps[1]?.centre ?? 0) : event.x;
  switch (event.code) {
    case 'MG': {
      const lo = event.gap / 2 + 120;
      return bouncePosition(event.x, lo, W - lo, event.dir, event.lateral, e);
    }
    case 'DR':
      return bouncePosition(event.x, 250, 750, event.dir, event.lateral, e);
    case 'MF': {
      const progress = quickMechMirrorFlip(event, e);
      if (progress <= 0) return base;
      const eased = easeInOut(progress);
      return base + (W - base - base) * eased;
    }
    case 'WG':
    case 'PR':
    case 'CO':
    case 'CC':
    case 'ST':
    case 'CG':
    case 'DG':
    case 'SP':
      return base;
    default:
      return 0;
  }
}

/**
 * Current gap width for a mechanic at hazard-local elapsed seconds.
 * ST shrinks 300 -> 230; CG keeps its fixed gap (index 0) and closes its decoy gap
 * (index 1) from 260 to 0. Double and mirror gaps stay at 230.
 */
export function quickMechGapWidth(event: QuickMechEvent, elapsed: number, gapIndex = 0): number {
  if (!event || (gapIndex !== 0 && gapIndex !== 1)) return 0;
  const second = gapIndex === 1;
  if (event.code === 'ST') {
    if (second || event.gaps.length === 0) return 0;
    const progress = quickMechShrinkProgress(event, elapsed);
    return lerpNumber(event.gap, QUICK_MECH.minGap, progress);
  }
  if (event.code === 'CG') {
    if (second) {
      const progress = quickMechShrinkProgress(event, elapsed);
      return event.gap2 * (1 - progress);
    }
    return event.gap;
  }
  if (event.code === 'DG' || event.code === 'MF') {
    return second ? event.gap2 : event.gap;
  }
  if (
    event.code === 'WG' ||
    event.code === 'PR' ||
    event.code === 'CO' ||
    event.code === 'CC' ||
    event.code === 'MG' ||
    event.code === 'DR' ||
    event.code === 'SP'
  ) {
    return second ? 0 : event.gap;
  }
  return 0;
}

/** Laser beam x at active elapsed seconds (warning shows the start edge). */
export function quickMechLaserX(event: QuickMechEvent, elapsed: number): number {
  if (!event || event.code !== 'LS') return 0;
  const e = safeElapsed(elapsed);
  const k = clampNumber(e / Math.max(0.001, event.duration), 0, 1);
  const half = event.width / 2;
  const from = event.dir > 0 ? -half : W + half;
  const to = event.dir > 0 ? W - LASER_SAFE - half : LASER_SAFE + half;
  return lerpNumber(from, to, k);
}

/** Fan arm angle in radians at active elapsed seconds. */
export function quickMechFanAngle(event: QuickMechEvent, elapsed: number): number {
  if (!event || event.code !== 'FN') return 0;
  return MECH.fan.speed * clampNumber(safeElapsed(elapsed), 0, event.duration);
}

/** Recompute the current event's modifier block in place (no allocations). */
function fillModifiers(state: QuickMechState, event: QuickMechEvent, phase: QuickMechPhase, time: number): void {
  const m = state.modifiers;
  const active = phase === 'active';
  const elapsed = active ? Math.max(0, time - event.at) : 0;

  m.code = event.code;
  m.hazard = event.hazard;
  m.phase = phase;
  m.warning = phase === 'warning';
  m.warnAt = event.warnAt;
  m.at = event.at;
  m.end = event.end;
  m.warningLead = event.warningLead;
  m.cost = event.cost;
  m.blocksWalls = event.blocksWalls;
  m.speed = event.speed;
  m.speedScale = event.speedScale;
  m.x = event.x;
  m.count = event.count;

  m.gapCentre = quickMechGapCentre(event, elapsed, 0);
  m.gapWidth = quickMechGapWidth(event, elapsed, 0);
  m.gap2Centre = event.gaps.length > 1 ? quickMechGapCentre(event, elapsed, 1) : 0;
  m.gap2Width = quickMechGapWidth(event, elapsed, 1);
  m.gapMin = 0;
  m.gapMax = 0;
  if (event.code === 'MG') {
    m.gapMin = event.gap / 2 + 120;
    m.gapMax = W - event.gap / 2 - 120;
  } else if (event.code === 'DR') {
    m.gapMin = 250;
    m.gapMax = 750;
  }

  m.shrink = quickMechShrinkProgress(event, elapsed);
  m.split = quickMechSplitProgress(event, elapsed);
  m.laserDir = event.code === 'LS' ? event.dir : 0;
  m.laserX = event.code === 'LS' ? quickMechLaserX(event, elapsed) : 0;
  if (event.code === 'LS') {
    const rightSide = event.dir > 0;
    m.safeLaneX = rightSide ? W - LASER_SAFE : 0;
    m.safeLaneWidth = LASER_SAFE;
  } else {
    m.safeLaneX = 0;
    m.safeLaneWidth = 0;
  }

  m.fanHubX = event.code === 'FN' ? event.x : 0;
  m.fanAngle = event.code === 'FN' ? quickMechFanAngle(event, elapsed) : 0;
  m.fanSafeRadius = event.code === 'FN' ? MECH.fan.safe : 0;

  m.zoneX = event.code === 'SZ' ? event.x : 0;
  m.zoneWidth = event.code === 'SZ' ? event.width : 0;
  m.zoneFactor = event.code === 'SZ' ? MECH.zone.factor : 1;
  m.zoneActive = event.code === 'SZ' && active;

  m.mirrorFlip = event.code === 'MF' ? quickMechMirrorFlip(event, elapsed) : 0;
  m.mirrorFlipped = event.code === 'MF' && m.mirrorFlip >= 1;

  m.warnRemaining = phase === 'warning' ? Math.max(0, event.at - time) : 0;
  m.warnProgress =
    phase === 'warning'
      ? clampNumber((time - event.warnAt) / Math.max(0.0001, event.warningLead), 0, 1)
      : active
        ? 1
        : 0;
  m.activeProgress = active ? clampNumber(elapsed / Math.max(0.0001, event.duration), 0, 1) : 0;
}

function clearModifiers(m: QuickMechModifiers): void {
  m.code = null;
  m.hazard = null;
  m.phase = 'idle';
  m.warning = false;
  m.warnAt = 0;
  m.at = 0;
  m.end = 0;
  m.warningLead = 0;
  m.cost = 0;
  m.blocksWalls = false;
  m.speed = 0;
  m.speedScale = 1;
  m.x = 0;
  m.count = 0;
  m.gapCentre = 0;
  m.gapWidth = 0;
  m.gap2Centre = 0;
  m.gap2Width = 0;
  m.gapMin = 0;
  m.gapMax = 0;
  m.shrink = 0;
  m.split = 0;
  m.laserX = 0;
  m.laserDir = 0;
  m.safeLaneX = 0;
  m.safeLaneWidth = 0;
  m.fanHubX = 0;
  m.fanAngle = 0;
  m.fanSafeRadius = 0;
  m.zoneX = 0;
  m.zoneWidth = 0;
  m.zoneFactor = 1;
  m.zoneActive = false;
  m.mirrorFlip = 0;
  m.mirrorFlipped = false;
  m.warnRemaining = 0;
  m.warnProgress = 0;
  m.activeProgress = 0;
}

/**
 * Advance the timeline cursor to match `time` (seconds). No allocations.
 * `dt` is used only when `time` is not a finite number. Bad inputs are safe.
 */
export function stepQuickMechanics(state: QuickMechState, time: number, dt: number): QuickMechState {
  if (!state || !Array.isArray(state.timeline) || !state.modifiers) return state;
  const prevTime = Number.isFinite(state.time) ? state.time : 0;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const t = Number.isFinite(time) ? Math.max(0, time) : prevTime + step;

  const timeline = state.timeline;
  const prevIndex = state.index;
  const prevPhase = state.phase;

  let idx = -1;
  let phase: QuickMechPhase = 'idle';
  for (let i = 0; i < timeline.length; i++) {
    const event = timeline[i];
    if (!event) continue;
    if (t >= event.end) continue;
    if (t >= event.warnAt) {
      idx = i;
      phase = t < event.at ? 'warning' : 'active';
    }
    break;
  }

  let nextIdx = -1;
  for (let i = 0; i < timeline.length; i++) {
    const event = timeline[i];
    if (event && t < event.warnAt) {
      nextIdx = i;
      break;
    }
  }

  const event = idx >= 0 ? timeline[idx] : null;
  state.time = t;
  state.index = idx;
  state.event = event;
  state.nextIndex = nextIdx;
  state.nextEvent = nextIdx >= 0 ? timeline[nextIdx] : null;
  state.phase = phase;
  state.warning = phase === 'warning';
  state.active = phase === 'active';
  state.warned = phase === 'warning' && (prevPhase !== 'warning' || prevIndex !== idx);
  state.started = phase === 'active' && (prevPhase !== 'active' || prevIndex !== idx);
  state.ended = prevPhase === 'active' && !(phase === 'active' && prevIndex === idx);

  if (event) {
    state.warnRemaining = phase === 'warning' ? Math.max(0, event.at - t) : 0;
    state.activeRemaining = phase === 'active' ? Math.max(0, event.end - t) : 0;
    state.progress =
      phase === 'warning'
        ? clampNumber((t - event.warnAt) / Math.max(0.0001, event.warningLead), 0, 1)
        : phase === 'active'
          ? clampNumber((t - event.at) / Math.max(0.0001, event.duration), 0, 1)
          : 0;
    fillModifiers(state, event, phase, t);
  } else {
    state.warnRemaining = 0;
    state.activeRemaining = 0;
    state.progress = 0;
    clearModifiers(state.modifiers);
  }

  return state;
}

/**
 * Speed multiplier at x from active modifiers. During an active SZ, hazards inside
 * the 180-wide lane fall at MECH.zone.factor (1.35x); everything else returns 1.
 */
export function quickMechSpeedFactorAt(state: QuickMechState, x: number): number {
  if (!state || state.phase !== 'active' || !state.event || state.event.code !== 'SZ') return 1;
  if (!Number.isFinite(x)) return 1;
  const m = state.modifiers;
  return Math.abs(x - m.zoneX) <= m.zoneWidth / 2 ? m.zoneFactor : 1;
}

/** True when the current event asks the sim to pause random wall spawns. */
export function quickMechBlocksWalls(state: QuickMechState): boolean {
  return !!state && !!state.event && state.event.blocksWalls;
}
