/**
 * SEASON TRACK rules. Pure logic: no DOM, no storage, no timers.
 *
 * ONE tuning object: SEASON_CONFIG. Change dates, titles, grace days and the
 * tier/reward table there only. The track, claim checks, history and UI all
 * read from it.
 *
 * Rules:
 *   - Dates are UTC+8 local dates at the configured time (00:00 by default).
 *   - Tiers: 50 / 150 / 300 / 600 / 1000 / 1600 ->
 *     SPARKS 40 / 60 / 100 / 150 / 220 / 330 (900 SPARKS per season max).
 *   - Season ends are exclusive. Counts stop at endAt.
 *   - Earned unclaimed rewards stay claimable during the grace window
 *     (graceDays after endAt). Copy shows dates only, never an hour countdown.
 *   - After grace ends the claim window is closed and unclaimed rewards are gone.
 *   - Season 2 adds one free cosmetic badge at tier 6 (0 SPARKS, no crate value).
 *
 * Season points come only from real play. Nothing here can buy points or award
 * a tier without a claim.
 */

export interface SeasonTierDef {
  readonly points: number;
  readonly sparks: number;
}

export interface SeasonBadgeConfig {
  readonly id: string;
  readonly tier: number;
  readonly nameEn: string;
  readonly nameZh: string;
}

export interface SeasonConfigEntry {
  readonly id: number;
  readonly titleEn: string;
  readonly titleZh: string;
  /** Inclusive start, ISO date-time with the UTC+8 offset. */
  readonly start: string;
  /** Exclusive end, ISO date-time with the UTC+8 offset. */
  readonly end: string;
  readonly badge: SeasonBadgeConfig | null;
}

export const SEASON_CONFIG = Object.freeze({
  timezone: 'UTC+8',
  utcOffsetMinutes: 8 * 60,
  /** Default local time of day for season boundaries. */
  timeOfDay: '00:00',
  /** Days after endAt when earned unclaimed rewards can still be claimed. */
  graceDays: 7,
  /** One shared reward table for every season. */
  tiers: Object.freeze([
    Object.freeze({ points: 50, sparks: 40 }),
    Object.freeze({ points: 150, sparks: 60 }),
    Object.freeze({ points: 300, sparks: 100 }),
    Object.freeze({ points: 600, sparks: 150 }),
    Object.freeze({ points: 1000, sparks: 220 }),
    Object.freeze({ points: 1600, sparks: 330 }),
  ] as const satisfies readonly SeasonTierDef[]),
  seasons: Object.freeze([
    Object.freeze({
      id: 1,
      titleEn: 'First Light',
      titleZh: '霓虹初光',
      start: '2027-01-05T00:00:00+08:00',
      end: '2027-02-02T00:00:00+08:00',
      badge: null,
    }),
    Object.freeze({
      id: 2,
      titleEn: 'Deep Tide',
      titleZh: '霓虹潮汐',
      start: '2027-02-02T00:00:00+08:00',
      end: '2027-03-02T00:00:00+08:00',
      badge: Object.freeze({
        id: 'season2_deep_tide',
        tier: 1600,
        nameEn: 'Deep Tide',
        nameZh: '霓虹潮汐',
      }),
    }),
  ] as const satisfies readonly SeasonConfigEntry[]),
});

export const SEASON_DAY_MS = 86_400_000;
export const SEASON_UTC8_OFFSET_MS = SEASON_CONFIG.utcOffsetMinutes * 60_000;

export interface SeasonDefRuntime extends SeasonConfigEntry {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly graceEndMs: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly graceEndDate: string;
  readonly lastDate: string;
  readonly lengthDays: number;
}

