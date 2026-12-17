/**
 * PASS E Infinite patterns, 30 s step-up and the Pass D modifier cycle.
 *
 * Pure helpers shared by the live solo spawner and the seeded duel simulator so
 * both use the same step, allowed pattern pool, gap clamp and speed order.
 * No DOM, no timers and no RNG in this module: step and modifier order are fixed.
 */

import { DIFFICULTY } from './config';

export const INFINITE_GAP_FLOOR = 128;
export const INFINITE_GAP_CAP = 260;
export const INFINITE_SPEED_CAP = 1400;
/** Speed never drops below the live Infinite start speed. */
export const INFINITE_SPEED_FLOOR = DIFFICULTY.speedStart;
export const INFINITE_STEP_MS = 30_000;
export const INFINITE_MAX_STEP = 5;
export const INFINITE_RUN_CAP_MS = 180_000;
export const INFINITE_PATTERN_TAIL_MS = 600;
export const INFINITE_PATTERNS_START_MS = 0;

/** Step S = floor(runTimeMs / 30000), clamped to 0..5. */
export const INFINITE_STEP_FACTORS: readonly number[] = Object.freeze([1.0, 1.04, 1.08, 1.12, 1.16, 1.2]);

export type InfinitePatternId = 'slowTide' | 'softStep' | 'drift' | 'twinGap' | 'softEcho';

export const INFINITE_PATTERN_IDS: readonly InfinitePatternId[] = Object.freeze([
  'slowTide',
  'softStep',
  'drift',
  'twinGap',
  'softEcho',
]);

export interface InfinitePatternDef {
  readonly id: InfinitePatternId;
  readonly key: string;
  readonly firstAtMs: number;
  /** Pattern gap before modifiers (always >= 128 px). */
  readonly gap: number;
  /** Pattern speed multiplier applied before the SLOW FIELD modifier. */
  readonly speedMul: number;
  readonly walls: number;
  readonly spacingMs: number;
  readonly tailMs: number;
  /** Gap centres as fractions of W for each wall part (single-gap patterns). */
  readonly centers: readonly number[];
  /** TWIN GAP has two gaps in one wall. */
  readonly twinCenters?: readonly number[];
  /** TWIN GAP cycle before the next hazard. */
  readonly cycleMs?: number;
  /** DRIFT path: 0.30W -> 0.50W over 1800 ms, then 0.50W -> 0.70W. */
  readonly driftMs?: number;
  readonly driftPath?: readonly number[];
  readonly maxLateralSpeed?: number;
}

export const INFINITE_PATTERNS: Readonly<Record<InfinitePatternId, InfinitePatternDef>> = Object.freeze({
  slowTide: Object.freeze({
    id: 'slowTide',
    key: 'pat.slowTide',
    firstAtMs: 0,
    gap: 200,
    speedMul: 0.7,
    walls: 3,
    spacingMs: 2000,
    tailMs: INFINITE_PATTERN_TAIL_MS,
    centers: Object.freeze([0.3, 0.5, 0.7]),
  }),
  softStep: Object.freeze({
    id: 'softStep',
    key: 'pat.softStep',
    firstAtMs: 0,
    gap: 220,
    speedMul: 0.9,
    walls: 4,
    spacingMs: 1500,
    tailMs: INFINITE_PATTERN_TAIL_MS,
    centers: Object.freeze([0.27, 0.5, 0.73, 0.5]),
  }),
  drift: Object.freeze({
    id: 'drift',
    key: 'pat.drift',
    firstAtMs: 30_000,
    gap: 160,
    speedMul: 0.8,
    walls: 2,
    spacingMs: 2400,
    tailMs: INFINITE_PATTERN_TAIL_MS,
    centers: Object.freeze([0.3, 0.3]),
    driftMs: 1800,
    driftPath: Object.freeze([0.3, 0.5, 0.7]),
    maxLateralSpeed: 180,
  }),
  twinGap: Object.freeze({
    id: 'twinGap',
    key: 'pat.twinGap',
    firstAtMs: 60_000,
    gap: 144,
    speedMul: 1.0,
    walls: 1,
    spacingMs: 3000,
    cycleMs: 3000,
    tailMs: INFINITE_PATTERN_TAIL_MS,
    centers: Object.freeze([]),
    twinCenters: Object.freeze([0.25, 0.75]),
  }),
  softEcho: Object.freeze({
    id: 'softEcho',
    key: 'pat.softEcho',
    firstAtMs: 90_000,
    gap: 180,
    speedMul: 0.7,
    walls: 3,
    spacingMs: 1200,
    tailMs: INFINITE_PATTERN_TAIL_MS,
    centers: Object.freeze([0.4, 0.4, 0.6]),
  }),
});

