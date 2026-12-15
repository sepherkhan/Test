/**
 * Obstacle patterns and the difficulty surge.
 *
 * Speed and spawn interval follow one curve (see DIFFICULTY): a gentle warm-up, a ramp to
 * 120 s, a slower surge to 240 s and a soft cap after that.
 *
 * Every group is validated before it is accepted: two hazards that reach the player's lane
 * at the same time must leave a clear corridor of at least TUNING.minCorridor units.
 * If no fair pattern fits, the spawner retries and finally falls back to a single block.
 */

import { DIFFICULTY, LEVELS, TUNING } from './config';
import type { LevelCode } from './levels';
import { clamp, pick, rand, randInt } from './math';
import type { Obstacle, ObstacleKind } from './types';

export interface SpawnWorld {
  width: number;
  height: number;
  time: number;
  level: number;
  speed: number;
  playerX: number;
  existing: readonly Obstacle[];
}

export interface SpawnResult {
  hazards: Obstacle[];
  /** Seconds until the next spawn call. */
  interval: number;
}

type Draft = Omit<Obstacle, 'id'> & { linked?: boolean };
type PatternName = 'basic' | 'wall' | 'stream' | 'advanced';
type WallVariant = 'plain' | 'shrink' | 'double' | 'drift';

interface StreamState {
  remaining: number;
  x: number;
  step: number;
  interval: number;
}

interface Built {
  drafts: Draft[];
  stream?: StreamState;
}

const EDGE = 26;

/** Surge progress 0..1: slow for the first 20 s, then a smooth ramp to 120 s. */
export function surgeP(time: number): number {
  const t = Math.max(0, time);
  const ramp = 1 - Math.pow(1 - clamp(t / DIFFICULTY.rampSeconds, 0, 1), DIFFICULTY.rampPower);
  const warm = clamp(t / DIFFICULTY.warmupSeconds, 0, 1);
  return ramp * warm;
}

/** Hazard fall speed in world units per second. */
export function speedFor(time: number): number {
  if (time < DIFFICULTY.rampSeconds) {
    return DIFFICULTY.speedStart + DIFFICULTY.speedGain * surgeP(time);
  }
  if (time < DIFFICULTY.rampSeconds + DIFFICULTY.surgeSeconds) {
    const w = clamp((time - DIFFICULTY.rampSeconds) / DIFFICULTY.surgeSeconds, 0, 1);
    return DIFFICULTY.speedSurge + DIFFICULTY.speedSurgeGain * w;
  }
  if (time < DIFFICULTY.deepStart) return DIFFICULTY.speedCap;
  // DEEP REDLINE: v = min(1400, 1040 + 0.40(t - 240)).
  return Math.min(
    DIFFICULTY.deepSpeedCap,
    DIFFICULTY.speedCap + DIFFICULTY.deepSpeedGain * (time - DIFFICULTY.deepStart),
  );
}

/** Seconds between spawn groups. */
export function intervalFor(time: number): number {
  if (time < DIFFICULTY.rampSeconds) {
    return DIFFICULTY.intervalStart - DIFFICULTY.intervalDrop * surgeP(time);
  }
  if (time < DIFFICULTY.rampSeconds + DIFFICULTY.surgeSeconds) {
    const w = clamp((time - DIFFICULTY.rampSeconds) / DIFFICULTY.surgeSeconds, 0, 1);
    return DIFFICULTY.intervalSurge - DIFFICULTY.intervalSurgeDrop * w;
  }
  if (time < DIFFICULTY.deepStart) return DIFFICULTY.intervalCap;
  // DEEP REDLINE: s = max(0.36, 0.50 x 0.996^(t - 240)).
  return Math.max(
    DIFFICULTY.deepIntervalFloor,
    DIFFICULTY.deepIntervalBase * Math.pow(DIFFICULTY.deepIntervalDecay, time - DIFFICULTY.deepStart),
  );
}

/** Infinite-mode multiplier: 2.6 up to 240 s, then +0.05 every 30 s, capped at 5.0. */
export function infiniteMultiplierFor(time: number): number {
  if (time < DIFFICULTY.deepStart) return levelInfo(levelFor(time)).multiplier;
  return Math.min(5.0, 2.6 + 0.05 * Math.floor((time - DIFFICULTY.deepStart) / 30));
}

