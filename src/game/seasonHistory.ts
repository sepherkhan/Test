/**
 * SEASON HISTORY + SEASON CLAIM MAP + SEASON ARCHIVE. Pure rules plus the
 * four nd.st.* keys.
 *
 * Keys:
 *   nd.st.seasons      seasons-played counter for the current season (resets fresh)
 *   nd.st.seasonBest   best tier count for the current season (resets fresh)
 *   nd.st.seasonClaims JSON map: seasonId -> { points, claimed[] }
 *   nd.st.archive      JSON map: seasonId -> finished season result
 *
 * The map keeps the ended season's claim entry until its grace window ends.
 * After grace the ended season's entry is archived and removed, so unclaimed
 * tiers are gone. Old numeric values stay readable without crashing and are
 * never rewritten on read.
 */

import {
  SEASON_LAST_ID,
  SEASON_TIERS,
  sanitizeSeason,
  seasonDefInfo,
  seasonInfo,
  unclaimedReachedTiers,
  type SeasonState,
} from './season';

export const SEASON_HISTORY_KEYS = Object.freeze({
  seasons: 'nd.st.seasons',
  seasonClaims: 'nd.st.seasonClaims',
  seasonBest: 'nd.st.seasonBest',
  archive: 'nd.st.archive',
} as const);

export interface SeasonHistory {
  seasons: number;
  seasonClaims: number;
  seasonBest: number;
}

export interface SeasonClaimEntry {
  points: number;
  claimed: number[];
}

export type SeasonClaimsMap = Record<string, SeasonClaimEntry>;

export interface SeasonArchiveEntry {
  id: number;
  titleEn: string;
  titleZh: string;
  points: number;
  best: number;
  claimed: number[];
  badge: boolean;
  badgeEarned: boolean;
}

export type SeasonArchiveMap = Record<string, SeasonArchiveEntry>;

const MAX_COUNTER = 1_000_000_000;
const MAX_SEASON_ID = 1_000_000_000;
const TOP_TIER_POINTS = SEASON_TIERS[SEASON_TIERS.length - 1]?.points ?? 1600;

function toCounter(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_COUNTER, Math.trunc(n));
}

function toInt(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_COUNTER, Math.trunc(n));
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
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

function writeRaw(storage: Storage | null, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    /* Storage blocked or full: values stay at the stored value. */
  }
}

function removeRaw(storage: Storage | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* Storage blocked. */
  }
}

function seasonTitleFor(id: number, nowMs: number): { titleEn: string; titleZh: string } {
  const info = seasonDefInfo(id, nowMs);
  return {
    titleEn: info?.titleEn ?? `Season ${id}`,
    titleZh: info?.titleZh ?? `第 ${id} 赛季`,
  };
}

function badgeIdsForSeason(id: number, badgeIds: readonly string[]): boolean {
  const prefix = `season${id}_`;
  return badgeIds.some((badgeId) => typeof badgeId === 'string' && badgeId.startsWith(prefix));
}

function badgeEarnedFor(
  id: number,
  points: number,
  claimed: readonly number[],
  badgeIds: readonly string[],
  nowMs: number,
): boolean {
  const def = seasonDefInfo(id, nowMs);
  const defBadge = def?.badge ?? null;
  if (defBadge && badgeIds.includes(defBadge.id)) return true;
  if (badgeIdsForSeason(id, badgeIds)) return true;
  if (defBadge) return claimed.includes(defBadge.tier);
  return points >= TOP_TIER_POINTS || claimed.includes(TOP_TIER_POINTS);
}