function formatUtc8Date(ms: number): string {
  const d = new Date(ms + SEASON_UTC8_OFFSET_MS);
  const month = `${d.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${d.getUTCDate()}`.padStart(2, '0');
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

const GRACE_MS = SEASON_CONFIG.graceDays * SEASON_DAY_MS;

/** Resolved season definitions from SEASON_CONFIG (no copied dates). */
export const SEASON_SEASONS: readonly SeasonDefRuntime[] = Object.freeze(
  SEASON_CONFIG.seasons.map((entry, index) => {
    const startMs = Date.parse(entry.start);
    const endMs = Date.parse(entry.end);
    const graceEndMs = endMs + GRACE_MS;
    return Object.freeze({
      ...entry,
      index,
      startMs,
      endMs,
      graceEndMs,
      startDate: formatUtc8Date(startMs),
      endDate: formatUtc8Date(endMs),
      graceEndDate: formatUtc8Date(graceEndMs),
      lastDate: formatUtc8Date(endMs - 1),
      lengthDays: Math.max(1, Math.round((endMs - startMs) / SEASON_DAY_MS)),
    });
  }),
);

const FIRST_SEASON = SEASON_SEASONS[0];
const LAST_SEASON = SEASON_SEASONS[SEASON_SEASONS.length - 1];
const SEASON_BY_ID: ReadonlyMap<number, SeasonDefRuntime> = new Map(SEASON_SEASONS.map((s) => [s.id, s]));

export const SEASON_LENGTH_DAYS = FIRST_SEASON.lengthDays;
export const SEASON_LENGTH_MS = FIRST_SEASON.endMs - FIRST_SEASON.startMs;
/** Season 1 start timestamp (kept for readers that import the epoch). */
export const SEASON_EPOCH_MS = FIRST_SEASON.startMs;

export const SEASON_TIERS: readonly SeasonTierDef[] = SEASON_CONFIG.tiers;
export const SEASON_TIER_POINTS: readonly number[] = Object.freeze(SEASON_TIERS.map((t) => t.points));
export const SEASON_TIER_SPARKS: readonly number[] = Object.freeze(SEASON_TIERS.map((t) => t.sparks));
export const SEASON_MAX_POINTS = SEASON_TIER_POINTS[SEASON_TIER_POINTS.length - 1] ?? 0;
export const SEASON_MAX_SPARKS = SEASON_TIER_SPARKS.reduce((sum, value) => sum + value, 0);
export const SEASON_LAST_ID = LAST_SEASON.id;
export const SEASON_FIRST_ID = FIRST_SEASON.id;

/** Same balance cap as MAX_SAVE_BALANCE in save.ts (kept local to avoid an import cycle). */
const MAX_SEASON_VALUE = 1_000_000_000;
const MAX_SEASON_ID = 1_000_000_000;

function toInt(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.max(min, Math.min(max, toInt(value, fallback)));
}

export type SeasonPhase = 'upcoming' | 'active' | 'grace' | 'closed';

export interface SeasonInfo {
  /** 1-based configured season id. */
  id: number;
  index: number;
  titleEn: string;
  titleZh: string;
  startMs: number;
  /** Exclusive end timestamp. */
  endMs: number;
  /** End of the 7-day grace claim window. */
  graceEndMs: number;
  startDate: string;
  endDate: string;
  graceEndDate: string;
  lastDate: string;
  /** 1-based day inside the season (1..length). */
  day: number;
  dayIndex: number;
  /** Days left while upcoming/active; 0 after the season ended. */
  daysLeft: number;
  phase: SeasonPhase;
  lengthDays: number;
  badge: SeasonBadgeConfig | null;
}

function buildInfo(def: SeasonDefRuntime, nowMs: number, forceActive = false): SeasonInfo {
  const safeNow = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  const phase: SeasonPhase = forceActive
    ? 'active'
    : safeNow < def.startMs
      ? 'upcoming'
      : safeNow < def.endMs
        ? 'active'
        : safeNow < def.graceEndMs
          ? 'grace'
          : 'closed';
  const effective =
    phase === 'upcoming'
      ? def.startMs
      : phase === 'active'
        ? Math.min(def.endMs - 1, Math.max(def.startMs, safeNow))
        : def.endMs - 1;
  const dayIndex = Math.max(0, Math.min(def.lengthDays - 1, Math.floor((effective - def.startMs) / SEASON_DAY_MS)));
  const day = dayIndex + 1;
  const daysLeft =
    phase === 'active' || phase === 'upcoming'
      ? Math.max(1, Math.min(def.lengthDays, Math.ceil((def.endMs - effective) / SEASON_DAY_MS)))
      : 0;
  return {
    id: def.id,
    index: def.index,
    titleEn: def.titleEn,
    titleZh: def.titleZh,
    startMs: def.startMs,
    endMs: def.endMs,
    graceEndMs: def.graceEndMs,
    startDate: def.startDate,
    endDate: def.endDate,
    graceEndDate: def.graceEndDate,
    lastDate: def.lastDate,
    day,
    dayIndex,
    daysLeft,
    phase,
    lengthDays: def.lengthDays,
    badge: def.badge,
  };
}

function seasonDefById(id: number): SeasonDefRuntime {
  return SEASON_BY_ID.get(id) ?? (id <= FIRST_SEASON.id ? FIRST_SEASON : LAST_SEASON);
}

/** Current configured season for a real timestamp. */
export function seasonInfo(nowMs: number = Date.now()): SeasonInfo {
  const safeNow = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  let def = FIRST_SEASON;
  for (const item of SEASON_SEASONS) {
    if (safeNow >= item.startMs) def = item;
  }
  return buildInfo(def, safeNow);
}

/** Info for one stored season id, clamped to its own bounds. */
export function seasonInfoForId(id: number, nowMs: number = Date.now()): SeasonInfo {
  const safeId = Math.max(SEASON_FIRST_ID, Math.trunc(Number.isFinite(id) ? id : SEASON_FIRST_ID));
  return buildInfo(seasonDefById(safeId), nowMs);
}

/** Info for one configured season id, or null when the id is unknown. */
export function seasonDefInfo(id: number, nowMs: number = Date.now()): SeasonInfo | null {
  const def = SEASON_BY_ID.get(id);
  return def ? buildInfo(def, nowMs) : null;
}

/** Previous configured season before the current one, or null for Season 1. */
export function previousSeasonInfo(nowMs: number = Date.now()): SeasonInfo | null {
  const current = seasonInfo(nowMs);
  const index = SEASON_SEASONS.findIndex((s) => s.id === current.id);
  if (index <= 0) return null;
  const prev = SEASON_SEASONS[index - 1];
  return buildInfo(prev, nowMs);
}

/** Season points as a 0..100 percent of the max-point bar. */
export function seasonPercent(points: number): number {
  const safe = Math.max(0, Math.min(MAX_SEASON_VALUE, Number.isFinite(points) ? points : 0));
  if (SEASON_MAX_POINTS <= 0) return 0;
  return Math.max(0, Math.min(100, (safe / SEASON_MAX_POINTS) * 100));
}

export interface SeasonRollover {
  /** Season number whose reached tiers were paid. */
  season: number;
  /** SPARKS paid once on rollover. */
  sparks: number;
}

export interface SeasonState {
  /** Season number this state belongs to. 0 = old save with no season data yet. */
  id: number;
  /** Cumulative season points from real play only. */
  points: number;
  /** Best single play in season points. */
  best: number;
  /** Claimed tier thresholds (values from SEASON_TIER_POINTS), sorted and unique. */
  claimed: number[];
  /** Legacy auto-claim line from older saves; new rollovers do not pay it. */
  rollover: SeasonRollover | null;
}

export function emptySeasonState(id = 0): SeasonState {
  return { id: Math.max(0, Math.min(MAX_SEASON_ID, Math.trunc(id) || 0)), points: 0, best: 0, claimed: [], rollover: null };
}

export function isSeasonTierPoints(value: unknown): value is number {
  return typeof value === 'number' && (SEASON_TIER_POINTS as readonly number[]).includes(value);
}

function sanitizeRollover(raw: unknown): SeasonRollover | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const season = toInt(r.season, 0);
  if (season < 1) return null;
  return {
    season: Math.min(MAX_SEASON_ID, season),
    sparks: clampInt(r.sparks, 0, SEASON_MAX_SPARKS, 0),
  };
}

