/**
 * Pure fixed-step 1v1 duel simulation.
 *
 * - One 60 Hz step (1/60 s). No wall-clock reads, no DOM, no Math.random.
 * - The seeded hazard generator depends only on the 16-bit seed and simulation
 *   step count. It never reads the orb position, so both players get the same
 *   field and the same hazard timeline.
 * - stepDuel(state, input) is the whole simulation. The UI feeds it fixed steps
 *   from an accumulator and renders an interpolated view, so the result does
 *   not depend on the display frame rate.
 */

import { DIFFICULTY, PLAYER, TUNING } from './config';
import { circleHitsRect, clamp } from './math';
import {
  INFINITE_PATTERNS,
  buildPatternGeometry,
  gapAfterModifier,
  modifierForTime,
  patternPartIntervalMs,
  pickAllowedPattern,
  type InfinitePatternId,
} from './infinitePatterns';
import { infiniteSpeedFor, intervalFor } from './spawner';
import type { ControlState, Obstacle, ObstacleKind, PlayerView } from './types';

export const DUEL = {
  worldW: 1000,
  worldH: 1000,
  /** Orb centre y (bottomOffset 150, same as the campaign field). */
  orbY: 850,
  stepHz: 60,
  stepDt: 1 / 60,
  /** Whole centiseconds for 300.00 s. */
  maxCentis: 30000,
  maxSteps: 18000,
  minCentisForCode: 100,
  countdownSteps: 3,
  countdownStepMs: 800,
  goMs: 800,
  inputLockMs: 400,
  maxStepsPerFrame: 15,
} as const;

export type DuelInput = Pick<ControlState, 'axis' | 'dragTargetX' | 'snap' | 'speedScale'>;
export type DuelRole = 'setter' | 'chaser';

/** Server-confirmed duel power-up effects for one simulation step. */
export interface DuelPowerStep {
  /** SHIELD: block all hits and remove the blocked hazard. */
  shield?: boolean;
  /** BLINK: remaining hazard skips (max 2). Mutated when a skip fires. */
  blinkSkipsRemaining?: number;
  /** SLOW TIME hazard movement factor (0.75 while active). */
  hazardSpeed?: number;
  /** SURGE score-gain factor (1.5 while active). */
  scoreMultiplier?: number;
  /** Called once for each hazard skipped by BLINK. */
  onBlinkSkip?: () => void;
}

export interface DuelHazard extends Obstacle {
  /** Previous fixed-step position, for interpolated rendering. */
  prevX: number;
  prevY: number;
}

export interface DuelPlayer extends PlayerView {
  radius: number;
  prevX: number;
}

interface DuelStream {
  remaining: number;
  x: number;
  step: number;
  interval: number;
}

export interface DuelSimState {
  seed: number;
  /** Seeded PRNG state (mulberry32). */
  rng: number;
  /** Completed fixed steps. */
  step: number;
  /** Time in seconds = step / 60. */
  time: number;
  /** Whole centiseconds of survival, capped at 30000. */
  centis: number;
  mode: 'running' | 'dead' | 'max';
  player: DuelPlayer;
  hazards: DuelHazard[];
  playerVx: number;
  spawnTimer: number;
  stream: DuelStream | null;
  /** PASS E pattern block in progress (seeded generator advances part by part). */
  pendingPattern: { id: InfinitePatternId; nextPart: number } | null;
  nextId: number;
  deathStep: number | null;
}

export interface DuelView {
  player: PlayerView;
  hazards: Obstacle[];
  time: number;
  centis: number;
  mode: DuelSimState['mode'];
  level: number;
}

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32). Deterministic across runs for the same seed.
// ---------------------------------------------------------------------------

function nextRandom(state: DuelSimState): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function dRand(state: DuelSimState, min: number, max: number): number {
  return min + nextRandom(state) * (max - min);
}

function dRandInt(state: DuelSimState, min: number, max: number): number {
  return Math.floor(dRand(state, min, max + 1));
}

function dPick<T>(state: DuelSimState, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(nextRandom(state) * items.length))];
}

// ---------------------------------------------------------------------------
// State and stepping
// ---------------------------------------------------------------------------

