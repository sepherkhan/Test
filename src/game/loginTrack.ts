/**
 * 7-DAY LOGIN TRACK (Pass E retention).
 *
 * One claim per local calendar day, paid once. The track replaces the old
 * Daily Hub SPARKS streak row and its streak UI. State lives in two plain
 * localStorage keys:
 *   nd.st.loginDay       next day index (1..7)
 *   nd.st.loginLastClaim last claimed local date (YYYY-MM-DD), or absent
 *
 * Rules:
 * - A new day starts at local midnight (device local date, YYYY-MM-DD).
 * - Missed days do not reset or skip the track. No claim happens on a missed
 *   day and no back pay is ever given.
 * - If lastClaim is today or in the future (clock set back), no claim is
 *   allowed. Forward jumps still pay only one claim.
 * - After day 7 is claimed, day 1 starts on the next local date.
 * - The claim guard is written before SPARKS are added, so a reload or a
 *   second tap can never pay twice.
 */

export const LOGIN_TRACK_KEYS = Object.freeze({
  day: 'nd.st.loginDay',
  lastClaim: 'nd.st.loginLastClaim',
} as const);

/**
 * Tune the 7-day track here. One array controls the tiles, the total and the
 * claim payout. Do not add a second copy of these amounts elsewhere.
 */
export const LOGIN_TRACK_REWARDS = [50, 60, 70, 80, 90, 100, 150] as const;
export const LOGIN_TRACK_DAYS = LOGIN_TRACK_REWARDS.length;
export const LOGIN_TRACK_TOTAL = LOGIN_TRACK_REWARDS.reduce((sum, value) => sum + value, 0);

/** Normal-mode presentation timings for the claim result. */
export const LOGIN_TRACK_TICK_MS = 60;
export const LOGIN_TRACK_COUNTUP_MS = 600;

export type LoginTrackStatus = 'ready' | 'claimed' | 'waiting';
export type LoginTileState = 'done' | 'today' | 'future';

export interface LoginTrackState {
  /** Next day index, 1..7. */
  day: number;
  /** Last claimed local date as YYYY-MM-DD, or '' when there is none. */
  lastClaim: string;
}

export interface LoginTrackTile {
  day: number;
  reward: number;
  state: LoginTileState;
  check: boolean;
}

export interface LoginTrackView {
  today: string;
  day: number;
  lastClaim: string;
  status: LoginTrackStatus;
  canClaim: boolean;
  claimedToday: boolean;
  clockBlocked: boolean;
  done: boolean;
  activeDay: number | null;
  claimedDay: number | null;
  nextDay: number;
  nextReward: number;
  reward: number;
  total: number;
  tiles: LoginTrackTile[];
}

export interface LoginTrackClaimOutcome {
  ok: boolean;
  status: LoginTrackStatus;
  reason?: 'claimed' | 'clock' | 'not_ready' | 'storage';
  /** Day index claimed by this call, or 0 on a refusal. */
  day: number;
  /** SPARKS paid by this call (0 on a refusal). */
  reward: number;
  /** Alias of reward, matching Daily Hub claim outcomes. */
  sparks: number;
  date: string;
  nextDay: number;
}

function pad2(value: number): string {
  return `${value}`.padStart(2, '0');
}

