/**
 * PASS L item 5: WEEKLY MISSION CHAIN.
 *
 * Three calm weekly missions in the Daily Hub. Each mission pays 20 SPARKS
 * once on its own claim tap, for 60 SPARKS total per week. Progress comes from
 * real game events: campaign clears, new campaign stars and finished Daily
 * Challenge tries. Everything resets on the UTC+8 Monday week boundary used by
 * the weekly board.
 *
 * Local keys (the only keys this module reads or writes):
 *   nd.wmweek  - current week key (Monday date, UTC+8)
 *   nd.wmprog  - JSON { clear5, star15, dc3 }, capped at each target
 *   nd.wmclaim - JSON array of claimed mission ids for the stored week
 */

import { hubDateKey, isHubDateKey, mondayWeekKey } from './daily';

export const WEEKLY_MISSION_IDS = ['clear5', 'star15', 'dc3'] as const;
export type WeeklyMissionId = (typeof WEEKLY_MISSION_IDS)[number];

export const WEEKLY_MISSION_TARGETS: Readonly<Record<WeeklyMissionId, number>> = Object.freeze({
  clear5: 5,
  star15: 15,
  dc3: 3,
});

export const WEEKLY_MISSION_REWARD = 20;
export const WEEKLY_MISSION_TOTAL_REWARD = WEEKLY_MISSION_REWARD * WEEKLY_MISSION_IDS.length;

export const WEEKLY_MISSION_STORAGE_KEYS = Object.freeze({
  week: 'nd.wmweek',
  prog: 'nd.wmprog',
  claim: 'nd.wmclaim',
});

export interface WeeklyMissionProgress {
  clear5: number;
  star15: number;
  dc3: number;
}

export interface WeeklyMissionState {
  week: string;
  prog: WeeklyMissionProgress;
  claims: WeeklyMissionId[];
}

export interface WeeklyMissionRowView {
  id: WeeklyMissionId;
  target: number;
  progress: number;
  progressLabel: string;
  done: boolean;
  claimed: boolean;
  claimable: boolean;
  reward: number;
}

export interface WeeklyMissionsView {
  week: string;
  rows: WeeklyMissionRowView[];
  clockBack: boolean;
  allClaimed: boolean;
  reward: number;
  totalReward: number;
}

export interface WeeklyMissionSyncResult {
  state: WeeklyMissionState;
  view: WeeklyMissionsView;
  reset: boolean;
  clockBack: boolean;
  changed: boolean;
}

export interface WeeklyMissionProgressResult {
  state: WeeklyMissionState;
  view: WeeklyMissionsView;
  changed: boolean;
  reset: boolean;
  clockBack: boolean;
}

export type WeeklyMissionClaimReason = 'already' | 'not_ready' | 'clock_back' | 'storage';

export interface WeeklyMissionClaimOutcome {
  ok: boolean;
  reward: number;
  reason?: WeeklyMissionClaimReason;
  state: WeeklyMissionState;
  view: WeeklyMissionsView;
}

interface StoredWeeklyMissions {
  week: string;
  prog: WeeklyMissionProgress;
  claims: WeeklyMissionId[];
  claimRaw: string | null;
}

interface ReconciledWeek {
  state: WeeklyMissionState;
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

function zeroProgress(): WeeklyMissionProgress {
  return { clear5: 0, star15: 0, dc3: 0 };
}

function cloneProgress(prog: WeeklyMissionProgress): WeeklyMissionProgress {
  return { clear5: prog.clear5, star15: prog.star15, dc3: prog.dc3 };
}

/** Monday date key for the UTC+8 device week, same rule as the weekly board. */
export function weeklyMissionWeekKey(nowMs: number = Date.now()): string {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  return mondayWeekKey(hubDateKey(now));
}

/** True only for a real Monday date key (the weekly key shape). */
export function isWeeklyMissionWeekKey(value: unknown): value is string {
  return typeof value === 'string' && isHubDateKey(value) && mondayWeekKey(value) === value;
}

export function isWeeklyMissionId(value: unknown): value is WeeklyMissionId {
  return typeof value === 'string' && (WEEKLY_MISSION_IDS as readonly string[]).includes(value);
}

function normalizeWeekKey(value: string | undefined): string {
  return isWeeklyMissionWeekKey(value) ? value : weeklyMissionWeekKey();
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
  return isWeeklyMissionWeekKey(text) ? text : '';
}

function clampProgress(id: WeeklyMissionId, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(WEEKLY_MISSION_TARGETS[id], Math.floor(value)));
}

function parseStoredProgress(raw: string | null): WeeklyMissionProgress {
  if (typeof raw !== 'string' || raw.trim() === '') return zeroProgress();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return zeroProgress();
    const record = parsed as Record<string, unknown>;
    return {
      clear5: clampProgress('clear5', record.clear5),
      star15: clampProgress('star15', record.star15),
      dc3: clampProgress('dc3', record.dc3),
    };
  } catch {
    return zeroProgress();
  }
}

