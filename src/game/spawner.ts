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
import { clamp } from './math';
import {
  DAILY_CHALLENGE_CAP_MS,
  buildDailyPatternPlanFromSeed,
  dailyChallengeSpeedFor,
  type DailyPatternPlanEntry,
} from './dailyChallenge';
import {
  INFINITE_PATTERNS,
  allowedPatternsAtTime,
  applyInfiniteSpeed,
  buildPatternGeometry,
  clampInfiniteGap,
  gapAfterModifier,
  modifierForTime,
  patternBaseGap,
  patternPartIntervalMs,
  pickAllowedPattern,
  type InfinitePatternId,
} from './infinitePatterns';
import type { Obstacle, ObstacleKind } from './types';

export interface SpawnWorld {
  width: number;
  height: number;
  time: number;
  level: number;
  speed: number;
  playerX: number;
  /** Player baseline y; defaults to height - 150 when omitted. */
  playerY?: number;
  existing: readonly Obstacle[];
  /** Daily Challenge: use the date-seeded plan and no modifier cycle. */
  daily?: boolean;
  /** Optional seeded random source for live random draws (defaults to Math.random). */
  rng?: () => number;
}

export interface SpawnResult {
  hazards: Obstacle[];
  /** Seconds until the next spawn call. */
  interval: number;
}

type Draft = Omit<Obstacle, 'id'> & { linked?: boolean };
type PatternName = 'basic' | 'wall' | 'stream' | 'advanced' | 'infinite';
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

/** Infinite energy index E(t) = 6 + floor(t / 30) for all t. */
export const INFINITE_ENERGY_START = 6;
export const INFINITE_ENERGY_STEP_SECONDS = 30;
export function infiniteEnergyFor(time: number): number {
  return INFINITE_ENERGY_START + Math.floor(time / INFINITE_ENERGY_STEP_SECONDS);
}

/** Old speed curve: 600 + 14 x (E - 1), capped at 1400. E=6 starts at 670. */
export const INFINITE_BASE_SPEED = 600;
export const INFINITE_SPEED_PER_ENERGY = 14;
export const INFINITE_SPEED_CAP = 1400;

/** Hazard fall speed in world units per second. E=59 (t=1590 s with E=6+floor) hits 1400. */
export function speedFor(time: number): number {
  const energy = infiniteEnergyFor(time);
  return Math.min(
    INFINITE_SPEED_CAP,
    INFINITE_BASE_SPEED + INFINITE_SPEED_PER_ENERGY * (energy - 1),
  );
}

/** Infinite opening spawn schedule. */
export const INFINITE_OPENING_START = 1.0;
export const INFINITE_OPENING_END = 30;
export const INFINITE_HANDOVER_CAP = 0.85;
export const INFINITE_OPENING_PHASES: ReadonlyArray<{ from: number; to: number; interval: number }> = [
  { from: 0, to: 5, interval: 1.2 },
  { from: 5, to: 10, interval: 1.1 },
  { from: 10, to: 15, interval: 1.0 },
  { from: 15, to: 20, interval: 0.95 },
  { from: 20, to: 25, interval: 0.9 },
  { from: 25, to: 30, interval: 0.85 },
];

/** Spawn interval of the opening clock for a spawn at time t (0 <= t < 30). */
export function openingIntervalAt(time: number): number {
  const phase = INFINITE_OPENING_PHASES.find((p) => time >= p.from && time < p.to);
  return phase ? phase.interval : INFINITE_OPENING_PHASES[INFINITE_OPENING_PHASES.length - 1].interval;
}

/** The 30 opening spawn times: first at 1.00 s, then the phase intervals. */
export function infiniteOpeningSpawnTimes(): number[] {
  const times: number[] = [];
  let t = INFINITE_OPENING_START;
  while (t < INFINITE_OPENING_END - 1e-9) {
    times.push(Math.round(t * 1000) / 1000);
    t += openingIntervalAt(t);
  }
  return times;
}

/**
 * Infinite hazard speed with the PASS E order:
 * live base ramp × step factor × pattern speed × modifier speed, then clamp
 * to the live start speed and 1,400 px/s.
 */