function normalizeArchiveEntry(
  id: number,
  raw: unknown,
  nowMs: number = 0,
): SeasonArchiveEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rawId = r.id ?? r.seasonId ?? r.season;
  const parsedId = typeof rawId === 'number' && Number.isFinite(rawId) ? Math.trunc(rawId) : id;
  if (parsedId <= 0 || parsedId > MAX_SEASON_ID) return null;
  const defaults = seasonTitleFor(parsedId, nowMs);
  const titleEn = typeof r.titleEn === 'string' && r.titleEn.trim() !== '' ? r.titleEn : defaults.titleEn;
  const titleZh = typeof r.titleZh === 'string' && r.titleZh.trim() !== '' ? r.titleZh : defaults.titleZh;
  const points = Math.max(0, toInt(r.points));
  const best = Math.max(points, toInt(r.best));
  const valid = new Set<number>();
  if (Array.isArray(r.claimed)) {
    for (const item of r.claimed) {
      if (typeof item === 'number' && SEASON_TIERS.some((tier) => tier.points === item)) valid.add(item);
    }
  }
  const claimed = Array.from(valid).sort((a, b) => a - b);
  let earned = false;
  for (const key of ['badgeEarned', 'earnedBadge', 'hasBadge', 'badge'] as const) {
    const v = r[key];
    if (typeof v === 'boolean') earned = earned || v;
    else if (typeof v === 'number') earned = earned || v > 0;
    else if (typeof v === 'string' && v.trim() !== '') earned = true;
    else if (v && typeof v === 'object') earned = true;
  }
  if (!earned) {
    const badgeId = typeof r.badgeId === 'string' ? r.badgeId : '';
    const badges = Array.isArray(r.badges) ? r.badges : [];
    earned =
      (badgeId !== '' && badgeId.startsWith(`season${parsedId}_`)) ||
      badges.some((item) => typeof item === 'string' && item.startsWith(`season${parsedId}_`)) ||
      points >= TOP_TIER_POINTS ||
      claimed.includes(TOP_TIER_POINTS);
  }
  return {
    id: parsedId,
    titleEn,
    titleZh,
    points,
    best,
    claimed,
    badge: earned,
    badgeEarned: earned,
  };
}

/** Read the finished-season archive. Missing or malformed data reads as an empty map. */
export function readSeasonArchive(storage: Storage | null = storageOrNull()): SeasonArchiveMap {
  const raw = readRaw(storage, SEASON_HISTORY_KEYS.archive);
  if (raw === null || raw.trim() === '') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  const out: SeasonArchiveMap = {};
  const ingest = (id: number, value: unknown): void => {
    const entry = normalizeArchiveEntry(id, value);
    if (!entry) return;
    out[String(entry.id)] = entry;
  };
  if (Array.isArray(parsed)) {
    for (const item of parsed) ingest(0, item);
  } else if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      const keyId = toInt(key);
      if (keyId > 0) ingest(keyId, value);
      else if (value && typeof value === 'object' && !Array.isArray(value)) ingest(0, value);
    }
  }
  return out;
}

/** Write the archive map newest-first by season id. An empty map removes the key. */
export function writeSeasonArchiveMap(
  map: SeasonArchiveMap,
  storage: Storage | null = storageOrNull(),
): void {
  if (!storage) return;
  const ids = Object.keys(map)
    .map((key) => toInt(key))
    .filter((id) => id > 0 && id <= MAX_SEASON_ID)
    .sort((a, b) => b - a);
  if (ids.length === 0) {
    removeRaw(storage, SEASON_HISTORY_KEYS.archive);
    return;
  }
  const out: SeasonArchiveMap = {};
  for (const id of ids) {
    const entry = map[String(id)];
    if (!entry) continue;
    const normalized = normalizeArchiveEntry(id, entry);
    if (!normalized) continue;
    out[String(id)] = normalized;
  }
  if (Object.keys(out).length === 0) {
    removeRaw(storage, SEASON_HISTORY_KEYS.archive);
    return;
  }
  writeRaw(storage, SEASON_HISTORY_KEYS.archive, JSON.stringify(out));
}

/** Return archived seasons in display order: newest season first. */
export function archivedSeasonsNewestFirst(
  storage: Storage | null = storageOrNull(),
): SeasonArchiveEntry[] {
  const map = readSeasonArchive(storage);
  return Object.values(map).sort((a, b) => b.id - a.id);
}

