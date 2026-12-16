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
const MAX_STREAK = 100_000;
const MAX_STAMP = 8_640_000_000_000_000;

export const HUB_DAY_MS = 86_400_000;
/** UTC+8 has no daylight saving: a fixed offset is exact all year. */
export const HUB_UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Reward values fixed by the Daily Hub brief. No existing reward value is changed. */
export const DAILY_REWARD = Object.freeze({
  /** SPARKS streak: day 1-2 = 10, day 3-4 = 20, day 5-6 = 40, day 7 and after = 80. */
  sparksDay1to2: 10,
  sparksDay3to4: 20,
  sparksDay5to6: 40,
  sparksDay7plus: 80,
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

/** SPARKS paid for claiming on the given streak day (1 = first day). */
export function sparksForStreakDay(day: number): number {
  const d = Math.max(1, Math.trunc(Number.isFinite(day) ? day : 1));
  if (d >= 7) return DAILY_REWARD.sparksDay7plus;
  if (d >= 5) return DAILY_REWARD.sparksDay5to6;
  if (d >= 3) return DAILY_REWARD.sparksDay3to4;
  return DAILY_REWARD.sparksDay1to2;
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
  return { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } };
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

  // A streak is only kept when it names a real last-claim date. Nothing is inferred
  // from old saves or from the SPARKS balance.
  const last = isHubDateKey(r.lastStreakDate) ? r.lastStreakDate : '';
  out.lastStreakDate = last;
  out.streak = last === '' ? 0 : clampInt(r.streak, 0, MAX_STREAK, 0);

  const act = r.activity && typeof r.activity === 'object' && !Array.isArray(r.activity) ? (r.activity as Record<string, unknown>) : {};
  out.activity = {
    level: isHubDateKey(act.level) ? act.level : '',
    crate: isHubDateKey(act.crate) ? act.crate : '',
    quick: isHubDateKey(act.quick) ? act.quick : '',
  };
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

  const latest = (x: string, y: string): string => (x >= y ? x : y);
  return {
    claims,
    streak: streakSrc.lastStreakDate === '' ? 0 : Math.max(0, Math.min(MAX_STREAK, streakSrc.streak)),
    lastStreakDate: streakSrc.lastStreakDate,
    activity: {
      level: latest(a.activity.level, b.activity.level),
      crate: latest(a.activity.crate, b.activity.crate),
      quick: latest(a.activity.quick, b.activity.quick),
    },
  };
}

export function sameDailyHub(a: DailyHubState, b: DailyHubState): boolean {
  if (a.streak !== b.streak || a.lastStreakDate !== b.lastStreakDate) return false;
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
  let streak: number;
  let day: number;
  if (claimedSparks) {
    const doneDay = hub.lastStreakDate === today && hub.streak > 0 ? hub.streak : 1;
    streak = doneDay;
    day = doneDay;
  } else if (hub.lastStreakDate === previousHubDay(today) && hub.streak > 0) {
    // Consecutive day: the current streak is kept and today's claim extends it.
    streak = hub.streak;
    day = hub.streak + 1;
  } else {
    // First claim ever, or a missed day: the streak starts again at day 1.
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
  return true;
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
    const day = hub.lastStreakDate === previousHubDay(today) && hub.streak > 0 ? hub.streak + 1 : 1;
    hub.streak = Math.min(MAX_STREAK, day);
    hub.lastStreakDate = today;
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

  hub.claims.push(claim);
  hub.claims.sort(compareClaims);
  return { ok: true, id, date: today, sparks, streak, freeBox };
}