export function createDuelState(seed: number): DuelSimState {
  const safeSeed = (Number.isFinite(seed) ? Math.floor(seed) : 0) & 0xffff;
  return {
    seed: safeSeed,
    rng: safeSeed >>> 0,
    step: 0,
    time: 0,
    centis: 0,
    mode: 'running',
    player: {
      x: DUEL.worldW / 2,
      y: DUEL.orbY,
      radius: PLAYER.radius,
      vx: 0,
      tilt: 0,
      pulse: 0,
      alive: true,
      prevX: DUEL.worldW / 2,
    },
    hazards: [],
    playerVx: 0,
    spawnTimer: TUNING.firstSpawnDelay,
    stream: null,
    pendingPattern: null,
    nextId: 1,
    deathStep: null,
  };
}

/** Whole centiseconds for a completed fixed step: floor(step * 100 / 60). */
export function duelCentisForStep(step: number): number {
  const safe = Math.max(0, Math.min(DUEL.maxSteps, Math.floor(step)));
  return Math.min(DUEL.maxCentis, Math.floor((safe * 100) / DUEL.stepHz + 1e-9));
}

/** One fixed 60 Hz step. Mutates and returns state. Pure apart from the state. */
export function stepDuel(state: DuelSimState, input: DuelInput, power: DuelPowerStep | null = null): DuelSimState {
  if (state.mode !== 'running') return state;
  const dt = DUEL.stepDt;
  const p = state.player;
  p.prevX = p.x;
  for (const o of state.hazards) {
    o.prevX = o.x;
    o.prevY = o.y;
  }

  // Run cap: 300.00 s ("Max reached").
  if (state.step >= DUEL.maxSteps) {
    state.mode = 'max';
    state.centis = DUEL.maxCentis;
    state.time = DUEL.maxSteps / DUEL.stepHz;
    return state;
  }

  state.step += 1;
  state.time = state.step / DUEL.stepHz;
  state.centis = duelCentisForStep(state.step);

  // Steering (same feel as solo: drag follows smoothly, keys/pads move at padSpeed).
  const minX = p.radius + PLAYER.sidePadding;
  const maxX = DUEL.worldW - p.radius - PLAYER.sidePadding;
  const prevX = p.x;
  if (input.dragTargetX !== null && typeof input.dragTargetX === 'number') {
    const target = clamp(input.dragTargetX, minX, maxX);
    if (input.snap) {
      p.x = target;
    } else {
      p.x += (target - p.x) * (1 - Math.exp(-PLAYER.dragFollow * dt));
    }
  } else if (input.axis !== 0) {
    const speedScale =
      typeof input.speedScale === 'number' && Number.isFinite(input.speedScale)
        ? clamp(input.speedScale, 0.5, 1.5)
        : 1;
    p.x += clamp(input.axis, -1, 1) * PLAYER.padSpeed * speedScale * dt;
  }
  p.x = clamp(p.x, minX, maxX);
  const instantVx = (p.x - prevX) / dt;
  state.playerVx += (instantVx - state.playerVx) * (1 - Math.exp(-14 * dt));
  p.vx = state.playerVx;
  p.tilt = clamp(state.playerVx / 950, -1, 1);
  p.y = DUEL.orbY;

  // Hazards: spawn schedule depends only on the seed and simulation time.
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    const result = nextHazardGroup(state);
    const room = DIFFICULTY.maxHazards - state.hazards.length;
    if (result.hazards.length > 0 && result.hazards.length <= room) {
      for (const o of result.hazards) state.hazards.push(o);
      state.spawnTimer = result.interval;
    } else {
      state.spawnTimer = 0.16;
    }
  }

  // Move hazards. SLOW TIME scales hazard speed only (never below x0.75).
  const W = DUEL.worldW;
  const H = DUEL.worldH;
  const pad = 8;
  const hazardSpeed =
    power && typeof power.hazardSpeed === 'number' && Number.isFinite(power.hazardSpeed)
      ? Math.max(0, Math.min(1, power.hazardSpeed))
      : 1;
  for (const o of state.hazards) {
    o.y += o.vy * dt * hazardSpeed;
    o.phase += dt;
    if (o.vx !== 0) {
      o.x += o.vx * dt;
      if (o.bounce === false) continue;
      const half = o.w / 2;
      if (o.x - half < -pad) {
        o.x = -pad + half;
        o.vx = Math.abs(o.vx);
      } else if (o.x + half > W + pad) {
        o.x = W + pad - half;
        o.vx = -Math.abs(o.vx);
      }
    }
  }
  // Cull hazards that have left the bottom.
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const o = state.hazards[i];
    if (o.y - o.h / 2 > H + 70) state.hazards.splice(i, 1);
  }

  // Collision: same forgiving hitbox and inset as solo.
  const hitR = PLAYER.hitRadius;
  const inset = PLAYER.hazardInset;
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const o = state.hazards[i];
    const hit = circleHitsRect(
      p.x,
      p.y,
      hitR,
      o.x - o.w / 2 + inset,
      o.y - o.h / 2 + inset,
      Math.max(1, o.w - inset * 2),
      Math.max(1, o.h - inset * 2),
    );
    if (!hit) continue;
    if (power?.shield) {
      // SHIELD blocks all hits for its 8 s server window.
      state.hazards.splice(i, 1);
      continue;
    }
    if (power && typeof power.blinkSkipsRemaining === 'number' && power.blinkSkipsRemaining > 0) {
      // BLINK skips at most two hazards during its 6 s window.
      power.blinkSkipsRemaining = Math.max(0, power.blinkSkipsRemaining - 1);
      power.onBlinkSkip?.();
      state.hazards.splice(i, 1);
      continue;
    }
    p.alive = false;
    state.mode = 'dead';
    state.deathStep = state.step;
    break;
  }
  return state;
}