/** Save one finished season snapshot, preserving earlier archive rows. */
export function archiveSeasonResult(
  id: number,
  snapshot: SeasonClaimEntry,
  nowMs: number,
  storage: Storage | null = storageOrNull(),
  badgeIds: readonly string[] = [],
  bestRaw: number = snapshot.points,
): void {
  if (!storage) return;
  const seasonId = toInt(id);
  if (seasonId <= 0 || seasonId > MAX_SEASON_ID) return;
  const map = readSeasonArchive(storage);
  const existing = map[String(seasonId)];
  const points = Math.max(existing?.points ?? 0, Math.max(0, toInt(snapshot.points)));
  const claimedSet = new Set<number>([...(existing?.claimed ?? []), ...snapshot.claimed]);
  const claimed = Array.from(claimedSet).sort((a, b) => a - b);
  const titles = seasonTitleFor(seasonId, nowMs);
  const earned = badgeEarnedFor(seasonId, points, claimed, badgeIds, nowMs) || Boolean(existing?.badgeEarned);
  map[String(seasonId)] = {
    id: seasonId,
    titleEn: existing?.titleEn && existing.titleEn !== `Season ${seasonId}` ? existing.titleEn : titles.titleEn,
    titleZh: existing?.titleZh && existing.titleZh !== `第 ${seasonId} 赛季` ? existing.titleZh : titles.titleZh,
    points,
    best: Math.max(points, existing?.best ?? 0, toInt(bestRaw)),
    claimed,
    badge: earned,
    badgeEarned: earned,
  };
  writeSeasonArchiveMap(map, storage);
}

/** Missing keys read as 0; no key is created by reading. */
export function readSeasonHistory(storage: Storage | null = storageOrNull()): SeasonHistory {
  if (!storage) return { seasons: 0, seasonClaims: 0, seasonBest: 0 };
  const rawClaims = readRaw(storage, SEASON_HISTORY_KEYS.seasonClaims);
  let seasonClaims = 0;
  if (rawClaims !== null && rawClaims.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(rawClaims);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        seasonClaims = Object.values(parsed as Record<string, unknown>).reduce<number>((sum, entry) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return sum;
          const claimed = (entry as Record<string, unknown>).claimed;
          return sum + (Array.isArray(claimed) ? new Set<unknown>(claimed).size : 0);
        }, 0);
      } else {
        // Old key stored a plain total count; keep it readable.
        seasonClaims = toCounter(parsed);
      }
    } catch {
      seasonClaims = toCounter(rawClaims);
    }
  }
  return {
    seasons: toCounter(readRaw(storage, SEASON_HISTORY_KEYS.seasons)),
    seasonClaims: Math.min(MAX_COUNTER, seasonClaims),
    seasonBest: toCounter(readRaw(storage, SEASON_HISTORY_KEYS.seasonBest)),
  };
}

/** Read the season claim map. Old scalar values read as an empty map. */
export function readSeasonClaimsMap(storage: Storage | null = storageOrNull()): SeasonClaimsMap {
  const raw = readRaw(storage, SEASON_HISTORY_KEYS.seasonClaims);
  if (raw === null || raw.trim() === '') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: SeasonClaimsMap = {};
  const keys = Object.keys(parsed as Record<string, unknown>)
    .map((key) => toInt(key))
    .filter((id) => id > 0)
    .sort((a, b) => a - b);
  for (const id of keys) {
    const entry = (parsed as Record<string, unknown>)[String(id)];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const r = entry as Record<string, unknown>;
    const valid = new Set<number>();
    if (Array.isArray(r.claimed)) {
      for (const item of r.claimed) {
        if (typeof item === 'number' && SEASON_TIERS.some((tier) => tier.points === item)) valid.add(item);
      }
    }
    out[String(id)] = {
      points: toInt(r.points),
      claimed: Array.from(valid).sort((a, b) => a - b),
    };
  }
  return out;
}

/** Write the claim map in sorted season-id order. An empty map removes the key. */
export function writeSeasonClaimsMap(map: SeasonClaimsMap, storage: Storage | null = storageOrNull()): void {
  if (!storage) return;
  const ids = Object.keys(map)
    .map((key) => toInt(key))
    .filter((id) => id > 0)
    .sort((a, b) => a - b);
  if (ids.length === 0) {
    removeRaw(storage, SEASON_HISTORY_KEYS.seasonClaims);
    return;
  }
  const out: SeasonClaimsMap = {};
  for (const id of ids) {
    const entry = map[String(id)];
    if (!entry) continue;
    const valid = new Set<number>();
    for (const item of entry.claimed) {
      if (typeof item === 'number' && SEASON_TIERS.some((tier) => tier.points === item)) valid.add(item);
    }
    out[String(id)] = {
      points: Math.max(0, toInt(entry.points)),
      claimed: Array.from(valid).sort((a, b) => a - b),
    };
  }
  writeRaw(storage, SEASON_HISTORY_KEYS.seasonClaims, JSON.stringify(out));
}

