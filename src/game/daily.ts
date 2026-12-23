/**
 * DAILY HUB rules. Pure logic: no DOM, no storage, no timers.
 *
 * Day rule: every hub claim and activity uses a UTC+8 calendar date
 * (`YYYY-MM-DD`). A new day starts at 00:00 UTC+8.
 *
 * One claim per id per day. Claims are stored with the date key and a ms
 * timestamp, so a double tap, a reload or a second tab can never pay twice:
 * `claimDailyHub` refuses an id that is already claimed for that date.
 *
 * Rewards reuse the existing loot roller (odds, picks, duplicate refunds) and
 * never change an existing reward value. The hub itself never touches the
 * old `save.daily` bonus list.
 */

import { CRATE_IDS, getCrate, type CrateId } from './crates';
import { LOOT_COST, resolveLootOpen, type LootTier } from './loot';
import { CRATE_LOOT_CATALOGUES, getSkin, isSkinId } from './skins';
import type { SaveState } from './save';

/** Same balance cap as MAX_SAVE_BALANCE in save.ts (kept local to avoid an import cycle). */
const HUB_SPARKS_CAP = 1_000_000_000;
/** Stored streak day range: 0 = none, 1..7 normal week, 8..14 repeating bonus loop. */
export const STREAK_MAX_DAY = 14;
export const STREAK_BONUS_START_DAY = 8;
export const STREAK_BONUS_REWARD = 20;
const MAX_STAMP = 8_640_000_000_000_000;

export const HUB_DAY_MS = 86_400_000;
/** UTC+8 has no daylight saving: a fixed offset is exact all year. */
export const HUB_UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Reward values fixed by the Daily Hub brief. No existing reward value is changed. */
export const DAILY_REWARD = Object.freeze({
  /** SPARKS streak: days 1 to 7 stay 10/20/30/40/50/60/80. */
  sparksDay1: 10,
  sparksDay2: 20,
  sparksDay3: 30,
  sparksDay4: 40,
  sparksDay5: 50,
  sparksDay6: 60,
  /** Day 7 keeps its 80 SPARKS; kept for older callers. */
  sparksDay7plus: 80,
  /** Bonus loop days 8 to 14 (and each wrap back to day 8) pay 20 SPARKS. */
  sparksBonus: STREAK_BONUS_REWARD,
  /** Kept for older callers; the active schedule is the day 1..7 list above. */
  sparksDay1to2: 10,
  sparksDay3to4: 20,
  sparksDay5to6: 40,
  challenge: 100,
  questLevel: 20,
  questCrate: 35,
  questQuick: 55,
  questBonus: 150,
});

export type DailyHubClaimId =
  | 'free_box'
  | 'sparks'
  | 'challenge'
  | 'quest_level'
  | 'quest_crate'
  | 'quest_quick'
  | 'quest_bonus';

export const DAILY_HUB_CLAIM_IDS: readonly DailyHubClaimId[] = [
  'free_box',
  'sparks',
  'challenge',
  'quest_level',
  'quest_crate',
  'quest_quick',
  'quest_bonus',
];

export const DAILY_HUB_QUEST_IDS: readonly DailyHubClaimId[] = ['quest_level', 'quest_crate', 'quest_quick'];

export type DailyHubKind = 'level' | 'crate' | 'quick';

/** One claim record: the claim id, its UTC+8 date key and the time it happened. */
export interface DailyHubClaim {
  id: DailyHubClaimId;
  date: string;
  at: number;
  /** Free box only: the skin id that dropped. */
  skin?: string;
  /** Free box only: duplicate refund in SPARKS (0 when the skin was new). */
  refund?: number;
}

export interface DailyHubActivity {
  /** Last UTC+8 date a campaign level was cleared. */
  level: string;
  /** Last UTC+8 date a crate was opened (paid crate or the free box). */
  crate: string;
  /** Last UTC+8 date a Quick Match was played. */
  quick: string;
}

export interface DailyHubState {
  claims: DailyHubClaim[];
  /** Streak length as of `lastStreakDate`. 0 when the player never claimed. */
  streak: number;
  /** UTC+8 date of the last Daily SPARKS claim, or '' when there is none. */
  lastStreakDate: string;
  activity: DailyHubActivity;
  /** Last UTC+8 day processed by rollover, or '' before the first action/rollover. */
  date: string;
  /** Monday key (YYYY-MM-DD) of the week the streak save was used, or ''. */
  saveWeek: string;
  /** True after a missed day was covered by this week's save until the next rollover or claim. */
  graceUsed: boolean;
}

