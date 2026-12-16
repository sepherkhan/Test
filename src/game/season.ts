/**
 * SEASON TRACK rules. Pure logic: no DOM, no storage, no timers.
 *
 * Fixed values (do not change):
 *   - 28-day seasons in UTC+8.
 *   - Season 1 starts 2026-01-05 00:00 +08:00.
 *   - End = start + 28 days, exclusive.
 *   - Tier points 50 / 150 / 300 / 600 / 1000 / 1600 ->
 *     SPARKS 40 / 60 / 100 / 150 / 220 / 330 (900 SPARKS per season max).
 *
 * Season points come only from real play. A finished play adds its real score
 * as season points (Duel adds one point per 0.1 s of real survival time).
 * Nothing in this module can buy points or award a tier without a claim.
 */

export const SEASON_LENGTH_DAYS = 28;
export const SEASON_DAY_MS = 86_400_000;
export const SEASON_LENGTH_MS = SEASON_LENGTH_DAYS * SEASON_DAY_MS;
export const SEASON_UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 2026-01-05 00:00:00 UTC+8 = 2026-01-04 16:00:00 UTC. */
export const SEASON_EPOCH_MS = Date.UTC(2026, 0, 4, 16, 0, 0);

export interface SeasonTierDef {
  readonly points: number;
  readonly sparks: number;
}

export const SEASON_TIERS: readonly SeasonTierDef[] = Object.freeze([
  Object.freeze({ points: 50, sparks: 40 }),
  Object.freeze({ points: 150, sparks: 60 }),
  Object.freeze({ points: 300, sparks: 100 }),
  Object.freeze({ points: 600, sparks: 150 }),
  Object.freeze({ points: 1000, sparks: 220 }),
  Object.freeze({ points: 1600, sparks: 330 }),
]);

export const SEASON_TIER_POINTS: readonly number[] = Object.freeze(SEASON_TIERS.map((t) => t.points));
export const SEASON_TIER_SPARKS: readonly number[] = Object.freeze(SEASON_TIERS.map((t) => t.sparks));
export const SEASON_MAX_POINTS = 1600;
export const SEASON_MAX_SPARKS = 900;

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

