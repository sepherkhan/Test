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
import { circleHitsRect, clamp, TAU } from './math';
import { MECH } from './mechanics';
import {
  createQuickMechState,
  quickMechBlocksWalls,
  quickMechFanAngle,
  quickMechGapCentre,
  quickMechGapWidth,
  quickMechLaserX,
  quickMechSplitProgress,
  stepQuickMechanics,
  type QuickMechCode,
  type QuickMechEvent,
  type QuickMechState,
} from './quickMechanics';
import {
  createQuickPowerupState,
  quickPowerActive,
  quickPowerGhostActive,
  quickPowerHazardFactor,
  quickPowerScoreMultiplier,
  quickPowerShieldSmash,
  quickPowerY,
  stepQuickPowerup,
  type QuickPowerEvent,
  type QuickPowerupState,
} from './quickPowerups';
import { intervalFor, levelFor, speedFor } from './spawner';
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

/** Extra data for one Quick Match stage-mechanic hazard. */
export interface QuickHazardMeta {
  code: QuickMechCode;
  eventIndex: number;
  part: number;
  /** Local active time in seconds, scaled by the player's Slow/Freeze factor. */
  elapsed: number;
  /** Homing mote has locked its lane. */
  locked: boolean;
}

export interface DuelHazard extends Obstacle {
  /** Previous fixed-step position, for interpolated rendering. */
  prevX: number;
  prevY: number;
  /** Set only for a Quick Match stage-mechanic hazard. */
  q?: QuickHazardMeta;
}

export interface QuickWave {
  eventIndex: number;
  event: QuickMechEvent;
  /** Local stream-spawn clock, scaled by the player's Slow/Freeze factor. */
  elapsed: number;
  /** Next part index to spawn for a stream (all other codes spawn all parts at once). */
  nextPart: number;
  /** Total hazard parts for this event (equals the event hazard cost). */
  parts: number;
}

export interface QuickDuelRuntime {
  powerups: QuickPowerupState;
  mech: QuickMechState;
  waves: QuickWave[];
  /** Last timeline event index that has spawned its wave. */
  lastEventIndex: number;
}

export interface QuickTokenView {
  index: number;
  kind: QuickPowerupState['schedule'][number]['kind'];
  x: number;
  y: number;
  radius: number;
  at: number;
}

export interface QuickDuelView {
  powerups: QuickPowerupState;
  mechanics: QuickMechState;
  scoreMultiplier: number;
  hazardFactor: number;
  events: readonly QuickPowerEvent[];
  /** Untaken tokens currently on this player's field (same schedule for both players). */
  tokens: QuickTokenView[];
  /** Tokens already taken here but still falling on the rival's field (presentation only). */
  rivalTokens: QuickTokenView[];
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
  nextId: number;
  deathStep: number | null;
  /** Present for QUICK MATCH and DUEL A FRIEND runs; legacy createDuelState(seed) leaves it null. */
  quick: QuickDuelRuntime | null;
}

export interface DuelView {
  player: PlayerView;
  hazards: Array<Obstacle & { q?: QuickHazardMeta }>;
  time: number;
  centis: number;
  mode: DuelSimState['mode'];
  level: number;
  /** Present for QUICK MATCH and DUEL A FRIEND runs. */
  quick?: QuickDuelView;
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

export function createDuelState(seed: number, quickMode = false): DuelSimState {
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
    nextId: 1,
    deathStep: null,
    quick: quickMode ? createQuickRuntime(safeSeed) : null,
  };
}

/** Create a 60 Hz duel state with the QUICK MATCH power-up and mechanic runtime. */
export function createQuickDuelState(seed: number): DuelSimState {
  return createDuelState(seed, true);
}

function createQuickRuntime(seed: number): QuickDuelRuntime {
  return {
    powerups: createQuickPowerupState(seed),
    mech: createQuickMechState(seed),
    waves: [],
    lastEventIndex: -1,
  };
}

