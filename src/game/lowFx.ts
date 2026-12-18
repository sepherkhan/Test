/**
 * PASS K item 6: Low-end performance mode.
 *
 * One plain setting key only:
 *   nd.set.lowFx  "true" | "false"  (missing, blocked or unknown = false)
 *
 * The mode changes visual effects only: particle cap, no glow, trail off
 * (cap 8 is also allowed), ambient dots cap 12 static, static theme backdrop,
 * and a 40-draw-call frame budget. It never writes the version 3 save object
 * and never touches simulation, collision, scoring, RNG or timers.
 */

import { STORAGE_KEYS } from './config';

export const LOW_FX_KEY = STORAGE_KEYS.lowFx;
export const LOW_FX_DEFAULT = false;

export const LOW_FX_LIMITS = Object.freeze({
  /** Maximum live particles while lowFx is on; a lower current limit stays. */
  particles: 60,
  /** Maximum combo trail nodes; lowFx turns the trail off, so 0 is used. */
  trail: 8,
  /** Maximum static background ambient dots. */
  ambient: 12,
  /** Hard maximum Canvas 2D draw calls in one lowFx frame. */
  drawCalls: 40,
});

export function parseLowFx(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return false;
  const raw = value.trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'on';
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

/** Read nd.set.lowFx. A missing key uses the fallback; unknown values are false. */
export function readStoredLowFx(fallback = LOW_FX_DEFAULT, storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return Boolean(fallback);
  try {
    const raw = storage.getItem(LOW_FX_KEY);
    if (raw === null) return Boolean(fallback);
    return parseLowFx(raw);
  } catch {
    return Boolean(fallback);
  }
}

/** Write only nd.set.lowFx. Returns false when storage refuses the write. */
export function writeStoredLowFx(value: boolean, storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LOW_FX_KEY, String(Boolean(value)));
    return true;
  } catch {
    return false;
  }
}

/** LowFx caps a base particle limit at 60; a lower current limit stays lower. */
export function lowFxParticleLimit(baseLimit: number, lowFx: boolean): number {
  const base = Math.max(1, Math.round(Number.isFinite(baseLimit) ? baseLimit : 1));
  return lowFx ? Math.min(base, LOW_FX_LIMITS.particles) : base;
}

/** LowFx caps the combo trail at 8 nodes (the renderer turns it off). */
export function lowFxTrailLimit(count: number, lowFx: boolean): number {
  const base = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return lowFx ? Math.min(base, LOW_FX_LIMITS.trail) : base;
}

/** LowFx caps static ambient dots at 12; a lower current count stays lower. */
export function lowFxAmbientLimit(count: number, lowFx: boolean): number {
  const base = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return lowFx ? Math.min(base, LOW_FX_LIMITS.ambient) : base;
}
