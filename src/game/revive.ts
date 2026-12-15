/**
 * Revive rules for a solo run: once per run, 250 SPARKS, with a 3 second
 * countdown before the same run continues. Pure and deterministic so the
 * spend guard is easy to test without a DOM.
 */

export const REVIVE = Object.freeze({
  cost: 250,
  countdownMs: 3000,
  countdownSeconds: 3,
  maxPerRun: 1,
} as const);

export type ReviveBlockReason =
  | 'already-used'
  | 'countdown'
  | 'not-enough-sparks'
  | 'spend-failed';

export interface ReviveRunState {
  /** Successful revive purchases used in this run. */
  readonly used: number;
  /** Remaining ms of the countdown before play continues. 0 = not counting down. */
  readonly countdownMs: number;
}

export interface ReviveStatus {
  readonly enabled: boolean;
  readonly label: string;
  readonly reason: string;
  readonly reasonCode: ReviveBlockReason | null;
  readonly cost: number;
  readonly balance: number;
  readonly used: number;
  readonly countdownMs: number;
  readonly countdownSeconds: number;
}

export interface ReviveRequestResult {
  readonly ok: boolean;
  readonly state: ReviveRunState;
  readonly reasonCode: ReviveBlockReason | null;
  readonly reason: string;
}

export function createReviveRun(): ReviveRunState {
  return { used: 0, countdownMs: 0 };
}

function safeBalance(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function safeMs(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** Full button/status model for the current balance and run state. */
export function reviveStatus(state: ReviveRunState, balanceRaw: number): ReviveStatus {
  const balance = safeBalance(balanceRaw);
  const used = Math.max(0, Math.floor(state.used));
  const countdownMs = safeMs(state.countdownMs);
  const countdownSeconds = countdownMs > 0 ? Math.ceil(countdownMs / 1000) : 0;
  const base = {
    cost: REVIVE.cost,
    balance,
    used,
    countdownMs,
    countdownSeconds,
  };

  if (used >= REVIVE.maxPerRun) {
    if (countdownMs > 0) {
      return {
        ...base,
        enabled: false,
        label: `REVIVING · ${countdownSeconds}`,
        reason: 'Reviving…',
        reasonCode: 'countdown',
      };
    }
    return {
      ...base,
      enabled: false,
      label: 'REVIVE · USED',
      reason: 'Revive already used this run',
      reasonCode: 'already-used',
    };
  }

  if (balance < REVIVE.cost) {
    return {
      ...base,
      enabled: false,
      label: `REVIVE · ${REVIVE.cost} SPARKS`,
      reason: `Need ${REVIVE.cost} SPARKS — you have ${balance}`,
      reasonCode: 'not-enough-sparks',
    };
  }

  return {
    ...base,
    enabled: true,
    label: `REVIVE · ${REVIVE.cost} SPARKS`,
    reason: '',
    reasonCode: null,
  };
}

/**
 * One revive attempt. `spend` must be the atomic save operation
 * (SaveStore.spendSparks). It is called once only when the button is enabled.
 */
export function requestRevive(
  state: ReviveRunState,
  balanceRaw: number,
  spend: (cost: number) => boolean,
): ReviveRequestResult {
  const status = reviveStatus(state, balanceRaw);
  if (!status.enabled) {
    return {
      ok: false,
      state,
      reasonCode: status.reasonCode,
      reason: status.reason,
    };
  }

  let paid = false;
  try {
    paid = spend(REVIVE.cost) === true;
  } catch {
    paid = false;
  }
  if (!paid) {
    return {
      ok: false,
      state,
      reasonCode: 'spend-failed',
      reason: `Could not spend ${REVIVE.cost} SPARKS`,
    };
  }

  return {
    ok: true,
    state: {
      used: Math.max(0, Math.floor(state.used)) + 1,
      countdownMs: REVIVE.countdownMs,
    },
    reasonCode: null,
    reason: '',
  };
}

/** Advance the resume countdown. Zero/negative/NaN deltas leave the state unchanged. */
export function tickRevive(state: ReviveRunState, dtMs: number): ReviveRunState {
  if (!(state.countdownMs > 0) || !Number.isFinite(dtMs) || !(dtMs > 0)) return state;
  const countdownMs = Math.max(0, state.countdownMs - dtMs);
  return countdownMs === state.countdownMs ? state : { ...state, countdownMs };
}

/**
 * Holds one run's revive state. The internal state is updated on every request,
 * so a second tap is refused before the spend callback can run again.
 */
export class ReviveGate {
  private run: ReviveRunState = createReviveRun();

  get state(): ReviveRunState {
    return this.run;
  }

  reset(): void {
    this.run = createReviveRun();
  }

  status(balance: number): ReviveStatus {
    return reviveStatus(this.run, balance);
  }

  request(balance: number, spend: (cost: number) => boolean): ReviveRequestResult {
    const result = requestRevive(this.run, balance, spend);
    this.run = result.state;
    return result;
  }

  tick(dtMs: number): ReviveRunState {
    this.run = tickRevive(this.run, dtMs);
    return this.run;
  }
}