/** Validate stored season data; broken fields fall back safely and never touch SPARKS. */
export function sanitizeSeason(raw: unknown): SeasonState {
  const out = emptySeasonState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  out.id = clampInt(r.id, 0, MAX_SEASON_ID, 0);
  out.points = clampInt(r.points, 0, MAX_SEASON_VALUE, 0);
  out.best = clampInt(r.best, 0, MAX_SEASON_VALUE, 0);
  if (Array.isArray(r.claimed)) {
    const kept = new Set<number>();
    for (const item of r.claimed) {
      if (isSeasonTierPoints(item)) kept.add(item);
    }
    out.claimed = Array.from(kept).sort((a, b) => a - b);
  }
  out.rollover = sanitizeRollover(r.rollover);
  return out;
}

/** Merge two season states: higher active season wins, same season keeps max/union. */
export function mergeSeason(a: SeasonState, b: SeasonState): SeasonState {
  const sa = sanitizeSeason(a);
  const sb = sanitizeSeason(b);
  if (sa.id !== sb.id) return sa.id > sb.id ? sa : sb;
  const claimed = Array.from(new Set([...sa.claimed, ...sb.claimed])).sort((x, y) => x - y);
  let rollover = sa.rollover ?? sb.rollover;
  if (sa.rollover && sb.rollover) {
    if (sa.rollover.season > sb.rollover.season) rollover = sa.rollover;
    else if (sb.rollover.season > sa.rollover.season) rollover = sb.rollover;
    else if (sb.rollover.sparks > sa.rollover.sparks) rollover = sb.rollover;
  }
  return {
    id: sa.id,
    points: Math.max(sa.points, sb.points),
    best: Math.max(sa.best, sb.best),
    claimed,
    rollover: rollover ? { ...rollover } : null,
  };
}

