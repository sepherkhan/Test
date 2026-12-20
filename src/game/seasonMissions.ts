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
 *     progress: { sparks, clears, stars, tier6 }, sparksBase, earnedBadges,
 *     pendingGrace: { seasonId, badgeId } | null }
 * - `seasonId`, `claimed` and `badge` are the chain state for the current season.
 * - `progress` and `sparksBase` record real in-season counts because the repo
 *   has no per-season SPARKS, clear or star snapshot fields (all existing
 *   stats are lifetime counters).
 * - `earnedBadges` keeps owned badges across a season rollover so the Season 1
 *   badge stays owned in Season 2.
 * - `pendingGrace` keeps a completed, unclaimed past-season chain during that
 *   season's SEASON_CONFIG grace window. It is dropped after grace ends.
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

const isZhLang = (): boolean => document.documentElement.lang === 'zh-CN';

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
    nameZh: '霓虹初光徽章',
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
  tier6: number;
}

export interface PendingGraceState {
  seasonId: number;
  badgeId: string;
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
  /** Completed unclaimed past-season badge claimable during its grace window. */
  pendingGrace: PendingGraceState | null;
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

export interface PendingGraceView {
  seasonId: number;
  badge: SeasonMissionBadge;
  canClaim: boolean;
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
  pendingGrace: PendingGraceView | null;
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

function sanitizeProgress(raw: unknown): SeasonMissionProgress {
  const rawProgress =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    sparks: Math.min(SEASON_MISSION_TARGETS.sparks100, toCount(rawProgress.sparks, 0)),
    clears: Math.min(SEASON_MISSION_TARGETS.clear10, toCount(rawProgress.clears, 0)),
    stars: Math.min(SEASON_MISSION_TARGETS.star30, toCount(rawProgress.stars, 0)),
    tier6: Math.min(SEASON_MISSION_TARGETS.tier6, toCount(rawProgress.tier6, 0)),
  };
}

function isProgressComplete(progress: SeasonMissionProgress): boolean {
  return (
    progress.sparks >= SEASON_MISSION_TARGETS.sparks100 &&
    progress.clears >= SEASON_MISSION_TARGETS.clear10 &&
    progress.stars >= SEASON_MISSION_TARGETS.star30 &&
    progress.tier6 >= SEASON_MISSION_TARGETS.tier6
  );
}

function sanitizePendingGrace(
  raw: unknown,
  nowMs: number,
  earnedBadges: readonly string[],
  currentSeasonId: number,
): PendingGraceState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const seasonId = toCount(r.seasonId, 0);
  if (seasonId < 1 || seasonId === currentSeasonId) return null;
  const badge = seasonMissionBadge(seasonId);
  if (!badge) return null;
  if (typeof r.badgeId === 'string' && r.badgeId !== badge.id) return null;
  if (earnedBadges.includes(badge.id)) return null;
  const def = seasonDefInfo(seasonId, nowMs);
  if (!def || def.phase !== 'grace') return null;
  return { seasonId, badgeId: badge.id };
}

