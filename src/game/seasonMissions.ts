/**
 * PASS L item 7: SEASONAL MISSION CHAIN.
 *
 * Four missions per configured season (SEASON_CONFIG seasons 1 and 2):
 *   M1 sparks100: earn 100 SPARKS this season
 *   M2 clear10:   clear 10 campaign levels this season
 *   M3 star30:    earn 30 campaign stars this season
 *   M4 tier6:     reach tier 6 (1600 points) this season
 *
 * Badge only: 0 SPARKS, no crate, no currency, no odds change. Existing season
 * tier rewards (900 SPARKS) are not touched.
 *
 * Storage is one local key, `nd.st.seasonMissions`:
 *   { seasonId, claimed: [mission ids], badge: true|false,
 *     progress: { sparks, clears, stars }, sparksBase, earnedBadges }
 * - `seasonId`, `claimed` and `badge` are the chain state for the current season.
 * - `progress` and `sparksBase` record real in-season counts because the repo
 *   has no per-season SPARKS, clear or star snapshot fields (all existing
 *   stats are lifetime counters).
 * - `earnedBadges` keeps owned badges across a season rollover so the Season 1
 *   badge stays owned in Season 2.
 * SAVE_VERSION stays 3.
 *
 * No progress counts after season end; active and grace phases can claim the
 * badge once all four missions are complete. Grace only opens claims.
 */

import {
  SEASON_CONFIG,
  SEASON_LAST_ID,
  seasonDefInfo,
  seasonInfo,
  type SeasonInfo,
} from './season';

export const SEASON_MISSIONS_KEY = 'nd.st.seasonMissions';

export const SEASON_MISSION_IDS = ['sparks100', 'clear10', 'star30', 'tier6'] as const;
export type SeasonMissionId = (typeof SEASON_MISSION_IDS)[number];

const TIER6_TARGET = SEASON_CONFIG.tiers[SEASON_CONFIG.tiers.length - 1].points;
const MISSION_ID_SET: ReadonlySet<string> = new Set(SEASON_MISSION_IDS);

export const SEASON_MISSION_TARGETS = Object.freeze({
  sparks100: 100,
  clear10: 10,
  star30: 30,
  tier6: TIER6_TARGET,
} as const satisfies Record<SeasonMissionId, number>);

export interface SeasonMissionBadge {
  readonly id: string;
  readonly seasonId: number;
  readonly nameEn: string;
  readonly nameZh: string;
  readonly descEn: string;
  readonly descZh: string;
}

const MISSION_BADGES: readonly SeasonMissionBadge[] = Object.freeze([
  Object.freeze({
    seasonId: 1,
    id: 'season1_first_light_badge',
    nameEn: 'First Light Badge',
    nameZh: '初光徽章',
    descEn: 'Earned by finishing all Season 1 missions.',
    descZh: '完成第 1 赛季全部任务获得。',
  }),
  Object.freeze({
    seasonId: 2,
    id: 'season2_deep_tide_badge',
    nameEn: 'Deep Tide Badge',
    nameZh: '潮汐徽章',
    descEn: 'Earned by finishing all Season 2 missions.',
    descZh: '完成第 2 赛季全部任务获得。',
  }),
]);

const CONFIGURED_SEASON_IDS: ReadonlySet<number> = new Set(SEASON_CONFIG.seasons.map((season) => season.id));

export const SEASON_MISSION_COPY = Object.freeze({
  en: Object.freeze({
    title: 'Season missions',
    claim: 'Claim badge',
    earned: 'Badge earned',
    completed: 'Completed',
    progressLabel: 'Progress',
    missions: Object.freeze({
      sparks100: 'Earn 100 SPARKS this season.',
      clear10: 'Clear 10 levels this season.',
      star30: 'Earn 30 stars this season.',
      tier6: 'Reach tier 6 this season.',
    } as const satisfies Record<SeasonMissionId, string>),
  }),
  zh: Object.freeze({
    title: '赛季任务',
    claim: '领取徽章',
    earned: '已获得徽章',
    completed: '已完成',
    progressLabel: '进度',
    missions: Object.freeze({
      sparks100: '本赛季获得 100 火花。',
      clear10: '本赛季通关 10 个关卡。',
      star30: '本赛季获得 30 颗星。',
      tier6: '本赛季达到第 6 档。',
    } as const satisfies Record<SeasonMissionId, string>),
  }),
});

export interface SeasonMissionProgress {
  sparks: number;
  clears: number;
  stars: number;
}