function formatUtc8Date(ms: number): string {
  const d = new Date(ms + SEASON_UTC8_OFFSET_MS);
  const month = `${d.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${d.getUTCDate()}`.padStart(2, '0');
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

export interface SeasonInfo {
  /** 1-based season number: floor((now - epoch) / 28 days) + 1, clamped to 1. */
  id: number;
  /** 0-based season index (id - 1). */
  index: number;
  startMs: number;
  /** Exclusive end timestamp (start + 28 days). */
  endMs: number;
  /** Start date in UTC+8, YYYY-MM-DD. */
  startDate: string;
  /** Exclusive end date in UTC+8, YYYY-MM-DD. */
  endDate: string;
  /** Last playable day in UTC+8, YYYY-MM-DD (one day before the exclusive end). */
  lastDate: string;
  /** 1-based day inside the season (1..28). */
  day: number;
  /** 0-based day inside the season (0..27). */
  dayIndex: number;
  /** Days left, always 1..28 (28 on day 0 / after a rollover). */
  daysLeft: number;
}

function buildInfo(id: number, nowMs: number): SeasonInfo {
  const safeId = Math.max(1, Math.trunc(Number.isFinite(id) ? id : 1));
  const index = safeId - 1;
  const startMs = SEASON_EPOCH_MS + index * SEASON_LENGTH_MS;
  const endMs = startMs + SEASON_LENGTH_MS;
  const safeNow = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  // A wrong device clock before the season start keeps Day 1 and 28 days left.
  const effective = Math.min(endMs - 1, Math.max(startMs, safeNow));
  const dayIndex = Math.max(0, Math.min(SEASON_LENGTH_DAYS - 1, Math.floor((effective - startMs) / SEASON_DAY_MS)));
  const day = dayIndex + 1;
  const daysLeft = Math.max(1, Math.min(SEASON_LENGTH_DAYS, Math.ceil((endMs - effective) / SEASON_DAY_MS)));
  return {
    id: safeId,
    index,
    startMs,
    endMs,
    startDate: formatUtc8Date(startMs),
    endDate: formatUtc8Date(endMs),
    lastDate: formatUtc8Date(endMs - 1),
    day,
    dayIndex,
    daysLeft,
  };
}

/** Season number and day line source for a real timestamp. */
export function seasonInfo(nowMs: number = Date.now()): SeasonInfo {
  const safeNow = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  const rawIndex = Math.floor((safeNow - SEASON_EPOCH_MS) / SEASON_LENGTH_MS);
  // Clock before Season 1: clamp to Season 1, Day 1, 28 days left.
  const index = Math.max(0, rawIndex);
  return buildInfo(index + 1, safeNow);
}

/** Info for one stored season id, clamped to its own bounds (guards a clock moved backwards). */
export function seasonInfoForId(id: number, nowMs: number = Date.now()): SeasonInfo {
  return buildInfo(id, nowMs);
}

/** Season points as a 0..100 percent of the 1600-point bar. */
export function seasonPercent(points: number): number {
  const safe = Math.max(0, Math.min(MAX_SEASON_VALUE, Number.isFinite(points) ? points : 0));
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
  /** Previous-season auto-claim paid line; null when there was no rollover. */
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
  /** True when a past season was auto-claimed and the state reset to the new season. */
  rolled: boolean;
  /** True when an old/no-season save was initialized for the current season. */
  initialized: boolean;
  /** SPARKS paid by this rollover (0 when nothing was reached/owed). */
  paid: number;
  /** Previous season that was paid, or 0. */
  paidSeason: number;
  changed: boolean;
}

/**
 * Normalize season state for the current time.
 * - Old save without season data: start at 0 points in the current season, no payout.
 * - Season ended: auto-claim every reached tier not in claimed[], pay once, show the
 *   pending line, then reset points/best/claimed for the new season.
 * - Clock behind the stored season: keep the stored progress (never erase rewards).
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
  if (clean.id < info.id) {
    const paid = unclaimedReachedSparks(clean.points, clean.claimed);
    const next = emptySeasonState(info.id);
    next.rollover = { season: clean.id, sparks: paid };
    return {
      season: next,
      rolled: true,
      initialized: false,
      paid,
      paidSeason: clean.id,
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

export interface SeasonView {
  info: SeasonInfo;
  points: number;
  best: number;
  percent: number;
  next: SeasonNextTier | null;
  tiers: SeasonTierView[];
  rollover: SeasonRollover | null;
}

/** Everything the Season Track screen shows for one timestamp and state. Pure. */
export function seasonView(state: SeasonState, nowMs: number = Date.now()): SeasonView {
  const now = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  const current = seasonInfo(now);
  const clean = sanitizeSeason(state);
  const clockBehind = clean.id > current.id;
  const info = clockBehind ? seasonInfoForId(clean.id, now) : current;
  const active = clean.id === info.id ? clean : emptySeasonState(info.id);
  const points = active.points;
  const claimed = new Set(active.claimed);
  const tiers: SeasonTierView[] = SEASON_TIERS.map((tier, index) => {
    const reached = points >= tier.points;
    const wasClaimed = claimed.has(tier.points);
    return {
      points: tier.points,
      sparks: tier.sparks,
      index,
      reached,
      claimed: wasClaimed,
      claimable: reached && !wasClaimed,
    };
  });
  const nextDef = SEASON_TIERS.find((tier) => points < tier.points) ?? null;
  const next: SeasonNextTier | null = nextDef
    ? { points: nextDef.points, sparks: nextDef.sparks, remaining: Math.max(0, nextDef.points - points) }
    : null;
  return {
    info,
    points,
    best: active.best,
    percent: seasonPercent(points),
    next,
    tiers,
    rollover: active.id === info.id ? active.rollover : null,
  };
}