function emptyForInfo(info: SeasonInfo, sparksBase: number): SeasonMissionsState {
  return {
    seasonId: info.id,
    claimed: [],
    badge: false,
    progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
    sparksBase: Math.max(0, Math.min(MAX_COUNTER, toCount(sparksBase, 0))),
    earnedBadges: [],
    pendingGrace: null,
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
  const rawPending = sanitizePendingGrace(r.pendingGrace, nowMs, earnedBadges, info.id);

  if (rawSeasonId !== info.id || rawSeasonId < 1 || rawSeasonId > SEASON_LAST_ID) {
    // Different or missing season: clear chain progress and current badge state,
    // keep already earned badge history and any valid pending grace claim, then
    // start the new season clean. A completed unclaimed chain from the past
    // season stays claimable while that past season is in its grace window.
    const next = emptyForInfo(info, fallbackBase);
    next.earnedBadges = earnedBadges;
    if (rawPending) {
      next.pendingGrace = rawPending;
    } else {
      const oldBadge = seasonMissionBadge(rawSeasonId);
      const oldDef = rawSeasonId >= 1 && rawSeasonId <= SEASON_LAST_ID ? seasonDefInfo(rawSeasonId, nowMs) : null;
      const oldProgress = sanitizeProgress(r.progress);
      if (
        !rawBadge &&
        oldBadge &&
        !earnedBadges.includes(oldBadge.id) &&
        oldDef?.phase === 'grace' &&
        isProgressComplete(oldProgress)
      ) {
        next.pendingGrace = { seasonId: rawSeasonId, badgeId: oldBadge.id };
      }
    }
    return { state: next, reset: rawSeasonId > 0 && rawSeasonId !== info.id };
  }

  const currentBadge = seasonMissionBadge(info.id);
  const badgeEarned = rawBadge || Boolean(currentBadge && earnedBadges.includes(currentBadge.id));
  if (badgeEarned && currentBadge && !earnedBadges.includes(currentBadge.id)) {
    earnedBadges.push(currentBadge.id);
    earnedBadges.sort((a, b) => (badgeById(a)?.seasonId ?? 0) - (badgeById(b)?.seasonId ?? 0));
  }
  let sparksBase =
    r.sparksBase === undefined || r.sparksBase === null ? fallbackBase : toCount(r.sparksBase, fallbackBase);
  sparksBase = Math.max(0, Math.min(sparksBase, sparksEarned));
  return {
    state: {
      seasonId: info.id,
      claimed: sanitizeClaimed(r.claimed),
      badge: badgeEarned,
      progress: sanitizeProgress(r.progress),
      sparksBase,
      earnedBadges,
      pendingGrace: rawPending,
    },
    reset: false,
  };
}

function activeProgress(
  state: SeasonMissionsState,
  sparksEarnedRaw: number,
  phase: SeasonInfo['phase'],
  seasonPointsRaw = 0,
): SeasonMissionsState {
  if (phase !== 'active') return state;
  const live = Math.max(
    0,
    Math.min(SEASON_MISSION_TARGETS.sparks100, toCount(sparksEarnedRaw, 0) - state.sparksBase),
  );
  const tier6 = Math.min(
    SEASON_MISSION_TARGETS.tier6,
    Math.max(state.progress.tier6, toCount(seasonPointsRaw, 0)),
  );
  if (live <= state.progress.sparks && tier6 <= state.progress.tier6) return state;
  return {
    ...state,
    progress: { ...state.progress, sparks: live, tier6 },
  };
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
  seasonPoints = 0,
): SeasonMissionsSyncResult {
  const store = storage === undefined ? storageOrNull() : storage;
  const raw = readRaw(store);
  const info = seasonInfo(nowMs);
  if (raw === null && info.phase === 'upcoming') {
    return { state: emptyForInfo(info, sparksEarned), changed: false, reset: false };
  }
  const parsed = parseRaw(raw);
  const normalized = normalizeState(parsed, nowMs, sparksEarned);
  const state = activeProgress(normalized.state, sparksEarned, info.phase, seasonPoints);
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
      tier6: state.progress.tier6,
    },
  };
  const serialized = JSON.stringify(next);
  if (raw !== serialized) writeRaw(store, serialized);
  return next;
}

function missionScreenReaderLabel(id: SeasonMissionId, value: number, target: number, done: boolean): string {
  const zh = isZhLang();
  if (zh) {
    const label = SEASON_MISSION_COPY.zh.missions[id];
    return done
      ? `${SEASON_MISSION_COPY.zh.title}。${label}${SEASON_MISSION_COPY.zh.progressLabel} ${value} / ${target}。${SEASON_MISSION_COPY.zh.completed}。`
      : `${SEASON_MISSION_COPY.zh.title}。${label}${SEASON_MISSION_COPY.zh.progressLabel} ${value} / ${target}。`;
  }
  const label = SEASON_MISSION_COPY.en.missions[id];
  return done
    ? `${SEASON_MISSION_COPY.en.title}. ${label} ${SEASON_MISSION_COPY.en.progressLabel} ${value} of ${target}. ${SEASON_MISSION_COPY.en.completed}.`
    : `${SEASON_MISSION_COPY.en.title}. ${label} ${SEASON_MISSION_COPY.en.progressLabel} ${value} of ${target}.`;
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
  // While active, show live SPARKS delta and tier points; after season end use
  // the frozen stored values so progress stops at season end.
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
  const activeTier6 =
    phase === 'active'
      ? Math.min(SEASON_MISSION_TARGETS.tier6, Math.max(state.progress.tier6, seasonPoints))
      : Math.min(SEASON_MISSION_TARGETS.tier6, state.progress.tier6);
  const values: Record<SeasonMissionId, number> = {
    sparks100: Math.max(0, Math.min(SEASON_MISSION_TARGETS.sparks100, activeSparks)),
    clear10: Math.max(0, Math.min(SEASON_MISSION_TARGETS.clear10, state.progress.clears)),
    star30: Math.max(0, Math.min(SEASON_MISSION_TARGETS.star30, state.progress.stars)),
    tier6: activeTier6,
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
  const pending = sanitizePendingGrace(state.pendingGrace, nowMs, earnedBadges, seasonId);
  const pendingBadge = pending ? seasonMissionBadge(pending.seasonId) : null;
  const zh = isZhLang();
  const pendingGrace: PendingGraceView | null =
    pending && pendingBadge
      ? {
          seasonId: pending.seasonId,
          badge: pendingBadge,
          canClaim: !earnedBadges.includes(pendingBadge.id),
          ariaLabel: zh
            ? `${pendingBadge.nameZh}。${pendingBadge.descZh} ${SEASON_MISSION_COPY.zh.claim}`
            : `${pendingBadge.nameEn}. ${pendingBadge.descEn} ${SEASON_MISSION_COPY.en.claim}`,
        }
      : null;
  const screenReaderLabel = zh
    ? `${SEASON_MISSION_COPY.zh.title}。${badge.nameZh}。${badge.descZh}`
    : `${SEASON_MISSION_COPY.en.title}. ${badge.nameEn}. ${badge.descEn}`;
  const badgeAriaLabel = zh
    ? earned
      ? `${badge.nameZh}。${SEASON_MISSION_COPY.zh.earned}。`
      : badge.nameZh
    : earned
      ? `${badge.nameEn}. ${SEASON_MISSION_COPY.en.earned}.`
      : badge.nameEn;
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
    pendingGrace,
    phase,
    screenReaderLabel,
    badgeAriaLabel,
  };
}