function parseStoredClaims(raw: string | null): WeeklyMissionId[] {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: WeeklyMissionId[] = [];
    for (const item of parsed) {
      if (!isWeeklyMissionId(item)) continue;
      if (!out.includes(item)) out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

function readStored(): StoredWeeklyMissions {
  const claimRaw = readRaw(WEEKLY_MISSION_STORAGE_KEYS.claim);
  return {
    week: parseStoredKey(readRaw(WEEKLY_MISSION_STORAGE_KEYS.week)),
    prog: parseStoredProgress(readRaw(WEEKLY_MISSION_STORAGE_KEYS.prog)),
    claims: parseStoredClaims(claimRaw),
    claimRaw,
  };
}

function reconcileWeek(deviceWeek: string, stored: StoredWeeklyMissions): ReconciledWeek {
  const key = normalizeWeekKey(deviceWeek);
  if (!stored.week) {
    return {
      state: { week: key, prog: zeroProgress(), claims: [] },
      reset: false,
      clockBack: false,
    };
  }
  // Clock set back: keep the stored week and progress; claims stay blocked.
  if (key < stored.week) {
    return {
      state: {
        week: stored.week,
        prog: cloneProgress(stored.prog),
        claims: stored.claims.slice(),
      },
      reset: false,
      clockBack: true,
    };
  }
  // New week: progress resets and unclaimed missions expire with the old week.
  if (key > stored.week) {
    return {
      state: { week: key, prog: zeroProgress(), claims: [] },
      reset: true,
      clockBack: false,
    };
  }
  return {
    state: {
      week: stored.week,
      prog: cloneProgress(stored.prog),
      claims: stored.claims.slice(),
    },
    reset: false,
    clockBack: false,
  };
}

function viewFromState(state: WeeklyMissionState, clockBack: boolean): WeeklyMissionsView {
  const rows: WeeklyMissionRowView[] = WEEKLY_MISSION_IDS.map((id) => {
    const target = WEEKLY_MISSION_TARGETS[id];
    const progress = Math.max(0, Math.min(target, state.prog[id]));
    const done = progress >= target;
    const claimed = state.claims.includes(id);
    return {
      id,
      target,
      progress,
      progressLabel: `${progress}/${target}`,
      done,
      claimed,
      claimable: done && !claimed && !clockBack,
      reward: WEEKLY_MISSION_REWARD,
    };
  });
  return {
    week: state.week,
    rows,
    clockBack,
    allClaimed: rows.every((row) => row.claimed),
    reward: WEEKLY_MISSION_REWARD,
    totalReward: WEEKLY_MISSION_TOTAL_REWARD,
  };
}

/** Read-only view for the Daily Hub. Never writes or pays anything. */
export function peekWeeklyMissions(weekKey: string = weeklyMissionWeekKey()): WeeklyMissionsView {
  const stored = readStored();
  const rec = reconcileWeek(weekKey, stored);
  return viewFromState(rec.state, rec.clockBack);
}

/** Read-only current stored state (for diagnostics and tests). */
export function peekWeeklyMissionsState(weekKey: string = weeklyMissionWeekKey()): WeeklyMissionState {
  const stored = readStored();
  return reconcileWeek(weekKey, stored).state;
}

/**
 * Reconcile storage with the device week. Missing keys start fresh, a forward
 * week change resets progress and clears old claims, and a backward clock keeps
 * the stored week with claims blocked. Never pays SPARKS.
 */
export function syncWeeklyMissions(weekKey: string = weeklyMissionWeekKey()): WeeklyMissionSyncResult {
  const key = normalizeWeekKey(weekKey);
  const stored = readStored();
  const rec = reconcileWeek(key, stored);
  const state = rec.state;
  const progSame = JSON.stringify(stored.prog) === JSON.stringify(state.prog);
  const claimsSame = JSON.stringify(stored.claims) === JSON.stringify(state.claims);
  const needsWeekWrite = !stored.week || rec.reset || stored.week !== state.week;
  const needsProgWrite = needsWeekWrite || !progSame;
  const needsClaimClear = rec.reset || (!stored.week && stored.claimRaw !== null);
  const needsClaimCanonical =
    !needsClaimClear &&
    stored.week === state.week &&
    stored.claimRaw !== null &&
    !claimsSame;
  if (needsWeekWrite) writeRaw(WEEKLY_MISSION_STORAGE_KEYS.week, state.week);
  if (needsProgWrite) writeRaw(WEEKLY_MISSION_STORAGE_KEYS.prog, JSON.stringify(state.prog));
  if (needsClaimClear) writeRaw(WEEKLY_MISSION_STORAGE_KEYS.claim, JSON.stringify(state.claims));
  else if (needsClaimCanonical) writeRaw(WEEKLY_MISSION_STORAGE_KEYS.claim, JSON.stringify(state.claims));
  const changed = needsWeekWrite || needsProgWrite || needsClaimClear || needsClaimCanonical;
  return {
    state,
    view: viewFromState(state, rec.clockBack),
    reset: rec.reset,
    clockBack: rec.clockBack,
    changed,
  };
}

function bumpWeeklyMission(
  id: WeeklyMissionId,
  amount: number,
  weekKey: string,
): WeeklyMissionProgressResult {
  const key = normalizeWeekKey(weekKey);
  const synced = syncWeeklyMissions(key);
  const next: WeeklyMissionState = {
    week: synced.state.week,
    prog: cloneProgress(synced.state.prog),
    claims: synced.state.claims.slice(),
  };
  let changed = synced.changed;
  const target = WEEKLY_MISSION_TARGETS[id];
  const delta = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (delta > 0 && next.prog[id] < target) {
    next.prog[id] = Math.min(target, next.prog[id] + delta);
    writeRaw(WEEKLY_MISSION_STORAGE_KEYS.prog, JSON.stringify(next.prog));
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

/** Count campaign level clears this week, capped at 5. */
export function recordWeeklyMissionClear(
  amount: number = 1,
  weekKey: string = weeklyMissionWeekKey(),
): WeeklyMissionProgressResult {
  return bumpWeeklyMission('clear5', amount, weekKey);
}

/** Count newly earned campaign stars this week, capped at 15. */
export function recordWeeklyMissionStars(
  amount: number = 1,
  weekKey: string = weeklyMissionWeekKey(),
): WeeklyMissionProgressResult {
  return bumpWeeklyMission('star15', amount, weekKey);
}

/** Count one finished Daily Challenge try (hit or cap), capped at 3. */
export function recordWeeklyMissionDailyChallenge(
  weekKey: string = weeklyMissionWeekKey(),
): WeeklyMissionProgressResult {
  return bumpWeeklyMission('dc3', 1, weekKey);
}

/** Record progress for one mission (used by tests and the real event hooks). */
export function recordWeeklyMissionProgress(
  id: WeeklyMissionId,
  amount: number,
  weekKey: string = weeklyMissionWeekKey(),
): WeeklyMissionProgressResult {
  return bumpWeeklyMission(id, amount, weekKey);
}

/**
 * Pay-once claim for one mission. The mission must be complete, unclaimed, and
 * in the stored/current week with no clock-back. nd.wmclaim is written before
 * this returns true, so the caller can add SPARKS only after the receipt is
 * safely stored. Repeat taps pay 0.
 */
export function claimWeeklyMission(
  id: WeeklyMissionId,
  weekKey: string = weeklyMissionWeekKey(),
): WeeklyMissionClaimOutcome {
  const key = normalizeWeekKey(weekKey);
  syncWeeklyMissions(key);
  const fresh = reconcileWeek(key, readStored());
  const state = fresh.state;
  if (fresh.clockBack) {
    return {
      ok: false,
      reward: 0,
      reason: 'clock_back',
      state,
      view: viewFromState(state, true),
    };
  }
  if (state.claims.includes(id)) {
    return {
      ok: false,
      reward: 0,
      reason: 'already',
      state,
      view: viewFromState(state, false),
    };
  }
  if (state.prog[id] < WEEKLY_MISSION_TARGETS[id]) {
    return {
      ok: false,
      reward: 0,
      reason: 'not_ready',
      state,
      view: viewFromState(state, false),
    };
  }
  const nextClaims = [...state.claims, id];
  const wrote = writeRaw(WEEKLY_MISSION_STORAGE_KEYS.claim, JSON.stringify(nextClaims));
  if (!wrote) {
    return {
      ok: false,
      reward: 0,
      reason: 'storage',
      state,
      view: viewFromState(state, false),
    };
  }
  const next: WeeklyMissionState = {
    week: state.week,
    prog: cloneProgress(state.prog),
    claims: nextClaims,
  };
  return {
    ok: true,
    reward: WEEKLY_MISSION_REWARD,
    state: next,
    view: viewFromState(next, false),
  };
}

/**
 * Atomic claim helper: writes nd.wmclaim first, then invokes the payout
 * callback with the 20 SPARKS reward. Repeat taps never call pay.
 */
export function claimWeeklyMissionAndPay(
  id: WeeklyMissionId,
  weekKeyOrPay: string | ((amount: number) => void) = weeklyMissionWeekKey(),
  pay?: (amount: number) => void,
): WeeklyMissionClaimOutcome {
  let key: string;
  let payFn = pay;
  if (typeof weekKeyOrPay === 'function') {
    payFn = weekKeyOrPay;
    key = weeklyMissionWeekKey();
  } else {
    key = weekKeyOrPay;
  }
  const outcome = claimWeeklyMission(id, key);
  if (outcome.ok && outcome.reward > 0) {
    payFn?.(outcome.reward);
  }
  return outcome;
}
