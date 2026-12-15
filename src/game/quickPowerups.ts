/**
 * Pure QUICK MATCH power-up core: no DOM, no rendering, no timers and no Math.random.
 *
 * - The schedule comes from the same 16-bit match seed that the Quick Match sim uses,
 *   through its own mulberry32 stream. The duel hazard RNG is never touched, so the
 *   hazard timeline is unchanged and both players get the same power-up kinds,
 *   positions and times.
 * - The schedule is fixed: first token at 4 s, then one every 10 s (30 tokens over the
 *   300 s match cap). Each player gets its own state with its own `taken` mask and its
 *   own effect timers. Collecting a token never removes it for the other player.
 * - `stepQuickPowerup` is the hot path: it clears a reused event list, ticks timers and
 *   scans the small precomputed schedule. It allocates nothing unless an event happens.
 *
 * See docs/QUICK_MATCH_POWERUPS.md for the full design.
 */

import { QUICK } from '../../hosting/leaderboard-rules.js';
import { PLAYER, POWER, SHIELD } from './config';
import type { PowerKind, PowerSlot } from './types';

export const QUICK_POWERUP = {
  /** First token spawn time in match seconds. */
  firstAt: 4,
  /** Fixed spacing between token spawns in match seconds. */
  interval: 10,
  /** Duel field size in world units (same 1000 x 1000 field as duelSim). */
  fieldW: 1000,
  fieldH: 1000,
  /** Token y at spawn: above the field, same offset as solo. */
  spawnY: -(POWER.radius + 20),
  /** Side margin used for seeded token x positions (solo uses 44 + radius). */
  edgeMargin: 44,
  /** A token is gone once `y - radius > cullY` (field height + 50). */
  cullY: 1050,
  /** Salt for the power-up stream so the duel hazard RNG sequence is not changed. */
  seedSalt: 0x9e3779b9,
} as const;

/** The seven solo power-up kinds, in the order used by the weights. */
export const QUICK_POWER_KINDS: readonly PowerKind[] = ['slow', 'ghost', 'magnet', 'double', 'freeze', 'aegis', 'bomb'];

/** Timed power slots. Bomb and Aegis are instant and never take a slot. */
export const QUICK_POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double', 'freeze'];

/** Effect duration per kind in seconds (0 for the instant Aegis and Bomb). */
export const QUICK_POWER_DURATION: Readonly<Record<PowerKind, number>> = Object.freeze({
  slow: POWER.slowDuration,
  ghost: POWER.ghostDuration,
  magnet: POWER.magnetDuration,
  double: POWER.doubleDuration,
  freeze: POWER.freezeDuration,
  aegis: 0,
  bomb: 0,
});

/** One scheduled token. The same data is used on both players' fields. */
export interface QuickPowerSpawn {
  /** 0-based schedule index. */
  readonly index: number;
  /** Match time in seconds when the token appears at spawnY. */
  readonly at: number;
  readonly kind: PowerKind;
  /** Token centre x in world units. Depends only on the seed. */
  readonly x: number;
  readonly radius: number;
  readonly fallSpeed: number;
  readonly spawnY: number;
}

export type QuickPowerEvent =
  | {
      type: 'collect';
      index: number;
      kind: PowerKind;
      at: number;
      /** Full duration in seconds; 0 for instant Aegis and Bomb. */
      duration: number;
      source: 'touch' | 'magnet';
    }
  | { type: 'end'; kind: PowerKind; at: number }
  | { type: 'shield-end'; at: number };

/** One player's power-up state for its own field. */
export interface QuickPowerupState {
  /** Normalized 16-bit match seed. */
  seed: number;
  /** Shared, immutable schedule for the match. */
  schedule: readonly QuickPowerSpawn[];
  /** Per-player collection mask: true once this player collected that schedule entry. */
  taken: boolean[];
  /** Number of tokens this player has collected. */
  collected: number;
  /** Active timed effects in seconds (0 = off). */
  powers: Record<PowerSlot, number>;
  /** Seconds left before a protective power (Slow, Ghost, Freeze) may start again. */
  protectLock: number;
  /** Active shield timer in seconds (0 = no shield). */
  shieldTime: number;
  /** Extra shield charges waiting after the active shield ends. */
  shieldCharges: number;
  /** Invulnerability left after a shield smash in seconds. */
  graceTime: number;
  /** Schedule index the active Magnet will pull in (-1 = none). */
  magnetTarget: number;
  /** Events from the last step. Reused array, cleared at the start of each step. */
  events: QuickPowerEvent[];
}

/** Safe 16-bit seed, normalized like duelSim: bad values become 0. */
export function normalizeQuickPowerSeed(seed: unknown): number {
  const n = typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(seed) : 0;
  return n & 0xffff;
}

/** True for the seven valid power-up kinds. */
export function isQuickPowerKind(kind: unknown): kind is PowerKind {
  return (
    kind === 'slow' ||
    kind === 'ghost' ||
    kind === 'magnet' ||
    kind === 'double' ||
    kind === 'freeze' ||
    kind === 'aegis' ||
    kind === 'bomb'
  );
}