export interface DailyClaimOutcome {
  ok: boolean;
  id: DailyHubClaimId;
  date: string;
  reason?: 'already' | 'not_ready';
  /** SPARKS added to the balance by this claim (0 for a new free-box skin). */
  sparks: number;
  streak?: number;
  freeBox?: {
    crate: CrateId;
    skinId: string;
    skinName: string;
    tier: LootTier;
    duplicate: boolean;
    refund: number;
  };
}

// ---------------------------------------------------------------------------
// UTC+8 day helpers
// ---------------------------------------------------------------------------

function formatDayUtc(ms: number): string {
  const d = new Date(ms);
  const month = `${d.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${d.getUTCDate()}`.padStart(2, '0');
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

/** UTC+8 calendar date as YYYY-MM-DD for a millisecond timestamp. */
export function hubDateKey(nowMs: number = Date.now()): string {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  return formatDayUtc(safe + HUB_UTC8_OFFSET_MS);
}

/** True for a YYYY-MM-DD key that names a real calendar date. */
export function isHubDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && formatDayUtc(ms) === value;
}

/** Whole days since 1970-01-01 for a UTC+8 date key. */
export function hubDayNumber(key: string): number {
  const ms = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / HUB_DAY_MS) : 0;
}

/** Add days to a UTC+8 date key. */
export function addHubDays(key: string, delta: number): string {
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return formatDayUtc((hubDayNumber(key) + safeDelta) * HUB_DAY_MS);
}

export function previousHubDay(key: string): string {
  return addHubDays(key, -1);
}

/** Milliseconds until the next 00:00 UTC+8 (always in (0, one day]). */
export function msToNextHubDay(nowMs: number = Date.now()): number {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  const shifted = safe + HUB_UTC8_OFFSET_MS;
  const next = (Math.floor(shifted / HUB_DAY_MS) + 1) * HUB_DAY_MS;
  return Math.max(1, next - shifted);
}

// ---------------------------------------------------------------------------
// Rewards and crate rotation
// ---------------------------------------------------------------------------

/**
 * SPARKS paid for claiming on the given streak day (1 = first day).
 * Days 1..7 keep the original schedule. Days 8..14 pay 20 SPARKS, and any
 * larger day wraps through the same 8..14 bonus loop at 20 SPARKS.
 */
export function sparksForStreakDay(day: number): number {
  const d = Math.max(1, Math.trunc(Number.isFinite(day) ? day : 1));
  if (d >= STREAK_BONUS_START_DAY) return DAILY_REWARD.sparksBonus;
  const schedule = [
    DAILY_REWARD.sparksDay1,
    DAILY_REWARD.sparksDay2,
    DAILY_REWARD.sparksDay3,
    DAILY_REWARD.sparksDay4,
    DAILY_REWARD.sparksDay5,
    DAILY_REWARD.sparksDay6,
    DAILY_REWARD.sparksDay7plus,
  ];
  return schedule[d - 1];
}

/** A stored streak day is valid only inside 0..14; anything else reads as no streak. */
export function normalizeStoredStreak(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return 0;
  const day = Math.trunc(n);
  if (day < 0 || day > STREAK_MAX_DAY) return 0;
  return day;
}

/** Next claim day for a stored streak: 0 -> 1, 1..6 -> +1, 7 -> 8, 8..13 -> +1, 14 -> 8. */
export function nextStreakDay(streakRaw: number): number {
  const streak = normalizeStoredStreak(streakRaw);
  if (streak === 0) return 1;
  if (streak >= STREAK_BONUS_START_DAY && streak < STREAK_MAX_DAY) return streak + 1;
  if (streak === STREAK_MAX_DAY) return STREAK_BONUS_START_DAY;
  return streak + 1;
}

/** Home line under the Daily button. `streak` is the current stored streak (0..14). */
export function homeStreakLine(streakRaw: number): { en: string; zh: string } {
  const streak = normalizeStoredStreak(streakRaw);
  if (streak === 0) return { en: 'Start a streak today.', zh: '今天开始连胜。' };
  const nextDay = nextStreakDay(streak);
  const reward = sparksForStreakDay(nextDay);
  return {
    en: `Day ${streak} streak. Next: +${reward} SPARKS.`,
    zh: `连胜第 ${streak} 天，下次 +${reward} 火花。`,
  };
}

