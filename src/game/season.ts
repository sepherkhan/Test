/**
 * SEASON TRACK rules. Pure logic: no DOM, no storage, no timers.
 *
 * 28-day seasons begin at 2026-01-05 00:00 UTC+8 (2026-01-04 16:00 UTC).
 * Points are the player's season score (the best real-play score mirrored in
 * this season). They are never added by daily rewards, purchases or cheats.
 */

import { hubDateKey, hubDayNumber } from './daily';

const DAY_MS = 86_400_000;
/** 2026-01-05 00:00:00 UTC+8. */
export const SEASON_START_MS = Date.UTC(2026, 0, 4, 16, 0, 0);
export const SEASON_LENGTH_DAYS = 28;
export const SEASON_LENGTH_MS = SEASON_LENGTH_DAYS * DAY_MS;

export interface SeasonTier {
  points: number;
  sparks: number;
}

export const SEASON_TIERS: readonly SeasonTier[] = Object.freeze([
  Object.freeze({ points: 50, sparks: 40 }),
  Object.freeze({ points: 150, sparks: 60 }),
  Object.freeze({ points: 300, sparks: 100 }),
  Object.freeze({ points: 600, sparks: 150 }),
  Object.freeze({ points: 1000, sparks: 220 }),
  Object.freeze({ points: 1600, sparks: 330 }),
]);

export const SEASON_TOTAL_SPARKS = 900;

export interface SeasonState {
  id: number;
  pts: number;
  claimed: boolean[];
  newSeen: boolean;
}

export interface BilingualText {
  en: string;
  zh: string;
}

export const SEASON_TEXT = Object.freeze({
  header: Object.freeze({ en: 'Season track', zh: '赛季进度' }),
  claim: Object.freeze({ en: 'Claim rewards', zh: '领取奖励' }),
  note: Object.freeze({ en: 'Free track. No paid tier.', zh: '免费进度，没有付费档位。' }),
  reset: Object.freeze({ en: 'New season. Track reset.', zh: '新赛季已开始，进度已重置。' }),
  claimed: Object.freeze({ en: 'Claimed', zh: '已领取' }),
  ready: Object.freeze({ en: 'Ready', zh: '可领取' }),
  locked: Object.freeze({ en: 'Locked', zh: '未达成' }),
});

/** The literal save default before a season is known. */
export function emptySeason(): SeasonState {
  return { id: -1, pts: 0, claimed: [false, false, false, false, false, false], newSeen: true };
}

/** A clean current-season state for a first install or an explicit progress reset. */
export function freshSeason(nowMs: number = Date.now()): SeasonState {
  return { id: seasonIndex(nowMs), pts: 0, claimed: [false, false, false, false, false, false], newSeen: false };
}

/** Season index for a timestamp: floor(seconds since season 0 start / 28 days). */
export function seasonIndex(nowMs: number = Date.now()): number {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  return Math.floor((safe - SEASON_START_MS) / SEASON_LENGTH_MS);
}

export function seasonStartMs(index: number): number {
  return SEASON_START_MS + Math.trunc(index) * SEASON_LENGTH_MS;
}

export function seasonEndMs(index: number): number {
  return seasonStartMs(index) + SEASON_LENGTH_MS;
}

/** Days left in a season, counted in UTC+8 day keys. */
export function seasonDaysLeft(nowMs: number = Date.now(), index: number = seasonIndex(nowMs)): number {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  const endDay = hubDateKey(seasonEndMs(index));
  const today = hubDateKey(safe);
  return Math.max(0, hubDayNumber(endDay) - hubDayNumber(today));
}

export function seasonDaysText(daysLeft: number): BilingualText {
  const n = Math.max(0, Math.trunc(Number.isFinite(daysLeft) ? daysLeft : 0));
  if (n === 0) return { en: 'Season ends today', zh: '赛季今天结束' };
  if (n === 1) return { en: 'Season ends tomorrow', zh: '赛季明天结束' };
  return { en: `Season ends in ${n} days`, zh: `赛季还剩 ${n} 天结束` };
}

export function seasonPointsText(pts: number): BilingualText {
  const n = Math.max(0, Math.floor(Number.isFinite(pts) ? pts : 0));
  return { en: `${n} pts`, zh: `${n} 分` };
}