/** Local device date key as YYYY-MM-DD. */
export function loginDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** True for a real local calendar date key (YYYY-MM-DD). */
export function isLoginDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function storageOrNull(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

function readRaw(storage: Storage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function clampDay(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(LOGIN_TRACK_DAYS, Math.trunc(n)));
}

export function emptyLoginTrack(): LoginTrackState {
  return { day: 1, lastClaim: '' };
}

/** Read the two nd.st keys. Missing or malformed values fall back safely. */
export function readLoginTrack(storage: Storage | null | undefined = undefined): LoginTrackState {
  const store = storageOrNull(storage);
  const day = clampDay(readRaw(store, LOGIN_TRACK_KEYS.day));
  const rawLast = readRaw(store, LOGIN_TRACK_KEYS.lastClaim);
  const lastClaim = isLoginDateKey(rawLast) ? rawLast : '';
  return { day, lastClaim };
}

/** Write one state snapshot. Returns false when storage is blocked. */
export function writeLoginTrack(state: LoginTrackState, storage: Storage | null | undefined = undefined): boolean {
  const store = storageOrNull(storage);
  if (!store) return false;
  try {
    store.setItem(LOGIN_TRACK_KEYS.day, String(clampDay(state.day)));
    const last = isLoginDateKey(state.lastClaim) ? state.lastClaim : '';
    if (last) store.setItem(LOGIN_TRACK_KEYS.lastClaim, last);
    else store.removeItem(LOGIN_TRACK_KEYS.lastClaim);
    return true;
  } catch {
    return false;
  }
}

/** Build the read-only view used by the Daily Hub, Home card and tests. */
export function loginTrackView(
  state: LoginTrackState = emptyLoginTrack(),
  today: string = loginDateKey(),
): LoginTrackView {
  const safeToday = isLoginDateKey(today) ? today : loginDateKey();
  const day = clampDay(state.day);
  const lastClaim = isLoginDateKey(state.lastClaim) ? state.lastClaim : '';
  const claimedDay = day === 1 ? LOGIN_TRACK_DAYS : day - 1;

  let status: LoginTrackStatus;
  if (lastClaim !== '' && lastClaim > safeToday) status = 'waiting';
  else if (lastClaim === safeToday) status = 'claimed';
  else status = 'ready';

  const canClaim = status === 'ready';
  const claimedToday = status === 'claimed';
  const clockBlocked = status === 'waiting';
  const done = (claimedToday || clockBlocked) && claimedDay === LOGIN_TRACK_DAYS;
  const activeDay = canClaim ? day : null;
  const doneUpTo = canClaim ? day - 1 : claimedDay;

  const tiles: LoginTrackTile[] = [];
  for (let d = 1; d <= LOGIN_TRACK_DAYS; d += 1) {
    let tileState: LoginTileState;
    if (canClaim) tileState = d < day ? 'done' : d === day ? 'today' : 'future';
    else tileState = d <= doneUpTo ? 'done' : 'future';
    tiles.push({
      day: d,
      reward: LOGIN_TRACK_REWARDS[d - 1],
      state: tileState,
      check: tileState === 'done',
    });
  }

  const rewardDay = canClaim ? day : claimedDay;
  return {
    today: safeToday,
    day,
    lastClaim,
    status,
    canClaim,
    claimedToday,
    clockBlocked,
    done,
    activeDay,
    claimedDay: canClaim ? null : claimedDay,
    nextDay: day,
    nextReward: LOGIN_TRACK_REWARDS[day - 1],
    reward: LOGIN_TRACK_REWARDS[rewardDay - 1] ?? 0,
    total: LOGIN_TRACK_TOTAL,
    tiles,
  };
}

function refusal(
  status: LoginTrackStatus,
  reason: NonNullable<LoginTrackClaimOutcome['reason']>,
  today: string,
  nextDay: number,
): LoginTrackClaimOutcome {
  return { ok: false, status, reason, day: 0, reward: 0, sparks: 0, date: today, nextDay };
}

/**
 * The one claim function. Checks the date guard, writes the new date and next
 * day index first, then adds the reward once through addReward. A second call
 * on the same date returns CLAIMED with 0 SPARKS and never calls addReward.
 */
export function claimLoginTrack(
  today: string = loginDateKey(),
  addReward: (amount: number) => void = () => {},
  storage: Storage | null | undefined = undefined,
): LoginTrackClaimOutcome {
  const store = storageOrNull(storage);
  const date = isLoginDateKey(today) ? today : '';
  if (!date) return refusal('ready', 'not_ready', today, 1);
  const state = readLoginTrack(store);
  const view = loginTrackView(state, date);
  if (view.status === 'claimed') return refusal('claimed', 'claimed', date, view.day);
  if (view.status === 'waiting') return refusal('waiting', 'clock', date, view.day);
  if (!view.canClaim || view.activeDay === null) return refusal(view.status, 'not_ready', date, view.day);
  if (!store) return refusal('ready', 'storage', date, view.day);

  const claimedDay = view.activeDay;
  const reward = LOGIN_TRACK_REWARDS[claimedDay - 1];
  const nextDay = claimedDay >= LOGIN_TRACK_DAYS ? 1 : claimedDay + 1;
  const previous = readLoginTrack(store);
  try {
    // Write the guard first: the date and next index must survive before SPARKS move.
    store.setItem(LOGIN_TRACK_KEYS.lastClaim, date);
    store.setItem(LOGIN_TRACK_KEYS.day, String(nextDay));
  } catch {
    try {
      if (isLoginDateKey(previous.lastClaim)) store.setItem(LOGIN_TRACK_KEYS.lastClaim, previous.lastClaim);
      else store.removeItem(LOGIN_TRACK_KEYS.lastClaim);
      store.setItem(LOGIN_TRACK_KEYS.day, String(previous.day));
    } catch {
      /* Keep the original refusal. */
    }
    return refusal('ready', 'storage', date, view.day);
  }

  // Exactly one reward call, after the claim guard is safely stored.
  addReward(reward);
  return {
    ok: true,
    status: 'claimed',
    day: claimedDay,
    reward,
    sparks: reward,
    date,
    nextDay,
  };
}

/**
 * Migration from the old Daily Hub streak row.
 * liveStreakDay is the old day value (current streak day if claimed today,
 * otherwise the next claim day, clamped 1..7). If today was already claimed,
 * loginLastClaim records today and loginDay advances so today pays nothing twice.
 */
export function loginTrackMigration(
  oldStreakRaw: unknown,
  oldLastStreakDateRaw: unknown,
  today: string = loginDateKey(),
): LoginTrackState {
  const safeToday = isLoginDateKey(today) ? today : loginDateKey();
  const oldStreak =
    typeof oldStreakRaw === 'number' && Number.isFinite(oldStreakRaw)
      ? Math.max(0, Math.min(LOGIN_TRACK_DAYS, Math.trunc(oldStreakRaw)))
      : typeof oldStreakRaw === 'string' && oldStreakRaw.trim() !== '' && Number.isFinite(Number(oldStreakRaw))
        ? Math.max(0, Math.min(LOGIN_TRACK_DAYS, Math.trunc(Number(oldStreakRaw))))
        : 0;
  const oldLast = isLoginDateKey(oldLastStreakDateRaw) ? oldLastStreakDateRaw : '';
  const claimedToday = oldStreak > 0 && oldLast === safeToday;
  let day = oldStreak <= 0 ? 1 : claimedToday ? oldStreak : Math.min(oldStreak + 1, LOGIN_TRACK_DAYS);
  let lastClaim = '';
  if (claimedToday) {
    lastClaim = safeToday;
    day = day >= LOGIN_TRACK_DAYS ? 1 : day + 1;
  }
  return { day: clampDay(day), lastClaim };
}

/**
 * Copy old streak progress into nd.st keys once. Existing track keys always win,
 * so this is idempotent and never overwrites a real claim. Fresh saves with no
 * old streak data write nothing (the default day 1 is read on demand).
 */
export function migrateLoginTrackKeys(
  oldStreak: unknown,
  oldLastStreakDate: unknown,
  today: string = loginDateKey(),
  storage: Storage | null | undefined = undefined,
): boolean {
  const store = storageOrNull(storage);
  if (!store) return false;
  if (readRaw(store, LOGIN_TRACK_KEYS.day) !== null || readRaw(store, LOGIN_TRACK_KEYS.lastClaim) !== null) return false;
  const safeToday = isLoginDateKey(today) ? today : loginDateKey();
  const hasOldLast = isLoginDateKey(oldLastStreakDate);
  const oldNum =
    typeof oldStreak === 'number'
      ? oldStreak
      : typeof oldStreak === 'string' && oldStreak.trim() !== ''
        ? Number(oldStreak)
        : 0;
  const hasOldStreak = Number.isFinite(oldNum) && oldNum > 0;
  if (!hasOldStreak && !hasOldLast) return false;
  const migrated = loginTrackMigration(oldStreak, oldLastStreakDate, safeToday);
  try {
    store.setItem(LOGIN_TRACK_KEYS.day, String(migrated.day));
    if (migrated.lastClaim) store.setItem(LOGIN_TRACK_KEYS.lastClaim, migrated.lastClaim);
    return true;
  } catch {
    return false;
  }
}

/** Clear the login track on a full progress reset. */
export function clearLoginTrack(storage: Storage | null | undefined = undefined): void {
  const store = storageOrNull(storage);
  if (!store) return;
  try {
    store.removeItem(LOGIN_TRACK_KEYS.day);
    store.removeItem(LOGIN_TRACK_KEYS.lastClaim);
  } catch {
    /* Ignore blocked storage. */
  }
}