/** Pure: counters after one successful tier claim (legacy helper kept readable). */
export function claimSeasonHistory(current: SeasonHistory): SeasonHistory {
  return {
    seasons: toCounter(current.seasons),
    seasonClaims: toCounter(toCounter(current.seasonClaims) + 1),
    seasonBest: toCounter(current.seasonBest),
  };
}

/** Pure: counters after one rollover from an ended season (legacy helper). */
export function rolloverSeasonHistory(current: SeasonHistory, endedRaw: SeasonState): SeasonHistory {
  const ended = sanitizeSeason(endedRaw);
  const base: SeasonHistory = {
    seasons: toCounter(current.seasons),
    seasonClaims: toCounter(current.seasonClaims),
    seasonBest: toCounter(current.seasonBest),
  };
  if (ended.id <= 0) return base;

  const reachedPoints = SEASON_TIERS.filter((tier) => ended.points >= tier.points).map((tier) => tier.points);
  const claimedInEnded = new Set([...ended.claimed, ...reachedPoints]).size;
  const autoClaimed = unclaimedReachedTiers(ended.points, ended.claimed).length;
  const played = ended.points >= 1;

  return {
    seasons: toCounter(base.seasons + (played ? 1 : 0)),
    seasonClaims: toCounter(base.seasonClaims + autoClaimed),
    seasonBest: Math.max(base.seasonBest, claimedInEnded),
  };
}

/** Legacy helper: record one rollover counter row. Kept for old callers; new flow uses resetHistoryForNewSeason. */
export function recordSeasonRollover(ended: SeasonState, storage: Storage | null = storageOrNull()): SeasonHistory {
  const current = readSeasonHistory(storage);
  const next = rolloverSeasonHistory(current, ended);
  if (next.seasons !== current.seasons) writeRaw(storage, SEASON_HISTORY_KEYS.seasons, String(next.seasons));
  if (next.seasonClaims !== current.seasonClaims) {
    writeRaw(storage, SEASON_HISTORY_KEYS.seasonClaims, String(next.seasonClaims));
  }
  if (next.seasonBest !== current.seasonBest) writeRaw(storage, SEASON_HISTORY_KEYS.seasonBest, String(next.seasonBest));
  return next;
}

/** Legacy helper: record one tier claim in the old counters. */
export function recordSeasonClaim(storage: Storage | null = storageOrNull()): SeasonHistory {
  const current = readSeasonHistory(storage);
  const next = claimSeasonHistory(current);
  if (next.seasonClaims !== current.seasonClaims) {
    writeRaw(storage, SEASON_HISTORY_KEYS.seasonClaims, String(next.seasonClaims));
  }
  return next;
}

/**
 * First open of a new season:
 * - reset nd.st.seasons and nd.st.seasonBest fresh for the new season;
 * - start a new nd.st.seasonClaims entry for the new season;
 * - keep the previous season's entry only while its grace window is open.
 */
export function resetHistoryForNewSeason(
  previousRaw: SeasonState,
  newId: number,
  nowMs: number,
  storage: Storage | null = storageOrNull(),
  badgeIds: readonly string[] = [],
): void {
  if (!storage) return;
  const previous = sanitizeSeason(previousRaw);
  const map = readSeasonClaimsMap(storage);
  const prevDef = seasonDefInfo(previous.id, nowMs);
  const now = Number.isFinite(nowMs) ? Math.trunc(nowMs) : 0;

  // Drop entries that are neither the new active season nor the previous grace season.
  for (const key of Object.keys(map)) {
    const id = toInt(key);
    if (id !== previous.id && id !== newId) delete map[key];
  }

  if (prevDef && now < prevDef.graceEndMs) {
    const existing = map[String(previous.id)];
    const claimed = Array.from(new Set([...(existing?.claimed ?? []), ...previous.claimed])).sort((a, b) => a - b);
    map[String(previous.id)] = {
      points: Math.max(existing?.points ?? 0, previous.points),
      claimed,
    };
  } else {
    const existing = map[String(previous.id)];
    if (previous.id > 0 && previous.id <= SEASON_LAST_ID) {
      const claimed = Array.from(new Set([...(existing?.claimed ?? []), ...previous.claimed])).sort((a, b) => a - b);
      archiveSeasonResult(
        previous.id,
        {
          points: Math.max(existing?.points ?? 0, previous.points),
          claimed,
        },
        now,
        storage,
        badgeIds,
        Math.max(existing?.points ?? 0, previous.best),
      );
    }
    delete map[String(previous.id)];
  }
  map[String(newId)] = { points: 0, claimed: [] };

  writeRaw(storage, SEASON_HISTORY_KEYS.seasons, '0');
  writeRaw(storage, SEASON_HISTORY_KEYS.seasonBest, '0');
  writeSeasonClaimsMap(map, storage);
}