export interface SeasonMissionsState {
  /** Season the current chain belongs to. */
  seasonId: number;
  /** Mission ids claimed for the current season (all four after a badge claim). */
  claimed: string[];
  /** True once the current season badge is owned. */
  badge: boolean;
  /** Real in-season progress counts, capped at their targets. */
  progress: SeasonMissionProgress;
  /** saved stats.sparksEarned when this season's SPARKS count started. */
  sparksBase: number;
  /** Badge ids owned across seasons; kept on rollover. */
  earnedBadges: string[];
}

export interface SeasonMissionsContext {
  sparksEarned: number;
  seasonPoints: number;
}

export interface SeasonMissionRow {
  id: SeasonMissionId;
  labelEn: string;
  labelZh: string;
  value: number;
  target: number;
  progressLabel: string;
  progressAria: string;
  done: boolean;
  ariaLabel: string;
}

export interface SeasonMissionsView {
  seasonId: number;
  titleEn: string;
  titleZh: string;
  badge: SeasonMissionBadge;
  rows: SeasonMissionRow[];
  allDone: boolean;
  earned: boolean;
  canClaim: boolean;
  earnedBadges: SeasonMissionBadge[];
  phase: SeasonInfo['phase'];
  screenReaderLabel: string;
  badgeAriaLabel: string;
}

export interface SeasonMissionClaimOutcome {
  ok: boolean;
  badgeId: string;
  badgeEn: string;
  badgeZh: string;
  seasonId: number;
  sparks: 0;
  reason?: 'already' | 'not_ready' | 'closed' | 'invalid';
}

export interface SeasonMissionClearInput {
  clears?: number;
  stars?: number;
  sparksEarned: number;
  sparksBefore?: number;
}

const MAX_COUNTER = 1_000_000_000;

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked (private mode). */
  }
  return null;
}

function readRaw(storage: Storage | null): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(SEASON_MISSIONS_KEY);
  } catch {
    return null;
  }
}

function writeRaw(storage: Storage | null, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(SEASON_MISSIONS_KEY, value);
  } catch {
    /* Storage blocked or full: memory state still works. */
  }
}

function toCount(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(MAX_COUNTER, Math.trunc(n)));
}

function addCapped(current: number, delta: number, target: number): number {
  const currentSafe = Math.max(0, Math.min(target, toCount(current, 0)));
  const amount = typeof delta === 'number' && Number.isFinite(delta) && delta > 0 ? Math.trunc(delta) : 0;
  return Math.max(0, Math.min(target, currentSafe + amount));
}

export function seasonMissionBadge(seasonId: number): SeasonMissionBadge | null {
  if (!Number.isFinite(seasonId)) return null;
  const id = Math.trunc(seasonId);
  if (!CONFIGURED_SEASON_IDS.has(id)) return null;
  return MISSION_BADGES.find((badge) => badge.seasonId === id) ?? null;
}

function badgeById(badgeId: string): SeasonMissionBadge | null {
  return MISSION_BADGES.find((badge) => badge.id === badgeId) ?? null;
}

function mergeEarnedBadges(...lists: unknown[]): string[] {
  const out: string[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const rawId of list) {
      if (typeof rawId !== 'string') continue;
      if (!badgeById(rawId)) continue;
      if (!out.includes(rawId)) out.push(rawId);
    }
  }
  return out.sort((a, b) => (badgeById(a)?.seasonId ?? 0) - (badgeById(b)?.seasonId ?? 0));
}

function emptyForInfo(info: SeasonInfo, sparksBase: number): SeasonMissionsState {
  return {
    seasonId: info.id,
    claimed: [],
    badge: false,
    progress: { sparks: 0, clears: 0, stars: 0 },
    sparksBase: Math.max(0, Math.min(MAX_COUNTER, toCount(sparksBase, 0))),
    earnedBadges: [],
  };
}

export function emptySeasonMissions(nowMs: number = Date.now(), sparksEarned = 0): SeasonMissionsState {
  return emptyForInfo(seasonInfo(nowMs), sparksEarned);
}