/** Spec alias: the pure fixed-step function is `step(state, input)` (60 Hz). */
export const step = stepDuel;

/** Interpolated view for the renderer. alpha 0 = previous step, 1 = current step. */
export function duelView(state: DuelSimState, alpha: number): DuelView {
  const a = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1);
  const p = state.player;
  const player: PlayerView = {
    x: state.mode === 'running' ? p.prevX + (p.x - p.prevX) * a : p.x,
    y: p.y,
    radius: p.radius,
    vx: p.vx,
    tilt: p.tilt,
    pulse: p.pulse,
    alive: p.alive,
  };
  const hazards: Obstacle[] = state.hazards.map((o) => ({
    id: o.id,
    kind: o.kind,
    x: o.prevX + (o.x - o.prevX) * a,
    y: o.prevY + (o.y - o.prevY) * a,
    w: o.w,
    h: o.h,
    vx: o.vx,
    vy: o.vy,
    phase: o.phase,
    bounce: o.bounce,
  }));
  const level = Math.min(6, Math.floor(state.time / 30) + 1);
  return { player, hazards, time: state.time, centis: state.centis, mode: state.mode, level };
}

/** Plain snapshot for tests/debug. */
export function duelSnapshot(state: DuelSimState): {
  seed: number;
  step: number;
  time: number;
  centis: number;
  mode: DuelSimState['mode'];
  playerX: number;
  playerY: number;
  hazards: Array<{ id: number; kind: ObstacleKind; x: number; y: number; w: number; h: number; vx: number; vy: number }>;
} {
  return {
    seed: state.seed,
    step: state.step,
    time: state.time,
    centis: state.centis,
    mode: state.mode,
    playerX: state.player.x,
    playerY: state.player.y,
    hazards: state.hazards.map((o) => ({
      id: o.id,
      kind: o.kind,
      x: o.x,
      y: o.y,
      w: o.w,
      h: o.h,
      vx: o.vx,
      vy: o.vy,
    })),
  };
}

// ---------------------------------------------------------------------------
// Seeded hazard generator (same pattern families and fairness rules as solo,
// but every choice comes from the seed RNG and never from the orb position).
// ---------------------------------------------------------------------------

type Draft = Omit<DuelHazard, 'id' | 'prevX' | 'prevY'> & { linked?: boolean };
type PatternName = 'basic' | 'wall' | 'stream' | 'advanced' | 'infinite';
type WallVariant = 'plain' | 'shrink' | 'double' | 'drift';

const EDGE = 26;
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

function pairGap(time: number): number {
  return clamp(DUEL.worldW * 0.34 - 0.8 * time, 230, 360);
}

function wallGap(time: number): number {
  return clamp(DUEL.worldW * 0.44 - 1.4 * time, 220, 500);
}