/** Monday 00:00 local day key (YYYY-MM-DD) for a timestamp. */
export function mondayWeekKeyAt(nowMs: number = Date.now()): string {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(safe);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = day.getDay();
  const back = dow === 0 ? 6 : dow - 1;
  day.setDate(day.getDate() - back);
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

/** Monday day key for a YYYY-MM-DD calendar date (same weekday across zones). */
export function mondayWeekKey(dayKey: string): string {
  if (!isHubDateKey(dayKey)) return '';
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  const dow = new Date(ms).getUTCDay();
  const back = dow === 0 ? 6 : dow - 1;
  return addHubDays(dayKey, -back);
}

/** One 13 px Daily Hub line for this week's streak save. */
export function streakSaveLine(hub: DailyHubState, weekKey: string): { en: string; zh: string } {
  if (hub.saveWeek === weekKey && hub.graceUsed) {
    return { en: 'A missed day kept your streak.', zh: '漏签 1 天，连胜保留。' };
  }
  if (hub.saveWeek !== weekKey) {
    return { en: '1 streak save ready this week.', zh: '本周有 1 次连胜保护。' };
  }
  return {
    en: 'Save used this week. A missed day will reset the streak.',
    zh: '本周保护已用。再漏签会重置连胜。',
  };
}

/** Today's free box crate: rotates calmly through every crate, one crate per UTC+8 day. */
export function freeBoxCrateFor(date: string): CrateId {
  const ids = CRATE_IDS;
  if (ids.length === 0) return 'spaceship';
  const n = hubDayNumber(date);
  return ids[((n % ids.length) + ids.length) % ids.length];
}

// ---------------------------------------------------------------------------
// Defaults, sanitise, merge and compare
// ---------------------------------------------------------------------------

export function emptyDailyHub(): DailyHubState {
  return {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
    date: '',
    saveWeek: '',
    graceUsed: false,
  };
}

export function isDailyHubClaimId(value: unknown): value is DailyHubClaimId {
  return typeof value === 'string' && (DAILY_HUB_CLAIM_IDS as readonly string[]).includes(value);
}

function toInt(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.max(min, Math.min(max, toInt(value, fallback)));
}

function claimRank(id: DailyHubClaimId): number {
  return DAILY_HUB_CLAIM_IDS.indexOf(id);
}

function compareClaims(a: DailyHubClaim, b: DailyHubClaim): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return claimRank(a.id) - claimRank(b.id);
}

function claimKey(claim: DailyHubClaim): string {
  return `${claim.id}|${claim.date}`;
}

/** Validate anything read from storage; unknown or broken pieces fall back to the empty hub. */
export function sanitizeDailyHub(raw: unknown): DailyHubState {
  const out = emptyDailyHub();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;

  if (Array.isArray(r.claims)) {
    const kept = new Map<string, DailyHubClaim>();
    for (const item of r.claims) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const c = item as Record<string, unknown>;
      if (!isDailyHubClaimId(c.id) || !isHubDateKey(c.date)) continue;
      const claim: DailyHubClaim = {
        id: c.id,
        date: c.date,
        at: clampInt(c.at, 0, MAX_STAMP, 0),
      };
      if (c.id === 'free_box') {
        if (typeof c.skin === 'string' && isSkinId(c.skin)) claim.skin = c.skin;
        if (typeof c.refund === 'number' && Number.isFinite(c.refund)) {
          claim.refund = clampInt(c.refund, 0, HUB_SPARKS_CAP, 0);
        }
      }
      const key = claimKey(claim);
      const prev = kept.get(key);
      if (!prev || claim.at < prev.at) kept.set(key, claim);
    }
    out.claims = Array.from(kept.values()).sort(compareClaims);
  }

  // A streak is only kept when it names a real last-claim date and a valid day
  // inside 0..14. Missing or out-of-range day values fall back to day 1 (0).
  const last = isHubDateKey(r.lastStreakDate) ? r.lastStreakDate : '';
  out.lastStreakDate = last;
  out.streak = last === '' ? 0 : normalizeStoredStreak(r.streak);

  const act = r.activity && typeof r.activity === 'object' && !Array.isArray(r.activity) ? (r.activity as Record<string, unknown>) : {};
  out.activity = {
    level: isHubDateKey(act.level) ? act.level : '',
    crate: isHubDateKey(act.crate) ? act.crate : '',
    quick: isHubDateKey(act.quick) ? act.quick : '',
  };
  out.date = isHubDateKey(r.date) ? r.date : '';
  out.saveWeek = isHubDateKey(r.saveWeek) ? r.saveWeek : '';
  out.graceUsed = r.graceUsed === true && out.saveWeek !== '';
  return out;
}

