/**
 * REVIVE: one paid continue per run.
 *
 * The flow is pure and clock-driven so the charge, countdown, cancel and page-hide
 * refund rules can be tested without a browser. The game supplies the real save
 * charge/refund callbacks and the UI.
 */

export const REVIVE_COST = 250;
export const REVIVE_DURATION_MS = 3000;
export const REVIVE_TICK_MS = 1000;

export type ReviveMode = 'infinite' | 'campaign' | 'duel' | 'quick';
export type RevivePhase = 'idle' | 'offered' | 'countdown' | 'resumed' | 'ended';

export interface ReviveOfferInput {
  mode: ReviveMode;
  balance: number;
  used: boolean;
  score: number;
  gauntlet: boolean;
}

/** One offer only when the balance can pay, the run has not used it, and it is not 1v1. */
export function canOfferRevive(input: ReviveOfferInput): boolean {
  if (input.used || input.balance < REVIVE_COST) return false;
  if (input.mode === 'infinite') return true;
  if (input.mode === 'campaign') return !input.gauntlet || input.score > 0;
  return false;
}

export interface ReviveUpdate {
  secondsLeft: number;
  /** 1 at the start, 0 at the end. */
  progress: number;
  /** True when the visible whole-second number changed. */
  tick: boolean;
  success: boolean;
}

export class ReviveFlow {
  private phase: RevivePhase = 'idle';
  private used = false;
  private charged = false;
  private startedAt = 0;
  private lastSeconds = 0;

  get currentPhase(): RevivePhase {
    return this.phase;
  }

  get usedThisRun(): boolean {
    return this.used;
  }

  get isCountingDown(): boolean {
    return this.phase === 'countdown';
  }

  /** Show the offer only when eligible. A false offer clears any old state. */
  offer(eligible: boolean): boolean {
    if (!eligible || this.used) {
      this.phase = 'idle';
      return false;
    }
    this.phase = 'offered';
    return true;
  }

  /**
   * Charge once and start the 3 s countdown. The callback must return true only
   * when the save actually paid. A failed charge ends the offer without a charge.
   */
  begin(now: number, charge: () => boolean): boolean {
    if (this.phase !== 'offered' || this.used) return false;
    let paid = false;
    try {
      paid = charge();
    } catch {
      paid = false;
    }
    if (!paid) {
      this.phase = 'ended';
      return false;
    }
    this.used = true;
    this.charged = true;
    this.phase = 'countdown';
    this.startedAt = now;
    this.lastSeconds = REVIVE_DURATION_MS / REVIVE_TICK_MS;
    return true;
  }

  /** Advance the countdown. The caller draws the number/bar and plays the tick cue. */
  update(now: number): ReviveUpdate {
    if (this.phase !== 'countdown') {
      return { secondsLeft: 0, progress: 0, tick: false, success: false };
    }
    const elapsed = Math.max(0, now - this.startedAt);
    const remaining = Math.max(0, REVIVE_DURATION_MS - elapsed);
    if (remaining <= 0) {
      this.phase = 'resumed';
      this.charged = false;
      return { secondsLeft: 0, progress: 0, tick: false, success: true };
    }
    const secondsLeft = Math.max(1, Math.ceil(remaining / REVIVE_TICK_MS));
    const tick = secondsLeft !== this.lastSeconds;
    this.lastSeconds = secondsLeft;
    return {
      secondsLeft,
      progress: remaining / REVIVE_DURATION_MS,
      tick,
      success: false,
    };
  }

  /** Cancel before the countdown ends: refund once and end the run. */
  cancel(refund: () => void): boolean {
    if (this.phase !== 'countdown' || !this.charged) return false;
    refund();
    this.charged = false;
    this.phase = 'ended';
    return true;
  }

  /** Page hide / app background: same refund path as cancel. */
  hide(refund: () => void): boolean {
    return this.cancel(refund);
  }

  /** New run: clear the one-per-run flag and any old offer. */
  reset(): void {
    this.phase = 'idle';
    this.used = false;
    this.charged = false;
    this.startedAt = 0;
    this.lastSeconds = 0;
  }
}
