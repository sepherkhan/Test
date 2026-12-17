/**
 * PASS E: WEEKLY PERSONAL GOAL
 *
 * One calm weekly card in the Daily Hub. Three real goals reset on the UTC+8
 * Monday week boundary (the same week key as the weekly board). One tap pays
 * WEEKLY_GOAL_REWARD SPARKS only when all three goals are done. There is no
 * countdown, no auto-pay and no partial payout.
 *
 * Local keys:
 *   nd.wgoal   - current week key (Monday date, UTC+8)
 *   nd.wgprog  - JSON { runs, boss, qdays }, capped at the three goals
 *   nd.wgclaim - week key that has already been paid
 */

import { hubDateKey, isHubDateKey, mondayWeekKey } from './daily';

/** Single source for the weekly payout. Change this to 50 when RIGBY approves. */
export const WEEKLY_GOAL_REWARD = 30;

export const WEEKLY_GOAL_IDS = ['runs', 'boss', 'qdays'] as const;
export type WeeklyGoalId = (typeof WEEKLY_GOAL_IDS)[number];

/** Real goals per UTC+8 week. */
export const WEEKLY_GOAL_GOALS: Readonly<Record<WeeklyGoalId, number>> = Object.freeze({
  runs: 3,
  boss: 1,
  qdays: 3,
});

export const WEEKLY_GOAL_STORAGE_KEYS = Object.freeze({
  week: 'nd.wgoal',
  prog: 'nd.wgprog',
  claim: 'nd.wgclaim',
});

export interface WeeklyGoalProgress {
  runs: number;
  boss: number;
  qdays: number;
}

export interface WeeklyGoalState {
  week: string;
  prog: WeeklyGoalProgress;
  claim: string;
}

export interface WeeklyGoalRowView {
  id: WeeklyGoalId;
  goal: number;
  progress: number;
  progressLabel: string;
  done: boolean;
}

export interface WeeklyGoalView {
  week: string;
  rows: WeeklyGoalRowView[];
  complete: boolean;
  done: boolean;
  claimed: boolean;
  claimable: boolean;
  clockBack: boolean;
  reward: number;
}

export interface WeeklyGoalSyncResult {
  state: WeeklyGoalState;
  view: WeeklyGoalView;
  reset: boolean;
  clockBack: boolean;
  changed: boolean;
}

export interface WeeklyGoalProgressResult {
  state: WeeklyGoalState;
  view: WeeklyGoalView;
  changed: boolean;
  reset: boolean;
  clockBack: boolean;
}

export type WeeklyGoalClaimReason = 'already' | 'not_ready' | 'clock_back' | 'storage';

export interface WeeklyGoalClaimOutcome {
  ok: boolean;
  reward: number;
  reason?: WeeklyGoalClaimReason;
  state: WeeklyGoalState;
  view: WeeklyGoalView;
}

interface StoredWeeklyGoal {
  week: string;
  prog: WeeklyGoalProgress;
  claim: string;
}

interface ReconciledWeek {
  state: WeeklyGoalState;
  reset: boolean;
  clockBack: boolean;
}

function storageOrNull(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  try {
    return storageOrNull()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): boolean {
  try {
    const storage = storageOrNull();
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function zeroProgress(): WeeklyGoalProgress {
  return { runs: 0, boss: 0, qdays: 0 };
}

function cloneProgress(prog: WeeklyGoalProgress): WeeklyGoalProgress {
  return { runs: prog.runs, boss: prog.boss, qdays: prog.qdays };
}

/** Monday date key for the UTC+8 device week, e.g. 2026-12-14. */
export function weeklyGoalWeekKey(nowMs: number = Date.now()): string {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  return mondayWeekKey(hubDateKey(now));
}

/** True only for a real Monday date key (the weekly key shape). */
export function isWeeklyGoalWeekKey(value: unknown): value is string {
  return typeof value === 'string' && isHubDateKey(value) && mondayWeekKey(value) === value;
}

function normalizeWeekKey(value: string | undefined): string {
  return isWeeklyGoalWeekKey(value) ? value : weeklyGoalWeekKey();
}

function parseStoredKey(raw: string | null): string {
  if (typeof raw !== 'string') return '';
  let text = raw.trim();
  if (text.length === 0) return '';
  if (text.startsWith('"') && text.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'string') text = parsed.trim();
    } catch {
      return '';
    }
  }
  return isWeeklyGoalWeekKey(text) ? text : '';
}

function clampProgress(id: WeeklyGoalId, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(WEEKLY_GOAL_GOALS[id], Math.floor(value)));
}