/** Deep Redline stage multiplier (debug and display). */
export function deepTierFor(time: number): number {
  if (time < DIFFICULTY.deepStart) return 0;
  return Math.floor((time - DIFFICULTY.deepStart) / 30);
}

export interface InfiniteIntroEntry {
  at: number;
  code: LevelCode;
  title: string;
  /** True for campaign mechanics (MG, BN, LS, SP, CG, HM, FN, MF, SZ). */
  mechanic: boolean;
}

/** Full campaign pool (19 codes) rotated and mixed after DEEP REDLINE. */
export const INFINITE_POOL: readonly LevelCode[] = [
  'SG', 'PR', 'WG', 'FS', 'CO', 'ST', 'DG', 'DR', 'DS', 'CC',
  'MG', 'BN', 'LS', 'SP', 'CG', 'HM', 'FN', 'MF', 'SZ',
];

/** Base mix weights (same balance as the campaign pool). */
export const INFINITE_CODE_WEIGHTS: Readonly<Record<LevelCode, number>> = {
  SG: 16, PR: 14, WG: 10, FS: 7, CO: 6, ST: 5, DG: 6, DR: 5, DS: 5, CC: 5,
  MG: 9, BN: 8, LS: 4, SP: 8, GT: 0, CG: 8, HM: 5, FN: 3, MF: 4, SZ: 3,
};

/**
 * Deep Redline intro: one new code at a time, 50 s apart. The first seven are the
 * original DEEP REDLINE mechanics; MG, CG and CC complete the full campaign pool.
 * Every start time is unique so no two mechanics are introduced together.
 */
export const INFINITE_INTRO: readonly InfiniteIntroEntry[] = [
  { at: 240, code: 'BN', title: 'NEW: BOUNCING HAZARD', mechanic: true },
  { at: 290, code: 'LS', title: 'NEW: LASER SWEEP', mechanic: true },
  { at: 340, code: 'SP', title: 'NEW: SPLITTING HAZARD', mechanic: true },
  { at: 390, code: 'HM', title: 'NEW: HOMING MOTE', mechanic: true },
  { at: 440, code: 'FN', title: 'NEW: ROTATING FAN', mechanic: true },
  { at: 490, code: 'MF', title: 'NEW: MIRROR FLIP', mechanic: true },
  { at: 540, code: 'SZ', title: 'NEW: SPEED ZONE', mechanic: true },
  { at: 590, code: 'MG', title: 'NEW: MOVING GAP', mechanic: true },
  { at: 640, code: 'CG', title: 'NEW: COLLAPSING GAP', mechanic: true },
  { at: 690, code: 'CC', title: 'NEW: NARROW CORRIDOR', mechanic: false },
];

/** Mechanics unlock times (BN, LS, SP, HM, FN, MF, SZ, MG, CG). */
export const DEEP_MECHANIC_TIMES: ReadonlyArray<{ at: number; code: string }> = INFINITE_INTRO
  .filter((entry) => entry.mechanic)
  .map((entry) => ({ at: entry.at, code: entry.code }));

const INFINITE_UNLOCK_AT: Readonly<Record<string, number>> = (() => {
  const out: Record<string, number> = {};
  for (const entry of INFINITE_INTRO) out[entry.code] = entry.at;
  return out;
})();

/** Run time when a code first joins Infinite (0 for codes already in the early pool). */
export function infiniteUnlockAt(code: string): number {
  return INFINITE_UNLOCK_AT[code] ?? 0;
}

/** True when a deep code is unlocked at this run time. */
export function deepMechanicActive(code: string, time: number): boolean {
  const entry = DEEP_MECHANIC_TIMES.find((m) => m.code === code);
  return entry !== undefined && time >= entry.at;
}

export const INFINITE_PHASE_SECONDS = 30;
export const INFINITE_SURGE_WINDOW = 12;
export const INFINITE_SURGE_CALM = 2;
const SURGE_TIMES: readonly number[] = [0, 1.2, 2.4, 4.0, 5.2, 6.4, 8.0, 8.8, 9.6];

export interface InfiniteSurgeEntry {
  wave: 1 | 2 | 3;
  /** Seconds after the surge phase starts. */
  t: number;
  code: LevelCode;
}

export type InfinitePhaseKind = 'warmup' | 'mix' | 'pressure' | 'surge';