export type InfiniteModifierId = 'wideGaps' | 'starShower' | 'slowField' | 'narrowField' | 'twinStars';

export interface InfiniteModifierDef {
  readonly id: InfiniteModifierId;
  readonly index: number;
  readonly gapDelta: number;
  readonly speedMul: number;
  readonly stars: 'normal' | 'shower' | 'twin';
}

/** Pass D modifier cycle: WIDE GAPS, STAR SHOWER, SLOW FIELD, NARROW FIELD, TWIN STARS, repeat. */
export const INFINITE_MODIFIERS: readonly InfiniteModifierDef[] = Object.freeze([
  Object.freeze({ id: 'wideGaps', index: 0, gapDelta: 40, speedMul: 1, stars: 'normal' }),
  Object.freeze({ id: 'starShower', index: 1, gapDelta: 0, speedMul: 1, stars: 'shower' }),
  Object.freeze({ id: 'slowField', index: 2, gapDelta: 0, speedMul: 0.8, stars: 'normal' }),
  Object.freeze({ id: 'narrowField', index: 3, gapDelta: -24, speedMul: 1, stars: 'normal' }),
  Object.freeze({ id: 'twinStars', index: 4, gapDelta: 0, speedMul: 1, stars: 'twin' }),
]);

export function stepForTimeMs(runTimeMs: number): number {
  const ms = Number.isFinite(runTimeMs) ? Math.max(0, runTimeMs) : 0;
  return Math.max(0, Math.min(INFINITE_MAX_STEP, Math.floor(ms / INFINITE_STEP_MS + 1e-9)));
}

export function stepForTime(timeSeconds: number): number {
  const t = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  return stepForTimeMs(t * 1000);
}

export function stepFactorForStep(step: number): number {
  const s = Math.max(0, Math.min(INFINITE_MAX_STEP, Math.floor(Number.isFinite(step) ? step : 0)));
  return INFINITE_STEP_FACTORS[s];
}

export function stepFactorForTimeMs(runTimeMs: number): number {
  return stepFactorForStep(stepForTimeMs(runTimeMs));
}

export function stepFactorForTime(timeSeconds: number): number {
  return stepFactorForStep(stepForTime(timeSeconds));
}

export function stepInfoForTimeMs(runTimeMs: number): {
  step: number;
  factor: number;
  allowed: readonly InfinitePatternId[];
} {
  const step = stepForTimeMs(runTimeMs);
  return { step, factor: stepFactorForStep(step), allowed: allowedPatternsForStep(step) };
}

export function stepInfoForTime(timeSeconds: number): {
  step: number;
  factor: number;
  allowed: readonly InfinitePatternId[];
} {
  return stepInfoForTimeMs(timeSeconds * 1000);
}

/** Allowed new-pattern set at step S (0..5). Old patterns stay in the live mix. */
export function allowedPatternsForStep(step: number): InfinitePatternId[] {
  const s = Math.max(0, Math.min(INFINITE_MAX_STEP, Math.floor(Number.isFinite(step) ? step : 0)));
  const list: InfinitePatternId[] = ['slowTide', 'softStep'];
  if (s >= 1) list.push('drift');
  if (s >= 2) list.push('twinGap');
  if (s >= 3) list.push('softEcho');
  return list;
}

export function allowedPatternsAtMs(runTimeMs: number): InfinitePatternId[] {
  return allowedPatternsForStep(stepForTimeMs(runTimeMs));
}

export function allowedPatternsAtTime(timeSeconds: number): InfinitePatternId[] {
  return allowedPatternsForStep(stepForTime(timeSeconds));
}

/** True when a new pattern is unlocked for this run time. */
export function patternAllowedAtTime(id: InfinitePatternId, timeSeconds: number): boolean {
  return allowedPatternsAtTime(timeSeconds).includes(id);
}

export function modifierIndexForTimeMs(runTimeMs: number): number {
  const ms = Number.isFinite(runTimeMs) ? Math.max(0, runTimeMs) : 0;
  const block = Math.floor(ms / INFINITE_STEP_MS + 1e-9);
  const idx = block % INFINITE_MODIFIERS.length;
  return idx < 0 ? idx + INFINITE_MODIFIERS.length : idx;
}

