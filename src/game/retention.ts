/**
 * RETENTION QUICK-WINS: small calm helpers with no save changes.
 *
 * 1. Near-win line after a campaign run ends close to the 3-star goal.
 * 2. Next-unlock line on the home screen, built from real save data.
 * 3. Crate card progress ("x/10") and the 9/10 Secret-left glow condition.
 * 4. Featured crate of the day, chosen from the UTC+8 date.
 */

import { getAchievement, type AchievementId } from './achievements';
import {
  CRATES,
  CRATE_SECRET_IDS,
  CRATE_SKIN_ROWS,
  CRATE_UNLOCK_LEVELS,
  type CrateDef,
  type CrateId,
} from './crates';
import type { BoardSnapshot } from './leaderboard';
import { LOOT_COST } from './loot';
import { goldFor, goldValueFor, silverFor, MAX_LEVEL } from './levels';

export interface RetentionLine {
  en: string;
  zh: string;
}

/* -------------------------------------------------------------------------- */
/* 1. Near-win line (3-star goal margin)                                      */
/* -------------------------------------------------------------------------- */

/** Small margin around the 3-star goal: 10% of that level's gold goal (whole points, rounded up). */
export const NEAR_STAR3_MARGIN = 0.1;

export interface NearStar3Result {
  /** 3-star goal from the existing goldFor(level) curve (STAR_GOAL_SHARE 0.80 -> 0.88). */
  goal: number;
  /** Whole points still missing for 3 stars (0 when already at or above the goal). */
  gap: number;
  /** Margin in points that still counts as close. */
  margin: number;
  /** True only when the run is below the goal and inside the margin. */
  near: boolean;
}

/** Compare a campaign run score with the level's real 3-star goal. */
export function nearStar3(level: number, score: number): NearStar3Result {
  const goal = goldFor(level);
  const clean = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
  const gap = Math.max(0, goal - clean);
  const margin = Math.ceil(goal * NEAR_STAR3_MARGIN);
  return { goal, gap, margin, near: gap > 0 && gap <= margin };
}