function parseStoredProgress(raw: string | null): WeeklyGoalProgress {
  if (typeof raw !== 'string' || raw.trim() === '') return zeroProgress();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return zeroProgress();
    const record = parsed as Record<string, unknown>;
    return {
      runs: clampProgress('runs', record.runs),
      boss: clampProgress('boss', record.boss),
      qdays: clampProgress('qdays', record.qdays),
    };
  } catch {
    return zeroProgress();
  }
}

function readStored(): StoredWeeklyGoal {
  return {
    week: parseStoredKey(readRaw(WEEKLY_GOAL_STORAGE_KEYS.week)),
    prog: parseStoredProgress(readRaw(WEEKLY_GOAL_STORAGE_KEYS.prog)),
    claim: parseStoredKey(readRaw(WEEKLY_GOAL_STORAGE_KEYS.claim)),
  };
}

function reconcileWeek(deviceWeek: string, stored: StoredWeeklyGoal): ReconciledWeek {
  const key = normalizeWeekKey(deviceWeek);
  const claim = stored.claim;
  // Missing week: start fresh in the current device week. Never touches nd.wgclaim.
  if (!stored.week) {
    return { state: { week: key, prog: zeroProgress(), claim }, reset: false, clockBack: false };
  }
  // Clock set back (device week is earlier than the stored week): keep the stored
  // week and progress; never reset and never allow a claim in this state.
  if (key < stored.week) {
    return { state: { week: stored.week, prog: cloneProgress(stored.prog), claim }, reset: false, clockBack: true };
  }
  // Normal forward week change: new week key and zero progress, keep nd.wgclaim.
  if (key > stored.week) {
    return { state: { week: key, prog: zeroProgress(), claim }, reset: true, clockBack: false };
  }
  return { state: { week: stored.week, prog: cloneProgress(stored.prog), claim }, reset: false, clockBack: false };
}

function isProgressComplete(prog: WeeklyGoalProgress): boolean {
  return WEEKLY_GOAL_IDS.every((id) => prog[id] >= WEEKLY_GOAL_GOALS[id]);
}

function viewFromState(state: WeeklyGoalState, clockBack: boolean): WeeklyGoalView {
  const rows: WeeklyGoalRowView[] = WEEKLY_GOAL_IDS.map((id) => {
    const goal = WEEKLY_GOAL_GOALS[id];
    const progress = Math.max(0, Math.min(goal, state.prog[id]));
    return {
      id,
      goal,
      progress,
      progressLabel: `${progress}/${goal}`,
      done: progress >= goal,
    };
  });
  const complete = rows.every((row) => row.done);
  const claimed = state.claim === state.week;
  return {
    week: state.week,
    rows,
    complete,
    done: complete,
    claimed,
    claimable: complete && !claimed && !clockBack,
    clockBack,
    reward: WEEKLY_GOAL_REWARD,
  };
}

/**
 * Read-only view for the Daily Hub. Reconciles in memory only and never writes
 * or pays anything.
 */