export function modifierIndexForTime(timeSeconds: number): number {
  return modifierIndexForTimeMs((Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0) * 1000);
}

export function modifierForIndex(index: number): InfiniteModifierDef {
  const n = INFINITE_MODIFIERS.length;
  const safe = Number.isFinite(index) ? Math.floor(index) : 0;
  const i = ((safe % n) + n) % n;
  return INFINITE_MODIFIERS[i];
}

export function modifierForTimeMs(runTimeMs: number): InfiniteModifierDef {
  return modifierForIndex(modifierIndexForTimeMs(runTimeMs));
}

export function modifierForTime(timeSeconds: number): InfiniteModifierDef {
  return modifierForIndex(modifierIndexForTime(timeSeconds));
}

function modifierOf(value: InfiniteModifierDef | InfiniteModifierId | number | null | undefined): InfiniteModifierDef | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return modifierForIndex(value);
  if (typeof value === 'string') {
    const found = INFINITE_MODIFIERS.find((m) => m.id === value);
    return found ?? null;
  }
  return value;
}

/** Clamp any gap to the global 128..260 px range. */
export function clampInfiniteGap(gap: number): number {
  const value = Number.isFinite(gap) ? gap : INFINITE_GAP_FLOOR;
  return Math.max(INFINITE_GAP_FLOOR, Math.min(INFINITE_GAP_CAP, value));
}

/**
 * Apply a gap modifier: base gap (clamped 128..260) + delta, then clamp again.
 * WIDE GAPS +40 cap 260; NARROW FIELD -24 floor 128.
 */
export function gapAfterModifier(
  baseGap: number,
  modifier?: InfiniteModifierDef | InfiniteModifierId | number | null,
): number {
  const mod = modifierOf(modifier);
  const base = clampInfiniteGap(baseGap);
  const delta = mod ? mod.gapDelta : 0;
  return clampInfiniteGap(base + delta);
}

/** Base gap for a new Infinite pattern before modifiers. */
export function patternBaseGap(id: InfinitePatternId): number {
  return INFINITE_PATTERNS[id]?.gap ?? INFINITE_GAP_FLOOR;
}

/** Gap for a new Infinite pattern at this run time (with the live modifier). */
export function patternGapAtTime(id: InfinitePatternId, timeSeconds: number): number {
  return gapAfterModifier(patternBaseGap(id), modifierForTime(timeSeconds));
}

/**
 * Speed order: base ramp × step factor × pattern speed × modifier speed, then
 * clamp to the live start speed and 1,400 px/s.
 */
export function applyInfiniteSpeed(
  baseRampSpeed: number,
  timeSeconds: number,
  patternSpeedMul = 1,
  modifier?: InfiniteModifierDef | InfiniteModifierId | number | null,
): number {
  const base = Number.isFinite(baseRampSpeed) ? Math.max(0, baseRampSpeed) : 0;
  const stepFactor = stepFactorForTime(timeSeconds);
  const patternMul = Number.isFinite(patternSpeedMul) && patternSpeedMul > 0 ? patternSpeedMul : 1;
  const mod = modifierOf(modifier) ?? modifierForTime(timeSeconds);
  const modified = base * stepFactor * patternMul * (mod ? mod.speedMul : 1);
  return Math.max(INFINITE_SPEED_FLOOR, Math.min(INFINITE_SPEED_CAP, modified));
}

export function patternSpeedMul(id: InfinitePatternId): number {
  return INFINITE_PATTERNS[id]?.speedMul ?? 1;
}

/** DRIFT lateral speed: 0.20W / 1800 ms, capped at 180 px/s. */
export function driftLateralSpeed(width: number): number {
  const W = Number.isFinite(width) ? Math.max(0, width) : 0;
  const raw = (0.2 * W) / 1.8;
  return Math.min(INFINITE_PATTERNS.drift.maxLateralSpeed ?? 180, raw);
}

export function patternPartIntervalMs(id: InfinitePatternId, partIndex: number): number {
  const def = INFINITE_PATTERNS[id];
  if (!def) return INFINITE_PATTERN_TAIL_MS;
  if (partIndex + 1 < def.walls) return def.spacingMs;
  return id === 'twinGap' ? def.cycleMs ?? def.spacingMs : def.tailMs;
}