function invalidOutcome(seasonId: number): SeasonMissionClaimOutcome {
  return { ok: false, badgeId: '', badgeEn: '', badgeZh: '', seasonId, sparks: 0, reason: 'invalid' };
}

/**
 * Claim the badge for the current season, or a completed past-season badge
 * during that season's grace window (pass targetSeasonId, or let it fall back
 * when the current season chain is not complete). Writes the claimed guard
 * before returning. Never pays SPARKS (sparks is always 0).
 */
export function claimSeasonMissionBadge(
  nowMs: number,
  context: SeasonMissionsContext,
  storage?: Storage | null,
  targetSeasonId?: number,
): SeasonMissionClaimOutcome {
  const store = storage === undefined ? storageOrNull() : storage;
  const raw = readRaw(store);
  const normalized = normalizeState(parseRaw(raw), nowMs, context.sparksEarned);
  const state = normalized.state;
  const info = seasonInfo(nowMs);
  const pending = sanitizePendingGrace(state.pendingGrace, nowMs, state.earnedBadges, state.seasonId);
  const explicitTarget =
    targetSeasonId !== undefined && Number.isFinite(targetSeasonId) ? Math.trunc(targetSeasonId) : null;

  const pendingOutcome = (pendingState: PendingGraceState): SeasonMissionClaimOutcome => {
    const pendingBadge = seasonMissionBadge(pendingState.seasonId);
    if (!pendingBadge) return invalidOutcome(pendingState.seasonId);
    const base = {
      badgeId: pendingBadge.id,
      badgeEn: pendingBadge.nameEn,
      badgeZh: pendingBadge.nameZh,
      seasonId: pendingBadge.seasonId,
      sparks: 0 as const,
    };
    if (state.earnedBadges.includes(pendingBadge.id)) return { ok: false, ...base, reason: 'already' };
    const next: SeasonMissionsState = {
      ...state,
      pendingGrace: null,
      earnedBadges: [...state.earnedBadges, pendingBadge.id],
    };
    writeRaw(store, JSON.stringify(next));
    return { ok: true, ...base, reason: undefined };
  };

  if (explicitTarget !== null && explicitTarget !== state.seasonId) {
    const targetBadge = seasonMissionBadge(explicitTarget);
    if (!targetBadge) return invalidOutcome(explicitTarget);
    const targetBase = {
      badgeId: targetBadge.id,
      badgeEn: targetBadge.nameEn,
      badgeZh: targetBadge.nameZh,
      seasonId: targetBadge.seasonId,
      sparks: 0 as const,
    };
    if (state.earnedBadges.includes(targetBadge.id)) return { ok: false, ...targetBase, reason: 'already' };
    if (pending && pending.seasonId === explicitTarget) return pendingOutcome(pending);
    return { ok: false, ...targetBase, reason: 'closed' };
  }

  const badge = seasonMissionBadge(state.seasonId) ?? seasonMissionBadge(info.id);
  if (!badge) return invalidOutcome(state.seasonId);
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
  if (view.allDone) {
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
  if (explicitTarget === null && pending) return pendingOutcome(pending);
  return { ok: false, ...base, reason: 'not_ready' };
}