/** Remove ended-season claim entries once their grace window has closed. */
export function cleanupExpiredSeasonClaims(
  activeId: number,
  nowMs: number,
  storage: Storage | null = storageOrNull(),
  badgeIds: readonly string[] = [],
): boolean {
  if (!storage) return false;
  const now = Number.isFinite(nowMs) ? Math.trunc(nowMs) : 0;
  const map = readSeasonClaimsMap(storage);
  const activeInfo = seasonInfo(now);
  let changed = false;
  for (const key of Object.keys(map)) {
    const id = toInt(key);
    if (id <= 0) continue;
    if (id > SEASON_LAST_ID) {
      delete map[key];
      changed = true;
      continue;
    }
    const def = seasonDefInfo(id, now);
    if (!def || now < def.graceEndMs) continue;
    // The active season stays in the map while it is active or in grace;
    // the final configured season is archived once it is closed past grace.
    if (id === activeId && activeInfo.id === id && activeInfo.phase !== 'closed') continue;
    archiveSeasonResult(
      id,
      {
        points: map[key].points,
        claimed: map[key].claimed,
      },
      now,
      storage,
      badgeIds,
      map[key].points,
    );
    delete map[key];
    changed = true;
  }
  if (changed) writeSeasonClaimsMap(map, storage);
  return changed;
}

/**
 * Save one successful claim into the map. The active season's fresh best
 * counter follows its claim count. Grace-season claims do not change the new
 * season's best.
 */
export function recordSeasonClaimInMap(
  seasonId: number,
  points: number,
  claimed: readonly number[],
  activeId: number,
  storage: Storage | null = storageOrNull(),
): void {
  if (!storage) return;
  const map = readSeasonClaimsMap(storage);
  const key = String(seasonId);
  const existing = map[key];
  const merged = Array.from(new Set([...(existing?.claimed ?? []), ...claimed])).sort((a, b) => a - b);
  map[key] = {
    points: Math.max(existing?.points ?? 0, Math.max(0, toInt(points))),
    claimed: merged,
  };
  writeSeasonClaimsMap(map, storage);
  if (seasonId === activeId) {
    const currentBest = toCounter(readRaw(storage, SEASON_HISTORY_KEYS.seasonBest));
    const nextBest = Math.min(MAX_COUNTER, Math.max(currentBest, merged.length));
    if (nextBest !== currentBest) writeRaw(storage, SEASON_HISTORY_KEYS.seasonBest, String(nextBest));
  }
}

/** Remove one season's claim entry (test/cleanup helper). */
export function removeSeasonClaimEntry(seasonId: number, storage: Storage | null = storageOrNull()): void {
  const map = readSeasonClaimsMap(storage);
  if (!map[String(seasonId)]) return;
  delete map[String(seasonId)];
  writeSeasonClaimsMap(map, storage);
}

/** Read a single season's claim entry, or null when absent. */
export function readSeasonClaimEntry(
  seasonId: number,
  storage: Storage | null = storageOrNull(),
): SeasonClaimEntry | null {
  return readSeasonClaimsMap(storage)[String(seasonId)] ?? null;
}

/** Current active configured season id for callers without a timestamp. */
export function activeSeasonId(nowMs?: number): number {
  return seasonInfo(nowMs ?? 0).id;
}
