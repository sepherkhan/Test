/**
 * Short same-action guard for risky buttons (crate open, revive, shop buy).
 * A second tap inside the guard window is ignored so one action cannot fire twice.
 */

export const RISKY_TAP_GUARD_MS = 45;
/** Real double taps about 45 ms apart can land a few ms later from event/timer jitter. */
export const TAP_GUARD_TOLERANCE_MS = 15;
/** Default guard window: the 45 ms target plus timing tolerance. */
export const DEFAULT_TAP_GUARD_MS = RISKY_TAP_GUARD_MS + TAP_GUARD_TOLERANCE_MS;

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class TapGuard {
  private lastAt = -Infinity;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(windowMs: number = DEFAULT_TAP_GUARD_MS, now: () => number = defaultNow) {
    this.windowMs = windowMs;
    this.now = now;
  }

  /** True when this tap may run the action; false inside the guard window. */
  allow(): boolean {
    const t = this.now();
    if (Number.isFinite(t) && t - this.lastAt <= this.windowMs) return false;
    this.lastAt = t;
    return true;
  }

  reset(): void {
    this.lastAt = -Infinity;
  }
}