export function infiniteSpeedFor(time: number, patternSpeedMul = 1): number {
  const t = Math.max(0, Number.isFinite(time) ? time : 0);
  return applyInfiniteSpeed(speedFor(t), t, patternSpeedMul, modifierForTime(t));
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

/** New mechanics join Infinite at these times after 240 s, in this order. */
export const DEEP_MECHANIC_TIMES: ReadonlyArray<{ at: number; code: string }> = [
  { at: 240, code: 'BN' },
  { at: 290, code: 'LS' },
  { at: 340, code: 'SP' },
  { at: 390, code: 'HM' },
  { at: 440, code: 'FN' },
  { at: 490, code: 'MF' },
  { at: 540, code: 'SZ' },
];

/** True when a deep mechanic is unlocked at this run time. */
export function deepMechanicActive(code: string, time: number): boolean {
  const entry = DEEP_MECHANIC_TIMES.find((m) => m.code === code);
  return entry !== undefined && time >= entry.at;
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

/** Pattern mix by run time: basic / wall / stream / advanced plus the PASS E Infinite patterns. */
const MIX = [
  { t: 0, basic: 65, wall: 0, stream: 0, advanced: 0, infinite: 35 },
  { t: 60, basic: 35, wall: 15, stream: 14, advanced: 8, infinite: 28 },
  { t: 120, basic: 22, wall: 16, stream: 20, advanced: 18, infinite: 24 },
  { t: 240, basic: 10, wall: 18, stream: 22, advanced: 30, infinite: 20 },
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
    ['infinite', lerp(a.infinite, b.infinite)],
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
  /** PASS E pattern block in progress (next wall part at the fixed spacing). */
  private pendingPattern: { id: InfinitePatternId; nextPart: number } | null = null;
  /** Random source for the current call (live uses Math.random by default). */
  private rng: () => number = Math.random;
  /** Daily Challenge preset plan (seed fixed by the local date). */
  private dailyPlan: DailyPatternPlanEntry[] = [];
  private dailyCursor = 0;
  private dailyActive = false;

  reset(dailySeed: number | null = null): void {
    this.nextId = 1;
    this.stream = null;
    this.pendingPattern = null;
    this.dailyActive = dailySeed !== null && Number.isFinite(dailySeed);
    if (this.dailyActive) {
      this.dailyPlan = buildDailyPatternPlanFromSeed((dailySeed as number) >>> 0, DAILY_CHALLENGE_CAP_MS);
      this.dailyCursor = 0;
    } else {
      this.dailyPlan = [];
      this.dailyCursor = 0;
    }
  }

  /** Build the next obstacle group for the current difficulty. */
  next(world: SpawnWorld): SpawnResult {
    this.rng = world.rng ?? Math.random;
    // Daily Challenge: one fixed plan, no mix, no modifiers and no retries.
    if (world.daily || this.dailyActive) {
      const entry = this.dailyPlan[this.dailyCursor];
      if (!entry) return { hazards: [], interval: 1 };
      this.dailyCursor++;
      const drafts = this.draftInfinitePattern(entry.patternId, entry.partIndex, world, entry.atMs / 1000, true);
      const nextEntry = this.dailyPlan[this.dailyCursor];
      const interval = nextEntry ? Math.max(0.0001, (nextEntry.atMs - entry.atMs) / 1000) : 1;
      return { hazards: this.stamp(drafts), interval };
    }
    // A stream emits one hazard per call at its own spacing.
    if (this.stream) {
      const s = this.stream;
      const w = this.rr(52, 78);
      const h = this.rr(42, 56);
      const x = clamp(s.x, EDGE + w / 2, Math.max(EDGE + w / 2 + 1, world.width - EDGE - w / 2));
      const draft = this.draft('block', x, -h / 2 - 24, w, h, 0, world.speed);
      s.x += s.step;
      s.remaining--;
      if (s.remaining <= 0) this.stream = null;
      return { hazards: this.stamp([draft]), interval: s.interval };
    }

    // A PASS E pattern block keeps its fixed wall spacing; the tail is >= 600 ms.
    if (this.pendingPattern) {
      const pending = this.pendingPattern;
      const def = INFINITE_PATTERNS[pending.id];
      const drafts = this.draftInfinitePattern(pending.id, pending.nextPart, world, world.time);
      if (
        drafts.length > 0 &&
        drafts.length <= DIFFICULTY.maxHazards - world.existing.length &&
        this.isFair(drafts, world.existing, world.width) &&
        this.wallArrivalSafe(drafts, world)
      ) {
        const part = pending.nextPart;
        const interval = patternPartIntervalMs(pending.id, part) / 1000;
        pending.nextPart += 1;
        if (pending.nextPart >= def.walls) this.pendingPattern = null;
        return { hazards: this.stamp(drafts), interval };
      }
      return { hazards: [], interval: 0.16 };
    }

    const table = mixFor(world.time);
    for (let attempt = 0; attempt < 10; attempt++) {
      const name = weightedPick(table, this.rng());
      if (name === 'infinite') {
        // Pattern choice inside the allowed step pool uses the live picker.
        const allowed = allowedPatternsAtTime(world.time);
        const picked = pickAllowedPattern(world.time, this.rng());
        const id: InfinitePatternId = allowed.includes(picked) ? picked : 'slowTide';
        const def = INFINITE_PATTERNS[id];
        const drafts = this.draftInfinitePattern(id, 0, world, world.time);
        if (
          drafts.length > 0 &&
          drafts.length <= DIFFICULTY.maxHazards - world.existing.length &&
          this.isFair(drafts, world.existing, world.width) &&
          this.wallArrivalSafe(drafts, world)
        ) {
          if (def.walls > 1) this.pendingPattern = { id, nextPart: 1 };
          const interval =
            def.walls > 1 ? def.spacingMs / 1000 : patternPartIntervalMs(id, 0) / 1000;
          return { hazards: this.stamp(drafts), interval };
        }
        continue;
      }
      const built = this.build(name, world);
      if (
        built &&
        built.drafts.length > 0 &&
        built.drafts.length <= DIFFICULTY.maxHazards - world.existing.length &&
        this.isFair(built.drafts, world.existing, world.width) &&
        this.wallArrivalSafe(built.drafts, world)
      ) {
        if (built.stream) this.stream = built.stream;
        return { hazards: this.stamp(built.drafts), interval: this.nextInterval(world) };
      }
    }
    // Fallback: keep trying single blocks until one fits into a free lane.
    for (let attempt = 0; attempt < 28; attempt++) {
      const group = this.buildSingle(world);
      if (this.isFair(group, world.existing, world.width) && this.wallArrivalSafe(group, world)) {
        return { hazards: this.stamp(group), interval: this.nextInterval(world) };
      }
    }
    return { hazards: [], interval: 0.16 };
  }

  /** Draft one wall part of a PASS E Infinite pattern with exact gaps and speed order. */
  private draftInfinitePattern(
    id: InfinitePatternId,
    partIndex: number,
    world: SpawnWorld,
    time: number,
    daily = false,
  ): Draft[] {
    const idSafe: InfinitePatternId = INFINITE_PATTERNS[id] ? id : 'slowTide';
    const geom = daily
      ? buildPatternGeometry(idSafe, partIndex, world.width, time, clampInfiniteGap(patternBaseGap(idSafe)))
      : buildPatternGeometry(idSafe, partIndex, world.width, time);
    const speed = daily
      ? dailyChallengeSpeedFor(time, INFINITE_PATTERNS[idSafe].speedMul)
      : infiniteSpeedFor(time, INFINITE_PATTERNS[idSafe].speedMul);
    return geom.segments.map((seg) => ({
      kind: 'slab' as ObstacleKind,
      x: seg.x,
      y: geom.y,
      w: seg.w,
      h: geom.h,
      vx: geom.vx,
      vy: speed,
      phase: daily ? 0 : this.rr(0, 10),
      linked: true,
      bounce: geom.bounce,
    }));
  }

  private nextInterval(world: SpawnWorld): number {
    return intervalFor(world.time) * this.rr(TUNING.intervalJitterMin, TUNING.intervalJitterMax);
  }

  private rr(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }

  private ri(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.min(hi, lo + Math.floor(this.rng() * Math.max(1, hi - lo + 1)));
  }

  private pickOne<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('pickOne needs at least one item');
    return items[Math.min(items.length - 1, Math.floor(this.rng() * items.length))];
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
      case 'infinite':
        return null;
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
    return { kind, x, y, w, h, vx, vy, phase: this.rr(0, 10) };
  }

  private buildSingle(world: SpawnWorld): Draft[] {
    const W = world.width;
    const roll = this.rng();
    let kind: ObstacleKind = 'block';
    let w: number;
    let h: number;
    if (world.time < 5) {
      kind = 'block';
      w = this.rr(56, 80);
      h = this.rr(44, 54);
    } else if (roll < 0.5) {
      kind = 'block';
      w = clamp(this.rr(W * 0.08, W * 0.13), 56, 122);
      h = this.rr(44, 60);
    } else if (roll < 0.72) {
      kind = 'pillar';
      w = this.rr(46, 62);
      h = this.rr(96, 136);
    } else if (roll < 0.92) {
      kind = 'slab';
      w = clamp(W * this.rr(0.15, 0.22), 100, 176);
      h = this.rr(38, 48);
    } else {
      kind = 'drifter';
      w = this.rr(56, 76);
      h = this.rr(34, 42);
    }
    const half = w / 2;
    const x = this.rr(EDGE + half, Math.max(EDGE + half + 1, W - EDGE - half));
    const vx = kind === 'drifter' ? (this.rng() < 0.5 ? -1 : 1) * this.rr(70, 115) : 0;
    return [this.draft(kind, x, -h / 2 - 24, w, h, vx, world.speed)];
  }

  private buildPair(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const gap = gapAfterModifier(pairGap(world), modifierForTime(world.time));
    const w1 = clamp(this.rr(W * 0.08, W * 0.12), 58, 92);
    const w2 = clamp(this.rr(W * 0.08, W * 0.12), 58, 92);
    const total = w1 + gap + w2 + EDGE * 2;
    if (total > W) return null;
    const gcMin = EDGE + w1 + gap / 2;
    const gcMax = W - EDGE - w2 - gap / 2;
    if (gcMax <= gcMin) return null;
    const gc = this.rr(gcMin, gcMax);
    const list: Draft[] = [];
    for (const side of [-1, 1]) {
      const w = side < 0 ? w1 : w2;
      const h = this.rr(42, 58);
      const kind: ObstacleKind = this.rng() < 0.25 ? 'pillar' : 'block';
      const hh = kind === 'pillar' ? this.rr(84, 112) : h;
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
    const variant = this.pickOne(options);
    if (variant === 'double') return this.buildDoubleWall(world);
    return this.buildWall(world, variant);
  }

  private buildWall(world: SpawnWorld, variant: WallVariant): Draft[] | null {
    const W = world.width;
    const rawGap =
      variant === 'shrink'
        ? Math.max(220, 260 - 10 * (world.level - 1))
        : variant === 'drift'
          ? clamp(W * 0.4, 220, 320)
          : wallGap(world);
    const gap = gapAfterModifier(rawGap, modifierForTime(world.time));
    if (gap > W - 110) return null;
    const gcMin = EDGE + gap / 2 + 24;
    const gcMax = W - EDGE - gap / 2 - 24;
    if (gcMax <= gcMin) return null;
    const gc = this.rr(gcMin, gcMax);
    const h = this.rr(38, 50);
    const y = -h / 2 - 24;
    const leftInner = gc - gap / 2;
    const rightInner = gc + gap / 2;
    const list: Draft[] = [];
    const bleed = 14;
    // A drifting wall moves sideways as a whole: at most 110 units of drift.
    const vx = variant === 'drift' ? (this.rng() < 0.5 ? -1 : 1) * this.rr(70, 110) : 0;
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
    const gap = gapAfterModifier(220, modifierForTime(world.time));
    const divider = 180;
    if (W < gap * 2 + divider + EDGE * 2) return null;
    const h = this.rr(38, 50);
    const y = -h / 2 - 24;
    const gc1 = clamp(
      world.playerX + this.rr(-120, 120),
      EDGE + gap / 2 + 10,
      W - EDGE - gap / 2 - 10,
    );
    const minDist = gap + divider;
    const leftSpace = gc1 - (EDGE + gap / 2);
    const rightSpace = W - EDGE - gap / 2 - gc1;
    let gc2: number;
    if (rightSpace >= minDist) gc2 = this.rr(gc1 + minDist, W - EDGE - gap / 2);
    else if (leftSpace >= minDist) gc2 = this.rr(EDGE + gap / 2, gc1 - minDist);
    else return null;
    const first = Math.min(gc1, gc2);
    const second = Math.max(gc1, gc2);
    const segments: Array<[number, number]> = [
      [0, first - gap / 2],
      [first + gap / 2, second - gap / 2],
      [second + gap / 2, W],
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
    if (world.time >= 135 && this.rng() < 0.5) {
      const step = (this.rng() < 0.5 ? -1 : 1) * this.rr(60, 90);
      const w = this.rr(52, 74);
      const h = this.rr(42, 54);
      const startX = clamp(
        world.playerX + this.rr(-W * 0.2, W * 0.2),
        EDGE + w / 2,
        Math.max(EDGE + w / 2 + 1, W - EDGE - w / 2),
      );
      const first = this.draft('block', startX, -h / 2 - 24, w, h, 0, world.speed);
      return { drafts: [first], stream: { remaining: this.ri(3, 4), x: startX + step, step, interval: 0.34 } };
    }
    if (world.time >= 30) {
      const spacing = clamp(0.42 - (world.time - 30) * 0.0008, 0.3, 0.42);
      const w = this.rr(52, 76);
      const h = this.rr(42, 56);
      const x = this.rr(EDGE + w / 2, Math.max(EDGE + w / 2 + 1, W - EDGE - w / 2));
      const first = this.draft('block', x, -h / 2 - 24, w, h, 0, world.speed);
      return { drafts: [first], stream: { remaining: this.ri(3, 5), x, step: 0, interval: spacing } };
    }
    return { drafts: this.buildSingle(world) };
  }

  /** Corridor cluster (165 s): 3 to 5 blocks with one gap of at least 240 near the orb. */
  private buildCluster(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    if (world.time < 165) return this.buildPair(world);
    const gap = gapAfterModifier(240, modifierForTime(world.time));
    if (W < gap + EDGE * 2 + 80) return null;
    const count = this.ri(3, 5);
    const h = this.rr(40, 52);
    const y = -h / 2 - 24;
    const gc = clamp(
      world.playerX + this.rr(-260, 260),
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
    const leftBlocks = this.ri(1, 2);
    const rightBlocks = Math.max(1, count - 1 - leftBlocks);
    addSide(0, left, leftBlocks);
    addSide(right, W, rightBlocks);
    return list.length >= 3 ? list : null;
  }

  /**
   * Keep wall arrivals at least 0.6 s apart so a faster wall cannot catch a
   * slower PASS E pattern wall and demand an impossible lateral move.
   */
  private wallArrivalSafe(group: readonly Draft[], world: SpawnWorld): boolean {
    const playerY = world.playerY ?? world.height - 150;
    const newSlabs = group.filter((d) => d.kind === 'slab' && d.vy > 0);
    if (newSlabs.length === 0) return true;
    for (const d of newSlabs) {
      const tNew = (playerY - d.y) / d.vy;
      if (!(tNew > 0)) continue;
      for (const e of world.existing) {
        if (e.kind !== 'slab' || !(e.vy > 0)) continue;
        const tOld = (playerY - e.y) / e.vy;
        if (!(tOld > 0)) continue;
        if (Math.abs(tNew - tOld) < 0.6) return false;
      }
    }
    return true;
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

function weightedPick(table: Array<[PatternName, number]>, randomRoll: number): PatternName {
  let total = 0;
  for (const [, weight] of table) total += weight;
  let roll = Math.max(0, Math.min(0.999999999999, Number.isFinite(randomRoll) ? randomRoll : 0)) * total;
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return table[table.length - 1][0];
}