function draft(
  state: DuelSimState,
  kind: ObstacleKind,
  x: number,
  y: number,
  w: number,
  h: number,
  vx: number,
  vy: number,
): Draft {
  return {
    kind,
    x,
    y,
    w,
    h,
    vx,
    vy,
    phase: dRand(state, 0, 10),
    bounce: true,
  };
}

function nextHazardGroup(state: DuelSimState): { hazards: DuelHazard[]; interval: number } {
  const time = state.time;
  const speed = infiniteSpeedFor(time);
  const W = DUEL.worldW;
  const room = DIFFICULTY.maxHazards - state.hazards.length;

  // Active stream: one hazard per spawn call at its own spacing.
  if (state.stream) {
    const s = state.stream;
    const w = dRand(state, 52, 78);
    const h = dRand(state, 42, 56);
    const x = clamp(s.x, EDGE + w / 2, W - EDGE - w / 2);
    const item = draft(state, 'block', x, -h / 2 - 24, w, h, 0, speed);
    s.x += s.step;
    s.remaining -= 1;
    if (s.remaining <= 0) state.stream = null;
    if (room < 1) return { hazards: [], interval: 0.16 };
    return { hazards: stamp(state, [item]), interval: s.interval };
  }

  // PASS E pattern blocks keep fixed wall spacing with a >= 600 ms tail.
  if (state.pendingPattern) {
    const pending = state.pendingPattern;
    const def = INFINITE_PATTERNS[pending.id];
    const drafts = draftInfinitePattern(state, pending.id, pending.nextPart);
    if (
      drafts.length > 0 &&
      drafts.length <= room &&
      isFair(drafts, state.hazards, W)
    ) {
      const part = pending.nextPart;
      const interval = patternPartIntervalMs(pending.id, part) / 1000;
      pending.nextPart += 1;
      if (pending.nextPart >= def.walls) state.pendingPattern = null;
      return { hazards: stamp(state, drafts), interval };
    }
    return { hazards: [], interval: 0.16 };
  }

  const table = mixFor(time);
  for (let attempt = 0; attempt < 10; attempt++) {
    const name = weightedPick(state, table);
    if (name === 'infinite') {
      const id = pickAllowedPattern(time, nextRandom(state));
      const def = INFINITE_PATTERNS[id];
      const drafts = draftInfinitePattern(state, id, 0);
      if (drafts.length > 0 && drafts.length <= room && isFair(drafts, state.hazards, W)) {
        if (def.walls > 1) state.pendingPattern = { id, nextPart: 1 };
        const interval = def.walls > 1 ? def.spacingMs / 1000 : patternPartIntervalMs(id, 0) / 1000;
        return { hazards: stamp(state, drafts), interval };
      }
      continue;
    }
    const built = buildPattern(state, name, speed);
    if (
      built &&
      built.drafts.length > 0 &&
      built.drafts.length <= room &&
      isFair(built.drafts, state.hazards, W)
    ) {
      if (built.stream) state.stream = built.stream;
      return { hazards: stamp(state, built.drafts), interval: nextInterval(state, time) };
    }
  }
  for (let attempt = 0; attempt < 28; attempt++) {
    const group = buildSingle(state, time, speed);
    if (group.length <= room && isFair(group, state.hazards, W)) {
      return { hazards: stamp(state, group), interval: nextInterval(state, time) };
    }
  }
  return { hazards: [], interval: 0.16 };
}

/** Draft one wall part of a PASS E pattern from the seeded RNG. */
function draftInfinitePattern(state: DuelSimState, id: InfinitePatternId, partIndex: number): Draft[] {
  const idSafe: InfinitePatternId = INFINITE_PATTERNS[id] ? id : 'slowTide';
  const geom = buildPatternGeometry(idSafe, partIndex, DUEL.worldW, state.time);
  const speed = infiniteSpeedFor(state.time, INFINITE_PATTERNS[idSafe].speedMul);
  return geom.segments.map((seg) => ({
    ...draft(state, 'slab', seg.x, geom.y, seg.w, geom.h, geom.vx, speed),
    linked: true,
    bounce: geom.bounce,
  }));
}