export function sameSeason(a: SeasonState, b: SeasonState): boolean {
  if (a.id !== b.id || a.points !== b.points || a.best !== b.best) return false;
  if (a.claimed.length !== b.claimed.length) return false;
  for (let i = 0; i < a.claimed.length; i++) if (a.claimed[i] !== b.claimed[i]) return false;
  const ra = a.rollover;
  const rb = b.rollover;
  if (!ra && !rb) return true;
  if (!ra || !rb) return false;
  return ra.season === rb.season && ra.sparks === rb.sparks;
}

/** Reached tiers that still need a claim (thresholds in ascending order). */
export function unclaimedReachedTiers(points: number, claimed: readonly number[]): readonly SeasonTierDef[] {
  const safePoints = Number.isFinite(points) ? points : 0;
  const claimedSet = new Set(claimed);
  return SEASON_TIERS.filter((tier) => safePoints >= tier.points && !claimedSet.has(tier.points));
}

/** SPARKS reachable by a player's points that are not in claimed[] yet. */
export function unclaimedReachedSparks(points: number, claimed: readonly number[]): number {
  return unclaimedReachedTiers(points, claimed).reduce((sum, tier) => sum + tier.sparks, 0);
}

export interface SeasonOpenResult {
  season: SeasonState;
  /** True when a previous season reset to a new season. No SPARKS are auto-paid. */
  rolled: boolean;
  /** True when an old/no-season save was initialized for the current season. */
  initialized: boolean;
  /** Always 0 now: grace claims pay only on explicit claim. Kept for callers. */
  paid: number;
  /** Always 0 now. Kept for callers. */
  paidSeason: number;
  changed: boolean;
}

/**
 * Normalize season state for the current time.
 * - Old save without season data: start at 0 points in the current season, no payout.
 * - Stored season behind the current configured season: reset points/best/claimed
 *   for the new season. No auto-claim and no auto-pay; the old season's earned
 *   rewards are kept in the claim map by SaveStore for the grace window.
 * - Clock behind the stored season: keep the stored progress (never erase rewards).
 * - Unknown legacy ids above the configured seasons reset cleanly to the active season.
 */
export function openSeasonState(state: SeasonState, nowMs: number = Date.now()): SeasonOpenResult {
  const info = seasonInfo(nowMs);
  const clean = sanitizeSeason(state);
  if (clean.id === 0) {
    return {
      season: emptySeasonState(info.id),
      rolled: false,
      initialized: true,
      paid: 0,
      paidSeason: 0,
      changed: true,
    };
  }
  if (clean.id > SEASON_LAST_ID) {
    return {
      season: emptySeasonState(info.id),
      rolled: true,
      initialized: false,
      paid: 0,
      paidSeason: 0,
      changed: true,
    };
  }
  if (clean.id < info.id) {
    return {
      season: emptySeasonState(info.id),
      rolled: true,
      initialized: false,
      paid: 0,
      paidSeason: 0,
      changed: true,
    };
  }
  return {
    season: clean,
    rolled: false,
    initialized: false,
    paid: 0,
    paidSeason: 0,
    changed: !sameSeason(clean, state),
  };
}

/** Add real-play points to the current season state (call after openSeasonState). */
export function addSeasonPoints(state: SeasonState, pointsRaw: number): SeasonState {
  const clean = sanitizeSeason(state);
  const points = clampInt(pointsRaw, 0, MAX_SEASON_VALUE, 0);
  if (points <= 0) return clean;
  return {
    ...clean,
    points: Math.min(MAX_SEASON_VALUE, clean.points + points),
    best: Math.max(clean.best, points),
  };
}