export interface PatternSegment {
  /** Centre x in world units. */
  x: number;
  w: number;
}

export interface PatternPartGeometry {
  readonly id: InfinitePatternId;
  readonly partIndex: number;
  readonly gap: number;
  readonly gaps: readonly { readonly center: number; readonly gap: number }[];
  readonly segments: readonly PatternSegment[];
  readonly h: number;
  readonly y: number;
  readonly vx: number;
  readonly bounce: boolean;
}

export const PATTERN_WALL_H = 44;
export const PATTERN_SPAWN_Y = -PATTERN_WALL_H / 2 - 24;

/**
 * Exact wall geometry for one part of a new pattern at run time `time`.
 * Every gap is clear space; bars cover the rest of W. Segments inside one wall
 * are linked and never move forward differently.
 */
export function buildPatternGeometry(
  id: InfinitePatternId,
  partIndex: number,
  width: number,
  timeSeconds: number,
  gapOverride?: number,
): PatternPartGeometry {
  const def = INFINITE_PATTERNS[id] ?? INFINITE_PATTERNS.slowTide;
  const W = Math.max(1, Number.isFinite(width) ? width : 750);
  const part = Math.max(0, Math.min(def.walls - 1, Math.floor(Number.isFinite(partIndex) ? partIndex : 0)));
  const gap =
    typeof gapOverride === 'number' && Number.isFinite(gapOverride)
      ? clampInfiniteGap(gapOverride)
      : patternGapAtTime(def.id, timeSeconds);
  const h = PATTERN_WALL_H;
  const y = PATTERN_SPAWN_Y;

  if (def.id === 'twinGap') {
    const centers = def.twinCenters ?? [0.25, 0.75];
    const c1 = W * centers[0];
    const c2 = W * centers[1];
    const spans: Array<[number, number]> = [
      [0, c1 - gap / 2],
      [c1 + gap / 2, c2 - gap / 2],
      [c2 + gap / 2, W],
    ];
    const segments: PatternSegment[] = [];
    for (const [from, to] of spans) {
      const w = to - from;
      if (w > 1e-6) segments.push({ x: from + w / 2, w });
    }
    // Keep at least one segment; if the field is too narrow the gaps cannot fit.
    if (segments.length === 0) segments.push({ x: W / 2, w: W });
    return {
      id: def.id,
      partIndex: 0,
      gap,
      gaps: [
        { center: c1, gap: clampInfiniteGap(Math.min(gap, 2 * Math.max(0, c1), 2 * Math.max(0, W - c1))) },
        { center: c2, gap: clampInfiniteGap(Math.min(gap, 2 * Math.max(0, c2), 2 * Math.max(0, W - c2))) },
      ],
      segments,
      h,
      y,
      vx: 0,
      bounce: false,
    };
  }

  const fraction = def.centers[part] ?? 0.5;
  const gc = W * fraction;
  const left = gc - gap / 2;
  const right = gc + gap / 2;
  const segments: PatternSegment[] = [];
  if (left > 1e-6) segments.push({ x: left / 2, w: left });
  if (right < W - 1e-6) segments.push({ x: (right + W) / 2, w: W - right });
  if (segments.length === 0) segments.push({ x: W / 2, w: W });
  const isDrift = def.id === 'drift';
  const vx = isDrift ? driftLateralSpeed(W) : 0;
  return {
    id: def.id,
    partIndex: part,
    gap,
    gaps: [{ center: gc, gap }],
    segments,
    h,
    y,
    vx,
    bounce: !isDrift,
  };
}

/** Equal-weight pick inside the allowed set; the caller supplies the live random roll. */
export function pickAllowedPattern(timeSeconds: number, roll: number): InfinitePatternId {
  const allowed = allowedPatternsAtTime(timeSeconds);
  const r = Number.isFinite(roll) ? Math.min(0.999999999999, Math.max(0, roll)) : 0;
  return allowed[Math.min(allowed.length - 1, Math.floor(r * allowed.length))];
}

/** Pick inside an explicit allowed set using the live random roll. */
export function pickPatternFromAllowed(
  allowed: readonly InfinitePatternId[],
  roll: number,
): InfinitePatternId {
  const list = allowed.length > 0 ? allowed : INFINITE_PATTERN_IDS;
  const r = Number.isFinite(roll) ? Math.min(0.999999999999, Math.max(0, roll)) : 0;
  return list[Math.min(list.length - 1, Math.floor(r * list.length))];
}