function weightedPick(state: DuelSimState, table: Array<[PatternName, number]>): PatternName {
  let total = 0;
  for (const [, weight] of table) total += weight;
  let roll = nextRandom(state) * total;
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return table[table.length - 1][0];
}

function nextInterval(state: DuelSimState, time: number): number {
  return intervalFor(time) * dRand(state, TUNING.intervalJitterMin, TUNING.intervalJitterMax);
}

function stamp(state: DuelSimState, group: Draft[]): DuelHazard[] {
  return group.map((d) => {
    const { linked: _linked, ...rest } = d;
    return {
      ...rest,
      id: state.nextId++,
      bounce: rest.bounce !== false,
      prevX: rest.x,
      prevY: rest.y,
    };
  });
}

function buildPattern(
  state: DuelSimState,
  name: PatternName,
  speed: number,
): { drafts: Draft[]; stream?: DuelStream } | null {
  switch (name) {
    case 'basic':
      return { drafts: buildSingle(state, state.time, speed) };
    case 'wall': {
      const drafts = buildWallVariant(state, speed);
      return drafts ? { drafts } : null;
    }
    case 'stream':
      return buildStream(state, speed);
    case 'advanced': {
      const drafts = buildCluster(state, speed);
      return drafts ? { drafts } : null;
    }
    case 'infinite':
      return null;
  }
}

function buildSingle(state: DuelSimState, time: number, speed: number): Draft[] {
  const W = DUEL.worldW;
  const roll = nextRandom(state);
  let kind: ObstacleKind = 'block';
  let w: number;
  let h: number;
  if (time < 5) {
    kind = 'block';
    w = dRand(state, 56, 80);
    h = dRand(state, 44, 54);
  } else if (roll < 0.5) {
    kind = 'block';
    w = clamp(dRand(state, W * 0.08, W * 0.13), 56, 122);
    h = dRand(state, 44, 60);
  } else if (roll < 0.72) {
    kind = 'pillar';
    w = dRand(state, 46, 62);
    h = dRand(state, 96, 136);
  } else if (roll < 0.92) {
    kind = 'slab';
    w = clamp(W * dRand(state, 0.15, 0.22), 100, 176);
    h = dRand(state, 38, 48);
  } else {
    kind = 'drifter';
    w = dRand(state, 56, 76);
    h = dRand(state, 34, 42);
  }
  const half = w / 2;
  const x = dRand(state, EDGE + half, Math.max(EDGE + half + 1, W - EDGE - half));
  const vx = kind === 'drifter' ? (nextRandom(state) < 0.5 ? -1 : 1) * dRand(state, 70, 115) : 0;
  return [draft(state, kind, x, -h / 2 - 24, w, h, vx, speed)];
}

function buildPair(state: DuelSimState, speed: number): Draft[] | null {
  const W = DUEL.worldW;
  const gap = gapAfterModifier(pairGap(state.time), modifierForTime(state.time));
  const w1 = clamp(dRand(state, W * 0.08, W * 0.12), 58, 92);
  const w2 = clamp(dRand(state, W * 0.08, W * 0.12), 58, 92);
  const total = w1 + gap + w2 + EDGE * 2;
  if (total > W) return null;
  const gcMin = EDGE + w1 + gap / 2;
  const gcMax = W - EDGE - w2 - gap / 2;
  if (gcMax <= gcMin) return null;
  const gc = dRand(state, gcMin, gcMax);
  const list: Draft[] = [];
  for (const side of [-1, 1]) {
    const w = side < 0 ? w1 : w2;
    const h = dRand(state, 42, 58);
    const kind: ObstacleKind = nextRandom(state) < 0.25 ? 'pillar' : 'block';
    const hh = kind === 'pillar' ? dRand(state, 84, 112) : h;
    const x = gc + side * (gap / 2 + w / 2);
    list.push(draft(state, kind, x, -hh / 2 - 24, w, hh, 0, speed));
  }
  return list;
}

function buildWallVariant(state: DuelSimState, speed: number): Draft[] | null {
  const options: WallVariant[] = ['plain'];
  if (state.time >= 60) options.push('shrink');
  if (state.time >= 90) options.push('double');
  if (state.time >= 120) options.push('drift');
  const variant = dPick(state, options);
  if (variant === 'double') return buildDoubleWall(state, speed);
  return buildWall(state, variant, speed);
}

