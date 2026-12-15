/**
 * Obstacle patterns and difficulty curve.
 *
 * Every group is validated before it is accepted: two hazards that reach the player's
 * lane at the same time must leave a clear corridor of at least TUNING.minCorridor units.
 * If no fair pattern fits, the spawner retries and finally falls back to a single block.
 */

import { SCORING, TUNING } from './config';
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

type Draft = Omit<Obstacle, 'id'>;
type PatternName = 'single' | 'pair' | 'wall' | 'stream' | 'drifter' | 'slalom';

const EDGE = 26;

export function levelFor(time: number): number {
  return 1 + Math.floor(time / SCORING.levelSeconds);
}

export function speedFor(time: number): number {
  return Math.min(TUNING.speedMax, TUNING.speedBase + TUNING.speedGrowth * time);
}

export function intervalFor(time: number): number {
  return Math.max(TUNING.intervalMin, TUNING.intervalBase - TUNING.intervalDrop * time);
}

/** Reachable corridor width between paired hazards. Shrinks slowly with time, never below 230. */
function pairGap(world: SpawnWorld): number {
  return clamp(world.width * 0.34 - 0.8 * world.time, 230, 360);
}

/** Gap in a full-width wall. Shrinks slowly with time, never below 220. */
function wallGap(world: SpawnWorld): number {
  return clamp(world.width * 0.44 - 1.4 * world.time, 220, 500);
}

const WEIGHTS: Record<number, Array<[PatternName, number]>> = {
  1: [['single', 100]],
  2: [
    ['single', 46],
    ['pair', 30],
    ['stream', 24],
  ],
  3: [
    ['single', 30],
    ['pair', 24],
    ['wall', 22],
    ['stream', 14],
    ['drifter', 10],
  ],
  4: [
    ['single', 20],
    ['pair', 20],
    ['wall', 26],
    ['stream', 14],
    ['drifter', 12],
    ['slalom', 8],
  ],
  5: [
    ['single', 16],
    ['pair', 18],
    ['wall', 28],
    ['stream', 14],
    ['drifter', 14],
    ['slalom', 10],
  ],
};

export class Spawner {
  private nextId = 1;

  reset(): void {
    this.nextId = 1;
  }

  /** Build the next obstacle group for the current difficulty. */
  next(world: SpawnWorld): Obstacle[] {
    const table = WEIGHTS[Math.min(5, Math.max(1, world.level))];
    for (let attempt = 0; attempt < 10; attempt++) {
      const group = this.build(weightedPick(table), world);
      if (group && group.length > 0 && this.isFair(group, world.existing, world.width)) {
        return this.stamp(group);
      }
    }
    // Fallback: keep trying single blocks until one fits into a free lane.
    for (let attempt = 0; attempt < 28; attempt++) {
      const group = this.buildSingle(world);
      if (this.isFair(group, world.existing, world.width)) {
        return this.stamp(group);
      }
    }
    return [];
  }

  private stamp(group: Draft[]): Obstacle[] {
    return group.map((draft) => ({ ...draft, id: this.nextId++ }));
  }

  private build(name: PatternName, world: SpawnWorld): Draft[] | null {
    switch (name) {
      case 'single':
        return this.buildSingle(world);
      case 'pair':
        return this.buildPair(world);
      case 'wall':
        return this.buildWall(world);
      case 'stream':
        return this.buildStream(world);
      case 'drifter':
        return this.buildDrifter(world);
      case 'slalom':
        return this.buildSlalom(world);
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

  private buildWall(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const gap = wallGap(world);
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
    if (leftInner > 40) {
      const w = leftInner + bleed;
      list.push(this.draft('slab', -bleed + w / 2, y, w, h, 0, world.speed));
    }
    if (W - rightInner > 40) {
      const w = W - rightInner + bleed;
      list.push(this.draft('slab', rightInner + w / 2 - bleed, y, w, h, 0, world.speed));
    }
    return list.length > 0 ? list : null;
  }

  private buildStream(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const count = world.level >= 4 ? randInt(2, 3) : Math.random() < 0.4 ? 3 : 2;
    const list: Draft[] = [];
    let top = -24;
    for (let i = 0; i < count; i++) {
      const pillar = Math.random() < 0.24;
      const w = pillar ? rand(46, 58) : clamp(rand(W * 0.075, W * 0.11), 56, 86);
      const h = pillar ? rand(86, 116) : rand(44, 56);
      top -= h;
      const x = rand(EDGE + w / 2, Math.max(EDGE + w / 2 + 1, W - EDGE - w / 2));
      list.push(this.draft(pillar ? 'pillar' : 'block', x, top + h / 2, w, h, 0, world.speed));
      top -= rand(265, 330);
    }
    return list;
  }

  private buildDrifter(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const count = world.level >= 5 && Math.random() < 0.35 ? 2 : 1;
    const list: Draft[] = [];
    let top = -24;
    for (let i = 0; i < count; i++) {
      const w = rand(56, 78);
      const h = rand(34, 44);
      top -= h;
      const x = rand(EDGE + w / 2 + 24, Math.max(EDGE + w / 2 + 25, W - EDGE - w / 2 - 24));
      const dir = Math.random() < 0.5 ? -1 : 1;
      list.push(this.draft('drifter', x, top + h / 2, w, h, dir * rand(72, 122), world.speed));
      top -= 330;
    }
    return list;
  }

  private buildSlalom(world: SpawnWorld): Draft[] | null {
    const W = world.width;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const list: Draft[] = [];
    let top = -24;
    for (let i = 0; i < 2; i++) {
      const w = rand(56, 76);
      const h = rand(34, 42);
      top -= h;
      const x = rand(EDGE + w / 2 + 30, Math.max(EDGE + w / 2 + 31, W - EDGE - w / 2 - 30));
      const vx = (i === 0 ? dir : -dir) * rand(85, 125);
      list.push(this.draft('drifter', x, top + h / 2, w, h, vx, world.speed));
      top -= 335;
    }
    return list;
  }

  /** True when every pair of near-simultaneous hazards leaves a fair corridor. */
  private isFair(group: readonly Draft[], existing: readonly Obstacle[], worldWidth: number): boolean {
    for (const a of group) {
      if (a.x - a.w / 2 < -30 || a.x + a.w / 2 > worldWidth + 30) return false;
      for (const b of existing) {
        if (this.tooClose(a, b)) return false;
      }
      for (const b of group) {
        if (a !== b && this.tooClose(a, b)) return false;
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