function parseRaw(raw: string | null): unknown {
  if (raw === null || raw.trim() === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

interface NormalizedState {
  state: SeasonMissionsState;
  reset: boolean;
}

function sanitizeClaimed(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const kept: string[] = [];
  for (const id of SEASON_MISSION_IDS) {
    if (raw.includes(id) && MISSION_ID_SET.has(id)) kept.push(id);
  }
  return kept;
}

function normalizeState(
  parsed: unknown,
  nowMs: number,
  sparksEarnedRaw: number,
  baselineOverride?: number,
): NormalizedState {
  const info = seasonInfo(nowMs);
  const sparksEarned = toCount(sparksEarnedRaw, 0);
  const fallbackBase = baselineOverride === undefined ? sparksEarned : toCount(baselineOverride, sparksEarned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { state: emptyForInfo(info, fallbackBase), reset: false };
  }
  const r = parsed as Record<string, unknown>;
  const rawSeasonId = toCount(r.seasonId, 0);
  const rawBadge = r.badge === true;
  const earnedBadges = mergeEarnedBadges(r.earnedBadges);
  if (rawBadge) {
    const oldBadge = seasonMissionBadge(rawSeasonId);
    if (oldBadge && !earnedBadges.includes(oldBadge.id)) {
      earnedBadges.push(oldBadge.id);
      earnedBadges.sort((a, b) => (badgeById(a)?.seasonId ?? 0) - (badgeById(b)?.seasonId ?? 0));
    }
  }

  if (rawSeasonId !== info.id || rawSeasonId < 1 || rawSeasonId > SEASON_LAST_ID) {
    // Different or missing season: clear chain progress and current badge state,
    // keep already earned badge history, then start the new season clean.
    const next = emptyForInfo(info, fallbackBase);
    next.earnedBadges = earnedBadges;
    return { state: next, reset: rawSeasonId > 0 && rawSeasonId !== info.id };
  }

  const currentBadge = seasonMissionBadge(info.id);
  const badgeEarned = rawBadge || Boolean(currentBadge && earnedBadges.includes(currentBadge.id));
  if (badgeEarned && currentBadge && !earnedBadges.includes(currentBadge.id)) {
    earnedBadges.push(currentBadge.id);
    earnedBadges.sort((a, b) => (badgeById(a)?.seasonId ?? 0) - (badgeById(b)?.seasonId ?? 0));
  }
  const rawProgress =
    r.progress && typeof r.progress === 'object' && !Array.isArray(r.progress)
      ? (r.progress as Record<string, unknown>)
      : {};
  let sparksBase =
    r.sparksBase === undefined || r.sparksBase === null ? fallbackBase : toCount(r.sparksBase, fallbackBase);
  sparksBase = Math.max(0, Math.min(sparksBase, sparksEarned));
  const progress: SeasonMissionProgress = {
    sparks: Math.min(SEASON_MISSION_TARGETS.sparks100, toCount(rawProgress.sparks, 0)),
    clears: Math.min(SEASON_MISSION_TARGETS.clear10, toCount(rawProgress.clears, 0)),
    stars: Math.min(SEASON_MISSION_TARGETS.star30, toCount(rawProgress.stars, 0)),
  };
  return {
    state: {
      seasonId: info.id,
      claimed: sanitizeClaimed(r.claimed),
      badge: badgeEarned,
      progress,
      sparksBase,
      earnedBadges,
    },
    reset: false,
  };
}

function activeProgress(state: SeasonMissionsState, sparksEarnedRaw: number, phase: SeasonInfo['phase']): SeasonMissionsState {
  if (phase !== 'active') return state;
  const live = Math.max(
    0,
    Math.min(SEASON_MISSION_TARGETS.sparks100, toCount(sparksEarnedRaw, 0) - state.sparksBase),
  );
  if (live <= state.progress.sparks) return state;
  return { ...state, progress: { ...state.progress, sparks: live } };
}

/** Read the stored state (or clean zeros) without writing a key. */
export function readSeasonMissions(
  nowMs: number = Date.now(),
  sparksEarned = 0,
  storage?: Storage | null,
): SeasonMissionsState {
  const store = storage === undefined ? storageOrNull() : storage;
  const normalized = normalizeState(parseRaw(readRaw(store)), nowMs, sparksEarned).state;
  return activeProgress(normalized, sparksEarned, seasonInfo(nowMs).phase);
}

export interface SeasonMissionsSyncResult {
  state: SeasonMissionsState;
  changed: boolean;
  reset: boolean;
}

/**
 * Reconcile stored state for the current season. Before Season 1 starts no key
 * is written, so pre-season SPARKS can never count once the season opens.
 */
export function syncSeasonMissions(
  nowMs: number = Date.now(),
  sparksEarned = 0,
  storage?: Storage | null,
): SeasonMissionsSyncResult {
  const store = storage === undefined ? storageOrNull() : storage;
  const raw = readRaw(store);
  const info = seasonInfo(nowMs);
  if (raw === null && info.phase === 'upcoming') {
    return { state: emptyForInfo(info, sparksEarned), changed: false, reset: false };
  }
  const parsed = parseRaw(raw);
  const normalized = normalizeState(parsed, nowMs, sparksEarned);
  const state = activeProgress(normalized.state, sparksEarned, info.phase);
  if (raw !== null && parsed === null && info.phase === 'upcoming') {
    return { state, changed: false, reset: normalized.reset };
  }
  const serialized = JSON.stringify(state);
  const changed = raw !== serialized;
  if (changed) writeRaw(store, serialized);
  return { state, changed, reset: normalized.reset };
}

/**
 * Count one real campaign clear event and newly earned stars. Practice and
 * Boss Chain runs never call this. No progress counts after season end.
 */
export function recordSeasonMissionCampaignClear(
  nowMs: number,
  input: SeasonMissionClearInput,
  storage?: Storage | null,
): SeasonMissionsState {
  const store = storage === undefined ? storageOrNull() : storage;
  const raw = readRaw(store);
  const info = seasonInfo(nowMs);
  const normalized = normalizeState(parseRaw(raw), nowMs, input.sparksEarned, input.sparksBefore);
  const state = normalized.state;
  if (info.phase !== 'active') {
    const serialized = JSON.stringify(state);
    if (raw !== null && raw !== serialized) writeRaw(store, serialized);
    return state;
  }
  const next: SeasonMissionsState = {
    ...state,
    progress: {
      sparks: Math.max(
        state.progress.sparks,
        Math.max(0, Math.min(SEASON_MISSION_TARGETS.sparks100, toCount(input.sparksEarned, 0) - state.sparksBase)),
      ),
      clears: addCapped(state.progress.clears, input.clears ?? 1, SEASON_MISSION_TARGETS.clear10),
      stars: addCapped(state.progress.stars, input.stars ?? 0, SEASON_MISSION_TARGETS.star30),
    },
  };
  const serialized = JSON.stringify(next);
  if (raw !== serialized) writeRaw(store, serialized);
  return next;
}

function missionScreenReaderLabel(id: SeasonMissionId, value: number, target: number, done: boolean): string {
  const en = SEASON_MISSION_COPY.en.missions[id];
  const zh = SEASON_MISSION_COPY.zh.missions[id];
  const enLine = done
    ? `${SEASON_MISSION_COPY.en.title}. ${en} ${SEASON_MISSION_COPY.en.progressLabel} ${value} of ${target}. ${SEASON_MISSION_COPY.en.completed}.`
    : `${SEASON_MISSION_COPY.en.title}. ${en} ${SEASON_MISSION_COPY.en.progressLabel} ${value} of ${target}.`;
  const zhLine = done
    ? `${SEASON_MISSION_COPY.zh.title}。${zh}${SEASON_MISSION_COPY.zh.progressLabel} ${value} / ${target}。${SEASON_MISSION_COPY.zh.completed}。`
    : `${SEASON_MISSION_COPY.zh.title}。${zh}${SEASON_MISSION_COPY.zh.progressLabel} ${value} / ${target}。`;
  return `${enLine} · ${zhLine}`;
}

/** Build the display and claim-ready view from state plus real save data. */
export function seasonMissionView(
  state: SeasonMissionsState,
  context: SeasonMissionsContext,
  nowMs: number = Date.now(),
): SeasonMissionsView {
  const infoForState = seasonDefInfo(state.seasonId, nowMs) ?? seasonInfo(nowMs);
  const seasonId = CONFIGURED_SEASON_IDS.has(state.seasonId) ? state.seasonId : infoForState.id;
  const badge = seasonMissionBadge(seasonId) ?? seasonMissionBadge(infoForState.id)!;
  const phase = seasonDefInfo(seasonId, nowMs)?.phase ?? seasonInfo(nowMs).phase;
  const seasonPoints = toCount(context.seasonPoints, 0);
  // While active, show live SPARKS delta; after season end use the frozen stored value.
  const activeSparks =
    phase === 'active'
      ? Math.max(
          state.progress.sparks,
          Math.max(
            0,
            Math.min(
              SEASON_MISSION_TARGETS.sparks100,
              toCount(context.sparksEarned, 0) - toCount(state.sparksBase, 0),
            ),
          ),
        )
      : state.progress.sparks;
  const values: Record<SeasonMissionId, number> = {
    sparks100: Math.max(0, Math.min(SEASON_MISSION_TARGETS.sparks100, activeSparks)),
    clear10: Math.max(0, Math.min(SEASON_MISSION_TARGETS.clear10, state.progress.clears)),
    star30: Math.max(0, Math.min(SEASON_MISSION_TARGETS.star30, state.progress.stars)),
    tier6: Math.min(SEASON_MISSION_TARGETS.tier6, seasonPoints),
  };
  const rows: SeasonMissionRow[] = SEASON_MISSION_IDS.map((id) => {
    const target = SEASON_MISSION_TARGETS[id];
    const value = values[id];
    const done = value >= target;
    return {
      id,
      labelEn: SEASON_MISSION_COPY.en.missions[id],
      labelZh: SEASON_MISSION_COPY.zh.missions[id],
      value,
      target,
      progressLabel: `${value} / ${target}`,
      progressAria: missionScreenReaderLabel(id, value, target, done),
      done,
      ariaLabel: missionScreenReaderLabel(id, value, target, done),
    };
  });
  const allDone = rows.every((row) => row.done);
  const earnedBadges = mergeEarnedBadges(state.earnedBadges, state.badge ? [badge.id] : []);
  const earned = state.badge || earnedBadges.includes(badge.id);
  const canClaim = (phase === 'active' || phase === 'grace') && allDone && !earned;
  const screenReaderLabel = `${SEASON_MISSION_COPY.en.title}. ${SEASON_MISSION_COPY.zh.title}. · ${badge.nameEn}. ${badge.nameZh}. ${badge.descEn} ${badge.descZh}`;
  const badgeAriaLabel = earned
    ? `${badge.nameEn}. ${SEASON_MISSION_COPY.en.earned}. · ${badge.nameZh}。${SEASON_MISSION_COPY.zh.earned}。`
    : `${badge.nameEn} · ${badge.nameZh}`;
  return {
    seasonId,
    titleEn: SEASON_MISSION_COPY.en.title,
    titleZh: SEASON_MISSION_COPY.zh.title,
    badge,
    rows,
    allDone,
    earned,
    canClaim,
    earnedBadges: earnedBadges
      .map((badgeId) => badgeById(badgeId))
      .filter((entry): entry is SeasonMissionBadge => Boolean(entry))
      .sort((a, b) => a.seasonId - b.seasonId),
    phase,
    screenReaderLabel,
    badgeAriaLabel,
  };
}

/**
 * Claim the one badge for the current season. Allowed when all four missions
 * are complete, during the active season or its grace window. Writes the
 * claimed guard before returning. Never pays SPARKS (sparks is always 0).
 */
export function claimSeasonMissionBadge(
  nowMs: number,
  context: SeasonMissionsContext,
  storage?: Storage | null,
): SeasonMissionClaimOutcome {
  const store = storage === undefined ? storageOrNull() : storage;
  const raw = readRaw(store);
  const normalized = normalizeState(parseRaw(raw), nowMs, context.sparksEarned);
  const state = normalized.state;
  const info = seasonInfo(nowMs);
  const badge = seasonMissionBadge(state.seasonId) ?? seasonMissionBadge(info.id);
  if (!badge) {
    return { ok: false, badgeId: '', badgeEn: '', badgeZh: '', seasonId: state.seasonId, sparks: 0, reason: 'invalid' };
  }
  const base = {
    badgeId: badge.id,
    badgeEn: badge.nameEn,
    badgeZh: badge.nameZh,
    seasonId: state.seasonId,
    sparks: 0 as const,
  };
  const view = seasonMissionView(state, context, nowMs);
  if (info.phase !== 'active' && info.phase !== 'grace') return { ok: false, ...base, reason: 'closed' };
  if (view.earned) return { ok: false, ...base, reason: 'already' };
  if (!view.allDone) return { ok: false, ...base, reason: 'not_ready' };
  const earnedBadges = state.earnedBadges.includes(badge.id) ? state.earnedBadges : [...state.earnedBadges, badge.id];
  const next: SeasonMissionsState = {
    ...state,
    claimed: [...SEASON_MISSION_IDS],
    badge: true,
    earnedBadges,
  };
  writeRaw(store, JSON.stringify(next));
  return { ok: true, ...base, reason: undefined };
}