function buildWall(state: DuelSimState, variant: WallVariant, speed: number): Draft[] | null {
  const W = DUEL.worldW;
  const rawGap =
    variant === 'shrink'
      ? Math.max(220, 260 - 10 * (Math.floor(state.time / 25)))
      : variant === 'drift'
        ? clamp(W * 0.4, 220, 320)
        : wallGap(state.time);
  const gap = gapAfterModifier(rawGap, modifierForTime(state.time));
  if (gap > W - 110) return null;
  const gcMin = EDGE + gap / 2 + 24;
  const gcMax = W - EDGE - gap / 2 - 24;
  if (gcMax <= gcMin) return null;
  const gc = dRand(state, gcMin, gcMax);
  const h = dRand(state, 38, 50);
  const y = -h / 2 - 24;
  const leftInner = gc - gap / 2;
  const rightInner = gc + gap / 2;
  const list: Draft[] = [];
  const bleed = 14;
  const vx = variant === 'drift' ? (nextRandom(state) < 0.5 ? -1 : 1) * dRand(state, 70, 110) : 0;
  if (leftInner > 40) {
    const w = leftInner + bleed;
    list.push({
      ...draft(state, 'slab', -bleed + w / 2, y, w, h, vx, speed),
      linked: true,
      bounce: false,
    });
  }
  if (W - rightInner > 40) {
    const w = W - rightInner + bleed;
    list.push({
      ...draft(state, 'slab', rightInner + w / 2 - bleed, y, w, h, vx, speed),
      linked: true,
      bounce: false,
    });
  }
  return list.length > 0 ? list : null;
}

function buildDoubleWall(state: DuelSimState, speed: number): Draft[] | null {
  const W = DUEL.worldW;
  const gap = gapAfterModifier(220, modifierForTime(state.time));
  const divider = 180;
  if (W < gap * 2 + divider + EDGE * 2) return null;
  const h = dRand(state, 38, 50);
  const y = -h / 2 - 24;
  const gc1 = dRand(state, EDGE + gap / 2 + 10, W - EDGE - gap / 2 - 10);
  const minDist = gap + divider;
  const leftSpace = gc1 - (EDGE + gap / 2);
  const rightSpace = W - EDGE - gap / 2 - gc1;
  let gc2: number;
  if (rightSpace >= minDist) gc2 = dRand(state, gc1 + minDist, W - EDGE - gap / 2);
  else if (leftSpace >= minDist) gc2 = dRand(state, EDGE + gap / 2, gc1 - minDist);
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
    list.push({ ...draft(state, 'slab', from + w / 2, y, w, h, 0, speed), linked: true });
  }
  return list.length >= 2 ? list : null;
}

function buildStream(state: DuelSimState, speed: number): { drafts: Draft[]; stream?: DuelStream } {
  const W = DUEL.worldW;
  const time = state.time;
  if (time >= 135 && nextRandom(state) < 0.5) {
    const step = (nextRandom(state) < 0.5 ? -1 : 1) * dRand(state, 60, 90);
    const w = dRand(state, 52, 74);
    const h = dRand(state, 42, 54);
    const startX = dRand(state, EDGE + w / 2, W - EDGE - w / 2);
    const first = draft(state, 'block', startX, -h / 2 - 24, w, h, 0, speed);
    return {
      drafts: [first],
      stream: { remaining: dRandInt(state, 3, 4), x: startX + step, step, interval: 0.34 },
    };
  }
  if (time >= 30) {
    const spacing = clamp(0.42 - (time - 30) * 0.0008, 0.3, 0.42);
    const w = dRand(state, 52, 76);
    const h = dRand(state, 42, 56);
    const x = dRand(state, EDGE + w / 2, W - EDGE - w / 2);
    const first = draft(state, 'block', x, -h / 2 - 24, w, h, 0, speed);
    return {
      drafts: [first],
      stream: { remaining: dRandInt(state, 3, 5), x, step: 0, interval: spacing },
    };
  }
  return { drafts: buildSingle(state, time, speed) };
}