// ---------------------------------------------------------------------------
// QUICK MATCH stage mechanics (power-ups, seeded timeline, custom hazards)
// ---------------------------------------------------------------------------

const QUICK_ZONE_FACTOR = MECH.zone.factor;

function isQuickWallCode(code: QuickMechCode): boolean {
  return (
    code === 'WG' ||
    code === 'ST' ||
    code === 'DG' ||
    code === 'DR' ||
    code === 'MG' ||
    code === 'MF' ||
    code === 'CG'
  );
}

function pushQuickHazard(
  state: DuelSimState,
  code: QuickMechCode,
  eventIndex: number,
  part: number,
  kind: ObstacleKind,
  x: number,
  y: number,
  w: number,
  h: number,
  vx: number,
  vy: number,
): DuelHazard {
  const o: DuelHazard = {
    id: state.nextId++,
    kind,
    x,
    y,
    w,
    h,
    vx,
    vy,
    phase: 0,
    bounce: true,
    prevX: x,
    prevY: y,
    q: { code, eventIndex, part, elapsed: 0, locked: false },
  };
  state.hazards.push(o);
  return o;
}

/**
 * Recompute one compact wall segment from the timeline helpers at the hazard's
 * local elapsed time. Slow and Freeze therefore move the gaps on this field only.
 */
function updateQuickWallSegment(o: DuelHazard, event: QuickMechEvent, elapsed: number): void {
  const W = DUEL.worldW;
  const two = event.gaps.length > 1;
  let l0 = quickMechGapCentre(event, elapsed, 0) - quickMechGapWidth(event, elapsed, 0) / 2;
  let r0 = quickMechGapCentre(event, elapsed, 0) + quickMechGapWidth(event, elapsed, 0) / 2;
  let l1 = 0;
  let r1 = 0;
  if (two) {
    l1 = quickMechGapCentre(event, elapsed, 1) - quickMechGapWidth(event, elapsed, 1) / 2;
    r1 = quickMechGapCentre(event, elapsed, 1) + quickMechGapWidth(event, elapsed, 1) / 2;
    if (l1 < l0) {
      const tl = l0;
      const tr = r0;
      l0 = l1;
      r0 = r1;
      l1 = tl;
      r1 = tr;
    }
  }
  l0 = clamp(l0, 0, W);
  r0 = clamp(r0, 0, W);
  l1 = clamp(l1, 0, W);
  r1 = clamp(r1, 0, W);
  const part = o.q ? o.q.part : 0;
  let x = 0;
  let w = 0;
  if (part === 0) {
    w = l0;
    x = l0 / 2;
  } else if (part === 1) {
    const left = r0;
    const right = two ? l1 : W;
    w = Math.max(0, right - left);
    x = left + w / 2;
  } else if (two) {
    w = Math.max(0, W - r1);
    x = r1 + w / 2;
  }
  o.x = x;
  o.w = w;
  o.y = -event.height / 2 - 24 + event.speed * elapsed;
  o.h = event.height;
}

function bouncerY(event: QuickMechEvent, elapsed: number): number {
  const firstY = -event.height / 2 - 24;
  const bottom = MECH.bouncer.bottom;
  const top = MECH.bouncer.top;
  const speed = Math.max(1, event.speed);
  const t1 = (bottom - firstY) / speed;
  const t2 = t1 + MECH.bouncer.pause1;
  const t3 = t2 + MECH.bouncer.riseTime;
  const t4 = t3 + MECH.bouncer.pause2;
  if (elapsed < t1) return firstY + speed * elapsed;
  if (elapsed < t2) return bottom;
  if (elapsed < t3) return bottom - ((bottom - top) * (elapsed - t2)) / MECH.bouncer.riseTime;
  if (elapsed < t4) return top;
  return top + event.speed * MECH.bouncer.secondScale * (elapsed - t4);
}