const MIN_X = QUICK_POWERUP.edgeMargin + POWER.radius;
const MAX_X = QUICK_POWERUP.fieldW - QUICK_POWERUP.edgeMargin - POWER.radius;
const KIND_TOTAL = QUICK_POWER_KINDS.reduce((sum, kind) => sum + POWER.weights[kind], 0);

/** 32-bit mix of the 16-bit match seed and a power-up salt. */
function powerSeed(seed: number): number {
  let x = (seed & 0xffff) ^ QUICK_POWERUP.seedSalt;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Weighted kind pick from a roll in [0, 1). Order and weights match solo POWER.weights. */
function pickKind(roll: number): PowerKind {
  let acc = 0;
  for (let i = 0; i < QUICK_POWER_KINDS.length; i++) {
    const kind = QUICK_POWER_KINDS[i];
    acc += POWER.weights[kind];
    if (roll * KIND_TOTAL < acc) return kind;
  }
  return QUICK_POWER_KINDS[0];
}

/**
 * Deterministic power-up schedule for a match seed.
 * Precomputed once per match; both players get the exact same list.
 */
export function quickPowerupSchedule(seed: number): QuickPowerSpawn[] {
  const safeSeed = normalizeQuickPowerSeed(seed);
  const maxTime = QUICK.MATCH_MS / 1000;
  const out: QuickPowerSpawn[] = [];
  // Own mulberry32 stream, salted from the match seed. Never reads the duel RNG.
  let rng = powerSeed(safeSeed);
  const nextRandom = (): number => {
    rng = (rng + 0x6d2b79f5) | 0;
    let t = rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = 0; ; index++) {
    const at = QUICK_POWERUP.firstAt + index * QUICK_POWERUP.interval;
    if (at >= maxTime) break;
    const kind = pickKind(nextRandom());
    const x = MIN_X + nextRandom() * (MAX_X - MIN_X);
    out.push({
      index,
      at,
      kind,
      x,
      radius: POWER.radius,
      fallSpeed: POWER.fallSpeed,
      spawnY: QUICK_POWERUP.spawnY,
    });
  }
  return out;
}

/** Token centre y at a given match time. Clamps bad time to 0. */
export function quickPowerY(spawn: QuickPowerSpawn, time: number): number {
  const t = Number.isFinite(time) ? Math.max(0, time) : 0;
  return spawn.spawnY + spawn.fallSpeed * (t - spawn.at);
}

/** True while the token has spawned and has not fallen past the field. */
export function quickPowerActive(spawn: QuickPowerSpawn, time: number): boolean {
  if (!Number.isFinite(time) || time < spawn.at) return false;
  return quickPowerY(spawn, time) - spawn.radius <= QUICK_POWERUP.cullY;
}

/** Create one player's field state from the match seed. */
export function createQuickPowerupState(seed: number): QuickPowerupState {
  const safeSeed = normalizeQuickPowerSeed(seed);
  const schedule = quickPowerupSchedule(safeSeed);
  return {
    seed: safeSeed,
    schedule,
    taken: new Array<boolean>(schedule.length).fill(false),
    collected: 0,
    powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 },
    protectLock: 0,
    shieldTime: 0,
    shieldCharges: 0,
    graceTime: 0,
    magnetTarget: -1,
    events: [],
  };
}

/** True while Ghost is active (no hazard can hit the orb). */
export function quickPowerGhostActive(state: QuickPowerupState): boolean {
  return !!state && state.powers.ghost > 0;
}

/** Hazard movement factor: 0 during Freeze, 0.6 during Slow, 1 otherwise. */
export function quickPowerHazardFactor(state: QuickPowerupState): number {
  if (!state) return 1;
  if (state.powers.freeze > 0) return 0;
  return state.powers.slow > 0 ? POWER.slowFactor : 1;
}

/** Survival score rate multiplier: 2 during Double Points, 1 otherwise. */
export function quickPowerScoreMultiplier(state: QuickPowerupState): number {
  return state && state.powers.double > 0 ? POWER.doubleMultiplier : 1;
}

/**
 * Resolve a hazard hit against the active shield. Returns true when the shield absorbs
 * the hit (the sim should smash the local hazard) and sets the 0.6 s smash grace.
 */
export function quickPowerShieldSmash(state: QuickPowerupState): boolean {
  if (!state || !(state.shieldTime > 0)) return false;
  state.graceTime = Math.max(state.graceTime, PLAYER.smashGrace);
  return true;
}

/** Slow, Ghost and Freeze never overlap; the 2 s lock blocks all three. */
function protectiveBlocked(state: QuickPowerupState, kind: PowerKind): boolean {
  if (kind !== 'slow' && kind !== 'ghost' && kind !== 'freeze') return false;
  if (state.protectLock > 0) return true;
  if (kind !== 'slow' && state.powers.slow > 0) return true;
  if (kind !== 'ghost' && state.powers.ghost > 0) return true;
  if (kind !== 'freeze' && state.powers.freeze > 0) return true;
  return false;
}