export interface InfinitePhase {
  index: number;
  /** Absolute run time in seconds. */
  start: number;
  end: number;
  kind: InfinitePhaseKind;
  name: string;
  /** Seeded weighted rotation order. Every code in the mix appears at least once. */
  order: readonly LevelCode[];
  /** Scripted 3-wave pressure rush for surge phases. */
  entries: readonly InfiniteSurgeEntry[];
}

export interface InfiniteSchedule {
  /** Normalised 32-bit seed (finite, unsigned). */
  seed: number;
  intro: readonly InfiniteIntroEntry[];
  pool: readonly LevelCode[];
  phases: readonly InfinitePhase[];
  surgeWindow: number;
  surgeCalm: number;
}

interface InfiniteMixTemplate {
  name: string;
  kind: 'mix' | 'pressure';
  pool: readonly LevelCode[];
  boost?: Partial<Record<LevelCode, number>>;
}

/** Late-campaign style mixes: full pool, pressure (no SG), gap tools, streams and mechanics. */
const INFINITE_MIXES: readonly InfiniteMixTemplate[] = [
  { name: 'FULL MIX', kind: 'mix', pool: INFINITE_POOL },
  { name: 'PRESSURE', kind: 'pressure', pool: INFINITE_POOL.filter((code) => code !== 'SG') },
  {
    name: 'TIGHTEN',
    kind: 'mix',
    pool: ['SG', 'PR', 'WG', 'MG', 'FS', 'LS', 'ST', 'DG', 'DR', 'CG', 'HM', 'CC', 'MF'],
  },
  {
    name: 'CROSS CURRENT',
    kind: 'mix',
    pool: INFINITE_POOL,
    boost: { FS: 2, DS: 2, CO: 2, CC: 2, PR: 2 },
  },
  {
    name: 'OVERCLOCK',
    kind: 'mix',
    pool: ['SG', 'PR', 'FS', 'DS', 'BN', 'HM', 'SZ', 'MG', 'LS', 'SP', 'CG', 'FN', 'MF'],
  },
  {
    name: 'TWIN STREAMS',
    kind: 'mix',
    pool: ['SG', 'PR', 'WG', 'FS', 'DS', 'SP', 'BN', 'MG', 'CG', 'DR', 'HM', 'CO', 'CC'],
  },
];

function normalizeInfiniteSeed(seed: unknown): number {
  const n = typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(seed) : 0;
  return n >>> 0;
}