function updateSplitterChild(o: DuelHazard, event: QuickMechEvent, elapsed: number): void {
  const startY = -event.height / 2 - 24;
  const firstSpeed = Math.max(0.01, event.speed * event.speedScale);
  const toSplit = (event.splitY - startY) / firstSpeed;
  const splitTime = MECH.splitter.splitTime;
  let y: number;
  if (elapsed <= toSplit) y = startY + firstSpeed * elapsed;
  else if (elapsed <= toSplit + splitTime) y = event.splitY + firstSpeed * (elapsed - toSplit);
  else y = event.splitY + firstSpeed * splitTime + event.speed * (elapsed - toSplit - splitTime);
  const progress = quickMechSplitProgress(event, elapsed);
  const eased = 1 - (1 - progress) * (1 - progress);
  const offset = event.splitOffset * eased;
  const width = event.blockW + (MECH.splitter.childW - event.blockW) * eased;
  const part = o.q ? o.q.part : 0;
  o.x = event.x + (part === 0 ? -offset : offset);
  o.w = width;
  o.y = y;
  o.h = event.height;
}

function quickWaveSpawnPart(state: DuelSimState, wave: QuickWave, part: number): void {
  const event = wave.event;
  const code = event.code;
  const ei = event.index;
  const W = DUEL.worldW;
  const y = -event.height / 2 - 24;
  if (isQuickWallCode(code)) {
    const h = event.height > 0 ? event.height : MECH.wallH;
    const o = pushQuickHazard(state, code, ei, part, 'slab', event.x, -h / 2 - 24, 0, h, 0, 0);
    updateQuickWallSegment(o, event, 0);
    return;
  }
  switch (code) {
    case 'SG': {
      pushQuickHazard(state, code, ei, part, 'block', event.x, y, event.blockW, event.height, 0, event.speed);
      break;
    }
    case 'PR': {
      const offset = event.gap / 2 + event.blockW / 2;
      const x = event.x + (part === 0 ? -offset : offset);
      pushQuickHazard(state, code, ei, part, 'block', x, y, event.blockW, event.height, 0, event.speed);
      break;
    }
    case 'FS':
    case 'DS': {
      const vx = code === 'DS' ? event.dir * event.lateral : 0;
      pushQuickHazard(state, code, ei, part, 'block', event.x, y, event.blockW, event.height, vx, event.speed);
      break;
    }
    case 'CO':
    case 'CC': {
      const gapLeft = Math.max(0, event.x - event.gap / 2);
      const gapRight = Math.min(W, event.x + event.gap / 2);
      const leftHalf = part < 2;
      const from = leftHalf ? 0 : gapRight;
      const to = leftHalf ? gapLeft : W;
      const bw = Math.max(0, to - from) / 2;
      const idx = leftHalf ? part : part - 2;
      const x = from + bw * idx + bw / 2;
      if (bw > 0.01) {
        pushQuickHazard(state, code, ei, part, 'block', x, -event.height / 2 - 24, bw, event.height, 0, event.speed);
      }
      break;
    }
    case 'ST':
    case 'DG':
    case 'DR':
    case 'MG':
    case 'MF':
    case 'CG':
    case 'WG': {
      // Handled by isQuickWallCode above.
      break;
    }
    case 'BN': {
      pushQuickHazard(state, code, ei, part, 'block', event.x, y, event.blockW, event.height, 0, event.speed);
      break;
    }
    case 'SP': {
      const o = pushQuickHazard(state, code, ei, part, 'block', event.x, y, event.blockW, event.height, 0, event.speed);
      updateSplitterChild(o, event, 0);
      break;
    }
    case 'HM': {
      pushQuickHazard(state, code, ei, part, 'drifter', event.x, y, event.blockW, event.height, 0, event.speed * event.speedScale);
      break;
    }
    case 'LS': {
      const lx = quickMechLaserX(event, 0);
      pushQuickHazard(state, code, ei, part, 'slab', lx, 500, MECH.laser.width, 1100, 0, 0);
      break;
    }
    case 'FN': {
      pushQuickHazard(state, code, ei, part, 'pillar', event.x, MECH.fan.y, MECH.fan.armW, MECH.fan.armW, 0, 0);
      break;
    }
    case 'SZ': {
      pushQuickHazard(state, code, ei, part, 'slab', event.x, 0, event.width, 0, 0, 0);
      break;
    }
  }
}

