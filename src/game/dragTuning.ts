/**
 * PASS K item 7: CUSTOM DRAG TUNING (Drag sensitivity).
 *
 * Input mapping only: one plain key, no save shape or version change.
 *   nd.set.dragScale  "0.8" | "1" | "1.25"   (missing or unknown = 1.0 Normal)
 *
 * The value scales the drag delta, not the touch start point. It never changes
 * hitboxes, player speed, hazard speeds, timers, score, RNG or Calm/Reduce flags.
 */

import { STORAGE_KEYS } from './config';

export const DRAG_SCALE_KEY = STORAGE_KEYS.dragScale;
export const DRAG_SCALE_SLOW = 0.8 as const;
export const DRAG_SCALE_NORMAL = 1 as const;
export const DRAG_SCALE_FAST = 1.25 as const;

export type DragScale = typeof DRAG_SCALE_SLOW | typeof DRAG_SCALE_NORMAL | typeof DRAG_SCALE_FAST;
export type DragScaleOptionId = 'slow' | 'normal' | 'fast';

export interface DragScaleOption {
  readonly id: DragScaleOptionId;
  readonly scale: DragScale;
}

export const DRAG_SCALE_OPTIONS: readonly DragScaleOption[] = Object.freeze([
  Object.freeze({ id: 'slow', scale: DRAG_SCALE_SLOW }),
  Object.freeze({ id: 'normal', scale: DRAG_SCALE_NORMAL }),
  Object.freeze({ id: 'fast', scale: DRAG_SCALE_FAST }),
]);

export const DEFAULT_DRAG_SCALE: DragScale = DRAG_SCALE_NORMAL;

/** Exact option match, or null for anything else. Accepts numeric strings like "1.0". */
export function parseDragScale(value: unknown): DragScale | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
  else return null;
  if (!Number.isFinite(n)) return null;
  if (Math.abs(n - DRAG_SCALE_SLOW) < 1e-9) return DRAG_SCALE_SLOW;
  if (Math.abs(n - DRAG_SCALE_NORMAL) < 1e-9) return DRAG_SCALE_NORMAL;
  if (Math.abs(n - DRAG_SCALE_FAST) < 1e-9) return DRAG_SCALE_FAST;
  return null;
}

/** Missing or unknown values fall back to Normal (1.0), without writing storage. */
export function normalizeDragScale(value: unknown): DragScale {
  return parseDragScale(value) ?? DEFAULT_DRAG_SCALE;
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

/** Read nd.set.dragScale. Missing, blocked or unknown values read as 1.0. */
export function readDragScale(storage: Storage | null = storageOrNull()): DragScale {
  if (!storage) return DEFAULT_DRAG_SCALE;
  try {
    return normalizeDragScale(storage.getItem(DRAG_SCALE_KEY));
  } catch {
    return DEFAULT_DRAG_SCALE;
  }
}

/** Write nd.set.dragScale. Only the three valid values are written; errors return false. */
export function writeDragScale(value: unknown, storage: Storage | null = storageOrNull()): boolean {
  const scale = parseDragScale(value);
  if (scale === null || !storage) return false;
  try {
    storage.setItem(DRAG_SCALE_KEY, String(scale));
    return true;
  } catch {
    return false;
  }
}