export interface SeasonTierView {
  points: number;
  sparks: number;
  index: number;
  reached: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface SeasonNextTier {
  points: number;
  sparks: number;
  remaining: number;
}

export interface SeasonClaimSnapshot {
  points: number;
  claimed: readonly number[];
}

export interface SeasonGraceView {
  /** Ended season id. */
  seasonId: number;
  info: SeasonInfo;
  points: number;
  claimed: number[];
  tiers: SeasonTierView[];
  /** 'grace' until graceEndMs, then 'closed'. */
  status: 'grace' | 'closed';
}

export interface SeasonView {
  info: SeasonInfo;
  points: number;
  best: number;
  percent: number;
  next: SeasonNextTier | null;
  tiers: SeasonTierView[];
  /** Legacy pending line; null on new rollovers. */
  rollover: SeasonRollover | null;
  /** True when the displayed season is past its end (grace or closed). */
  ended: boolean;
  /** True when the displayed season is past its grace window. */
  closed: boolean;
  /** True when the device clock is behind the stored season. */
  clockBehind: boolean;
  /** Previous ended season kept for the grace window / closed copy. */
  grace: SeasonGraceView | null;
}

function tierViews(points: number, claimed: readonly number[], claimablePhase: boolean): SeasonTierView[] {
  const claimedSet = new Set(claimed);
  return SEASON_TIERS.map((tier, index) => {
    const reached = points >= tier.points;
    const wasClaimed = claimedSet.has(tier.points);
    return {
      points: tier.points,
      sparks: tier.sparks,
      index,
      reached,
      claimed: wasClaimed,
      claimable: claimablePhase && reached && !wasClaimed,
    };
  });
}

/**
 * Everything the Season Track screen shows for one timestamp, save state and
 * optional season claim map. Pure.
 */
export function seasonView(
  state: SeasonState,
  nowMs: number = Date.now(),
  claims: Readonly<Record<string, SeasonClaimSnapshot>> = {},
): SeasonView {
  const now = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  const current = seasonInfo(now);
  const clean = sanitizeSeason(state);
  const storedKnown = clean.id >= SEASON_FIRST_ID && clean.id <= SEASON_LAST_ID;
  const clockBehind = storedKnown && clean.id > current.id;
  const displayId = clean.id === 0 || clean.id < current.id || !storedKnown ? current.id : clean.id;

  let info: SeasonInfo;
  let active: SeasonState;
  if (clockBehind) {
    const def = seasonDefById(displayId);
    info = buildInfo(def, now, true);
    active = clean;
  } else {
    info = current.id === displayId ? current : seasonInfoForId(displayId, now);
    active = clean.id === displayId ? clean : emptySeasonState(displayId);
  }

  const mapEntry = claims[String(displayId)];
  const points = active.points;
  const claimed = Array.from(new Set([...active.claimed, ...(mapEntry?.claimed ?? [])])).sort((a, b) => a - b);
  const ended = info.phase === 'grace' || info.phase === 'closed';
  const closed = info.phase === 'closed';
  const canClaimNow = info.phase === 'active' || info.phase === 'grace' || clockBehind;
  const tiers = tierViews(points, claimed, canClaimNow && !closed);
  const nextDef = info.phase === 'active' || info.phase === 'upcoming' ? (SEASON_TIERS.find((tier) => points < tier.points) ?? null) : null;
  const next: SeasonNextTier | null = nextDef
    ? { points: nextDef.points, sparks: nextDef.sparks, remaining: Math.max(0, nextDef.points - points) }
    : null;

  let grace: SeasonGraceView | null = null;
  const prevDefIndex = SEASON_SEASONS.findIndex((s) => s.id === displayId) - 1;
  const prevDef = prevDefIndex >= 0 ? SEASON_SEASONS[prevDefIndex] : null;
  if (prevDef && !ended) {
    const prevEntry = claims[String(prevDef.id)];
    const prevEndedByClock = now >= prevDef.endMs;
    // Clock-back case: the stored season is ahead, but the preserved claim map
    // still shows the ended season's grace/closed state.
    const prevPreserved = clockBehind && Boolean(prevEntry);
    if (prevEndedByClock || prevPreserved) {
      const effectivePrevNow = clockBehind && prevPreserved ? Math.max(now, prevDef.endMs) : now;
      const prevInfo = buildInfo(prevDef, effectivePrevNow);
      const prevStatus: 'grace' | 'closed' = prevInfo.phase === 'closed' ? 'closed' : 'grace';
      const prevPoints = prevEntry?.points ?? 0;
      const prevClaimed = Array.from(new Set(prevEntry?.claimed ?? [])).sort((a, b) => a - b);
      const prevTiers = tierViews(prevPoints, prevClaimed, prevStatus === 'grace');
      grace = {
        seasonId: prevDef.id,
        info: prevInfo,
        points: prevPoints,
        claimed: prevClaimed,
        tiers: prevTiers,
        status: prevStatus,
      };
    }
  }

  return {
    info,
    points,
    best: active.best,
    percent: seasonPercent(points),
    next,
    tiers,
    rollover: active.id === info.id ? active.rollover : null,
    ended,
    closed,
    clockBehind,
    grace,
  };
}