function spawnQuickWave(state: DuelSimState, quick: QuickDuelRuntime, event: QuickMechEvent): void {
  // Reserve the full event cost, pruning the oldest filler hazards if a slowed
  // earlier wave still occupies too many of the 7 slots. Never exceed 7 hazards.
  while (state.hazards.length + event.cost > DIFFICULTY.maxHazards && state.hazards.length > 0) {
    let removeAt = 0;
    for (let i = 0; i < state.hazards.length; i++) {
      if (!state.hazards[i].q) {
        removeAt = i;
        break;
      }
    }
    state.hazards.splice(removeAt, 1);
  }
  const wave: QuickWave = {
    eventIndex: event.index,
    event,
    elapsed: 0,
    nextPart: 0,
    parts: event.cost,
  };
  quick.waves.push(wave);
  if (event.code === 'FS' || event.code === 'DS') {
    quickWaveSpawnPart(state, wave, 0);
    wave.nextPart = 1;
  } else {
    for (let p = 0; p < event.cost; p++) quickWaveSpawnPart(state, wave, p);
    wave.nextPart = event.cost;
  }
}

/** Tick power-ups and the mechanic timeline, then spawn/track stage waves. */
function stepQuickStart(state: DuelSimState, quick: QuickDuelRuntime, dt: number): void {
  const power = quick.powerups;
  const p = state.player;
  stepQuickPowerup(power, state.time, dt, p.x, p.y);
  let bombed = false;
  for (let i = 0; i < power.events.length; i++) {
    const ev = power.events[i];
    if (ev && ev.type === 'collect' && ev.kind === 'bomb') bombed = true;
  }
  if (bombed) {
    state.hazards.length = 0;
    quick.waves.length = 0;
    state.stream = null;
  }

  stepQuickMechanics(quick.mech, state.time, dt);
  const mech = quick.mech;
  if (mech.active && mech.event && quick.lastEventIndex !== mech.event.index) {
    quick.lastEventIndex = mech.event.index;
    spawnQuickWave(state, quick, mech.event);
  }

  const sdt = dt * quickPowerHazardFactor(power);
  for (let i = 0; i < quick.waves.length; i++) {
    const w = quick.waves[i];
    w.elapsed += sdt;
    if ((w.event.code === 'FS' || w.event.code === 'DS') && w.nextPart < w.parts) {
      while (w.nextPart < w.parts && w.elapsed >= w.event.spacing * w.nextPart) {
        quickWaveSpawnPart(state, w, w.nextPart);
        w.nextPart += 1;
      }
    }
  }
}

function fanHits(event: QuickMechEvent, elapsed: number, px: number, py: number, hitR: number): boolean {
  const angle = quickMechFanAngle(event, elapsed);
  const hubX = event.x;
  const hubY = MECH.fan.y;
  const reach = MECH.fan.armLen;
  const armHit = MECH.fan.armW / 2 - PLAYER.hazardInset + hitR;
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * TAU) / 3;
    const bx = hubX + Math.cos(a) * reach;
    const by = hubY + Math.sin(a) * reach;
    const dx = bx - hubX;
    const dy = by - hubY;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? clamp(((px - hubX) * dx + (py - hubY) * dy) / len2, 0, 1) : 0;
    const nx = hubX + dx * t;
    const ny = hubY + dy * t;
    if (Math.hypot(px - nx, py - ny) <= armHit) return true;
  }
  return false;
}