/** Merge two hub states: union of claims (earliest time wins), newest streak date wins. */
export function mergeDailyHub(a: DailyHubState, b: DailyHubState): DailyHubState {
  const kept = new Map<string, DailyHubClaim>();
  for (const claim of [...a.claims, ...b.claims]) {
    const key = claimKey(claim);
    const prev = kept.get(key);
    if (!prev || claim.at < prev.at) kept.set(key, claim);
  }
  const claims = Array.from(kept.values()).sort(compareClaims);

  let streakSrc = a;
  if (b.lastStreakDate > a.lastStreakDate) streakSrc = b;
  else if (b.lastStreakDate === a.lastStreakDate && b.streak > a.streak) streakSrc = b;
  if (b.date > a.date) streakSrc = b;
  else if (b.date === a.date && b.lastStreakDate > a.lastStreakDate) streakSrc = b;
  else if (b.date === a.date && b.lastStreakDate === a.lastStreakDate && b.streak > a.streak) streakSrc = b;

  const latest = (x: string, y: string): string => (x >= y ? x : y);
  const date = latest(a.date, b.date);
  const saveWeek = latest(a.saveWeek, b.saveWeek);
  return {
    claims,
    streak: streakSrc.lastStreakDate === '' ? 0 : normalizeStoredStreak(streakSrc.streak),
    lastStreakDate: streakSrc.lastStreakDate,
    activity: {
      level: latest(a.activity.level, b.activity.level),
      crate: latest(a.activity.crate, b.activity.crate),
      quick: latest(a.activity.quick, b.activity.quick),
    },
    date,
    saveWeek,
    graceUsed: streakSrc.graceUsed && streakSrc.saveWeek === saveWeek,
  };
}