function buildCluster(state: DuelSimState, speed: number): Draft[] | null {
  if (state.time < 165) return buildPair(state, speed);
  const W = DUEL.worldW;
  const gap = gapAfterModifier(240, modifierForTime(state.time));
  if (W < gap + EDGE * 2 + 80) return null;
  const count = dRandInt(state, 3, 5);
  const h = dRand(state, 40, 52);
  const y = -h / 2 - 24;
  const gc = dRand(state, EDGE + gap / 2 + 10, W - EDGE - gap / 2 - 10);
  const left = gc - gap / 2;
  const right = gc + gap / 2;
  const list: Draft[] = [];
  const addSide = (from: number, to: number, blocks: number) => {
    const width = to - from;
    if (width < 30 || blocks <= 0) return;
    const bw = width / blocks;
    for (let i = 0; i < blocks; i++) {
      list.push({
        ...draft(state, 'block', from + bw * i + bw / 2, y, bw, h, 0, speed),
        linked: true,
      });
    }
  };
  const leftBlocks = dRandInt(state, 1, 2);
  const rightBlocks = Math.max(1, count - 1 - leftBlocks);
  addSide(0, left, leftBlocks);
  addSide(right, W, rightBlocks);
  return list.length >= 3 ? list : null;
}

function isFair(group: readonly Draft[], existing: readonly DuelHazard[], worldWidth: number): boolean {
  for (const a of group) {
    if (a.x - a.w / 2 < -30 || a.x + a.w / 2 > worldWidth + 30) return false;
    for (const b of existing) {
      if (tooClose(a, b)) return false;
    }
    for (const b of group) {
      if (a !== b && !(a.linked && b.linked) && tooClose(a, b)) return false;
    }
  }
  return true;
}

function tooClose(a: Draft, b: Draft | DuelHazard): boolean {
  const yLimit = (a.h + b.h) / 2 + 40;
  if (Math.abs(a.y - b.y) >= yLimit) return false;
  const gapX = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
  return gapX < TUNING.minCorridor;
}

// ---------------------------------------------------------------------------
// Offline helpers (debug/tests): step without real time, with optional fake frames.
// ---------------------------------------------------------------------------

export interface DuelOfflineResult {
  seed: number;
  mode: DuelSimState['mode'];
  centis: number;
  steps: number;
  time: number;
  playerX: number;
  hazardCount: number;
}

export function simulateDuelOffline(
  seed: number,
  input: DuelInput,
  maxSteps: number = DUEL.maxSteps,
  frameDt: number | null = null,
): DuelOfflineResult {
  const state = createDuelState(seed);
  const snap: DuelInput = {
    axis: input.axis ?? 0,
    dragTargetX: input.dragTargetX ?? null,
    snap: Boolean(input.snap),
    speedScale: input.speedScale,
  };
  let steps = 0;
  if (frameDt === null || !(frameDt > 0)) {
    while (state.mode === 'running' && steps < maxSteps) {
      stepDuel(state, snap);
      snap.snap = false;
      steps++;
    }
  } else {
    let acc = 0;
    let guard = 0;
    while (state.mode === 'running' && steps < maxSteps && guard < 2_000_000) {
      guard++;
      acc += frameDt;
      let n = 0;
      while (acc >= DUEL.stepDt - 1e-12 && state.mode === 'running' && steps < maxSteps && n < DUEL.maxStepsPerFrame) {
        stepDuel(state, snap);
        snap.snap = false;
        steps++;
        acc -= DUEL.stepDt;
        n++;
      }
      if (n >= DUEL.maxStepsPerFrame) acc = 0;
    }
  }
  return {
    seed: state.seed,
    mode: state.mode,
    centis: state.centis,
    steps: state.step,
    time: state.time,
    playerX: state.player.x,
    hazardCount: state.hazards.length,
  };
}

/** Debug cap check: step without hazards to 300.00 s. */
export function simulateDuelCap(seed: number): { mode: DuelSimState['mode']; centis: number; time: number; steps: number } {
  const state = createDuelState(seed);
  const input: DuelInput = { axis: 0, dragTargetX: null, snap: false };
  let guard = 0;
  while (state.mode === 'running' && guard < DUEL.maxSteps + 10) {
    guard++;
    stepDuel(state, input);
    state.hazards.length = 0;
  }
  return { mode: state.mode, centis: state.centis, time: state.time, steps: state.step };
}