/** Move every hazard with the local player's Slow/Freeze and stage geometry. */
function moveQuickHazards(state: DuelSimState, quick: QuickDuelRuntime, dt: number): void {
  const W = DUEL.worldW;
  const H = DUEL.worldH;
  const pad = 8;
  const power = quick.powerups;
  const factor = quickPowerHazardFactor(power);
  const sdt = dt * factor;
  const timeline = quick.mech.timeline;

  // One active Speed Zone at most; capture its lane for all moving hazards.
  let zoneOn = false;
  let zoneX = 0;
  let zoneHalf = 0;
  for (let i = 0; i < state.hazards.length; i++) {
    const oz = state.hazards[i];
    if (!oz.q || oz.q.code !== 'SZ') continue;
    const ev = timeline[oz.q.eventIndex];
    if (ev && oz.q.elapsed < ev.duration) {
      zoneOn = true;
      zoneX = ev.x;
      zoneHalf = ev.width / 2;
      break;
    }
  }

  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const o = state.hazards[i];
    const q = o.q;
    if (!q) {
      const zf = zoneOn && Math.abs(o.x - zoneX) <= zoneHalf ? QUICK_ZONE_FACTOR : 1;
      o.y += o.vy * sdt * zf;
      o.phase += sdt;
      if (o.vx !== 0) {
        o.x += o.vx * sdt;
        if (o.bounce !== false) {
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
      if (o.y - o.h / 2 > H + 70) state.hazards.splice(i, 1);
      continue;
    }

    const event = timeline[q.eventIndex];
    if (!event) {
      state.hazards.splice(i, 1);
      continue;
    }
    q.elapsed += sdt;
    let remove = false;
    const code = event.code;
    if (isQuickWallCode(code)) {
      updateQuickWallSegment(o, event, q.elapsed);
    } else if (code === 'BN') {
      o.y = bouncerY(event, q.elapsed);
    } else if (code === 'SP') {
      updateSplitterChild(o, event, q.elapsed);
    } else if (code === 'HM') {
      if (!q.locked) {
        o.y += event.speed * event.speedScale * sdt;
        const dx = state.player.x - o.x;
        if (Math.abs(dx) > 0.5) {
          const move = Math.min(Math.abs(dx), event.maxLateral * sdt);
          o.x = clamp(o.x + Math.sign(dx) * move, 30, W - 30);
        }
        if (o.y >= event.lockY) {
          o.y = event.lockY;
          q.locked = true;
        }
      } else {
        o.y += event.speed * MECH.homing.lockScale * sdt;
      }
    } else if (code === 'LS') {
      o.x = quickMechLaserX(event, q.elapsed);
      o.y = 500;
      o.w = MECH.laser.width;
      o.h = 1100;
      if (q.elapsed >= event.duration) remove = true;
    } else if (code === 'FN') {
      o.x = event.x;
      o.y = MECH.fan.y;
      o.w = MECH.fan.armW;
      o.h = MECH.fan.armW;
      o.phase = quickMechFanAngle(event, q.elapsed);
      if (q.elapsed >= event.duration) remove = true;
    } else if (code === 'SZ') {
      o.x = event.x;
      o.y = 0;
      o.w = event.width;
      o.h = 0;
      if (q.elapsed >= event.duration) remove = true;
    } else {
      // SG, PR, FS, DS, CO, CC: normal falling blocks.
      const zf = zoneOn && Math.abs(o.x - zoneX) <= zoneHalf ? QUICK_ZONE_FACTOR : 1;
      o.y += o.vy * sdt * zf;
      o.phase += sdt;
      if (o.vx !== 0) {
        o.x += o.vx * sdt;
        if (o.bounce !== false) {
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
    }
    if (remove || o.y - o.h / 2 > H + 70) state.hazards.splice(i, 1);
  }

  // Drop completed waves that no longer own any hazard.
  for (let wi = quick.waves.length - 1; wi >= 0; wi--) {
    const w = quick.waves[wi];
    if (w.nextPart < w.parts) continue;
    let hasHazard = false;
    for (let i = 0; i < state.hazards.length; i++) {
      const q = state.hazards[i].q;
      if (q && q.eventIndex === w.eventIndex) {
        hasHazard = true;
        break;
      }
    }
    if (!hasHazard) quick.waves.splice(wi, 1);
  }
}

/** Resolve touches on this player's field with Ghost, shield smash and grace. */
function resolveQuickCollisions(state: DuelSimState, quick: QuickDuelRuntime): void {
  const power = quick.powerups;
  if (quickPowerGhostActive(power)) return;
  const p = state.player;
  const hitR = PLAYER.hitRadius;
  const inset = PLAYER.hazardInset;
  const timeline = quick.mech.timeline;
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const o = state.hazards[i];
    if (o.w <= 0 || o.h <= 0) continue;
    const q = o.q;
    let hit = false;
    if (q && q.code === 'SZ') continue;
    if (q && q.code === 'FN') {
      const event = timeline[q.eventIndex];
      if (event && q.elapsed < event.duration) hit = fanHits(event, q.elapsed, p.x, p.y, hitR);
    } else {
      hit = circleHitsRect(
        p.x,
        p.y,
        hitR,
        o.x - o.w / 2 + inset,
        o.y - o.h / 2 + inset,
        Math.max(1, o.w - inset * 2),
        Math.max(1, o.h - inset * 2),
      );
    }
    if (!hit) continue;
    if (quickPowerShieldSmash(power)) {
      state.hazards.splice(i, 1);
      continue;
    }
    if (power.graceTime > 0) continue;
    p.alive = false;
    state.mode = 'dead';
    state.deathStep = state.step;
    return;
  }
}

/** Whole centiseconds for a completed fixed step: floor(step * 100 / 60). */
export function duelCentisForStep(step: number): number {
  const safe = Math.max(0, Math.min(DUEL.maxSteps, Math.floor(step)));
  return Math.min(DUEL.maxCentis, Math.floor((safe * 100) / DUEL.stepHz + 1e-9));
}

/** One fixed 60 Hz step. Mutates and returns state. Pure apart from the state. */
export function stepDuel(state: DuelSimState, input: DuelInput): DuelSimState {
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
        ? clamp(input.speedScale, 0.6, 1.4)
        : 1;
    p.x += clamp(input.axis, -1, 1) * PLAYER.padSpeed * speedScale * dt;
  }
  p.x = clamp(p.x, minX, maxX);
  const instantVx = (p.x - prevX) / dt;
  state.playerVx += (instantVx - state.playerVx) * (1 - Math.exp(-14 * dt));
  p.vx = state.playerVx;
  p.tilt = clamp(state.playerVx / 950, -1, 1);
  p.y = DUEL.orbY;

  const quick = state.quick;
  if (quick) stepQuickStart(state, quick, dt);

  // Hazards: spawn schedule depends only on the seed and simulation time.
  // In Quick Match, LS/FN/SZ block random spawns, and the next stage cost is reserved.
  if (!quick || !quickMechBlocksWalls(quick.mech)) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const result = nextHazardGroup(state);
      const reserve = quick && quick.mech.event ? quick.mech.modifiers.cost : 0;
      const room = DIFFICULTY.maxHazards - state.hazards.length - reserve;
      if (result.hazards.length > 0 && result.hazards.length <= room) {
        for (const o of result.hazards) state.hazards.push(o);
        state.spawnTimer = result.interval;
      } else {
        state.spawnTimer = 0.16;
      }
    }
  }

  if (quick) {
    moveQuickHazards(state, quick, dt);
    resolveQuickCollisions(state, quick);
    if (state.mode === 'running' && state.step >= DUEL.maxSteps) {
      state.mode = 'max';
      state.centis = DUEL.maxCentis;
      state.time = DUEL.maxSteps / DUEL.stepHz;
    }
    return state;
  }

  // Move hazards.
  const W = DUEL.worldW;
  const H = DUEL.worldH;
  const pad = 8;
  for (const o of state.hazards) {
    o.y += o.vy * dt;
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
  for (const o of state.hazards) {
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
    p.alive = false;
    state.mode = 'dead';
    state.deathStep = state.step;
    break;
  }
  if (state.mode === 'running' && state.step >= DUEL.maxSteps) {
    state.mode = 'max';
    state.centis = DUEL.maxCentis;
    state.time = DUEL.maxSteps / DUEL.stepHz;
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
  const hazards: Array<Obstacle & { q?: QuickHazardMeta }> = state.hazards.map((o) => ({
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
    ...(o.q ? { q: o.q } : {}),
  }));
  const level = state.quick ? levelFor(state.time) : Math.min(6, Math.floor(state.time / 30) + 1);
  if (!state.quick) {
    return { player, hazards, time: state.time, centis: state.centis, mode: state.mode, level };
  }
  const quick = state.quick;
  const tokens: QuickTokenView[] = [];
  const rivalTokens: QuickTokenView[] = [];
  const schedule = quick.powerups.schedule;
  for (let i = 0; i < schedule.length; i++) {
    const sp = schedule[i];
    if (!sp || !quickPowerActive(sp, state.time)) continue;
    const view: QuickTokenView = {
      index: i,
      kind: sp.kind,
      x: sp.x,
      y: quickPowerY(sp, state.time),
      radius: sp.radius,
      at: sp.at,
    };
    if (quick.powerups.taken[i]) rivalTokens.push(view);
    else tokens.push(view);
  }
  const quickView: QuickDuelView = {
    powerups: quick.powerups,
    mechanics: quick.mech,
    scoreMultiplier: quickPowerScoreMultiplier(quick.powerups),
    hazardFactor: quickPowerHazardFactor(quick.powerups),
    events: quick.powerups.events,
    tokens,
    rivalTokens,
  };
  return {
    player,
    hazards,
    time: state.time,
    centis: state.centis,
    mode: state.mode,
    level,
    quick: quickView,
  };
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
type PatternName = 'basic' | 'wall' | 'stream' | 'advanced';
type WallVariant = 'plain' | 'shrink' | 'double' | 'drift';

const EDGE = 26;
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
  const speed = speedFor(time);
  const W = DUEL.worldW;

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
    return { hazards: stamp(state, [item]), interval: s.interval };
  }

  const table = mixFor(time);
  for (let attempt = 0; attempt < 10; attempt++) {
    const built = buildPattern(state, weightedPick(state, table), speed);
    if (built && built.drafts.length > 0 && isFair(built.drafts, state.hazards, W)) {
      if (built.stream) state.stream = built.stream;
      return { hazards: stamp(state, built.drafts), interval: nextInterval(state, time) };
    }
  }
  for (let attempt = 0; attempt < 28; attempt++) {
    const group = buildSingle(state, time, speed);
    if (isFair(group, state.hazards, W)) {
      return { hazards: stamp(state, group), interval: nextInterval(state, time) };
    }
  }
  return { hazards: [], interval: 0.16 };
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
  const gap = pairGap(state.time);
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
  const gap =
    variant === 'shrink'
      ? Math.max(220, 260 - 10 * (Math.floor(state.time / 25)))
      : variant === 'drift'
        ? clamp(W * 0.4, 220, 320)
        : wallGap(state.time);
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
  const gap = 220;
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
  const gap = 240;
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
  // DUEL A FRIEND uses the shared power-up and stage-mechanic runtime.
  const state = createQuickDuelState(seed);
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
  const state = createQuickDuelState(seed);
  const input: DuelInput = { axis: 0, dragTargetX: null, snap: false };
  let guard = 0;
  while (state.mode === 'running' && guard < DUEL.maxSteps + 10) {
    guard++;
    stepDuel(state, input);
    state.hazards.length = 0;
  }
  return { mode: state.mode, centis: state.centis, time: state.time, steps: state.step };
}