/** Reached tiers (indices) for a points total. */
export function reachedSeasonTiers(pts: number): number[] {
  const clean = Math.max(0, Math.floor(Number.isFinite(pts) ? pts : 0));
  const out: number[] = [];
  for (let i = 0; i < SEASON_TIERS.length; i++) {
    if (clean >= SEASON_TIERS[i].points) out.push(i);
  }
  return out;
}

/** Sum of every reached tier that is still unclaimed. */
export function claimableSeasonRewards(
  pts: number,
  claimed: readonly boolean[],
): { tiers: number[]; sparks: number } {
  const tiers = reachedSeasonTiers(pts).filter((i) => claimed[i] !== true);
  const sparks = tiers.reduce((sum, i) => sum + SEASON_TIERS[i].sparks, 0);
  return { tiers, sparks };
}

function toInt(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.max(min, Math.min(max, toInt(value, fallback)));
}

export function sanitizeSeason(raw: unknown): SeasonState {
  const out = emptySeason();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const id = clampInt(r.id, -1, 1_000_000_000, -1);
  const pts = clampInt(r.pts, 0, 1_000_000_000, 0);
  const claimed = out.claimed.slice();
  if (Array.isArray(r.claimed)) {
    for (let i = 0; i < claimed.length; i++) claimed[i] = r.claimed[i] === true;
  }
  return { id, pts, claimed, newSeen: typeof r.newSeen === 'boolean' ? r.newSeen : true };
}

/** Merge two season states: the higher season id wins; same season keeps max pts and claimed OR. */
export function mergeSeason(a: SeasonState, b: SeasonState): SeasonState {
  const left = sanitizeSeason(a);
  const right = sanitizeSeason(b);
  if (left.id !== right.id) return left.id > right.id ? left : right;
  return {
    id: left.id,
    pts: Math.max(left.pts, right.pts),
    claimed: left.claimed.map((v, i) => v || right.claimed[i]),
    newSeen: left.newSeen && right.newSeen,
  };
}

export function sameSeason(a: SeasonState, b: SeasonState): boolean {
  if (a.id !== b.id || a.pts !== b.pts || a.newSeen !== b.newSeen) return false;
  if (a.claimed.length !== b.claimed.length) return false;
  for (let i = 0; i < a.claimed.length; i++) if (a.claimed[i] !== b.claimed[i]) return false;
  return true;
}

/** Forward season change resets; clock moved back keeps the saved season. */
export function reconcileSeason(
  season: SeasonState,
  nowMs: number = Date.now(),
): { season: SeasonState; reset: boolean } {
  const current = seasonIndex(nowMs);
  const clean = sanitizeSeason(season);
  if (clean.id < current) {
    return {
      season: { id: current, pts: 0, claimed: [false, false, false, false, false, false], newSeen: false },
      reset: true,
    };
  }
  return { season: clean, reset: false };
}

/** Mirror a real season score: max(existing mirror, score), after any forward-season reset. */
export function mirrorSeasonScore(
  season: SeasonState,
  scoreRaw: number,
  nowMs: number = Date.now(),
): { season: SeasonState; reset: boolean; changed: boolean } {
  const score = Math.max(0, Math.floor(Number.isFinite(scoreRaw) ? scoreRaw : 0));
  const rec = reconcileSeason(season, nowMs);
  const next: SeasonState = {
    ...rec.season,
    claimed: rec.season.claimed.slice(),
    pts: Math.max(rec.season.pts, score),
  };
  return { season: next, reset: rec.reset, changed: !sameSeason(sanitizeSeason(season), next) };
}

/** Parse an optional current-season score from a server payload (id must match the current season). */
export function parseServerSeasonScore(
  raw: unknown,
  currentId: number,
): { id: number; score: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  let id: unknown = r.seasonId;
  let score: unknown = r.seasonScore;
  const nested = r.season ?? r.currentSeason;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const n = nested as Record<string, unknown>;
    if (id === undefined) id = n.id;
    if (score === undefined) score = n.score ?? n.pts;
  }
  const safeId = typeof id === 'number' && Number.isFinite(id) ? Math.trunc(id) : NaN;
  const safeScore = typeof score === 'number' && Number.isFinite(score) && score >= 0 ? Math.floor(score) : NaN;
  if (!Number.isFinite(safeId) || !Number.isFinite(safeScore) || safeId !== Math.trunc(currentId)) return null;
  return { id: safeId, score: safeScore };
}