export function sameDailyHub(a: DailyHubState, b: DailyHubState): boolean {
  if (a.streak !== b.streak || a.lastStreakDate !== b.lastStreakDate) return false;
  if (a.date !== b.date || a.saveWeek !== b.saveWeek || a.graceUsed !== b.graceUsed) return false;
  if (a.activity.level !== b.activity.level || a.activity.crate !== b.activity.crate || a.activity.quick !== b.activity.quick) {
    return false;
  }
  if (a.claims.length !== b.claims.length) return false;
  for (let i = 0; i < a.claims.length; i++) {
    const x = a.claims[i];
    const y = b.claims[i];
    if (x.id !== y.id || x.date !== y.date || x.at !== y.at || x.skin !== y.skin || x.refund !== y.refund) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

export interface DailyHubView {
  date: string;
  freeBox: {
    crate: CrateId;
    crateName: string;
    claimed: boolean;
    skinId: string | null;
    refund: number;
  };
  /** `streak` is the current streak; `day` is the streak day today's claim counts as. */
  sparks: { claimed: boolean; streak: number; day: number; amount: number };
  challenge: { cleared: boolean; claimed: boolean };
  quests: {
    level: boolean;
    crate: boolean;
    quick: boolean;
    levelClaimed: boolean;
    crateClaimed: boolean;
    quickClaimed: boolean;
  };
  bonus: { unlocked: boolean; claimed: boolean };
}

export function hasHubClaim(hub: DailyHubState, id: DailyHubClaimId, date: string): boolean {
  return hub.claims.some((claim) => claim.id === id && claim.date === date);
}

function claimOn(hub: DailyHubState, id: DailyHubClaimId, date: string): DailyHubClaim | null {
  return hub.claims.find((claim) => claim.id === id && claim.date === date) ?? null;
}

/** Everything the Daily Hub screen shows for one UTC+8 date. Pure and side-effect free. */
export function dailyHubView(hub: DailyHubState, today: string): DailyHubView {
  const freeClaim = claimOn(hub, 'free_box', today);
  const crate = freeBoxCrateFor(today);
  const claimedSparks = hasHubClaim(hub, 'sparks', today);
  const storedStreak = normalizeStoredStreak(hub.streak);
  let streak: number;
  let day: number;
  if (claimedSparks) {
    const doneDay = hub.lastStreakDate === today && storedStreak > 0 ? storedStreak : 1;
    streak = doneDay;
    day = doneDay;
  } else if (
    storedStreak > 0 &&
    (hub.lastStreakDate === previousHubDay(today) || hub.lastStreakDate === today || hub.date === today)
  ) {
    // Consecutive day (or a run kept by this week's save): today's claim extends it.
    streak = storedStreak;
    day = nextStreakDay(storedStreak);
  } else {
    // First claim ever, or a missed day with no save: the streak starts again at day 1.
    streak = 0;
    day = 1;
  }
  const level = hub.activity.level === today;
  const crateDone = hub.activity.crate === today;
  const quick = hub.activity.quick === today;
  const levelClaimed = hasHubClaim(hub, 'quest_level', today);
  const crateClaimed = hasHubClaim(hub, 'quest_crate', today);
  const quickClaimed = hasHubClaim(hub, 'quest_quick', today);
  return {
    date: today,
    freeBox: {
      crate,
      crateName: getCrate(crate).name,
      claimed: Boolean(freeClaim),
      skinId: freeClaim?.skin ?? null,
      refund: freeClaim?.refund ?? 0,
    },
    sparks: { claimed: claimedSparks, streak, day, amount: sparksForStreakDay(day) },
    challenge: { cleared: level, claimed: hasHubClaim(hub, 'challenge', today) },
    quests: { level, crate: crateDone, quick, levelClaimed, crateClaimed, quickClaimed },
    bonus: {
      unlocked: levelClaimed && crateClaimed && quickClaimed,
      claimed: hasHubClaim(hub, 'quest_bonus', today),
    },
  };
}

// ---------------------------------------------------------------------------
// Mutations (called by SaveStore on a fresh merged save copy)
// ---------------------------------------------------------------------------

/** Record that one daily action happened today. Returns true when the stored state changed. */
export function markDailyActivity(s: SaveState, kind: DailyHubKind, today: string): boolean {
  if (!isHubDateKey(today)) return false;
  if (s.dailyHub.activity[kind] === today) return false;
  s.dailyHub.activity[kind] = today;
  s.dailyHub.date = today;
  return true;
}

/** Result of one rollover check. */
export interface DailyRolloverResult {
  changed: boolean;
  reset: boolean;
  graceApplied: boolean;
}

/**
 * Apply the day-gap rules once for `today`. No SPARKS move and no timers run.
 * Gap 0: nothing. Clock moved back: nothing. Gap 1: fresh day flags, streak kept.
 * Gap 2: this week's save covers the missed day once; otherwise the streak resets.
 * Gap 3+: streak resets and the save is not consumed.
 */
export function rolloverDailyHub(
  hub: DailyHubState,
  today: string,
  weekKey: string,
): DailyRolloverResult {
  if (!isHubDateKey(today)) return { changed: false, reset: false, graceApplied: false };
  const anchor = isHubDateKey(hub.date) ? hub.date : isHubDateKey(hub.lastStreakDate) ? hub.lastStreakDate : '';
  if (anchor === '') return { changed: false, reset: false, graceApplied: false };
  const gap = hubDayNumber(today) - hubDayNumber(anchor);
  if (gap <= 0) return { changed: false, reset: false, graceApplied: false };

  const resetDay = (): void => {
    hub.activity = { level: '', crate: '', quick: '' };
  };
  if (gap === 1) {
    resetDay();
    hub.date = today;
    hub.graceUsed = false;
    return { changed: true, reset: false, graceApplied: false };
  }
  if (gap === 2) {
    resetDay();
    hub.date = today;
    const key = isHubDateKey(weekKey) ? weekKey : '';
    if (key !== '' && hub.saveWeek !== key) {
      hub.saveWeek = key;
      hub.graceUsed = true;
      return { changed: true, reset: false, graceApplied: true };
    }
    hub.streak = 0;
    hub.graceUsed = false;
    return { changed: true, reset: true, graceApplied: false };
  }
  resetDay();
  hub.date = today;
  hub.streak = 0;
  hub.graceUsed = false;
  return { changed: true, reset: true, graceApplied: false };
}

/**
 * Claim one Daily Hub reward. Validates everything first; on failure the save is not changed.
 * Idempotent per id per date: a second call for the same day returns `already` and pays 0.
 */
export function claimDailyHub(
  s: SaveState,
  id: DailyHubClaimId,
  today: string,
  at: number,
  seed: number,
): DailyClaimOutcome {
  const fail = (reason: 'already' | 'not_ready'): DailyClaimOutcome => ({
    ok: false,
    id,
    date: today,
    reason,
    sparks: 0,
  });
  if (!isHubDateKey(today) || !isDailyHubClaimId(id)) return fail('not_ready');
  const hub = s.dailyHub;
  if (hasHubClaim(hub, id, today)) return fail('already');

  const stamp = clampInt(at, 0, MAX_STAMP, 0);
  const levelDone = hub.activity.level === today;
  const crateDone = hub.activity.crate === today;
  const quickDone = hub.activity.quick === today;
  const claim: DailyHubClaim = { id, date: today, at: stamp };
  let sparks = 0;
  let freeBox: DailyClaimOutcome['freeBox'];
  let streak: number | undefined;

  if (id === 'free_box') {
    const crate = freeBoxCrateFor(today);
    // Reuse the existing single-open roller with a synthetic balance of exactly one open:
    // the real balance is never charged. Odds, picks and duplicate refunds stay untouched.
    const rolled = resolveLootOpen({
      balance: LOOT_COST,
      owned: s.owned,
      count: 1,
      seed,
      catalogue: CRATE_LOOT_CATALOGUES[crate],
    });
    if (!rolled.ok || rolled.results.length === 0) return fail('not_ready');
    const result = rolled.results[0];
    s.owned = rolled.ownedAfter.filter(isSkinId);
    if (result.duplicate) {
      sparks = Math.max(0, Math.floor(result.refund));
      s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
    }
    claim.skin = result.skinId;
    claim.refund = result.duplicate ? sparks : 0;
    freeBox = {
      crate,
      skinId: result.skinId,
      skinName: getSkin(result.skinId).name,
      tier: result.tier,
      duplicate: result.duplicate,
      refund: sparks,
    };
    // The free box counts as opening a crate for the crate quest.
    hub.activity.crate = today;
  } else if (id === 'sparks') {
    // Same clock guard as rolloverDailyHub: a date earlier than the stored day
    // anchor never resets or pays. A forward or same day can claim normally.
    const anchor = isHubDateKey(hub.date) ? hub.date : isHubDateKey(hub.lastStreakDate) ? hub.lastStreakDate : '';
    if (anchor !== '' && hubDayNumber(today) < hubDayNumber(anchor)) return fail('not_ready');
    const day = nextStreakDay(hub.streak);
    hub.streak = day;
    hub.lastStreakDate = today;
    hub.graceUsed = false;
    streak = hub.streak;
    sparks = sparksForStreakDay(day);
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else if (id === 'challenge') {
    if (!levelDone) return fail('not_ready');
    sparks = DAILY_REWARD.challenge;
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else if (id === 'quest_level') {
    if (!levelDone) return fail('not_ready');
    sparks = DAILY_REWARD.questLevel;
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else if (id === 'quest_crate') {
    if (!crateDone) return fail('not_ready');
    sparks = DAILY_REWARD.questCrate;
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else if (id === 'quest_quick') {
    if (!quickDone) return fail('not_ready');
    sparks = DAILY_REWARD.questQuick;
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else if (id === 'quest_bonus') {
    const allClaimed =
      hasHubClaim(hub, 'quest_level', today) &&
      hasHubClaim(hub, 'quest_crate', today) &&
      hasHubClaim(hub, 'quest_quick', today);
    if (!allClaimed) return fail('not_ready');
    sparks = DAILY_REWARD.questBonus;
    s.sparks = Math.min(HUB_SPARKS_CAP, s.sparks + sparks);
  } else {
    return fail('not_ready');
  }

  hub.date = today;
  hub.claims.push(claim);
  hub.claims.sort(compareClaims);
  return { ok: true, id, date: today, sparks, streak, freeBox };
}