export function peekWeeklyGoal(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalView {
  const stored = readStored();
  const rec = reconcileWeek(weekKey, stored);
  return viewFromState(rec.state, rec.clockBack);
}

/** Read-only current stored state (for diagnostics and tests). */
export function peekWeeklyGoalState(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalState {
  const stored = readStored();
  return reconcileWeek(weekKey, stored).state;
}

/**
 * Reconcile storage with the device week. Missing week starts fresh, a forward
 * week change resets progress and keeps nd.wgclaim, and a backward clock keeps
 * the stored week with no reset. Never pays SPARKS.
 */
export function syncWeeklyGoal(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalSyncResult {
  const key = normalizeWeekKey(weekKey);
  const stored = readStored();
  const rec = reconcileWeek(key, stored);
  const needsWrite =
    !stored.week ||
    rec.reset ||
    JSON.stringify(stored.prog) !== JSON.stringify(rec.state.prog);
  if (needsWrite) {
    writeRaw(WEEKLY_GOAL_STORAGE_KEYS.week, rec.state.week);
    writeRaw(WEEKLY_GOAL_STORAGE_KEYS.prog, JSON.stringify(rec.state.prog));
  }
  return {
    state: rec.state,
    view: viewFromState(rec.state, rec.clockBack),
    reset: rec.reset,
    clockBack: rec.clockBack,
    changed: needsWrite,
  };
}

function bumpWeeklyGoal(id: WeeklyGoalId, weekKey: string): WeeklyGoalProgressResult {
  const key = normalizeWeekKey(weekKey);
  const synced = syncWeeklyGoal(key);
  const next: WeeklyGoalState = {
    week: synced.state.week,
    prog: cloneProgress(synced.state.prog),
    claim: synced.state.claim,
  };
  let changed = synced.changed;
  const goal = WEEKLY_GOAL_GOALS[id];
  if (next.prog[id] < goal) {
    next.prog[id] = Math.min(goal, next.prog[id] + 1);
    writeRaw(WEEKLY_GOAL_STORAGE_KEYS.prog, JSON.stringify(next.prog));
    changed = true;
  }
  return {
    state: next,
    view: viewFromState(next, synced.clockBack),
    changed,
    reset: synced.reset,
    clockBack: synced.clockBack,
  };
}

/** Count one finished solo run (same count rule as the daily play quest). */
export function recordWeeklyRun(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalProgressResult {
  return bumpWeeklyGoal('runs', weekKey);
}

/** Count one campaign boss level clear. Boss chain practice never calls this. */
export function recordWeeklyBoss(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalProgressResult {
  return bumpWeeklyGoal('boss', weekKey);
}

/** Count one local day with at least one claimed daily quest. */
export function recordWeeklyQuestDay(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalProgressResult {
  return bumpWeeklyGoal('qdays', weekKey);
}

/**
 * Pay-once claim. Complete week AND nd.wgclaim !== weekKey must both hold.
 * nd.wgclaim is written before this returns true, so the caller can add SPARKS
 * only after the receipt is safely stored. Repeat taps pay 0.
 */
export function claimWeeklyGoal(weekKey: string = weeklyGoalWeekKey()): WeeklyGoalClaimOutcome {
  const key = normalizeWeekKey(weekKey);
  syncWeeklyGoal(key);
  const fresh = reconcileWeek(key, readStored());
  const state = fresh.state;
  if (fresh.clockBack) {
    return { ok: false, reward: 0, reason: 'clock_back', state, view: viewFromState(state, true) };
  }
  if (state.claim === state.week) {
    return { ok: false, reward: 0, reason: 'already', state, view: viewFromState(state, false) };
  }
  if (!isProgressComplete(state.prog)) {
    return { ok: false, reward: 0, reason: 'not_ready', state, view: viewFromState(state, false) };
  }
  // Receipt before payout: if this write fails, do not pay.
  const wrote = writeRaw(WEEKLY_GOAL_STORAGE_KEYS.claim, state.week);
  if (!wrote) {
    return { ok: false, reward: 0, reason: 'storage', state, view: viewFromState(state, false) };
  }
  const next: WeeklyGoalState = { week: state.week, prog: cloneProgress(state.prog), claim: state.week };
  return {
    ok: true,
    reward: WEEKLY_GOAL_REWARD,
    state: next,
    view: viewFromState(next, false),
  };
}

/**
 * Atomic claim helper: writes nd.wgclaim first, then invokes the payout callback
 * with the weekly reward. Repeat taps and incomplete weeks never call pay.
 */
export function claimWeeklyGoalAndPay(
  weekKeyOrPay: string | ((amount: number) => void) = weeklyGoalWeekKey(),
  pay?: (amount: number) => void,
): WeeklyGoalClaimOutcome {
  let key: string;
  let payFn = pay;
  if (typeof weekKeyOrPay === 'function') {
    payFn = weekKeyOrPay;
    key = weeklyGoalWeekKey();
  } else {
    key = weekKeyOrPay;
  }
  const outcome = claimWeeklyGoal(key);
  if (outcome.ok && outcome.reward > 0) {
    payFn?.(outcome.reward);
  }
  return outcome;
}