/** Small deterministic PRNG (mulberry32) so a seed always builds the same run. */
function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPhaseOrder(
  pool: readonly LevelCode[],
  boost: Partial<Record<LevelCode, number>> | undefined,
  rng: () => number,
): LevelCode[] {
  const out: LevelCode[] = [];
  for (const code of pool) {
    const base = INFINITE_CODE_WEIGHTS[code] ?? 4;
    const mult = boost ? boost[code] ?? 1 : 1;
    const copies = Math.max(1, Math.min(6, Math.round((base * mult) / 4)));
    for (let i = 0; i < copies; i++) out.push(code);
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function pickWeightedCode(
  codes: readonly LevelCode[],
  rng: () => number,
  avoid: LevelCode | null,
): LevelCode | null {
  if (codes.length === 0) return null;
  let total = 0;
  for (const code of codes) total += INFINITE_CODE_WEIGHTS[code] ?? 4;
  for (let attempt = 0; attempt < 3; attempt++) {
    let roll = rng() * total;
    let picked = codes[codes.length - 1];
    for (const code of codes) {
      roll -= INFINITE_CODE_WEIGHTS[code] ?? 4;
      if (roll <= 0) {
        picked = code;
        break;
      }
    }
    if (picked !== avoid || codes.length === 1) return picked;
  }
  return codes[Math.floor(rng() * codes.length)];
}

function buildSurgeEntries(start: number, rng: () => number): InfiniteSurgeEntry[] {
  const available = INFINITE_POOL.filter((code) => infiniteUnlockAt(code) <= start);
  const entries: InfiniteSurgeEntry[] = [];
  let last: LevelCode | null = null;
  for (let i = 0; i < SURGE_TIMES.length; i++) {
    const code = pickWeightedCode(available, rng, last);
    if (!code) break;
    last = code;
    entries.push({ wave: (Math.floor(i / 3) + 1) as 1 | 2 | 3, t: SURGE_TIMES[i], code });
  }
  return entries;
}

/**
 * Pure Infinite schedule for one seed. Early play (0-240 s) is covered by the warm-up
 * phase and the existing gentle spawner; after DEEP REDLINE the full 19-code pool is
 * rotated through seeded late-campaign mixes, with a seeded 3-wave pressure surge.
 * Bad, NaN, negative or zero seeds are normalised and never throw.
 */
export function buildInfiniteSchedule(seedInput: number = 0, horizonSeconds = 4 * 60 * 60): InfiniteSchedule {
  const seed = normalizeInfiniteSeed(seedInput);
  const rng = makeSeededRng(seed);
  const horizon = Number.isFinite(horizonSeconds) ? Math.max(DIFFICULTY.deepStart, horizonSeconds) : 4 * 60 * 60;
  const deepCount = Math.max(1, Math.ceil((horizon - DIFFICULTY.deepStart) / INFINITE_PHASE_SECONDS));
  const phases: InfinitePhase[] = [
    {
      index: 0,
      start: 0,
      end: DIFFICULTY.deepStart,
      kind: 'warmup',
      name: 'WARM UP',
      order: ['SG', 'PR', 'WG', 'FS', 'ST', 'DG', 'DR', 'DS', 'CO'],
      entries: [],
    },
  ];

  let bag: number[] = [];
  const nextTemplate = (): InfiniteMixTemplate => {
    if (bag.length === 0) {
      bag = INFINITE_MIXES.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
    }
    return INFINITE_MIXES[bag.pop() ?? 0];
  };

  const surgeEvery = 5 + Math.floor(rng() * 2);
  const surgeOffset = Math.floor(rng() * surgeEvery);

  for (let i = 0; i < deepCount; i++) {
    const start = DIFFICULTY.deepStart + i * INFINITE_PHASE_SECONDS;
    const end = start + INFINITE_PHASE_SECONDS;
    const isSurge = start >= 540 && (i - 10 + surgeOffset) % surgeEvery === surgeEvery - 1;
    if (isSurge) {
      phases.push({
        index: phases.length,
        start,
        end,
        kind: 'surge',
        name: 'GAUNTLET SURGE',
        order: buildPhaseOrder(INFINITE_POOL, undefined, rng),
        entries: buildSurgeEntries(start, rng),
      });
    } else {
      const tpl = nextTemplate();
      phases.push({
        index: phases.length,
        start,
        end,
        kind: tpl.kind,
        name: tpl.name,
        order: buildPhaseOrder(tpl.pool, tpl.boost, rng),
        entries: [],
      });
    }
  }

  return {
    seed,
    intro: INFINITE_INTRO,
    pool: INFINITE_POOL,
    phases,
    surgeWindow: INFINITE_SURGE_WINDOW,
    surgeCalm: INFINITE_SURGE_CALM,
  };
}

/** Phase active at a run time (0 s returns the warm-up phase; late times return a deep phase). */
export function infinitePhaseIndexAt(schedule: InfiniteSchedule, time: number): number {
  const phases = schedule.phases;
  if (phases.length === 0) return -1;
  if (!(time > 0)) return 0;
  let lo = 0;
  let hi = phases.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (time >= phases[mid].start) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function levelFor(time: number): number {
  let level = 1;
  for (const entry of LEVELS) {
    if (time >= entry.at) level = entry.level;
  }
  return level;
}

export function levelInfo(level: number): (typeof LEVELS)[number] {
  return LEVELS[clamp(level, 1, LEVELS.length) - 1];
}

/** Display info for the stage at a given run time (Deep Redline multiplier grows every 30 s). */
export function stageAt(time: number): { level: number; name: string; multiplier: number } {
  const level = levelFor(time);
  const info = levelInfo(level);
  return { level: info.level, name: info.name, multiplier: infiniteMultiplierFor(time) };
}

/** Pattern mix by run time: basic / wall / stream / advanced. */
const MIX = [
  { t: 0, basic: 100, wall: 0, stream: 0, advanced: 0 },
  { t: 60, basic: 50, wall: 22, stream: 18, advanced: 10 },
  { t: 120, basic: 30, wall: 22, stream: 25, advanced: 23 },
  { t: 240, basic: 14, wall: 22, stream: 28, advanced: 36 },
];

function mixFor(time: number): Array<[PatternName, number]> {
  const t = Math.max(0, time);
  let a = MIX[0];
  let b = MIX[MIX.length - 1];
  for (let i = 0; i < MIX.length - 1; i++) {
    if (t >= MIX[i].t && t <= MIX[i + 1].t) {
      a = MIX[i];
      b = MIX[i + 1];
      break;
    }
  }
  const k = b.t === a.t ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1);
  const lerp = (x: number, y: number) => x + (y - x) * k;
  return [
    ['basic', lerp(a.basic, b.basic)],
    ['wall', lerp(a.wall, b.wall)],
    ['stream', lerp(a.stream, b.stream)],
    ['advanced', lerp(a.advanced, b.advanced)],
  ];
}

/** Reachable corridor width between paired hazards. Never below 230. */
function pairGap(world: SpawnWorld): number {
  return clamp(world.width * 0.34 - 0.8 * world.time, 230, 360);
}

/** Gap in a plain full-width wall. Never below 220. */
function wallGap(world: SpawnWorld): number {
  return clamp(world.width * 0.44 - 1.4 * world.time, 220, 500);
}

export class Spawner {
  private nextId = 1;
  private stream: StreamState | null = null;

  reset(): void {
    this.nextId = 1;
    this.stream = null;
  }

  /** Build the next obstacle group for the current difficulty. */
  next(world: SpawnWorld): SpawnResult {
    // A stream emits one hazard per call at its own spacing.
    if (this.stream) {
      const s = this.stream;
      const w = rand(52, 78);
      const h = rand(42, 56);
      const x = clamp(s.x, EDGE + w / 2, Math.max(EDGE + w / 2 + 1, world.width - EDGE - w / 2));
      const draft = this.draft('block', x, -h / 2 - 24, w, h, 0, world.speed);
      s.x += s.step;
      s.remaining--;
      if (s.remaining <= 0) this.stream = null;
      return { hazards: this.stamp([draft]), interval: s.interval };
    }

    const table = mixFor(world.time);
    for (let attempt = 0; attempt < 10; attempt++) {
      const built = this.build(weightedPick(table), world);
      if (built && built.drafts.length > 0 && this.isFair(built.drafts, world.existing, world.width)) {
        if (built.stream) this.stream = built.stream;
        return { hazards: this.stamp(built.drafts), interval: this.nextInterval(world) };
      }
    }
    // Fallback: keep trying single blocks until one fits into a free lane.
    for (let attempt = 0; attempt < 28; attempt++) {
      const group = this.buildSingle(world);
      if (this.isFair(group, world.existing, world.width)) {
        return { hazards: this.stamp(group), interval: this.nextInterval(world) };
      }
    }
    return { hazards: [], interval: 0.16 };
  }

  private nextInterval(world: SpawnWorld): number {
    return intervalFor(world.time) * rand(TUNING.intervalJitterMin, TUNING.intervalJitterMax);
  }

  private stamp(group: Draft[]): Obstacle[] {
    return group.map((draft) => {
      const { linked: _linked, ...rest } = draft;
      return { ...rest, id: this.nextId++ };
    });
  }

  private build(name: PatternName, world: SpawnWorld): Built | null {
    switch (name) {
      case 'basic':
        return { drafts: this.buildSingle(world) };
      case 'wall': {
        const drafts = this.buildWallVariant(world);
        return drafts ? { drafts } : null;
      }
      case 'stream':
        return this.buildStreamVariant(world);
      case 'advanced': {
        const drafts = this.buildCluster(world);
        return drafts ? { drafts } : null;
      }
    }
  }

  private draft(
    kind: ObstacleKind,
    x: number,
    y: number,
    w: number,
    h: number,
    vx: number,
    vy: number,
  ): Draft {
    return { kind, x, y, w, h, vx, vy, phase: rand(0, 10) };
  }

  private buildSingle(world: SpawnWorld): Draft[] {
    const W = world.width;
    const roll = Math.random();
    let kind: ObstacleKind = 'block';
    let w: number;
    let h: number;
    if (world.time < 5) {
      kind = 'block';
      w = rand(56, 80);
      h = rand(44, 54);
    } else if (roll < 0.5) {
      kind = 'block';
      w = clamp(rand(W * 0.08, W * 0.13), 56, 122);
      h = rand(44, 60);
    } else if (roll < 0.72) {
      kind = 'pillar';
      w = rand(46, 62);
      h = rand(96, 136);
    } else if (roll < 0.92) {
      kind = 'slab';
      w = clamp(W * rand(0.15, 0.22), 100, 176);
      h = rand(38, 48);
    } else {
      kind = 'drifter';
      w = rand(56, 76);
      h = rand(34, 42);
    }
    const half = w / 2;
    const x = rand(EDGE + half, Math.max(EDGE + half + 1, W - EDGE - half));
    const vx = kind === 'drifter' ? (Math.random() < 0.5 ? -1 : 1) * rand(70, 115) : 0;
    return [this.draft(kind, x, -h / 2 - 24, w, h, vx, world.speed)];
  }

  private buildPair(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const gap = pairGap(world);
    const w1 = clamp(rand(W * 0.08, W * 0.12), 58, 92);
    const w2 = clamp(rand(W * 0.08, W * 0.12), 58, 92);
    const total = w1 + gap + w2 + EDGE * 2;
    if (total > W) return null;
    const gcMin = EDGE + w1 + gap / 2;
    const gcMax = W - EDGE - w2 - gap / 2;
    if (gcMax <= gcMin) return null;
    const gc = rand(gcMin, gcMax);
    const list: Draft[] = [];
    for (const side of [-1, 1]) {
      const w = side < 0 ? w1 : w2;
      const h = rand(42, 58);
      const kind: ObstacleKind = Math.random() < 0.25 ? 'pillar' : 'block';
      const hh = kind === 'pillar' ? rand(84, 112) : h;
      const x = gc + side * (gap / 2 + w / 2);
      list.push(this.draft(kind, x, -hh / 2 - 24, w, hh, 0, world.speed));
    }
    return list;
  }

  /** Walls: plain, shrinking (60 s), double gap (90 s) and drifting (120 s). */
  private buildWallVariant(world: SpawnWorld): Draft[] | null {
    const options: WallVariant[] = ['plain'];
    if (world.time >= 60) options.push('shrink');
    if (world.time >= 90) options.push('double');
    if (world.time >= 120) options.push('drift');
    const variant = pick(options);
    if (variant === 'double') return this.buildDoubleWall(world);
    return this.buildWall(world, variant);
  }

  private buildWall(world: SpawnWorld, variant: WallVariant): Draft[] | null {
    const W = world.width;
    const gap =
      variant === 'shrink'
        ? Math.max(220, 260 - 10 * (world.level - 1))
        : variant === 'drift'
          ? clamp(W * 0.4, 220, 320)
          : wallGap(world);
    if (gap > W - 110) return null;
    const gcMin = EDGE + gap / 2 + 24;
    const gcMax = W - EDGE - gap / 2 - 24;
    if (gcMax <= gcMin) return null;
    const gc = rand(gcMin, gcMax);
    const h = rand(38, 50);
    const y = -h / 2 - 24;
    const leftInner = gc - gap / 2;
    const rightInner = gc + gap / 2;
    const list: Draft[] = [];
    const bleed = 14;
    // A drifting wall moves sideways as a whole: at most 110 units of drift.
    const vx = variant === 'drift' ? (Math.random() < 0.5 ? -1 : 1) * rand(70, 110) : 0;
    if (leftInner > 40) {
      const w = leftInner + bleed;
      list.push({ ...this.draft('slab', -bleed + w / 2, y, w, h, vx, world.speed), linked: true, bounce: false });
    }
    if (W - rightInner > 40) {
      const w = W - rightInner + bleed;
      list.push({ ...this.draft('slab', rightInner + w / 2 - bleed, y, w, h, vx, world.speed), linked: true, bounce: false });
    }
    return list.length > 0 ? list : null;
  }

  /** Two gaps of at least 220 with a divider of at least 180; the nearest gap is near the orb. */
  private buildDoubleWall(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const gap = 220;
    const divider = 180;
    if (W < gap * 2 + divider + EDGE * 2) return null;
    const h = rand(38, 50);
    const y = -h / 2 - 24;
    const gc1 = clamp(
      world.playerX + rand(-120, 120),
      EDGE + gap / 2 + 10,
      W - EDGE - gap / 2 - 10,
    );
    const minDist = gap + divider;
    const leftSpace = gc1 - (EDGE + gap / 2);
    const rightSpace = W - EDGE - gap / 2 - gc1;
    let gc2: number;
    if (rightSpace >= minDist) gc2 = rand(gc1 + minDist, W - EDGE - gap / 2);
    else if (leftSpace >= minDist) gc2 = rand(EDGE + gap / 2, gc1 - minDist);
    else return null;
    const segments: Array<[number, number]> = [
      [0, gc1 - gap / 2],
      [gc1 + gap / 2, gc2 - gap / 2],
      [gc2 + gap / 2, W],
    ];
    segments.sort((a, b) => a[0] - b[0]);
    const list: Draft[] = [];
    for (const [from, to] of segments) {
      const w = to - from;
      if (w < 40) continue;
      list.push({ ...this.draft('slab', from + w / 2, y, w, h, 0, world.speed), linked: true });
    }
    return list.length >= 2 ? list : null;
  }

  /** Fast stream (30 s) in one lane, or a diagonal stream (135 s) that steps sideways. */
  private buildStreamVariant(world: SpawnWorld): Built | null {
    const W = world.width;
    if (world.time >= 135 && Math.random() < 0.5) {
      const step = (Math.random() < 0.5 ? -1 : 1) * rand(60, 90);
      const w = rand(52, 74);
      const h = rand(42, 54);
      const startX = clamp(
        world.playerX + rand(-W * 0.2, W * 0.2),
        EDGE + w / 2,
        Math.max(EDGE + w / 2 + 1, W - EDGE - w / 2),
      );
      const first = this.draft('block', startX, -h / 2 - 24, w, h, 0, world.speed);
      return { drafts: [first], stream: { remaining: randInt(3, 4), x: startX + step, step, interval: 0.34 } };
    }
    if (world.time >= 30) {
      const spacing = clamp(0.42 - (world.time - 30) * 0.0008, 0.3, 0.42);
      const w = rand(52, 76);
      const h = rand(42, 56);
      const x = rand(EDGE + w / 2, Math.max(EDGE + w / 2 + 1, W - EDGE - w / 2));
      const first = this.draft('block', x, -h / 2 - 24, w, h, 0, world.speed);
      return { drafts: [first], stream: { remaining: randInt(3, 5), x, step: 0, interval: spacing } };
    }
    return { drafts: this.buildSingle(world) };
  }

  /** Corridor cluster (165 s): 3 to 5 blocks with one gap of at least 240 near the orb. */
  private buildCluster(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    if (world.time < 165) return this.buildPair(world);
    const gap = 240;
    if (W < gap + EDGE * 2 + 80) return null;
    const count = randInt(3, 5);
    const h = rand(40, 52);
    const y = -h / 2 - 24;
    const gc = clamp(
      world.playerX + rand(-260, 260),
      EDGE + gap / 2 + 10,
      W - EDGE - gap / 2 - 10,
    );
    const left = gc - gap / 2;
    const right = gc + gap / 2;
    const list: Draft[] = [];
    const addSide = (from: number, to: number, blocks: number) => {
      const width = to - from;
      if (width < 30 || blocks <= 0) return;
      const bw = width / blocks;
      for (let i = 0; i < blocks; i++) {
        list.push({
          ...this.draft('block', from + bw * i + bw / 2, y, bw, h, 0, world.speed),
          linked: true,
        });
      }
    };
    const leftBlocks = randInt(1, 2);
    const rightBlocks = Math.max(1, count - 1 - leftBlocks);
    addSide(0, left, leftBlocks);
    addSide(right, W, rightBlocks);
    return list.length >= 3 ? list : null;
  }

  /** True when every pair of near-simultaneous hazards leaves a fair corridor. */
  private isFair(group: readonly Draft[], existing: readonly Obstacle[], worldWidth: number): boolean {
    for (const a of group) {
      if (a.x - a.w / 2 < -30 || a.x + a.w / 2 > worldWidth + 30) return false;
      for (const b of existing) {
        if (this.tooClose(a, b)) return false;
      }
      for (const b of group) {
        // Blocks of one wall or cluster are meant to touch: they are checked as a group.
        if (a !== b && !(a.linked && b.linked) && this.tooClose(a, b)) return false;
      }
    }
    return true;
  }

  private tooClose(a: Draft, b: Draft | Obstacle): boolean {
    const yLimit = (a.h + b.h) / 2 + 40;
    if (Math.abs(a.y - b.y) >= yLimit) return false;
    const gapX = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
    return gapX < TUNING.minCorridor;
  }
}

function weightedPick(table: Array<[PatternName, number]>): PatternName {
  let total = 0;
  for (const [, weight] of table) total += weight;
  let roll = Math.random() * total;
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return pick(table)[0];
}