/** One calm line for the end card, or null when the run was not close. */
export function nearStar3Line(level: number, score: number): RetentionLine | null {
  const result = nearStar3(level, score);
  if (!result.near) return null;
  const pts = result.gap.toLocaleString('en-US');
  return {
    en: `SO CLOSE! ${pts} ${result.gap === 1 ? 'point' : 'points'} from 3 stars`,
    zh: `就差一点！还差 ${pts} 分到三星`,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Next-unlock line on home                                                */
/* -------------------------------------------------------------------------- */

export interface NextUnlockLevel {
  cleared?: boolean;
  stars?: number;
  best?: number;
}

export interface NextUnlockInput {
  levels: Readonly<Record<string, NextUnlockLevel | undefined>>;
  achievements: Readonly<Record<string, unknown>>;
  sparks: number;
}

/** "Close" limits for each kind of next unlock. */
export const NEXT_UNLOCK_LIMITS = {
  stars: 3,
  levels: 2,
  perfectLevels: 2,
  sparks: 10,
} as const;

const BADGE_ZH: Readonly<Record<string, string>> = {
  stars_30: '星之收藏家',
  stars_60: '星之大师',
  campaign_10: '破关者',
  halfway: '半程',
  gauntlet_runner: '试炼跑者',
  redline: '红线',
  perfect_10: '完美主义者',
};

interface BadgeGoal {
  id: AchievementId;
  kind: 'stars' | 'levels' | 'perfect';
  target: number;
  remaining: number;
}

/** Badge goals come from the real ACHIEVEMENTS rule table, not from copied numbers. */
function badgeGoals(input: NextUnlockInput): BadgeGoal[] {
  let totalStars = 0;
  let cleared = 0;
  let perfect = 0;
  for (let i = 1; i <= MAX_LEVEL; i++) {
    const p = input.levels[String(i)];
    if (!p) continue;
    const stars = Math.max(0, Math.min(3, Math.floor(Number(p.stars) || 0)));
    totalStars += stars;
    if (p.cleared) cleared++;
    if (stars >= 3) perfect++;
  }
  const goals: BadgeGoal[] = [];
  const starIds: AchievementId[] = ['stars_30', 'stars_60'];
  const levelIds: AchievementId[] = ['campaign_10', 'halfway', 'gauntlet_runner', 'redline'];
  const push = (id: AchievementId, kind: BadgeGoal['kind'], target: number, have: number): void => {
    if (input.achievements[id]) return;
    const remaining = target - have;
    if (remaining <= 0) return;
    const limit = kind === 'stars' ? NEXT_UNLOCK_LIMITS.stars : kind === 'levels' ? NEXT_UNLOCK_LIMITS.levels : NEXT_UNLOCK_LIMITS.perfectLevels;
    if (remaining <= limit) goals.push({ id, kind, target, remaining });
  };
  for (const id of starIds) {
    const rule = getAchievement(id)?.rule ?? '';
    const m = /^(\d+) stars$/.exec(rule);
    if (m) push(id, 'stars', Number(m[1]), totalStars);
  }
  for (const id of levelIds) {
    const rule = getAchievement(id)?.rule ?? '';
    const m = /^clear L(\d+)$/.exec(rule);
    if (m) push(id, 'levels', Number(m[1]), cleared);
  }
  const perfectRule = getAchievement('perfect_10')?.rule ?? '';
  const pm = /^3-star (\d+) levels$/.exec(perfectRule);
  if (pm) push('perfect_10', 'perfect', Number(pm[1]), perfect);
  return goals;
}

/**
 * Pick the next thing the player is close to, from real save data only.
 * Order: next level star, next badge, next crate open. Returns null when nothing is close.
 */
export function nextUnlockLine(input: NextUnlockInput): RetentionLine | null {
  // 1. Next level star: a cleared level whose best score is close to its next star goal.
  let starPick: { level: number; stars: number; gap: number; ratio: number } | null = null;
  for (let i = 1; i <= MAX_LEVEL; i++) {
    const p = input.levels[String(i)];
    if (!p || !p.cleared) continue;
    const stars = Math.max(0, Math.min(3, Math.floor(Number(p.stars) || 0)));
    const best = Math.max(0, Math.floor(Number(p.best) || 0));
    if (stars < 1 || stars >= 3 || best <= 0) continue;
    const nextStars = stars + 1;
    const goal = nextStars === 2 ? silverFor(i) : goldFor(i);
    const gap = goal - best;
    if (gap <= 0) continue;
    const margin = Math.ceil(goal * NEAR_STAR3_MARGIN);
    if (gap > margin) continue;
    const ratio = gap / goal;
    if (!starPick || ratio < starPick.ratio || (ratio === starPick.ratio && i < starPick.level)) {
      starPick = { level: i, stars: nextStars, gap, ratio };
    }
  }
  if (starPick) {
    const pts = starPick.gap.toLocaleString('en-US');
    return {
      en: `Level ${starPick.level}: ${pts} points to ${starPick.stars} stars`,
      zh: `第 ${starPick.level} 关：还差 ${pts} 分到 ${starPick.stars} 星`,
    };
  }

  // 2. Next badge: closest locked badge among the goal-based achievements.
  const goals = badgeGoals(input).sort((a, b) => a.remaining - b.remaining);
  const badge = goals[0];
  if (badge) {
    const name = getAchievement(badge.id)?.name ?? badge.id;
    const zhName = BADGE_ZH[badge.id] ?? name;
    const n = badge.remaining;
    if (badge.kind === 'stars') {
      return {
        en: `Badge: ${name} — ${n} more star${n === 1 ? '' : 's'}`,
        zh: `徽章「${zhName}」：还差 ${n} 颗星`,
      };
    }
    if (badge.kind === 'levels') {
      return {
        en: `Badge: ${name} — ${n} more level${n === 1 ? '' : 's'}`,
        zh: `徽章「${zhName}」：还差 ${n} 关`,
      };
    }
    return {
      en: `Badge: ${name} — ${n} more 3-star level${n === 1 ? '' : 's'}`,
      zh: `徽章「${zhName}」：还差 ${n} 个三星关卡`,
    };
  }

  // 3. Next crate open: ready now, or within a few SPARKS of one open.
  const sparks = Math.max(0, Math.floor(Number(input.sparks) || 0));
  const need = LOOT_COST - sparks;
  if (need <= 0) {
    return { en: 'Crate open ready', zh: '可开 1 个箱子' };
  }
  if (need <= NEXT_UNLOCK_LIMITS.sparks) {
    return {
      en: `${need} SPARKS to open a crate`,
      zh: `还差 ${need} SPARKS 开箱`,
    };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 3. Crate card progress and the 9/10 Secret-left state                      */
/* -------------------------------------------------------------------------- */

export const SECRET_LEFT_TEXT: RetentionLine = {
  en: '1 Secret left',
  zh: '还剩 1 个隐藏皮肤',
};

export interface CrateCardStatus {
  owned: number;
  total: number;
  secretOwned: boolean;
  /** True only when the crate is 9 of 10 and the missing skin is the Secret. */
  nearSecret: boolean;
  /** Short "x/10" progress label. */
  progress: string;
}

/** Owned counts for one crate card, from the real crate roster. */
export function crateCardStatus(crateId: CrateId, owned: ReadonlySet<string>): CrateCardStatus {
  const rows = CRATE_SKIN_ROWS.filter((row) => row.crate === crateId);
  const sealId = CRATE_SECRET_IDS[crateId];
  const secret = rows.find((row) => row.id === sealId) ?? rows.find((row) => row.tier === 'secret');
  const count = rows.filter((row) => owned.has(row.id)).length;
  const secretOwned = Boolean(secret && owned.has(secret.id));
  const nearSecret = Boolean(secret) && rows.length > 0 && count === rows.length - 1 && !secretOwned;
  return {
    owned: count,
    total: rows.length,
    secretOwned,
    nearSecret,
    progress: `${count}/${rows.length}`,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Featured crate of the day (UTC+8)                                       */
/* -------------------------------------------------------------------------- */

/** Fixed UTC+8 offset, same day rule as the daily code. */
export const RETENTION_TZ_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC+8 date key as YYYY-MM-DD for a time in milliseconds. */
export function retentionDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs + RETENTION_TZ_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Whole days since 1970-01-01 for a YYYY-MM-DD key. */
export function retentionDayNumber(dateKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return 0;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

/** Featured crate for a UTC+8 date key; the same for every player all day. */
export function featuredCrateForKey(dateKey: string): CrateDef {
  const days = retentionDayNumber(dateKey);
  const index = ((days % CRATES.length) + CRATES.length) % CRATES.length;
  return CRATES[index];
}

/** Featured crate for a UTC+8 timestamp. It changes at midnight UTC+8 (16:00 UTC). */
export function featuredCrateFor(nowMs: number = Date.now()): { dateKey: string; crate: CrateDef } {
  const dateKey = retentionDateKey(nowMs);
  return { dateKey, crate: featuredCrateForKey(dateKey) };
}

/** Bilingual labels for the FEATURED crate marker (cosmetic only). */
export const FEATURED_TEXT: RetentionLine = {
  en: 'FEATURED',
  zh: '今日精选',
};

/* -------------------------------------------------------------------------- */
/* 5. SPARKS chime eligibility                                                 */
/* -------------------------------------------------------------------------- */

export type SparkChangeReason = 'earn' | 'spend' | 'load' | 'migration' | 'dev' | 'other';

/** Only a real positive earn after a save may play the soft chime. */
export function sparkChimeApplies(
  previousBalance: number,
  nextBalance: number,
  reason: SparkChangeReason,
): boolean {
  return (
    reason === 'earn' &&
    Number.isFinite(previousBalance) &&
    Number.isFinite(nextBalance) &&
    nextBalance > previousBalance
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Rival line under result / leaderboard submit                            */
/* -------------------------------------------------------------------------- */

export const RIVAL_NAME_MAX = 12;

/** Cut a rival name to 12 visible characters. */
export function cutRivalName(raw: string): string {
  return Array.from(String(raw ?? '').trim()).slice(0, RIVAL_NAME_MAX).join('');
}

interface RivalRow {
  row: BoardSnapshot['rows'][number];
  rank: number;
}

function rivalRows(snap: BoardSnapshot): RivalRow[] {
  return snap.rows.map((row, index) => ({ row, rank: row.rank ?? index + 1 }));
}

/**
 * One calm rival line from the previous and new remote board snapshots.
 * Returns null on missing data, ties, local/offline fallback or absent rivals.
 */
export function rivalLine(
  previous: BoardSnapshot | null,
  next: BoardSnapshot | null,
  offlineFailure = false,
): RetentionLine | null {
  if (offlineFailure || !previous || !next) return null;
  if (previous.source !== 'remote' || next.source !== 'remote') return null;
  const me = next.me;
  if (!me || !Number.isFinite(me.score) || !Number.isFinite(me.rank) || me.rank <= 0) return null;
  const myKey = me.name.trim().toLowerCase();
  if (!myKey) return null;
  const nextRows = rivalRows(next);
  // A tie is never a pass or an ahead gap.
  if (nextRows.some(({ row }) => row.username.trim().toLowerCase() !== myKey && row.score === me.score)) {
    return null;
  }
  if (me.rank === 1) {
    return { en: 'You are #1 this season.', zh: '你是本赛季第 1 名。' };
  }

  const prevMe = previous.me;
  if (prevMe && prevMe.rank > me.rank) {
    const passed = rivalRows(previous)
      .filter(
        ({ row, rank }) =>
          row.username.trim().toLowerCase() !== myKey &&
          rank >= me.rank &&
          rank < prevMe.rank &&
          row.score < me.score,
      )
      .sort((a, b) => a.rank - b.rank)[0];
    if (passed) {
      const name = cutRivalName(passed.row.username);
      if (name) return { en: `You passed ${name}`, zh: `你超过了 ${name}` };
    }
  }

  const above = nextRows
    .filter(({ row }) => row.username.trim().toLowerCase() !== myKey && row.score > me.score)
    .sort((a, b) => a.row.score - b.row.score || a.rank - b.rank)[0];
  if (!above) return null;
  const gap = Math.floor(above.row.score - me.score);
  if (gap <= 0) return null;
  const name = cutRivalName(above.row.username);
  if (!name) return null;
  return { en: `${name} is ${gap} ahead`, zh: `${name} 领先 ${gap} 分` };
}

/* -------------------------------------------------------------------------- */
/* 7. Near-win line for 1 and 2 stars                                          */
/* -------------------------------------------------------------------------- */

export const NEAR_WIN_MAX_TIME_MISS = 2.0;

export interface NearWinInput {
  level: number;
  /** Current result stars: 0 on a fail card, 1 or 2 on a clear card. */
  stars: number;
  score: number;
  time: number;
  target: number;
  /** Leaving a level is never a near win. */
  quit?: boolean;
}

function shortSeconds(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
}

/**
 * SO CLOSE line for a missed 1-star or 2-star goal.
 * A clear can miss the next star by one gold-star pickup value; a fail can miss
 * the 1-star clear clock by more than 0 s and at most 2.0 s. Static only.
 */
export function nearWinLine(input: NearWinInput): RetentionLine | null {
  if (input.quit) return null;
  if (!Number.isFinite(input.level) || !Number.isFinite(input.stars)) return null;
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.round(input.level)));
  const stars = Math.max(0, Math.min(3, Math.floor(input.stars)));
  if (stars >= 3) return null;
  if (stars === 0) {
    const target = Number.isFinite(input.target) ? Math.max(0, input.target) : 0;
    const time = Number.isFinite(input.time) ? Math.max(0, input.time) : 0;
    const missed = target - time;
    if (!(missed > 0 && missed <= NEAR_WIN_MAX_TIME_MISS)) return null;
    const secs = shortSeconds(missed);
    return {
      en: `SO CLOSE! ${secs} s from 1 star`,
      zh: `就差一点！还差 ${secs} 秒到一星`,
    };
  }
  const score = Number.isFinite(input.score) ? Math.max(0, Math.floor(input.score)) : 0;
  const nextStars = stars + 1;
  const goal = nextStars === 2 ? silverFor(level) : goldFor(level);
  const gap = goal - score;
  if (gap <= 0) return null;
  if (nextStars === 3) {
    const existing = nearStar3Line(level, score);
    if (existing) return existing;
  }
  // One more gold-star pickup ("hit") is enough to reach the next star.
  if (gap > goldValueFor(level)) return null;
  const pts = gap.toLocaleString('en-US');
  const zhStar = nextStars === 2 ? '二' : '三';
  return {
    en: `SO CLOSE! ${pts} ${gap === 1 ? 'point' : 'points'} from ${nextStars} stars`,
    zh: `就差一点！还差 ${pts} 分到${zhStar}星`,
  };
}

/* -------------------------------------------------------------------------- */
/* 8. Collection "left to finish" counts                                      */
/* -------------------------------------------------------------------------- */

export interface CrateLeftStatus {
  id: CrateId;
  name: string;
  owned: number;
  total: number;
  left: number;
}

export interface CollectionLeft {
  owned: number;
  total: number;
  left: number;
  crates: CrateLeftStatus[];
}

/** Counts only, from the live crate catalogue; never names an unowned Secret. */
export function collectionLeft(owned: ReadonlySet<string>): CollectionLeft {
  const crates = CRATES.map((crate) => {
    const rows = CRATE_SKIN_ROWS.filter((row) => row.crate === crate.id);
    const have = rows.reduce((count, row) => count + (owned.has(row.id) ? 1 : 0), 0);
    return {
      id: crate.id,
      name: crate.name,
      owned: have,
      total: rows.length,
      left: Math.max(0, rows.length - have),
    };
  });
  const total = CRATE_SKIN_ROWS.length;
  const have = CRATE_SKIN_ROWS.reduce((count, row) => count + (owned.has(row.id) ? 1 : 0), 0);
  return { owned: have, total, left: Math.max(0, total - have), crates };
}

export function crateLeftLine(leftRaw: number): RetentionLine | null {
  const left = Math.max(0, Math.floor(Number(leftRaw) || 0));
  if (left <= 0) return null;
  return { en: `${left} left`, zh: `还差 ${left} 个` };
}

export function collectionTotalLeftLine(leftRaw: number): RetentionLine | null {
  const left = Math.max(0, Math.floor(Number(leftRaw) || 0));
  if (left <= 0) return null;
  return { en: `${left} skin${left === 1 ? '' : 's'} left`, zh: `全部图鉴还差 ${left} 个` };
}

/* -------------------------------------------------------------------------- */
/* 9. Crate unlock line on a first clear                                      */
/* -------------------------------------------------------------------------- */

/** Static crate unlock line from the live unlock table; hidden on any replay. */
export function clearUnlockLine(levelRaw: number, firstClear = true): RetentionLine | null {
  if (!firstClear) return null;
  if (!Number.isFinite(levelRaw)) return null;
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.round(levelRaw)));
  const unlocked = CRATES.find((crate) => CRATE_UNLOCK_LEVELS[crate.id] === level);
  if (unlocked) {
    return {
      en: `New crate unlocked: ${unlocked.name}`,
      zh: `新宝箱已解锁：${unlocked.name}`,
    };
  }
  const next = CRATES.map((crate) => ({ crate, level: CRATE_UNLOCK_LEVELS[crate.id] ?? 0 }))
    .filter((entry) => entry.level > level)
    .sort((a, b) => a.level - b.level)[0];
  if (next) {
    return {
      en: `Next: new crate at L${next.level}`,
      zh: `下一个新宝箱：第 ${next.level} 关`,
    };
  }
  return { en: 'All crates unlocked.', zh: '全部宝箱已解锁。' };
}