/** Arm Magnet on the next token that spawns within the 6 s Magnet window. */
function armMagnet(state: QuickPowerupState, time: number): void {
  state.magnetTarget = -1;
  const limit = time + POWER.magnetDuration;
  for (let i = 0; i < state.schedule.length; i++) {
    const spawn = state.schedule[i];
    if (!spawn || state.taken[i] || !isQuickPowerKind(spawn.kind)) continue;
    if (spawn.at <= time) continue;
    if (spawn.at <= limit) state.magnetTarget = i;
    return;
  }
}

/** Mark a token collected for this player and apply its effect. */
function applyCollect(
  state: QuickPowerupState,
  index: number,
  spawn: QuickPowerSpawn,
  time: number,
  source: 'touch' | 'magnet',
): void {
  const kind = spawn.kind;
  state.taken[index] = true;
  state.collected += 1;
  const duration = QUICK_POWER_DURATION[kind];
  if (kind === 'aegis') {
    // One full shield now and one extra full shield when it ends.
    state.shieldTime = SHIELD.duration;
    state.shieldCharges = POWER.aegisCharges;
  } else if (kind === 'bomb') {
    // Instant: the sim clears its local hazards on the collect event.
  } else {
    // A new token of the same slot replaces the effect and refreshes the timer.
    state.powers[kind] = duration;
    if (kind === 'magnet') armMagnet(state, time);
  }
  state.events.push({ type: 'collect', index, kind, at: time, duration, source });
}

/**
 * Advance one player's field by dt at match time `time` (seconds).
 * Timers tick by dt; token positions and collection use `time`, so the result depends
 * only on the fixed-step sim, never on the display frame rate. Bad inputs are safe.
 */
export function stepQuickPowerup(
  state: QuickPowerupState,
  time: number,
  dt: number,
  orbX: number,
  orbY: number,
): QuickPowerupState {
  if (
    !state ||
    !Array.isArray(state.schedule) ||
    !Array.isArray(state.taken) ||
    !Array.isArray(state.events) ||
    !state.powers
  ) {
    return state;
  }
  const events = state.events;
  events.length = 0;
  const t = Number.isFinite(time) ? Math.max(0, time) : 0;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

  // 1. Tick down existing timers. New timers set below start counting next step.
  if (state.protectLock > 0) {
    state.protectLock -= step;
    if (state.protectLock < 0) state.protectLock = 0;
  }
  if (state.graceTime > 0) {
    state.graceTime -= step;
    if (state.graceTime < 0) state.graceTime = 0;
  }
  if (state.shieldTime > 0) {
    const left = state.shieldTime - step;
    if (left > 0) {
      state.shieldTime = left;
    } else if (state.shieldCharges > 0) {
      // The extra Aegis charge starts a fresh full shield.
      state.shieldCharges -= 1;
      state.shieldTime = SHIELD.duration;
      state.graceTime = Math.max(state.graceTime, PLAYER.smashGrace);
    } else {
      state.shieldTime = 0;
      events.push({ type: 'shield-end', at: t });
    }
  }
  for (let i = 0; i < QUICK_POWER_SLOTS.length; i++) {
    const kind = QUICK_POWER_SLOTS[i];
    const active = state.powers[kind];
    if (!(active > 0)) {
      state.powers[kind] = 0;
      continue;
    }
    const left = active - step;
    if (left > 0) {
      state.powers[kind] = left;
      continue;
    }
    state.powers[kind] = 0;
    if (kind === 'slow' || kind === 'ghost' || kind === 'freeze') state.protectLock = POWER.lockSeconds;
    if (kind === 'magnet') state.magnetTarget = -1;
    events.push({ type: 'end', kind, at: t });
  }

  const schedule = state.schedule;

  // 2. Magnet pull: the next token that spawns during the Magnet window is collected.
  if (state.magnetTarget >= 0) {
    if (!(state.powers.magnet > 0)) {
      state.magnetTarget = -1;
    } else {
      const target = state.magnetTarget;
      const targetSpawn = target < schedule.length ? schedule[target] : undefined;
      if (!targetSpawn || state.taken[target] || !isQuickPowerKind(targetSpawn.kind)) {
        state.magnetTarget = -1;
      } else if (t >= targetSpawn.at) {
        if (protectiveBlocked(state, targetSpawn.kind)) {
          state.magnetTarget = -1;
        } else {
          applyCollect(state, target, targetSpawn, t, 'magnet');
        }
      }
    }
  }

  // 3. Touch collection. A protected token stays on the field.
  if (Number.isFinite(orbX) && Number.isFinite(orbY)) {
    const reach2 = POWER.reach * POWER.reach;
    for (let i = 0; i < schedule.length; i++) {
      if (state.taken[i]) continue;
      const spawn = schedule[i];
      if (!spawn || !isQuickPowerKind(spawn.kind)) continue;
      if (t < spawn.at) continue;
      const y = spawn.spawnY + spawn.fallSpeed * (t - spawn.at);
      if (y - spawn.radius > QUICK_POWERUP.cullY) continue;
      const dx = spawn.x - orbX;
      const dy = y - orbY;
      if (dx * dx + dy * dy > reach2) continue;
      if (protectiveBlocked(state, spawn.kind)) continue;
      applyCollect(state, i, spawn, t, 'touch');
    }
  }

  return state;
}
